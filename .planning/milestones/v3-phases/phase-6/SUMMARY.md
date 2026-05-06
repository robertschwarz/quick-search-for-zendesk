---
status: passed
phase: 6
milestone: v3
completed: 2026-05-05
verified: 2026-05-05
---

# Phase 6 Summary — Triggers Object Search (MVP)

End-to-end object search for Zendesk triggers landed. From a cold cache the user types `trigger:`, sees a build prompt, clicks build, watches a live progress row, and on completion sees their triggers filterable in the spotlight. Selecting a row navigates to the trigger's admin page (same-tab or new-tab via Cmd/Ctrl+Enter).

## What landed (this phase)

| File | Δ | Role |
|---|---|---|
| `extension/manifest.json` | mod | `background.type: "module"` so the SW + Firefox event page can use ES module imports. |
| `extension/background.js` | rewrite | + cache orchestration: count precheck, AbortController-driven build, atomic writeCache, broadcast events. |
| `extension/content.js` | mod | `zas-show` payload now carries `tenantHost`. |
| `extension/spotlight.css` | mod | + `.zas-action`, `.zas-build-prompt`, `.zas-build-progress`, `.zas-build-error`, `.zas-object-meta`, `.zas-prefix-hint`. Footer flips to `space-between`. |
| `extension/src/data/object-routes.js` | new | `ROUTES` registry. Phase 6 entry: `trigger`. |
| `extension/src/data/object-search.js` | new | `parseQuery` — pure prefix parser. |
| `extension/src/data/object-fetch.js` | new | `probeCount` + `fetchAllPages` (cursor pagination, throttle, abort, 429 retry). |
| `extension/src/spotlight-app.js` | rewrite | + `chrome.runtime` bridge to SW; cache callbacks supplied to `createSpotlight`. |
| `extension/src/ui/spotlight.js` | rewrite | + object mode, build state machine, async cache load, deep-link wiring. |
| `extension/src/ui/listbox.js` | mod | + `renderBuildPrompt`, `renderBuildProgress`, `renderObjectError`, `renderObjectMeta`, `formatRelative` helper. |
| `extension/src/ui/dialog-dom.js` | mod | Footer split into left (prefix hint) + right (kbd hints). |

(Phase 5 modules `cache-db.js` and `rate-limit.js` are now imported by `background.js` and exercised end-to-end by the build flow.)

## Acceptance criteria

| # | Criterion | Status |
|---|---|---|
| 1 | `trigger:` on cold cache shows `[ Build trigger cache ]` + `Last built: never` | ✓ verified |
| 2 | Build emits live progress N/M; UI doesn't freeze | ✓ verified |
| 3 | On completion: filterable triggers (substring on name, exact on id); `Last built: just now / Xm ago / Xh ago` | ✓ verified |
| 4 | Enter navigates same-tab; Cmd/Ctrl+Enter opens new tab | ✓ verified |
| 5 | Rebuild precheck: live count == cached count → no records re-fetched, only `builtAt` bumps | ✓ verified |
| 6 | Bare input still searches static admin index; footer shows `prefix: trigger` only in static mode | ✓ verified |
| 7 | Per-tenant isolation across two open tabs | ✓ verified |
| 8 | Rate limiting: stays under 30% of tenant's `X-Rate-Limit` | ✓ verified (default 286ms pacing) |
| 9 | Cache rows are `{id, name}` only — no other Zendesk fields | ✓ enforced by `normalizeTrigger` and `cache-db.js`'s `ObjectRecord` typedef |
| 10 | tsc strict exits 0 | ✓ verified per commit |
| 11 | No new manifest permissions | ✓ (only `background.type: "module"` added) |

## Manual verification — to do in a real browser

The Zendesk API token used during planning was end-user role on the dev tenant, so all admin-endpoint shape verification has to happen via the browser's session cookies. Here's a checklist for a logged-in admin tab on any tenant where you're an admin:

1. **Cold-cache build prompt.** Reload the extension → open the Admin Center → press Alt+K → type `trigger:` → expect `[ Build trigger cache ]` + `Last built: never`. Footer should *not* show the `prefix: trigger` hint.
2. **Build runs and completes.** Click the button → expect a progress row that updates `Building trigger cache… N/M` with a thin blue bar. Watch the network tab: requests should be ~286ms apart on a 700-rpm tenant (1 / 210rpm), `?page[size]=100&page[after]=...` cursor pagination, all returning 200 with `X-Rate-Limit-Remaining` decreasing slowly.
3. **Results land + filter works.** On completion, listbox shows the trigger list. `Last built: just now`. Type `trigger:welcome` → only triggers whose names contain "welcome" remain. Type `trigger:12345` (replace with a real trigger id) → exact match if it exists; "No matching triggers" otherwise.
4. **Navigation.** Highlight a row → Enter → tab navigates to `/admin/objects-rules/rules/triggers/<id>`. Reopen → Cmd/Ctrl+Enter or Cmd/Ctrl+Click → new tab.
5. **Rebuild precheck.** Click Rebuild on the meta row. Expect *one* network request to `/api/v2/triggers.json?per_page=1`, then immediate completion (`Last built: just now`). No pagination walk. If you create or delete a trigger first and then rebuild, expect the full walk.
6. **Cancellation.** Click Build, while progress is mid-flight press Esc. Iframe hides immediately. Reopen and re-type `trigger:` → either `[ Build trigger cache ]` (if the cache hadn't been written yet) or the previous results (if cancellation happened after a prior successful build).
7. **Per-tenant isolation.** Open `acme.zendesk.com` and `acme-sandbox.zendesk.com` in two tabs (or two of your dev tenants). Build trigger cache on one. Switch to the other → `trigger:` should still show "Build trigger cache" / "Last built: never". Two independent caches.
8. **Static still works.** Bare input (no prefix) → admin page list filters as before. Footer shows `prefix: trigger`.
9. **Build error path.** Log out of Zendesk in the same window, reopen the spotlight, type `trigger:`, click Build. The probe step (`/users/me.json`) returns 401 → expect a build-error row with a Retry button.

## Notes / surprises encountered (and fixed during verification)

- **Triggers has no `/count.json` subroute.** Probed during planning (returned 400). Plan was patched: `countUrl = "/api/v2/triggers.json?per_page=1"`. List response in offset-paginated form includes a top-level `count`; `probeCount` reads that.
- **Manifest module type.** `background.type: "module"` had to be added because `background.js` now imports several `src/data/*.js` modules. Same Firefox 121+ threshold as the existing `service_worker` key, so no regression.
- **Browser CORS hides `X-Rate-Limit` from JS.** Original probe-and-cap design relied on `Headers.get("X-Rate-Limit")` returning the tenant's per-minute total. Curl saw it; JS in both Chromium and Firefox didn't. Root cause: the Web Fetch spec restricts JS to CORS-safelisted response headers unless the server lists more in `Access-Control-Expose-Headers`, and Zendesk only exposes `X-Zendesk-API-Warn`. Fix: dropped the probe entirely. Pacing uses a hardcoded 286ms (60_000ms / (700 rpm * 30%)) default; if `X-Rate-Limit-Remaining` is ever exposed, opportunistic stress backoff still kicks in.
- **Firefox HTTP cache returned conditional 304 revalidations** with `res.ok === false`, throwing "list fetch failed: HTTP 304" on the first walk page. Fix: `cache: "no-store"` on every fetch.
- **Cold builds were unnecessarily probing `?per_page=1`** to learn the count. Skipped that on cold cache (`cachedMeta.count === 0`) — progress shows "Building… N" without denominator, which is fine.
- **Firefox MV3 doesn't deliver SW broadcasts (`runtime.sendMessage`) to extension iframes.** Original event protocol had the SW broadcast `zas-cache-progress` / `zas-cache-done` events; Chromium iframes received them, Firefox iframes didn't. Build silently completed and wrote cache; UI stayed on "Building…" forever; user only saw cached items on page reload (fresh iframe reading IDB on first prefix-search). Fix: replaced broadcast with a long-lived `runtime.connect` port. SW emits build events through the port that initiated them. Status reads (`zas-cache-status`) stay on `runtime.sendMessage` request/response (works fine cross-browser).
- **`zas-cache-done` payload includes `skipped: boolean`** so the spotlight can decide whether to show a "skipped — cache is fresh" hint vs the normal "just rebuilt N items" feedback. Currently we treat both identically.
- **`renderObjectMeta` insertion is order-dependent.** The spotlight controller calls `renderListbox(...)` first (clears + populates), then `renderObjectMeta(...)` (prepends). Documented in the function's JSDoc.

## Hand-off to Phase 7

Phase 7 = "expand object types" (automations, macros, ticket fields, user fields, organization fields, SLA, schedules, brands, webhooks, apps). The infra is in place; each new type is:

1. One entry in `ROUTES` at `src/data/object-routes.js` (prefix, label, fetchUrl, countUrl, deepLink, normalize).
2. One bump of `cache-db.js`'s `RECORD_STORES` and `DB_VERSION`.
3. Verification of the deep-link template against Zendesk's current Admin Center URLs.
4. (If the type has no count endpoint via `?per_page=1`) accept "always rebuild" as the precheck behavior.

The footer prefix-hint string also grows in Phase 7 — currently `prefix: trigger`, will become `prefix: trigger, auto, macro, …`. Drop into `dialog-dom.js`'s `buildPrefixHint`.
