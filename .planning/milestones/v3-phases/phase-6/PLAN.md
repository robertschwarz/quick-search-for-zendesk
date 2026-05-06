# Phase 6 — Triggers Object Search (end-to-end MVP)

**Goal:** From a cold cache, the user types `trigger:` (or `trigger:foo`) in the spotlight, sees a "Build trigger cache" empty state with `Last built: never`, clicks build, watches an in-place progress row populate as the SW walks Zendesk's `/api/v2/triggers` pagination (rate-limited to 30% of the tenant's budget), and on completion the listbox shows the matching triggers. Selecting a trigger navigates to its admin page.

**Cache shape:** each row stores only `{ id, name }`. No `active` flag, no other fields — keeps the cache minimal and avoids drift surface as Zendesk grows trigger metadata. Search matches on `name` (substring, case-insensitive) and `id` (exact, if user types digits).

**Rebuild precheck:** on every Rebuild click (and on every prefix open against an existing cache that's > N hours old — see T8 for the threshold), the SW first hits the route's `countUrl` (one API call, ~50 bytes response). If the returned count equals the cache's stored count, skip the rebuild — meta `builtAt` is bumped to "now" so the staleness indicator resets, but the cached records aren't touched. If counts differ (or the route has no `countUrl`), do a full rebuild.

**No other object types in this phase.** Automations, macros, fields, etc. land in Phase 7 — once the trigger flow has proved out the cache-build UX, prefix parser, and SW↔iframe protocol.

---

## Task Breakdown

### T1. `src/data/object-routes.js` — single-source-of-truth for object types

```js
/**
 * @typedef {Object} ObjectRoute
 * @property {string} prefix          — what the user types (`trigger`, `auto`, ...)
 * @property {string} type            — IDB store name (`triggers`, `automations`, ...)
 * @property {string} label           — UI label ("Trigger", "Automation", ...)
 * @property {string} listKey         — JSON key holding the records on each page (e.g. `"triggers"`)
 * @property {(cursor: string|null) => string} fetchUrl  — pagination URL builder
 * @property {string | null} countUrl — cheap precheck endpoint, or null if route has none
 * @property {(id: number) => string} deepLink           — `id` → admin path
 * @property {(raw: any) => ObjectRecord | null} normalize — Zendesk JSON → IDB row ({id, name})
 */
```

Phase 6 entry — triggers only:

```js
export const ROUTES = {
  trigger: {
    prefix: "trigger",
    type: "triggers",
    label: "Trigger",
    listKey: "triggers",
    fetchUrl: (cursor) =>
      cursor === null
        ? "/api/v2/triggers.json?page[size]=100"
        : `/api/v2/triggers.json?page[size]=100&page[after]=${cursor}`,
    countUrl: "/api/v2/triggers.json?per_page=1",
    deepLink: (id) => `/admin/objects-rules/rules/triggers/${id}`,
    normalize: (raw) =>
      raw && typeof raw.id === "number" && typeof raw.title === "string"
        ? { id: raw.id, name: raw.title }
        : null,
  },
};
```

Phase 7 adds entries to this same map. The map is the *only* place URL templates and prefixes live.

### T2. `src/data/object-fetch.js` — paginated fetch loop, SW-side

Public API:

```js
/**
 * Walk every page of `route.fetchUrl` against `tenantHost`, feeding each page's
 * normalized records to `onProgress`. Throttles via `rate-limit.js`. Resolves
 * to the full `ObjectRecord[]` once pagination ends.
 *
 * @param {string} tenantHost
 * @param {ObjectRoute} route
 * @param {(soFar: number, total: number | null) => void} onProgress
 *   Called after each page lands. `total` is null until Zendesk returns the
 *   `count` field (most cursor endpoints include it on the first page).
 * @returns {Promise<ObjectRecord[]>}
 */
export const fetchAllPages = async (tenantHost, route, onProgress) => { ... };
```

Implementation notes:
- `credentials: "include"` so the user's Zendesk session cookie travels.
- Cursor pagination via `meta.after_cursor` and `meta.has_more` from Zendesk's response. Stop when `has_more === false`.
- After each response, store its `Headers` for `throttleBeforeNext` on the next iteration.
- Probe `budget` once at start via `probeBudget(tenantHost)`.
- If a 429 lands anyway: read `Retry-After`, sleep that long, retry the same cursor once. Second 429 propagates the error.

### T3. SW build orchestration — `background.js`

New top-level message types in the SW:

| In | Out (response) |
|---|---|
| `{ type: "zas-cache-status", routePrefix }` | `{ builtAt: string|null, count: number }` |
| `{ type: "zas-cache-build", routePrefix }` | streams `{ type: "zas-cache-progress", routePrefix, soFar, total }` then `{ type: "zas-cache-done", routePrefix, builtAt, count, skipped: boolean }` or `{ type: "zas-cache-error", routePrefix, message }` |

The SW listens via `chrome.runtime.onMessage` from the iframe's `chrome.runtime.sendMessage` (allowed: extension-origin sender, no host_permissions needed). Progress events are sent back via `chrome.tabs.sendMessage` to the originating tab (the SW knows the `sender.tab.id` from the inbound message).

Build flow (per `routePrefix`):

1. Resolve `route` from `ROUTES[routePrefix]`. Unknown prefix → `zas-cache-error`.
2. Resolve tenantHost from sender tab URL.
3. Open IDB via `openCacheDb(tenantHost)`.
4. **Count precheck (skip-if-unchanged):**
   - If `route.countUrl !== null` AND cache exists (`readMeta(...).count > 0`):
     - Fetch `route.countUrl`. For triggers (and any endpoint that uses offset-pagination shape), the response body includes a top-level `count: number` field alongside a single record. Parse that. Triggers does *not* have a dedicated `/count.json` subroute — verified by curl probe 2026-05-05.
     - If `live === cached`: bump `builtAt` to `now()` in `_meta` (single tiny write, no records touched), send `zas-cache-done` with `skipped: true`. Stop.
     - Else: fall through to full rebuild.
   - If `route.countUrl === null` OR cache is empty (cold start): fall through to full rebuild.
5. Run `fetchAllPages(tenantHost, route, (soFar, total) => sendProgress(...))`. Cancellation via shared `AbortController`; on abort, no `writeCache` is called and prior cache stays intact.
6. `writeCache(db, route.type, items)` — atomic transaction: `clear()` → `put()` per item → `_meta.put({builtAt, count})`. Failure mid-transaction reverts; old cache wins.
7. Send `zas-cache-done` with `skipped: false`.

Cancellation: a per-request `AbortController` is stored against the route prefix. A `{ type: "zas-cache-cancel", routePrefix }` message from the iframe (sent when the user closes the dialog mid-build) calls `controller.abort()`. The fetch loop checks `signal.aborted` between pages and bails before the next `fetch`. No `writeCache` call. The user's next build starts fresh.

### T4. Spotlight prefix parser — `src/data/object-search.js`

```js
/**
 * Parse the user's input. Returns either a static-index search request
 * (no prefix) or a cache-search request keyed by route prefix.
 *
 * @param {string} input
 * @returns {{ kind: "static", query: string } | { kind: "object", prefix: string, query: string }}
 */
export const parseQuery = (input) => { ... };
```

Rules:
- `/^([a-z]+):(.*)$/` — left side is the prefix, right side (possibly empty) is the query. If left side matches a known prefix in `ROUTES`, return `{kind: "object"}`. Else fall through to `{kind: "static", query: input}`.
- Bare `trigger:` (empty query) is valid: shows the full cached list.
- No prefix: never queries object caches; only the static admin index.

This lives in `src/data/` because it's pure (no DOM, no IDB) and is exercised by the spotlight controller.

### T5. Spotlight integration — `src/ui/spotlight.js` + `src/spotlight-app.js`

The spotlight controller learns about object-search mode but doesn't gain knowledge of HTTP, IDB, or rate limits — those live in `spotlight-app.js`, which already owns the bridge to the SW.

`spotlight.js` changes:
- `refilter(q)` parses `q` via `parseQuery`. If `static`, behaves exactly as today. If `object`:
  - Read the cache for that route via a callback the controller is given at construction (`getCache(prefix, opts) => Promise<{items, builtAt, count} | null>`).
  - If `count === 0` and `builtAt === null`: render the *empty-state-with-build-action* row (T6).
  - If cache exists: filter `items` against `query` via the same tokenize logic from `filter.js`, hide `active === false` unless the "include inactives" checkbox is on (T7).
- Selecting a row in object-search mode: `commitNavigation` posts `zas-navigate` with the deep-link path (`route.deepLink(item.id)`) — same pipeline as static rows.

`spotlight-app.js` changes:
- New listener for `chrome.runtime.onMessage`: handle `zas-cache-progress` and `zas-cache-done` events from the SW; route to the spotlight controller's progress and refresh entry points.
- Wire the `getCache` callback into `createSpotlight(...)`: it opens IDB once per tenant, reads via `cache-db.js`.

### T6. Build/progress UX — listbox empty state and progress row

Reuses the existing `.zas-empty` CSS but the row gets richer content. Two states:

**Empty cache, idle:**

```
[ Build trigger cache ]
Last built: never
```

The button row has `role="button"`, mousedown calls a `requestBuild(prefix)` action posted up to `spotlight-app.js`, which `chrome.runtime.sendMessage`s `zas-cache-build` to the SW.

**Empty cache, building:**

```
Building trigger cache… 240 / 487
[progress bar]
```

Updates in place on each `zas-cache-progress` event. No spinner, no animation — just the numbers and a thin bar.

**Built cache, no matches for query:**

```
No matching triggers
Last built: 2h ago · [ Rebuild ]
```

`Rebuild` is the same `zas-cache-build` request; UI flips to building state.

CSS: new `.zas-action`, `.zas-meta`, `.zas-progress` classes added to `spotlight.css`. All scoped under `dialog[data-test-id="zas-dialog"]`.

### T7. (removed) "Include inactives" toggle

Cut from MVP. Cache rows are `{id, name}` only — no `active` field, no toggle, no `chrome.storage.local` round-trip. Search returns every cached record matching the query. If a deactivated trigger is searched up and clicked, navigation still works (the deep-link URL doesn't care about active state); the trigger's admin page just shows it as deactivated.

### T8. Footer prefix hint

Add a 4th hint group, **only when `kind === "static"`** (so it's discoverable but hidden once user is already in object-search mode):

```
prefix: trigger
```

Subtle, italicized; phase 7 grows this to `trigger, auto, macro, …` as more prefixes land.

### T9. Navigation deep-link wiring

`src/ui/navigation.js` (currently posts `{ type: "zas-navigate", url, newTab }`) needs no change — the iframe sends a path, the page-side bridge prepends host+protocol. The path comes from `route.deepLink(id)` evaluated at click time inside the spotlight controller.

---

## Acceptance Criteria

1. From a Zendesk admin page (`*.zendesk.com/admin/...`), pressing Alt+K and typing `trigger:` shows `[ Build trigger cache ]` empty state with `Last built: never`.
2. Clicking build: progress row updates `Building… N/M` in real time as pages land. UI does not freeze; modal stays open; user can still close it via Esc (which cancels the in-flight build cleanly — no partial cache written).
3. On completion: listbox shows the user's triggers, filterable by typed query (substring on name; exact on id when input is digits). `Last built` shows `Just now`, then `Xm ago` / `Xh ago` on subsequent opens.
4. Enter on a row navigates same-tab to `/admin/objects-rules/rules/triggers/{id}`. Cmd/Ctrl+Enter opens new tab.
5. Rebuild precheck honored: clicking Rebuild on a populated cache hits `/api/v2/triggers/count.json`; if the live count equals the cached count, no records are re-fetched (`zas-cache-done` returns `skipped: true`); only the `builtAt` timestamp is bumped.
6. Bare input (no prefix) searches the static admin index unchanged from current behavior. Footer shows `prefix: trigger` hint in this mode; hint hides the moment a known prefix is typed.
7. Per-tenant isolation: switching tenants (e.g. opening `acme.zendesk.com` in one tab and `acme-sandbox.zendesk.com` in another) shows independent caches. Building one does not populate the other.
8. Rate limiting honored: building against a tenant with a 700 rpm limit does not exceed 210 rpm (`X-Rate-Limit-Remaining` never drops more than 30% in a single observed minute during the build). Verified manually via DevTools network panel timing.
9. Cache shape verified: every record in IDB has exactly two own keys, `id` and `name`. No `active`, no other Zendesk fields.
10. tsc strict exits `0`.
11. No new permissions in manifest. (`"storage"` was previously planned but is no longer needed — IndexedDB is a same-origin web API and the "include inactives" toggle that wanted `chrome.storage.local` is cut.)

---

## Open follow-ups parked for Phase 7

- All other object types (automations, macros, ticket fields, user fields, organization fields, SLA, schedules, brands, webhooks, apps).
- Per-object-type prefix list in the footer hint.
- "Built X minutes ago" for the cache: format helper covers seconds/minutes/hours/days.
- Optional: warning banner when a deep-link 404s (Zendesk renamed the route). Out of scope unless it bites.
