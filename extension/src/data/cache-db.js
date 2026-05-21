// @ts-check
"use strict";

/**
 * IndexedDB wrapper for the per-tenant object cache.
 *
 * Each Zendesk tenant gets its own database (`zas-cache:<hostname>`).
 * Object IDs are tenant-scoped — a trigger with id 42 on `acme.zendesk.com`
 * has nothing to do with id 42 on `acme-sandbox.zendesk.com` — so cache
 * isolation is enforced at the database name level, not at the row level.
 *
 * Two object stores per database:
 *
 *   - `_meta`  — keyPath `type`. One row per object type with the shape
 *                `{ type, builtAt: ISO8601, count: number }`. The count
 *                lets the precheck in `background.js` decide whether to
 *                skip a rebuild without scanning the records store.
 *   - `<type>` — one store per object type (e.g. `triggers`,
 *                `automations`). keyPath `id`. Rows are minimal:
 *                `{ id: number, name: string }`. Two keys, no more —
 *                everything search and deep-link need, nothing that
 *                drifts as Zendesk grows record metadata.
 *
 * Upgrade strategy is lazy: when phase 7 introduces a new object type
 * (e.g. `automations`), it bumps the DB version constant in this file
 * and adds the store inside `onupgradeneeded`. Existing stores are
 * untouched, so upgrade is non-destructive for already-built caches.
 *
 * The whole module is a thin Promise wrapper around the native callback-
 * based IDB API. No third-party libraries.
 */

/**
 * Bumped when a new object store is added or any existing store's
 * structure changes. Phase 5 shipped v1 (`triggers` only). Phase 7
 * brought v2, adding the 12 additional types listed in
 * `RECORD_STORES`.
 */
const DB_VERSION = 2;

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
 * Per-record row shape. Two keys, by design.
 *
 * @typedef {Object} ObjectRecord
 * @property {number} id
 * @property {string} name
 */

/**
 * Per-type metadata row shape. Stored in the `_meta` object store keyed
 * by `type`.
 *
 * @typedef {Object} CacheMeta
 * @property {string} type      — matches the records store name
 * @property {string} builtAt   — ISO8601 timestamp of the last successful build
 * @property {number} count     — number of records in the matching store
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
  if (meta === undefined) return { builtAt: null, count: 0 };
  return { builtAt: meta.builtAt, count: meta.count };
};

/**
 * Atomically replace a records store with `items` and update its
 * metadata.
 *
 * "Atomic" = one read-write transaction:
 *   1. clear the records store,
 *   2. put each new item,
 *   3. write `_meta` with current ISO8601 + count.
 *
 * If the transaction aborts mid-write (browser kill, quota exhaustion,
 * SW termination, or the user calling `tx.abort()`) the records store
 * reverts to whatever was there before this call. The previous cache
 * stays valid; partial writes never become visible to readers.
 *
 * @param {IDBDatabase} db
 * @param {string} type
 * @param {ObjectRecord[]} items
 * @returns {Promise<void>}
 */
export const writeCache = async (db, type, items) => {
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
  /** @type {CacheMeta} */
  const updated = {
    ...existing,
    builtAt: new Date().toISOString(),
  };
  store.put(updated);
  await promisifyTransaction(tx);
};
