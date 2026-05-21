---
phase: 08-safe-rate-limit-default
plan: 03
subsystem: ui/spotlight
tags: [spotlight, listbox, rpm-picker, control-prefix]
requires:
  - extension/src/data/object-search.js (ControlSearch from 08-02)
  - extension/src/data/tier-pref.js (tierFor/setTier/SUPPORTED_TIERS from 08-01)
  - extension/src/data/rate-limit.js (TIER_SHARES/sleepMsForTier from 08-01)
provides:
  - renderControlInfoRow — third instance of the non-navigable-row pattern (after zas-empty and zas-build-progress)
  - renderControl branch in spotlight.js — handles the three rpm: render states (bare info / valid set / invalid error)
  - Optional CreateOpts.tenantHost callback — surfaces the active tenant hostname to control-prefix handlers
  - TIER_SHARES exported from rate-limit.js (was module-local; required by the spotlight import)
affects:
  - 08-04 (object-fetch tier resolution) — unaffected; this plan only touches the UI surface
tech-stack:
  added: []
  patterns:
    - "Three-arm switch on parsed.kind in refilter (static / object / control)"
    - "Tenant host as a callback (not a static string) so the value follows subdomain navigation while the iframe stays mounted"
    - "Post-await input re-parse so a stale async write never clobbers the listbox if the user has typed past the prefix mid-flight"
    - "Valid-set display string derived from SUPPORTED_TIERS so the user-visible list stays a single source of truth"
key-files:
  created: []
  modified:
    - extension/src/ui/listbox.js
    - extension/src/ui/spotlight.js
    - extension/src/spotlight-app.js
    - extension/src/data/rate-limit.js
decisions:
  - "Tenant host wired via createSpotlight's CreateOpts as an optional callback rather than required — keeps the controller usable for static/object search even before the parent is updated; the rpm: handler converts null into a visible error row instead of throwing."
  - "renderControl re-parses input.value after every tierFor/setTier await; if the user has typed past rpm:, the render is silently dropped. Same idiom as loadCacheAndRerender — prevents stale writes from clobbering live state."
  - "Valid-set display literal is derived from SUPPORTED_TIERS.join(\", \") rather than hard-coded; SUPPORTED_TIERS is the canonical set in tier-pref.js. Future tier additions update the UI string automatically."
  - "TIER_SHARES upgraded from const → export const in rate-limit.js (Rule 3 auto-fix). The plan explicitly imports it from spotlight.js; the previous module-local declaration would have failed module resolution."
  - "tenantHost callback added to spotlight-app.js in the same plan despite the PLAN saying it's optional — the rpm: handler is useless without it and the wiring is one line that uses the already-tracked currentTenantHost variable."
metrics:
  duration: ~12m
  completed: 2026-05-21
requirements-completed: [RATE-01, RATE-02]
---

# Phase 08 Plan 03: rpm: Handler + Non-Navigable Info Row Summary

**One-liner:** Added `renderControlInfoRow` (third instance of the passive-row pattern) and a `renderControl` branch in `spotlight.js`'s refilter switch — the `rpm:` prefix now handles bare/valid/invalid render states via a single new render path, persists per-tenant via `tier-pref.js`, and never claims keyboard focus.

## What Shipped

- `extension/src/ui/listbox.js` — added `renderControlInfoRow(listbox, input, opts)`:
  - Signature: `(HTMLUListElement, HTMLInputElement, { variant: "info" | "ok" | "error", title: string, detail: string }) => void`.
  - Renders one `<li class="zas-control-row zas-control-row--{variant}">` with `aria-live="polite"`, two `<div>` children for title and detail.
  - No `role="option"` so `moveHighlight` (which collects `.zas-row` only) skips it; no event listeners (Enter is a no-op because `selectAt` finds nothing).
  - Variant-class lookup uses explicit if/else-if to keep all three literal strings (`zas-control-row--info` / `--ok` / `--error`) grep-able for future CSS work.

- `extension/src/ui/spotlight.js`:
  - Imports `renderControlInfoRow` from `./listbox.js`; `tierFor` / `setTier` / `SUPPORTED_TIERS` from `../data/tier-pref.js`; `TIER_SHARES` / `sleepMsForTier` from `../data/rate-limit.js`.
  - File-level JSDoc upgraded from "Two search modes" → "Three search modes" with a third bullet documenting control mode.
  - `CreateOpts.tenantHost?: () => string | null` added as an optional callback.
  - `renderControl(parsed)` body branches on `parsed.value === ""` (bare info), `parsed.valid === false` (invalid error), `parsed.valid === true && parsed.value !== ""` (valid set + persist). Each branch zeroes `filtered`/`highlight` and sets `data-mode="control"` on the dialog.
  - `refilter` rewritten from two-arm if/else to three-arm switch on `parsed.kind`.
  - `tierPacingDetail(tier)` helper computes the `"effective N rpm · Mms/req"` string from `TIER_SHARES[tier]` and `sleepMsForTier(tier)`; reused for both info and ok variants.
  - `resolveTenantHost()` wraps the callback so `renderControl` can branch on null/undefined cleanly and render an error row reading `"Open the spotlight from a Zendesk page and retry."` when the parent hasn't supplied a host yet.

- `extension/src/spotlight-app.js`:
  - Added `tenantHost: () => currentTenantHost` to the `createSpotlight` opts. Updates automatically when `zas-show` events flip `currentTenantHost`.

- `extension/src/data/rate-limit.js`:
  - `const TIER_SHARES` → `export const TIER_SHARES`. The constant was module-local but the plan explicitly imports it from `spotlight.js` for the effective-rpm display math; converting to an export is the minimal required change.

## Render-State Behavior

| Input          | Render state                                                                                                          |
| -------------- | --------------------------------------------------------------------------------------------------------------------- |
| `rpm:`         | info row: title `"rpm: 200"` (or current), detail `"effective 160 rpm · 375ms/req · valid: 200, 400, 700, 2500"`        |
| `rpm:200`      | info row (saving…) → ok row: title `"rpm: 200 · saved"`, detail `"effective 160 rpm · 375ms/req"`                       |
| `rpm:700`      | info row (saving…) → ok row: title `"rpm: 700 · saved"`, detail `"effective 280 rpm · 215ms/req"`                       |
| `rpm:2500`     | info row (saving…) → ok row: title `"rpm: 2500 · saved"`, detail `"effective 750 rpm · 80ms/req"`                       |
| `rpm:99`       | error row: title `"Unsupported tier: 99"`, detail `"valid: 200, 400, 700, 2500"`; nothing persisted                     |
| `rpm:abc`      | error row: title `"Unsupported tier: abc"`, detail `"valid: 200, 400, 700, 2500"`; nothing persisted                    |
| `trigger:foo`  | unchanged — `renderObject` runs as before                                                                              |
| `hello`        | unchanged — `renderStatic` runs as before                                                                              |

## Type Check

`tsc --allowJs --checkJs --noEmit --strict` reports zero diagnostics across all six touched files (`spotlight.js`, `listbox.js`, `spotlight-app.js`, `object-search.js`, `tier-pref.js`, `rate-limit.js`).

## Acceptance Grep Targets

All pass:

| Target                                                    | Required | Actual |
| --------------------------------------------------------- | -------- | ------ |
| `export const renderControlInfoRow` in `listbox.js`       | 1        | 1      |
| `zas-control-row` substring count in `listbox.js`         | ≥4       | 8      |
| `aria-live="polite"` in `listbox.js`                      | ≥1       | 1      |
| `role="option"` in `renderControlInfoRow` body            | 0        | 0      |
| `addEventListener` in `renderControlInfoRow` body         | 0        | 0      |
| `from "../data/tier-pref.js"` in `spotlight.js`           | ≥1       | 1      |
| `renderControlInfoRow` in `spotlight.js`                  | ≥2       | 9      |
| `tierFor`/`setTier` in `spotlight.js`                     | ≥2       | 3      |
| `sleepMsForTier` in `spotlight.js`                        | ≥1       | 2      |
| `TIER_SHARES` in `spotlight.js`                           | ≥1       | 2      |
| `parsed.kind === "control"` or `case "control"`           | ≥1       | 1      |
| `data-mode", "control"`                                   | ≥1       | 1      |
| `200, 400, 700, 2500` literal                             | ≥1       | 1      |

## Deviations from Plan

**1. [Rule 3 - Blocking dep] `TIER_SHARES` was not exported from `rate-limit.js`**

- **Found during:** Task 2 (writing the spotlight.js import line).
- **Issue:** Plan 02 (and Plan 01's summary) describe `TIER_SHARES` as if it were already exported, and this plan's `<interfaces>` block declares `export const TIER_SHARES: Readonly<Record<number, number>>`. But in `rate-limit.js` (committed in 08-01) `TIER_SHARES` was declared `const`, not `export const`. The spotlight import would fail module resolution at runtime.
- **Fix:** Single-token edit — `const TIER_SHARES` → `export const TIER_SHARES`. The constant's existing JSDoc already documents the shape as a public type; this just lifts the visibility.
- **Files modified:** `extension/src/data/rate-limit.js`.
- **Commit:** `037cdb3` (folded into Task 2 since the spotlight import directly depends on it).
- **Why Rule 3 not Rule 4:** This is a missing export, not an architectural change. The shape and contents of `TIER_SHARES` are unchanged.

**2. [Rule 2 - Critical functionality] Wired `tenantHost` callback through `spotlight-app.js` in the same plan**

- **Found during:** Task 2.
- **Issue:** The plan calls the `spotlight-app.js` update "acceptable and encouraged but NOT a blocker". Without it, every `rpm:` invocation renders the `"Tenant hostname unavailable"` error row — the rpm: prefix is functionally dead. The plan's success criteria explicitly include "typing rpm:700 shows the saved confirmation" and "reopening the spotlight and typing rpm: shows 700".
- **Fix:** Added `tenantHost: () => currentTenantHost` to the `createSpotlight` opts in `spotlight-app.js`. One-line wiring against an already-tracked variable.
- **Files modified:** `extension/src/spotlight-app.js`.
- **Commit:** `037cdb3` (folded into Task 2).
- **Why Rule 2 not Rule 4:** The PLAN explicitly endorses this change ("acceptable and encouraged"); architectural decision is upstream-approved. The fix is one line and required to meet the plan's own success criteria.

## Threat Flags

None. The control-prefix wiring stays inside the extension iframe; the only network surface touched is the existing `tier-pref.js` IndexedDB write (no new origin, no new permission, no new schema). Tenant-host is sourced from the same `currentTenantHost` variable that already gates `zas-cache-*` RPCs — no new trust boundary.

## Known Stubs

None. All three render states are fully wired against `tier-pref.js`; the displayed text is derived from `SUPPORTED_TIERS` rather than hard-coded; the dialog's `data-mode="control"` attribute is set so future CSS can branch without code changes.

## Task Commits

1. **Task 1: Add `renderControlInfoRow` to `listbox.js`** — `fddb2e0` (feat)
2. **Task 2: Wire control dispatch into `spotlight.js` refilter and add `rpm:` handler** — `037cdb3` (feat) — also folded the Rule 3 `TIER_SHARES` export and the Rule 2 `spotlight-app.js` tenant-host wiring.

## Next Phase Readiness

- Plan 04 (object-fetch tier resolution) can now assume `rpm:` is fully functional end-to-end: the user can set a tier, the tier persists per-tenant via IndexedDB, and `tierFor(host)` resolves to the user's pick. Plan 04 just needs to call `tierFor(host)` once at the top of the fetch loop and pass the result through `throttleBeforeNext`.
- No blockers for Plan 04.
- The `data-mode="control"` attribute on the dialog leaves a hook for cosmetic CSS work in a future plan if desired (none required by the success criteria — the row is functional and accessible unstyled).

## Self-Check: PASSED

- FOUND: `extension/src/ui/listbox.js` (modified)
- FOUND: `extension/src/ui/spotlight.js` (modified)
- FOUND: `extension/src/spotlight-app.js` (modified)
- FOUND: `extension/src/data/rate-limit.js` (modified — `TIER_SHARES` exported)
- FOUND: commit `fddb2e0` (Task 1)
- FOUND: commit `037cdb3` (Task 2)
- `tsc --allowJs --checkJs --noEmit --strict` reports zero diagnostics across all six touched files.
- `grep '"storage"' extension/manifest.json` returns 0 (no new permissions).
- `grep '"webRequest"' extension/manifest.json` returns 0 (no new permissions).
- All 13 acceptance grep targets pass with the required counts.

---
*Phase: 08-safe-rate-limit-default*
*Completed: 2026-05-21*
