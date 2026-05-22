// @ts-check
"use strict";

/**
 * Per-tenant non-cache preferences (currently just the rpm tier).
 *
 * One small IndexedDB database per tenant, named `"zas-prefs:" + tenantHost`.
 * The DB has a single object store called `prefs` (keyPath `key`); rows are
 * `{ key: string, value: unknown }`. Today only the `"rpm"` key is used —
 * the schema is intentionally generic so future per-tenant prefs (sort
 * order, last-used prefix, ...) can land without a schema bump unless they
 * need their own index.
 *
 * Invariant: validation happens at the WRITE boundary (`setTier` rejects
 * unsupported values before opening the DB). Readers (`tierFor`) re-validate
 * defensively against `SUPPORTED_TIERS` and fall back silently to
 * `DEFAULT_TIER` for any malformed row, missing row, or DB-open failure
 * (per the silent-default decision documented in 08-CONTEXT.md D-03).
 *
 * Storage-backend rationale: IndexedDB is chosen over `chrome.storage.local`
 * specifically to avoid adding the `storage` manifest permission, which
 * Chrome treats as a permission change on update and would re-prompt every
 * installed v1.0.0 user on the Chrome Web Store / Firefox AMO listed base.
 * Same reasoning as the `chrome.webRequest` rejection documented in
 * `rate-limit.js`: existing users keep their seamless experience.
 *
 * The DB-name convention (`zas-prefs:<hostname>`) mirrors the per-hostname
 * scoping pattern in `cache-db.js` (`zas-cache:<hostname>`) so that a
 * tenant's prefs database is impossible to confuse with — or collide with
 * — its cache database, and so cross-tenant leakage is prevented at the DB
 * name level rather than at the row level.
 *
 * No third-party libraries. Thin Promise wrapper around the native IDB API.
 */

/**
 * Canonical Zendesk plan rpm ceilings supported by the rate-limiter and
 * the `rpm:` spotlight prefix. Frozen so callers can't mutate it; both
 * this module and `rate-limit.js` import this exact array as the single
 * source of truth.
 *
 * Per-plan mapping (which Zendesk plan corresponds to which ceiling):
 * https://developer.zendesk.com/api-reference/introduction/rate-limits/#zendesk-support-plan-limits
 *
 * @type {ReadonlyArray<200 | 400 | 700 | 2500>}
 */
export const SUPPORTED_TIERS = Object.freeze(
  /** @type {ReadonlyArray<200 | 400 | 700 | 2500>} */ ([200, 400, 700, 2500]),
);

/**
 * Tier used when no row is stored for the current tenant, or when the
 * stored row is malformed. 200 rpm matches Zendesk's lowest live plan
 * tier (Suite Team) — paces conservatively until the user explicitly
 * picks a higher tier via `rpm:N` (08-CONTEXT.md D-03, D-04).
 *
 * @type {200}
 */
export const DEFAULT_TIER = 200;

/**
 * Database version. Bump only when the schema changes (e.g., adding an
 * index on `prefs.value`, or adding a second store). Existing rows
 * survive a bump unless `installSchema` is changed to drop them.
 */
const DB_VERSION = 1;

/**
 * Single object store name. Keyed by the `key` field of each row.
 */
const PREFS_STORE = "prefs";

/**
 * Row key for the rpm tier. Single literal lives here so the read and
 * write paths can't drift.
 */
const RPM_KEY = "rpm";

/**
 * Compute the database name for a tenant. Mirrors `cache-db.js`'s
 * `dbNameFor` pattern intentionally — readers grepping for `zas-` find
 * both surfaces side by side.
 *
 * @param {string} tenantHost
 *   e.g. `"your-tenant.zendesk.com"`. Caller strips port/path.
 * @returns {string}
 */
const dbNameFor = (tenantHost) => "zas-prefs:" + tenantHost;

/**
 * Promise-wrap an `IDBRequest`. Same shape as `cache-db.js#promisifyRequest`;
 * intentionally duplicated rather than imported so the prefs module stays
 * standalone (avoids a load-order coupling on the cache module for a
 * non-cache responsibility).
 *
 * @template T
 * @param {IDBRequest<T>} request
 * @returns {Promise<T>}
 */
const promisifyRequest = (request) =>
  new Promise((resolve, reject) => {
    request.addEventListener("success", () => resolve(request.result));
    request.addEventListener("error", () => reject(request.error));
  });

/**
 * Promise-wrap an `IDBTransaction`. Resolves on `complete`, rejects on
 * `error`/`abort`. Same shape as `cache-db.js#promisifyTransaction`; see
 * `promisifyRequest` rationale for why it's duplicated.
 *
 * @param {IDBTransaction} tx
 * @returns {Promise<void>}
 */
const promisifyTransaction = (tx) =>
  new Promise((resolve, reject) => {
    tx.addEventListener("complete", () => resolve());
    tx.addEventListener("error", () => reject(tx.error));
    tx.addEventListener("abort", () => reject(tx.error));
  });

/**
 * Run schema setup on a fresh or upgraded prefs database. Creates the
 * `prefs` object store with keyPath `key` if it doesn't already exist.
 * Idempotent.
 *
 * Runs inside `onupgradeneeded`, the only callback where stores may be
 * created.
 *
 * @param {IDBDatabase} db
 * @returns {void}
 */
const installSchema = (db) => {
  if (!db.objectStoreNames.contains(PREFS_STORE)) {
    db.createObjectStore(PREFS_STORE, { keyPath: "key" });
  }
};

/**
 * Open (or create) the per-tenant prefs database. The first call ever
 * for a tenant fires `onupgradeneeded` and installs the schema;
 * subsequent calls just resolve to the open handle. Each public
 * exported function opens its own handle and lets it close when the
 * function returns — the prefs surface is low-frequency (read once per
 * cache build, write once per `rpm:N` invocation), so handle pooling
 * would be premature.
 *
 * @param {string} tenantHost
 * @returns {Promise<IDBDatabase>}
 */
const openPrefsDb = (tenantHost) =>
  new Promise((resolve, reject) => {
    let settled = false;
    const request = indexedDB.open(dbNameFor(tenantHost), DB_VERSION);
    request.addEventListener("upgradeneeded", () => {
      installSchema(request.result);
    });
    // `blocked` fires *while waiting* for other connections to close;
    // it is not a terminal failure — `success` may still fire later
    // when the conflicting connection closes. If that happens after
    // we've already rejected the Promise, close the late-arriving
    // handle so it doesn't leak as a zombie connection.
    request.addEventListener("success", () => {
      if (settled) {
        request.result.close();
        return;
      }
      settled = true;
      resolve(request.result);
    });
    request.addEventListener("error", () => {
      if (settled) return;
      settled = true;
      reject(request.error);
    });
    request.addEventListener("blocked", () => {
      if (settled) return;
      settled = true;
      reject(new Error("zas: prefs db open blocked by another connection"));
    });
  });

/**
 * Row shape stored in the `prefs` object store. `value` is `unknown` at
 * this layer — each key's reader is responsible for validating the
 * shape before trusting it (see `tierFor`'s `isSupportedTier` guard).
 *
 * @typedef {Object} PrefRow
 * @property {string} key
 * @property {unknown} value
 */

/**
 * Read a single pref row. Returns `undefined` when no row exists for
 * `key` — caller decides whether to fall back to a default or treat the
 * absence as an error. We do NOT throw on absence; an empty prefs DB is
 * the expected state for a fresh tenant.
 *
 * @param {IDBDatabase} db
 * @param {string} key
 * @returns {Promise<PrefRow | undefined>}
 */
const readPref = async (db, key) => {
  const tx = db.transaction([PREFS_STORE], "readonly");
  const req = /** @type {IDBRequest<PrefRow | undefined>} */ (
    tx.objectStore(PREFS_STORE).get(key)
  );
  return promisifyRequest(req);
};

/**
 * Write a single pref row. Overwrites any existing row with the same
 * key. Awaits the transaction's `complete` event so the caller knows
 * the value is on disk before returning.
 *
 * @param {IDBDatabase} db
 * @param {string} key
 * @param {unknown} value
 * @returns {Promise<void>}
 */
const writePref = async (db, key, value) => {
  const tx = db.transaction([PREFS_STORE], "readwrite");
  /** @type {PrefRow} */
  const row = { key, value };
  tx.objectStore(PREFS_STORE).put(row);
  await promisifyTransaction(tx);
};

/**
 * Type guard for the supported rpm tier set. The four-tier model is
 * intentionally a closed set (08-CONTEXT.md D-01) — values outside it
 * are either legacy (the 10rpm sandbox tier) or fictitious, and we
 * prefer to reject early rather than silently coerce.
 *
 * @param {unknown} value
 * @returns {value is 200 | 400 | 700 | 2500}
 */
export const isSupportedTier = (value) => {
  if (typeof value !== "number") return false;
  return (
    value === 200 || value === 400 || value === 700 || value === 2500
  );
};

/**
 * Read the stored rpm tier for `tenantHost`, falling back silently to
 * `DEFAULT_TIER` (200) on any of: missing row, malformed row, DB-open
 * failure. Matches 08-CONTEXT.md D-03 — the first cache build on a
 * fresh tenant must pace at 200rpm without any prompt or toast.
 *
 * The silent fallback is deliberate: a thrown error here would surface
 * as "cache build failed" to the user, which is a strictly worse UX
 * than just pacing conservatively. The price is that a corrupted prefs
 * DB is invisible at the data layer — but a corrupted prefs DB on a
 * working browser is itself a rare-enough event that we accept the
 * trade.
 *
 * @param {string} tenantHost
 * @returns {Promise<200 | 400 | 700 | 2500>}
 */
export const tierFor = async (tenantHost) => {
  /** @type {IDBDatabase | null} */
  let db = null;
  try {
    db = await openPrefsDb(tenantHost);
    const row = await readPref(db, RPM_KEY);
    if (row === undefined) return DEFAULT_TIER;
    if (isSupportedTier(row.value)) return row.value;
    return DEFAULT_TIER;
  } catch {
    return DEFAULT_TIER;
  } finally {
    if (db !== null) db.close();
  }
};

/**
 * Persist `tier` as the rpm tier for `tenantHost`. Validates BEFORE
 * opening the DB so an invalid value never causes a wasted open
 * round-trip. The thrown error's message lists the supported set
 * verbatim — `object-search.js`'s `rpm:N` handler surfaces this string
 * directly to the user via an inline error row, so the message IS the
 * UX (08-CONTEXT.md D-05).
 *
 * @param {string} tenantHost
 * @param {number} tier
 * @returns {Promise<void>}
 */
export const setTier = async (tenantHost, tier) => {
  if (!isSupportedTier(tier)) {
    throw new Error(
      "zas: unsupported rpm tier; valid values: 200, 400, 700, 2500",
    );
  }
  const db = await openPrefsDb(tenantHost);
  try {
    await writePref(db, RPM_KEY, tier);
  } finally {
    db.close();
  }
};
