---
phase: 08-safe-rate-limit-default
plan: 01
subsystem: rate-limit
tags: [rate-limit, throttle, indexeddb, zendesk, pacing]

# Dependency graph
requires:
  - phase: v3-object-search
    provides: throttleBeforeNext signature + cache-db.js per-tenant DB pattern
provides:
  - Tier-aware pacing model (200/400/700/2500 with polite-tenant share curve)
  - sleepMsForTier(tier) pure pacing function
  - Per-tenant rpm tier persistence (tier-pref.js, IndexedDB, no new permissions)
  - SUPPORTED_TIERS / DEFAULT_TIER / isSupportedTier / tierFor / setTier surface
  - Honest file-level JSDoc on rate-limit.js (no false claims about smallest tier or inability to recover)
affects:
  - 08-02 (rpm: control prefix wiring will consume tier-pref.js)
  - 08-03 (429 error-message hint will reference current tier)
  - 08-04 (object-fetch.js will resolve tier once per build and widen throttleBeforeNext signature)

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Per-tenant prefs DB pattern (zas-prefs:<hostname>) mirroring zas-cache:<hostname>"
    - "Validation at write boundary; silent fallback to default at read boundary"
    - "Load-time assertion that TIER_SHARES covers SUPPORTED_TIERS catches future drift"

key-files:
  created:
    - extension/src/data/tier-pref.js
  modified:
    - extension/src/data/rate-limit.js

key-decisions:
  - "IndexedDB chosen over chrome.storage.local for tier persistence to avoid adding the storage manifest permission (would re-prompt installed v1.0.0 users)"
  - "DEFAULT_TIER_FOR_PACING duplicated as a local constant in rate-limit.js rather than imported so pacing stays safe if prefs DB is unavailable mid-build"
  - "throttleBeforeNext signature kept at (Headers|null) => Promise<void> for back-compat; plan 04 will widen it"
  - "Promisify helpers duplicated (not imported from cache-db.js) so tier-pref.js stays standalone"

patterns-established:
  - "Closed numeric tier set with isSupportedTier type guard returning narrowed union"
  - "Silent-default reads, throw-on-invalid writes for per-tenant prefs"
  - "Each public function in tier-pref.js opens its own DB handle and closes it on exit (low-frequency surface, no pooling)"

requirements-completed: [RATE-01, RATE-02]

# Metrics
duration: ~7min
completed: 2026-05-21
---

# Phase 8 Plan 1: Tier-aware rate-limit baseline Summary

**Replaced the wrong 700rpm default with a four-tier pacing model {200, 400, 700, 2500} and silent-default per-tenant tier persistence via a new IndexedDB prefs DB — no new manifest permissions, throttleBeforeNext signature preserved.**

## Performance

- **Duration:** ~7 minutes
- **Started:** 2026-05-21T20:54:42Z
- **Completed:** 2026-05-21T20:58:25Z
- **Tasks:** 2
- **Files modified:** 2

## Accomplishments

- Created `extension/src/data/tier-pref.js` with `SUPPORTED_TIERS` (frozen `[200, 400, 700, 2500]`), `DEFAULT_TIER = 200`, `isSupportedTier`, `tierFor`, `setTier` — backed by per-hostname IndexedDB DB (`zas-prefs:<host>`).
- Rewrote `extension/src/data/rate-limit.js` around a `TIER_SHARES` table (`200:0.8, 400:0.6, 700:0.4, 2500:0.3`) and a pure `sleepMsForTier(tier)` helper that produces the D-02 numbers (375 / 250 / 215 / 80 ms).
- Replaced the file-level JSDoc preamble: dropped the false "Zendesk's smallest plan tier is ~700 rpm" claim, dropped the overstated "can't recover dynamically" framing, documented the polite-tenant share curve, the `rpm:` user affordance, and the explicit `webRequest` rejection rationale (avoid re-prompting installed v1.0.0 users).
- Kept `throttleBeforeNext` at its existing 1-arg signature so `object-fetch.js` continues to build untouched in this wave.
- Added a load-time assertion (`assertTierShareCoverage`) so any future drift between `SUPPORTED_TIERS` and `TIER_SHARES` throws at module import rather than mid-build.

## Task Commits

1. **Task 1: Create tier-pref.js — per-tenant rpm tier persistence** — `c5b06c5` (feat)
2. **Task 2: Rewrite rate-limit.js around tier-share table + new JSDoc** — `fcc9edd` (feat)

## Files Created/Modified

- `extension/src/data/tier-pref.js` (created) — per-tenant rpm tier persistence (IndexedDB-backed), exports `SUPPORTED_TIERS`, `DEFAULT_TIER`, `isSupportedTier`, `tierFor`, `setTier`.
- `extension/src/data/rate-limit.js` (modified) — tier-share table, `sleepMsForTier`, rewritten file-level + function-level JSDoc; `throttleBeforeNext` signature preserved.

## Decisions Made

- **IndexedDB over chrome.storage.local for prefs:** adding the `storage` permission would trigger a Chrome/Firefox permission re-prompt on update for every existing v1.0.0 installed user. IndexedDB has no manifest cost. (Confirmed against manifest.json — `grep '"storage"'` returns 0.)
- **`DEFAULT_TIER_FOR_PACING` duplicated:** `rate-limit.js` carries its own copy of the 200 default rather than importing `DEFAULT_TIER` from `tier-pref.js`. Rationale: keeps pacing safe even if the prefs DB hits a transient error mid-build (quota, browser lock, etc.). The shared `SUPPORTED_TIERS` import + the load-time `assertTierShareCoverage` keep the two modules in lockstep.
- **Promisify helpers duplicated:** `tier-pref.js` reimplements `promisifyRequest` and `promisifyTransaction` rather than importing from `cache-db.js`. Avoids a load-order coupling on the cache module for a non-cache responsibility, and the helpers are six lines apiece.
- **Per-call DB open/close, no handle pooling:** `tierFor` and `setTier` each open their own handle and close it on return. The prefs surface is read-once-per-build + write-once-per-`rpm:N`, so pooling would be premature.

## Deviations from Plan

None — plan executed exactly as written. The plan was specific enough (literal constant names, share values, JSDoc requirements, acceptance grep targets) that no Rule 1–4 application was needed.

## Issues Encountered

None.

## User Setup Required

None — no external service configuration required. No new manifest permissions added.

## Next Phase Readiness

- Plan 02 (`rpm:` control prefix wiring) can now import `SUPPORTED_TIERS`, `DEFAULT_TIER`, `isSupportedTier`, `tierFor`, `setTier` from `tier-pref.js`, and `sleepMsForTier` from `rate-limit.js` for the bare-`rpm:` info row.
- Plan 04 (object-fetch tier resolution) can widen `throttleBeforeNext` to accept a resolved tier without breaking Plan 01's surface — the placeholder `DEFAULT_TIER_FOR_PACING` reference in the function body is the single call site to update.
- No blockers.

## Self-Check: PASSED

- FOUND: `extension/src/data/tier-pref.js`
- FOUND: `extension/src/data/rate-limit.js`
- FOUND: commit `c5b06c5` (Task 1)
- FOUND: commit `fcc9edd` (Task 2)
- `tsc --allowJs --checkJs --noEmit --strict` reports zero diagnostics on both files.
- `grep '"storage"' extension/manifest.json` returns 0 (no new permissions).
- Sleep math verified: 200→375, 400→250, 700→215, 2500→80 (matches D-02).

---
*Phase: 08-safe-rate-limit-default*
*Completed: 2026-05-21*
