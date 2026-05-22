// @ts-check
"use strict";

/**
 * Per-tenant non-cache preferences (stale TTL slot — sibling of
 * `tier-pref.js`'s rpm slot).
 *
 * One small IndexedDB database per tenant, named `"zas-prefs:" + tenantHost`.
 * The DB has a single object store called `prefs` (keyPath `key`); rows are
 * `{ key: string, value: unknown }`. Two row keys are now used: `"rpm"`
 * (tier-pref.js) and `"stale"` (this module). Both modules open the same
 * per-tenant `zas-prefs:<host>` DB on version 1; the `prefs` store is
 * created idempotently by whichever module opens first — keep `DB_VERSION`
 * lockstep with `tier-pref.js#DB_VERSION` so neither module ever triggers
 * an upgrade the other doesn't expect.
 *
 * Invariant: validation happens at the WRITE boundary (`setStaleDays` rejects
 * out-of-range values before opening the DB). Readers (`getStaleDays`)
 * re-validate defensively via `isValidStaleDays` and fall back silently to
 * `DEFAULT_STALE_DAYS` for any malformed row, missing row, or DB-open failure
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
 * Minimum allowed stale TTL in days. The validator rejects zero and
 * negatives — a zero-day TTL would permanently mark every cache stale.
 *
 * @type {1}
 */
export const MIN_STALE_DAYS = 1;

/**
 * Maximum allowed stale TTL in days. Defensive ceiling per 10-CONTEXT.md
 * D-09: anything beyond a month would defeat the point of a stale signal —
 * caches that old are almost certainly stale, and the badge would provide
 * no actionable signal.
 *
 * @type {30}
 */
export const MAX_STALE_DAYS = 30;

/**
 * Default stale TTL used when no row is stored for the current tenant,
 * or when the stored row is malformed. 3 days is a practical balance
 * between rebuild churn and prompt-to-refresh signal per 10-CONTEXT.md D-09.
 *
 * @type {3}
 */
export const DEFAULT_STALE_DAYS = 3;

/**
 * Database version. Must remain lockstep with `tier-pref.js#DB_VERSION = 1`.
 * Both modules open the same `zas-prefs:<host>` DB; if they disagree on
 * version, whichever opens second would trigger an `onupgradeneeded` the
 * other module doesn't expect and risks corrupting the store.
 */
const DB_VERSION = 1;

/**
 * Single object store name. Keyed by the `key` field of each row.
 */
const PREFS_STORE = "prefs";

/**
 * Row key for the stale TTL. Single literal lives here so the read and
 * write paths can't drift.
 */
const STALE_KEY = "stale";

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
 * cache build, write once per `stale:N` invocation), so handle pooling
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
 * shape before trusting it (see `getStaleDays`'s `isValidStaleDays` guard).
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
 * Type guard for a valid stale TTL (days). Accepts only finite integers
 * in [MIN_STALE_DAYS, MAX_STALE_DAYS] (1..30 per 10-CONTEXT.md D-09).
 *
 * Defensive ceiling rationale: anything beyond a month would defeat the
 * point of a stale signal — a cache that old is almost certainly stale
 * regardless of whether any data changed, and the prompt-to-rebuild badge
 * would provide no actionable signal. The lower bound of 1 prevents a
 * zero-day TTL that would permanently mark every cache stale regardless
 * of how recently it was built.
 *
 * Each check is on its own line — no collapsed boolean expression —
 * per the project's "no lazy fallthroughs" rule (explicit narrowing).
 *
 * @param {unknown} value
 * @returns {value is number}
 */
export const isValidStaleDays = (value) => {
  if (typeof value !== "number") return false;
  if (!Number.isFinite(value)) return false;
  if (!Number.isInteger(value)) return false;
  if (value < MIN_STALE_DAYS) return false;
  if (value > MAX_STALE_DAYS) return false;
  return true;
};

/**
 * Read the stored stale TTL for `tenantHost`, falling back silently to
 * `DEFAULT_STALE_DAYS` (3) on any of: missing row, malformed row,
 * DB-open failure. Matches 08-CONTEXT.md D-03 — the first cache build on
 * a fresh tenant must apply the 3-day default without any prompt or toast.
 *
 * The silent fallback is deliberate: a thrown error here would surface as
 * "cache build failed" to the user, which is a strictly worse UX than
 * just using the default TTL. The price is that a corrupted prefs DB is
 * invisible at the data layer — but a corrupted prefs DB on a working
 * browser is itself a rare-enough event that we accept the trade.
 *
 * @param {string} tenantHost
 * @returns {Promise<number>}
 */
export const getStaleDays = async (tenantHost) => {
  /** @type {IDBDatabase | null} */
  let db = null;
  try {
    db = await openPrefsDb(tenantHost);
    const row = await readPref(db, STALE_KEY);
    if (row === undefined) return DEFAULT_STALE_DAYS;
    if (isValidStaleDays(row.value)) return row.value;
    return DEFAULT_STALE_DAYS;
  } catch {
    return DEFAULT_STALE_DAYS;
  } finally {
    if (db !== null) db.close();
  }
};

/**
 * Persist `n` as the stale TTL (days) for `tenantHost`. Validates BEFORE
 * opening the DB so an invalid value never causes a wasted open round-trip.
 *
 * The thrown error's message is the UX — it bubbles to the spotlight's
 * save-failure handler, which renders `error.message` verbatim as a
 * catch-block error row (10-CONTEXT.md D-09; UI-SPEC Component 2 save-failure
 * copy contract). The message is intentionally terse and bound-specific so
 * the user knows the exact valid range at a glance.
 *
 * @param {string} tenantHost
 * @param {number} n
 * @returns {Promise<void>}
 */
export const setStaleDays = async (tenantHost, n) => {
  if (!isValidStaleDays(n)) {
    throw new Error("zas: stale TTL must be an integer 1..30");
  }
  const db = await openPrefsDb(tenantHost);
  try {
    await writePref(db, STALE_KEY, n);
  } finally {
    db.close();
  }
};
