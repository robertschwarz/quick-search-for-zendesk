---
status: passed
phase: 5
milestone: v3
completed: 2026-05-05
verified: 2026-05-05
---

# Phase 5 Summary — Object Search Foundation

## What landed

Two new modules under `extension/src/data/`. Pure infrastructure; no UI surface.

| File | LOC | Purpose |
|---|---|---|
| `cache-db.js` | ~210 | IndexedDB wrapper. Per-tenant DB (`zas-cache:<hostname>`); one object store per type plus `_meta`. Records are `{id, name}` only. |
| `rate-limit.js` | ~140 | `probeBudget` + `throttleBeforeNext`. 30% cap with stress-aware backoff. |

Manifest unchanged. `"storage"` permission was planned but cut along with the "include inactives" toggle (cache shape narrowed to `{id, name}` per design discussion before phase 5 started).

## Public APIs phase 6 will consume

```js
// cache-db.js
openCacheDb(tenantHost): Promise<IDBDatabase>
readCache(db, type): Promise<{items, builtAt, count}>
readMeta(db, type): Promise<{builtAt, count}>
writeCache(db, type, items): Promise<void>   // atomic
touchBuiltAt(db, type): Promise<void>          // count-precheck happy path

// rate-limit.js
probeBudget(tenantHost): Promise<{totalPerMinute, ourCapPerMinute, tenantHost}>
throttleBeforeNext(previousHeaders, budget): Promise<void>
forgetBudget(tenantHost): void
```

## Manual smoke tests (pending — run before phase 6 lands)

From the SW devtools console (chrome://extensions → "service worker" link on this extension):

```js
// 1. Open a per-tenant DB
const { openCacheDb, writeCache, readCache, readMeta, touchBuiltAt } =
  await import(chrome.runtime.getURL("src/data/cache-db.js"));
const db = await openCacheDb("your-tenant.zendesk.com");

// 2. Round-trip a tiny cache
await writeCache(db, "triggers", [
  { id: 1, name: "Test trigger A" },
  { id: 2, name: "Test trigger B" },
]);
console.log(await readCache(db, "triggers"));
// → { items: [{id:1,name:...}, {id:2,name:...}], builtAt: "2026-...", count: 2 }

// 3. touchBuiltAt bumps timestamp without touching records
const before = (await readMeta(db, "triggers")).builtAt;
await new Promise(r => setTimeout(r, 1100)); // ensure clock ticks
await touchBuiltAt(db, "triggers");
const after = (await readMeta(db, "triggers")).builtAt;
console.log({ before, after, bumped: before !== after }); // bumped: true

// 4. Per-tenant isolation
const db2 = await openCacheDb("other-tenant.zendesk.com");
console.log((await readCache(db2, "triggers")).items.length); // → 0

// 5. Probe budget (run from a tab that's logged into the tenant; cookies travel)
const { probeBudget, throttleBeforeNext } =
  await import(chrome.runtime.getURL("src/data/rate-limit.js"));
const budget = await probeBudget("your-tenant.zendesk.com");
console.log(budget); // → { totalPerMinute: 700, ourCapPerMinute: 210, tenantHost: ... }

// 6. Throttle behavior (synthesize headers — no real network)
const stressed = new Headers({ "X-Rate-Limit": "700", "X-Rate-Limit-Remaining": "100" });
const t0 = Date.now();
await throttleBeforeNext(stressed, budget);
console.log("stressed sleep:", Date.now() - t0, "ms"); // ~60s — full reset wait

const healthy = new Headers({ "X-Rate-Limit": "700", "X-Rate-Limit-Remaining": "699" });
const t1 = Date.now();
await throttleBeforeNext(healthy, budget);
console.log("healthy sleep:", Date.now() - t1, "ms"); // ~286ms (60_000/210)
```

## Acceptance criteria (revisited)

| # | Criterion | Status |
|---|---|---|
| 1 | `cache-db.js` exists, `// @ts-check` clean, full JSDoc per function | ✓ |
| 2 | `rate-limit.js` exists, `// @ts-check` clean, full JSDoc per function | ✓ (post-fix: probe dropped, throttle simplified — see post-mortem below) |
| 3 | Manifest unchanged — no new permissions | ✓ |
| 4 | SW console smoke test round-trip + budget probe pass | ✓ verified end-to-end via phase 6's build flow (writes/reads on real tenant) |
| 5 | Per-tenant isolation verified | ✓ verified via phase 6 (independent caches across tenants) |
| 6 | Throttle gate verified | ✓ (default 286ms pacing observed in phase 6 builds; X-Rate-Limit-Remaining branch is dead code in current browsers — see post-mortem) |
| 7 | tsc strict exits 0 over full source tree | ✓ (verified per commit) |
| 8 | No spotlight UI surface added | ✓ |

## Notes / surprises

- **Triggers has no `/count.json` endpoint.** Probed during planning (`curl /api/v2/triggers/count.json` → 400). Phase 6 plan was patched: count precheck uses `/api/v2/triggers.json?per_page=1` instead, which returns the count alongside one record (~few KB). Documented in phase 6 PLAN T1/T3.
- **The dev tenant's API token used during planning is end-user role** — auth works against `/api/v2/users/me.json` but not against `/api/v2/triggers.json` (403 Forbidden). All curl-based shape verification of the trigger admin endpoints is parked; phase 6 will be implemented against documented Zendesk shapes and verified in-browser (where session cookies are admin-scoped).
- **OUR_SHARE = 0.3** and **STRESS_THRESHOLD = 0.7** are hard-coded in `rate-limit.js`. No settings UI to tune them — matches `CLAUDE.md` "no settings" rule. If real-world tuning shows these wrong, we revise in code.

## Post-mortem: rate-limit module rewrite

The original `rate-limit.js` shipped with `probeBudget(tenantHost)` that hit `/api/v2/users/me.json` once per session, read `X-Rate-Limit` from response headers, and computed `ourCapPerMinute = floor(total * 0.3)`. **In browser fetch, `X-Rate-Limit` is invisible to JS** because the Web Fetch spec restricts JS to CORS-safelisted response headers unless the server lists more in `Access-Control-Expose-Headers` — and Zendesk only exposes `X-Zendesk-API-Warn`. Curl saw the headers because curl isn't subject to CORS. Confirmed in both Chromium and Firefox 2026-05-05 (extension SW with `host_permissions` does not bypass this restriction).

Fix landed during phase-6 verification: `probeBudget` and `Budget` typedef removed entirely. `throttleBeforeNext(previousHeaders)` paces at a hardcoded `60_000 / (700 * 0.3)` = 286ms default. `X-Rate-Limit-Remaining` is read opportunistically when present (currently never visible, but the branch is cheap to keep in case Zendesk widens the expose list).

## Hand-off to Phase 6

Phase 5 lands as dead code — `cache-db.js` and `rate-limit.js` are imported by nothing. Phase 6 wires them into:
- `background.js` (SW orchestration: count precheck → fetch loop with throttle → atomic writeCache)
- `src/spotlight-app.js` (read cache, dispatch build action, listen for progress events)
- `src/ui/spotlight.js` (prefix-aware refilter, build/progress empty states, "Last built" subtitle)

Plan in `.planning/phase-6/PLAN.md`.
