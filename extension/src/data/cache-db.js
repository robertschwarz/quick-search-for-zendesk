// @ts-check
"use strict";

import { SIGNATURE_ALGO } from "./signature.js";

/**
 * IndexedDB wrapper for the per-tenant object cache.
 *
 * Each Zendesk tenant gets its own database (`zas-cache:<hostname>`).
 * Object IDs are tenant-scoped — a trigger with id 42 on
 * `your-tenant.zendesk.com` has nothing to do with id 42 on
 * `your-tenant-sandbox.zendesk.com` — so cache isolation is enforced at the
 * database name level, not at the row level.
 *
 * Two object stores per database:
 *
 *   - `_meta`  — keyPath `type`. One row per object type with the shape
 *                `{ type, builtAt: ISO8601, count, signature, signatureAlgo }`.
 *                `signature` is the FNV-1a 32-bit hex of the cache contents at
 *                build time; compared at rebuild-decision time in
 *                `background.js#runBuild` to decide between `touchBuiltAt` and
 *                full `writeCache` (D-13).
 *   - `<type>` — one store per object type (e.g. `triggers`,
 *                `automations`). keyPath `id`. Rows are minimal:
 *                `{ id: number, name: string }`. Two keys, no more —
 *                everything search and deep-link need, nothing that
 *                drifts as Zendesk grows record metadata.
 *
 * Upgrade strategy is mostly lazy: when a new object type is added, we
 * bump the DB version constant in this file and create the new store
 * inside `onupgradeneeded`. Pre-Phase-9 versions left existing stores
 * untouched so upgrade was non-destructive.
 *
 * Phase 9 (v1.1) introduced the first destructive upgrade: v2 → v3
 * extends the row shape of the 8 participating stores to
 * `{id, name, active}` and clears those stores (plus their `_meta`
 * rows) so the next prefix-search triggers a clean rebuild via the
 * existing `zas-row--action` build-action row. No new migration UI is
 * shown (D-06); the 4 non-participating stores are left intact (D-05).
 *
 * Phase 10 (v1.1) brings v4, adding a deterministic content signature to
 * every meta row; the v3→v4 upgrade destructively clears ALL 12 record
 * stores plus their `_meta` rows so the next prefix-search triggers a
 * clean rebuild via the existing `zas-row--action` build-action row
 * (no new migration UI per D-12). The signature is computed by
 * `signature.js#fnv1a32Hex` and written by `writeCache`.
 *
 * The whole module is a thin Promise wrapper around the native callback-
 * based IDB API. No third-party libraries.
 */

/**
 * Bumped when a new object store is added or any existing store's
 * structure changes. Phase 5 shipped v1 (`triggers` only). Phase 7
 * brought v2, adding the 12 additional types listed in
 * `RECORD_STORES`. Phase 9 (v1.1) brought v3, extending participating
 * object stores' rows to `{id, name, active}`; the v2→v3 upgrade
 * destructively clears the 8 participating stores so the next prefix-
 * search triggers a clean rebuild via the existing build-action row
 * (no new migration UI per D-06). Phase 10 (v1.1) brings v4,
 * destructively clearing ALL 12 record stores + their `_meta` rows so
 * the next prefix-search builds with a signature carried on the meta
 * row. Accepted tradeoff: every existing cache is wiped on upgrade;
 * rebuild traffic is paced by Phase 8's tier-aware rate limiter (D-11).
 */
const DB_VERSION = 4;

/**
 * Object stores created on first open / version upgrade.
 *
 * `_meta` is implicit and always created. The other entries are the
 * object types the wrapper currently knows about. Adding a type here is
 * the *only* code change needed at the DB layer to support a new object
 * — paired with a `DB_VERSION` bump.
 *
 * Each store name must match the `type` field in the corresponding
 * `ROUTES` entry over in `object-routes.js`. The two files are kept
 * in lockstep manually; there is no shared constant because importing
 * `ROUTES` here would create a cycle (object-routes.js imports nothing
 * from cache-db.js, and vice versa, by design).
 *
 * @type {ReadonlyArray<string>}
 */
const RECORD_STORES = [
  "triggers",
  "automations",
  "macros",
  "views",
  "groups",
  "sla_policies",
  "ticket_forms",
  "ticket_fields",
  "user_fields",
  "organization_fields",
  "custom_roles",
  "dynamic_content",
];

/**
 * Reserved store name for per-type metadata. Underscored to make it
 * unambiguous that it's not a Zendesk object type.
 */
const META_STORE = "_meta";

/**
 * Stores whose row shape extends to `{id, name, active}` in v3 (D-01).
 * The v2→v3 upgrade destructively clears these stores AND removes
 * their `_meta` rows so the next prefix-search renders the existing
 * `zas-row--action` build-action row and triggers a fresh build
 * carrying the new `active` field. Non-participating stores in
 * `RECORD_STORES` are untouched on upgrade.
 *
 * @type {ReadonlyArray<string>}
 */
const PARTICIPATING_STORES = Object.freeze([
  "triggers",
  "automations",
  "macros",
  "views",
  "ticket_forms",
  "ticket_fields",
  "user_fields",
  "organization_fields",
]);

/**
 * Per-record row shape. Participating routes (D-01) also carry an
 * `active: boolean` field; non-participating routes emit only
 * `{id, name}`. The optional `active?:` keeps both shapes
 * type-compatible — see `object-routes.js` for the per-route opt-in.
 *
 * @typedef {Object} ObjectRecord
 * @property {number} id
 * @property {string} name
 * @property {boolean} [active]
 */

/**
 * Per-type metadata row shape. Stored in the `_meta` object store keyed
 * by `type`.
 *
 * @typedef {Object} CacheMeta
 * @property {string} type           — matches the records store name
 * @property {string} builtAt        — ISO8601 timestamp of the last successful build
 * @property {number} count          — number of records in the matching store
 * @property {string} signature      — FNV-1a 32-bit hex of the cache contents at
 *                                     build time (8-char lowercase hex). Compared at
 *                                     rebuild-decision time in background.js#runBuild
 *                                     to decide between touchBuiltAt and full writeCache
 *                                     (D-13).
 * @property {"fnv1a32"} signatureAlgo — Discriminator for the hash function. A future
 *                                       comparator that sees a row with a different algo
 *                                       treats it as "signature unknown" and triggers a
 *                                       clean rebuild (D-14).
 */

/**
 * What `readCache` returns. `builtAt` and `count` are pulled from
 * `_meta`; `items` is the full contents of the records store. For an
 * untouched store (cold cache), `builtAt` is `null` and `count` is `0`.
 *
 * @typedef {Object} CacheReadResult
 * @property {ObjectRecord[]} items
 * @property {string | null} builtAt
 * @property {number} count
 */

/**
 * Compute the database name for a tenant. Hostname comes from the
 * sender tab's URL — the SW reads it from `sender.tab.url` at the
 * message boundary; this module never inspects globals.
 *
 * @param {string} tenantHost
 *   e.g. `"acme.zendesk.com"`. Caller is responsible for stripping
 *   port and path; we trust whatever's passed in.
 * @returns {string}
 */
const dbNameFor = (tenantHost) => "zas-cache:" + tenantHost;

/**
 * Wrap an `IDBRequest` in a Promise. The native API fires `success` or
 * `error` events on the request object — this lets callers `await` it
 * cleanly. The result is whatever IDB put on `request.result` (typed
 * by the caller via the `T` parameter).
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
 * Wrap an `IDBTransaction` in a Promise that resolves on `complete` and
 * rejects on `error`/`abort`. We use this to know when a write
 * transaction has actually committed to disk — `request.success` only
 * fires per-operation; the overall commit happens on the transaction.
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
 * Run schema setup for a fresh or upgraded database. Creates the
 * `_meta` store and every records store listed in `RECORD_STORES` that
 * doesn't already exist. Idempotent — calling on a db that already has
 * the stores is a no-op (we check `objectStoreNames` first).
 *
 * Critically, this runs inside `onupgradeneeded`, which is the *only*
 * IDB callback where you may create or delete object stores.
 *
 * @param {IDBDatabase} db
 * @returns {void}
 */
const installSchema = (db) => {
  if (!db.objectStoreNames.contains(META_STORE)) {
    db.createObjectStore(META_STORE, { keyPath: "type" });
  }
  RECORD_STORES.forEach((storeName) => {
    if (!db.objectStoreNames.contains(storeName)) {
      db.createObjectStore(storeName, { keyPath: "id" });
    }
  });
};

/**
 * Destructively clear the 8 participating stores AND remove their
 * `_meta` rows during the v2→v3 upgrade. Runs inside
 * `onupgradeneeded`, on the version-change transaction supplied by
 * IDB. After this, `readMeta` returns `{builtAt: null, count: 0}` for
 * each cleared store, which makes the existing `zas-row--action`
 * build-action row fire on next prefix-search (D-06).
 *
 * Non-participating stores (groups, sla_policies, custom_roles,
 * dynamic_content) are untouched — they keep their existing rows and
 * `_meta` entries (D-05). The Phase 8 tier-aware rate limiter paces
 * the subsequent rebuild (D-07).
 *
 * @param {IDBDatabase} db
 *   Used only to consult `objectStoreNames` so we don't try to clear a
 *   store that doesn't yet exist (defensive for partial-upgrade edge
 *   cases). The upgrade transaction is the source of write authority.
 * @param {IDBTransaction} tx
 *   The version-change transaction sourced from `request.transaction`
 *   in `onupgradeneeded`. Closes implicitly when the upgrade resolves.
 * @returns {void}
 */
const purgeParticipatingStoresV3 = (db, tx) => {
  PARTICIPATING_STORES.forEach((storeName) => {
    if (!db.objectStoreNames.contains(storeName)) return;
    tx.objectStore(storeName).clear();
    tx.objectStore(META_STORE).delete(storeName);
  });
};

/**
 * Destructively clear ALL 12 record stores AND remove every `_meta` row
 * during the v1→v4 / v2→v4 / v3→v4 upgrade. Runs inside
 * `onupgradeneeded`, on the version-change transaction supplied by IDB.
 *
 * After this, `readMeta` returns `{builtAt: null, count: 0}` for every
 * cleared store (signature and signatureAlgo absent), which makes the
 * existing `zas-row--action` build-action row fire on the next
 * prefix-search and trigger a fresh build carrying the new signature
 * field (D-12 — no new migration UI).
 *
 * Why destructive (D-11): signature lives on `_meta`, but the only way
 * to populate it is to refetch records and compute it from them. There
 * is no "compute signature from cached items" path because pre-v4 caches
 * were written without the sort-by-id determinism invariant. Clearing
 * forces a clean rebuild. The rebuild cost is mitigated by Phase 8's
 * tier-aware rate limiter. This upgrade covers what v2→v3 would have
 * done (the 8 participating stores) plus the 4 non-participating stores,
 * so v3→v4 supersedes the earlier helper entirely.
 *
 * @param {IDBDatabase} db
 *   Used only to consult `objectStoreNames` so we don't try to clear a
 *   store that doesn't yet exist (defensive for partial-upgrade edge
 *   cases). The upgrade transaction is the source of write authority.
 * @param {IDBTransaction} tx
 *   The version-change transaction sourced from `request.transaction`
 *   in `onupgradeneeded`. Closes implicitly when the upgrade resolves.
 * @returns {void}
 */
const purgeAllStoresV4 = (db, tx) => {
  RECORD_STORES.forEach((storeName) => {
    if (!db.objectStoreNames.contains(storeName)) return;
    tx.objectStore(storeName).clear();
    tx.objectStore(META_STORE).delete(storeName);
  });
};

/**
 * Open (or create) the per-tenant cache database. The first call ever
 * for a tenant fires `onupgradeneeded` and runs `installSchema`;
 * subsequent calls just resolve to the open handle.
 *
 * The same `IDBDatabase` is safe to keep across operations — the SW
 * holds it for the lifetime of the build, and if the SW is suspended
 * the handle is gone anyway and the next open spins up a fresh one.
 *
 * @param {string} tenantHost
 * @returns {Promise<IDBDatabase>}
 */
export const openCacheDb = (tenantHost) =>
  new Promise((resolve, reject) => {
    let settled = false;
    const request = indexedDB.open(dbNameFor(tenantHost), DB_VERSION);
    request.addEventListener("upgradeneeded", (event) => {
      const ev = /** @type {IDBVersionChangeEvent} */ (event);
      const oldVersion = ev.oldVersion;
      installSchema(request.result);
      // v1→v4 / v2→v4 / v3→v4 destructive upgrade — clear ALL 12 stores
      // plus their `_meta` rows (D-11). Supersedes the v2→v3 helper because
      // the v4 purge covers the same 8 participating stores plus the 4
      // non-participating ones. Skip on brand-new installs (oldVersion === 0)
      // — nothing to clear, and the build-action row will fire naturally on
      // first search.
      if (oldVersion >= 1 && oldVersion < 4 && request.transaction !== null) {
        purgeAllStoresV4(request.result, request.transaction);
      }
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
      reject(new Error("zas: indexedDB open blocked by another connection"));
    });
  });

/**
 * Read the full contents of a records store plus its metadata. Returns
 * `{items: [], builtAt: null, count: 0}` for stores that have never been
 * written.
 *
 * Both reads happen in a single read-only transaction so they see a
 * consistent snapshot — important if a build is in flight on another
 * page (rare but possible) and we don't want to read items from the
 * old build with the new build's meta.
 *
 * @param {IDBDatabase} db
 * @param {string} type
 *   The records store name (e.g. `"triggers"`). Caller passes a value
 *   from `ROUTES[prefix].type`.
 * @returns {Promise<CacheReadResult>}
 */
export const readCache = async (db, type) => {
  const tx = db.transaction([type, META_STORE], "readonly");
  const itemsReq = /** @type {IDBRequest<ObjectRecord[]>} */ (
    tx.objectStore(type).getAll()
  );
  const metaReq = /** @type {IDBRequest<CacheMeta | undefined>} */ (
    tx.objectStore(META_STORE).get(type)
  );
  const [items, meta] = await Promise.all([
    promisifyRequest(itemsReq),
    promisifyRequest(metaReq),
  ]);
  if (meta === undefined) {
    // Cold cache — no meta row yet. signature / signatureAlgo are intentionally
    // absent so background.js#runBuild treats this as "no cached signature" and
    // always runs a full writeCache on first build.
    return { items, builtAt: null, count: items.length };
  }
  return { items, builtAt: meta.builtAt, count: meta.count };
};

/**
 * Read just the metadata row for a type — cheap precheck path. Returns
 * `{builtAt: null, count: 0}` when no row exists.
 *
 * @param {IDBDatabase} db
 * @param {string} type
 * @returns {Promise<{ builtAt: string | null, count: number }>}
 */
export const readMeta = async (db, type) => {
  const tx = db.transaction([META_STORE], "readonly");
  const req = /** @type {IDBRequest<CacheMeta | undefined>} */ (
    tx.objectStore(META_STORE).get(type)
  );
  const meta = await promisifyRequest(req);
  if (meta === undefined) {
    // Cold cache — signature / signatureAlgo absent; background.js#runBuild
    // treats this as "no cached signature" and always runs a full writeCache.
    return { builtAt: null, count: 0 };
  }
  return { builtAt: meta.builtAt, count: meta.count };
};

/**
 * Atomically replace a records store with `items` and update its
 * metadata.
 *
 * "Atomic" = one read-write transaction:
 *   1. clear the records store,
 *   2. put each new item,
 *   3. write `_meta` with current ISO8601 + count + signature.
 *
 * If the transaction aborts mid-write (browser kill, quota exhaustion,
 * SW termination, or the user calling `tx.abort()`) the records store
 * reverts to whatever was there before this call. The previous cache
 * stays valid; partial writes never become visible to readers.
 *
 * @param {IDBDatabase} db
 * @param {string} type
 * @param {ObjectRecord[]} items
 * @param {string} signature
 *   FNV-1a 32-bit hex of `items`, precomputed by the caller
 *   (background.js#runBuild via `fnv1a32Hex`). Persisted onto the meta
 *   row so subsequent rebuilds can compare without re-fetching the
 *   previous cache contents (D-14).
 * @returns {Promise<void>}
 */
export const writeCache = async (db, type, items, signature) => {
  const tx = db.transaction([type, META_STORE], "readwrite");
  const recordStore = tx.objectStore(type);
  const metaStore = tx.objectStore(META_STORE);
  recordStore.clear();
  items.forEach((item) => recordStore.put(item));
  /** @type {CacheMeta} */
  const meta = {
    type,
    builtAt: new Date().toISOString(),
    count: items.length,
    signature,
    signatureAlgo: SIGNATURE_ALGO,
  };
  metaStore.put(meta);
  await promisifyTransaction(tx);
};

/**
 * Bump only the `builtAt` timestamp on an existing meta row. Used by
 * the count-precheck path in `background.js`: when the live count
 * matches the cached count, we want the staleness indicator to reset
 * (so the user sees "Last built: just now") without re-fetching every
 * record.
 *
 * No-op if no meta row exists — touching a non-existent row is a sign
 * the caller is confused, but we'd rather degrade silently than
 * surface the edge case in the precheck happy path.
 *
 * @param {IDBDatabase} db
 * @param {string} type
 * @returns {Promise<void>}
 */
export const touchBuiltAt = async (db, type) => {
  const tx = db.transaction([META_STORE], "readwrite");
  const store = tx.objectStore(META_STORE);
  const existingReq = /** @type {IDBRequest<CacheMeta | undefined>} */ (
    store.get(type)
  );
  const existing = await promisifyRequest(existingReq);
  if (existing === undefined) {
    return; // nothing to refresh; let the caller's next writeCache create it
  }
  // `signature` + `signatureAlgo` flow through via spread — touch never
  // modifies content-derived fields.
  /** @type {CacheMeta} */
  const updated = {
    ...existing,
    builtAt: new Date().toISOString(),
  };
  store.put(updated);
  await promisifyTransaction(tx);
};
