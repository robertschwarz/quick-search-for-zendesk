---
phase: 10-cache-freshness-signature
plan: 05
subsystem: ui
tags: [vanilla-js, css, browser-extension, cache-freshness, badge]

requires:
  - phase: 10-03
    provides: signature-based cache invalidation; currentStaleDays closure established
  - phase: 10-04
    provides: currentStaleDays let-binding in spotlight.js createSpotlight closure

provides:
  - Amber stale-badge CSS tokens (--zas-badge-stale-bg/fg) in light + dark themes
  - .zas-row__badge--stale selector (inline-flex, 4px 8px padding, 0 4px margin, 11px/600/amber)
  - Selected-row defensive override for stale badge (parity with --inactive)
  - staleBadgeSpan() helper in listbox.js
  - renderObjectMeta accepts isStale param; renders badge between separator and Rebuild
  - computeIsStale() helper in spotlight.js capturing currentStaleDays closure
  - DAY_MS constant (86_400_000) in createSpotlight
  - renderObject populated-cache branch wires computeIsStale -> renderObjectMeta

affects: [phase-10-06, any future plan touching renderObjectMeta or the meta row]

tech-stack:
  added: []
  patterns:
    - "isStale computed at render time (no caching) — one Date.now() + Date.parse() per render, always fresh"
    - "Badge inserted between separator text and action span via sequential appendChild (not innerHTML)"
    - "computeIsStale captures currentStaleDays live-ref closure — stale:N changes apply to next render"

key-files:
  created: []
  modified:
    - extension/spotlight.css
    - extension/src/ui/listbox.js
    - extension/src/ui/spotlight.js

key-decisions:
  - "Badge position: between separator and Rebuild span — amplifies age text, leads eye to action"
  - "computeIsStale placed as local helper in createSpotlight (not inlined at call site) — intent-revealing two-step: decide then render"
  - "DAY_MS placed as const inside createSpotlight alongside currentStaleDays — co-located with consumer"
  - "JSDoc inline object type used for isStale param to avoid TS8032 qualified-name error with @param opts.field syntax"

patterns-established:
  - "Badge family: .zas-row__badge--{variant} with --zas-badge-{variant}-{bg,fg} token pairs per theme"
  - "Defensive selected-row override carried for all badge variants even when meta row is not role=option"

requirements-completed: [DIFF-03]

duration: 15min
completed: 2026-05-22
---

# Phase 10 Plan 05: Stale Badge Visual Signal Summary

**Amber stale badge wired end-to-end: CSS tokens + .zas-row__badge--stale selector, staleBadgeSpan() DOM helper, renderObjectMeta isStale param, and computeIsStale() TTL predicate in spotlight controller**

## Performance

- **Duration:** ~15 min
- **Started:** 2026-05-22T00:00:00Z
- **Completed:** 2026-05-22T00:15:00Z
- **Tasks:** 3
- **Files modified:** 3

## Accomplishments

- CSS: both light and dark themes declare `--zas-badge-stale-bg` and `--zas-badge-stale-fg`; `.zas-row__badge--stale` selector has full Visual Spec (inline-flex, amber tokens, `margin: 0 4px`); selected-row defensive override mirrors `--inactive` pattern
- Renderer: `staleBadgeSpan()` helper (mirrors `badgeSpan` shape, `aria-label="stale"`, textContent="Stale"); `renderObjectMeta` adds `zas-object-meta--stale` modifier class and inserts badge between text and action span when `isStale === true`; back-compat for omitted isStale (defaults false)
- Controller: `DAY_MS = 86_400_000` const and `computeIsStale()` closure helper added inside `createSpotlight`; populated-cache branch computes `isStale = computeIsStale(cache.builtAt)` and passes it into `renderObjectMeta`
- `tsc --strict` clean over entire extension

## Task Commits

1. **Task 1: CSS tokens + .zas-row__badge--stale selector** - `f0270dc` (feat)
2. **Tasks 2+3: listbox renderer + spotlight controller wiring** - `f7d3833` (feat)

**Plan metadata:** (see final docs commit)

## Files Created/Modified

- `extension/spotlight.css` - amber stale-badge tokens (light + dark) and .zas-row__badge--stale selector + selected-row override
- `extension/src/ui/listbox.js` - staleBadgeSpan() helper; renderObjectMeta extended with isStale param
- `extension/src/ui/spotlight.js` - DAY_MS const, computeIsStale() helper, renderObjectMeta call site updated

## Decisions Made

- `computeIsStale` is a named local helper rather than an inline ternary at the call site — "decide, then render" reads as clear two-step per CLAUDE.md "Single-purpose helpers with intent-revealing names"
- `DAY_MS` placed inside `createSpotlight` co-located with `currentStaleDays` (its only consumer in this plan)
- JSDoc for `renderObjectMeta` opts uses inline object type for `isStale?` rather than `@param {boolean} [opts.isStale]` — the qualified-name form triggers TS8032 in tsc strict

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Fixed TS8032 JSDoc qualified-name error in renderObjectMeta**
- **Found during:** Task 2 (listbox.js renderer)
- **Issue:** `@param {boolean} [opts.isStale=false]` after an inline object-type `@param` triggers `TS8032: Qualified name 'opts.isStale' is not allowed without a leading '@param {object} opts'` under tsc strict
- **Fix:** Merged isStale description into the opts inline object type JSDoc comment block; removed the separate qualified @param line
- **Files modified:** extension/src/ui/listbox.js
- **Verification:** `tsc --strict` over listbox.js + spotlight.js passes
- **Committed in:** f7d3833 (Task 2+3 commit)

---

**Total deviations:** 1 auto-fixed (Rule 1 - JSDoc type error)
**Impact on plan:** Purely documentary fix. No behavior change.

## Issues Encountered

None beyond the JSDoc format fix above.

## Known Stubs

None. The badge renders from real `cache.builtAt` data supplied by Plan 03/04. No hardcoded placeholders.

## Threat Flags

None. No new network endpoints, auth paths, or trust-boundary mutations. Badge is purely client-side render logic on existing IDB data.

## UI-SPEC State Coverage (manual UAT pending)

The following states are implemented and ready for UAT:

| State | CSS | Renderer | Controller | Notes |
|-------|-----|----------|------------|-------|
| Fresh cache (age <= TTL) | n/a | isStale=false → no badge | computeIsStale returns false | Absence of badge = fresh |
| Stale cache (age > TTL) | .zas-row__badge--stale amber | isStale=true → badge between · and Rebuild | computeIsStale returns true | DIFF-03 signal |
| Cold cache | n/a | renderObjectMeta never called | cold branch returns early | No badge |
| Mid-build | n/a | renderObjectMeta never called | building branch returns early | No badge |
| Build error | n/a | renderObjectMeta never called | error branch returns early | No badge |
| Control mode (stale:) | n/a | renderObjectMeta never called | renderControl branch | No badge |

## Next Phase Readiness

- DIFF-03 requirement met: stale cache surfaces unmistakable amber badge before user scrolls results
- `tsc --strict` clean — no regressions introduced
- No follow-on blocking work for Phase 10; wave 3 complete

## Self-Check: PASSED

- `extension/spotlight.css` exists with stale tokens and selector: FOUND
- `extension/src/ui/listbox.js` has staleBadgeSpan and isStale: FOUND
- `extension/src/ui/spotlight.js` has DAY_MS, computeIsStale, isStale wiring: FOUND
- Commit f0270dc exists: FOUND
- Commit f7d3833 exists: FOUND

---
*Phase: 10-cache-freshness-signature*
*Completed: 2026-05-22*
