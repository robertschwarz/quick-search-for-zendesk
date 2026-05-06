# Phase 5 — Object Search Foundation (storage + rate limit)

**Goal:** Stand up the two infrastructure layers that the triggers MVP (Phase 6) will sit on top of: an IndexedDB cache keyed per tenant and per object type, and a Zendesk rate-limit budget tracker that throttles outgoing fetches to at most 30% of the tenant's allowance.

**No user-visible behavior change.** Phase 5 lands as dead code — exercised only via the SW console during smoke tests. Phase 6 wires it into the spotlight UI.

---

## Why these two layers, and why first

Both are reusable across every object type we'll ever cache (Phase 7 adds automations, macros, fields, etc.), so building them once with one type's worth of pressure is cheaper than retrofitting later. They are also the two places where bugs are silent — wrong cache keys leak data across tenants, broken rate-limiting trips Zendesk's account-wide throttle. Worth a phase of their own.

---

## Module Structure

New files inside `extension/src/data/`:

```
extension/src/data/
├── cache-db.js        # IndexedDB wrapper: open per tenant, get/put per object type
└── rate-limit.js      # probe + budget tracker; gates SW-side fetches
```

Existing files unchanged. **No manifest changes** in Phase 5 — IndexedDB is a same-origin web API and needs no extension permission. (Earlier draft of this plan added a `"storage"` permission for `chrome.storage.local` to persist an "include inactives" toggle; that toggle was cut in Phase 6 along with the `active` field, so the permission isn't needed.)

---

## Task Breakdown

### T1. (removed) Manifest permission change

Not needed — see note above.

### T2. `src/data/cache-db.js` — IndexedDB wrapper

Per-tenant DB name: `zas-cache:<hostname>` (e.g. `zas-cache:acme.zendesk.com`). Hostname is read from `sender.tab.url` at the SW boundary; the DB layer takes a `tenantHost` string as input and never inspects globals.

Object stores per object type: `triggers`, `automations`, `macros`, `ticket_fields`, `user_fields`, `organization_fields`, `sla_policies`, `schedules`, `brands`, `webhooks`, `apps` (created lazily in `onupgradeneeded` as we add types — Phase 5 only needs `triggers` registered).

Each store row shape: `{ id, name }`. Two keys only — `id` for deep-link, `name` for search. We deliberately don't mirror any other Zendesk JSON: smaller cache, less drift surface, and Phase 6 cut the only feature (active/inactive toggle) that would have wanted a third field.

Per-store metadata row in a separate `_meta` store: `{ type, builtAt: ISO8601, count }`.

Public API:

```js
/** @param {string} tenantHost @returns {Promise<IDBDatabase>} */
export const openCacheDb = (tenantHost) => { ... };

/** @param {IDBDatabase} db @param {string} type @returns {Promise<{items: ObjectRecord[], builtAt: string|null, count: number}>} */
export const readCache = (db, type) => { ... };

/** @param {IDBDatabase} db @param {string} type @param {ObjectRecord[]} items @returns {Promise<void>} */
export const writeCache = (db, type, items) => { ... };

/** @param {IDBDatabase} db @param {string} type @returns {Promise<{builtAt: string|null, count: number}>} */
export const readMeta = (db, type) => { ... };
```

`writeCache` performs the entire replacement in one transaction: `clear()` then `put()` for each item then `_meta.put({type, builtAt: new Date().toISOString(), count: items.length})`. If the transaction aborts (quota, browser kill), the previous cache stays valid — no partial state.

### T3. `src/data/rate-limit.js` — budget tracker

Two responsibilities, separable:

**(a) Discover the tenant's per-minute limit.** `probeBudget(tenantHost)`:
- Fetches `https://<tenantHost>/api/v2/users/me.json` with `credentials: "include"`.
- Reads response headers `X-Rate-Limit` (per-minute total) and `X-Rate-Limit-Remaining`. Per [Zendesk docs](https://developer.zendesk.com/api-reference/introduction/rate-limits/) these are present on every endpoint response.
- Returns `{ totalPerMinute: number, ourCapPerMinute: floor(total * 0.3) }`.
- Single call per build session — cached on a module-level `Map<tenantHost, budget>`.

**(b) Throttle in-flight fetches.** Caller-driven, not transparent:

```js
/** @typedef {{ totalPerMinute: number, ourCapPerMinute: number }} Budget */

/**
 * Wait long enough to keep us under our 30% cap and within Zendesk's
 * remaining-window. Reads the previous response's headers; on the first
 * call (no prior response) returns immediately.
 * @param {Headers | null} previousHeaders
 * @param {Budget} budget
 * @returns {Promise<void>}
 */
export const throttleBeforeNext = async (previousHeaders, budget) => { ... };
```

Logic: if `previousHeaders` is null, return. Else read `X-Rate-Limit-Remaining`. If `remaining / total < 0.7`, sleep `60 / ourCapPerMinute` seconds. Otherwise proceed with no delay. Sleep is a `setTimeout` Promise — the SW handles `setTimeout` natively in MV3.

Why caller-driven: lets the cache builder loop decide ordering, log progress, and surface throttling state to the UI in Phase 6 without us hiding the wait inside `fetch`.

### T4. SW console smoke tests

No automated tests in this project (per CLAUDE.md), but we verify by hand from Chrome DevTools → Service Worker console:

```js
// Open DB for a tenant
const db = await openCacheDb("your-tenant.zendesk.com");

// Probe the budget
const budget = await probeBudget("your-tenant.zendesk.com");
console.log(budget); // { totalPerMinute: 700, ourCapPerMinute: 210 }

// Round-trip a fake cache
await writeCache(db, "triggers", [{ id: 1, name: "Test" }]);
const loaded = await readCache(db, "triggers");
console.log(loaded.items[0]); // { id: 1, name: "Test" }
console.log(loaded.builtAt); // ISO8601

// Verify per-tenant isolation
const db2 = await openCacheDb("other.zendesk.com");
const empty = await readCache(db2, "triggers");
console.log(empty.items.length); // 0
```

These commands are pasted into `.planning/phase-5/SUMMARY.md` after the phase is built, with output captured.

---

## Acceptance Criteria

1. `extension/src/data/cache-db.js` exists, `// @ts-check` clean, full JSDoc per function.
2. `extension/src/data/rate-limit.js` exists, `// @ts-check` clean, full JSDoc per function.
3. Manifest unchanged — no new permissions.
4. Manual SW-console smoke test passes: `openCacheDb` → `writeCache` → `readCache` round-trips. `probeBudget` returns sane numbers (`totalPerMinute >= 100`, `ourCapPerMinute = floor(total * 0.3)`).
5. Per-tenant isolation verified: writing to `acme.zendesk.com` does not appear in `other.zendesk.com`'s read.
6. Rate-limit gate verified: `throttleBeforeNext` with a stub Headers object showing `X-Rate-Limit-Remaining: 100`, `X-Rate-Limit: 700` (= 14% remaining) sleeps; with `Remaining: 700` (100%) does not.
7. tsc strict still exits `0` over the full source tree.
8. No spotlight UI surface added. `content.js` and `spotlight-app.js` unchanged.

---

## Out of scope for Phase 5

- Any user-facing UI (build button, prefix parser, progress row). Lands in Phase 6.
- Fetch path that walks Zendesk pagination. Lands in Phase 6.
- Object-type deep-link templates. Lands in Phase 6 (triggers-only) and Phase 7 (rest).
- Any non-trigger object types in the IDB upgrade path. We add stores lazily per phase.
- ~~The "include inactives" toggle persistence~~ — cut from Phase 6.
