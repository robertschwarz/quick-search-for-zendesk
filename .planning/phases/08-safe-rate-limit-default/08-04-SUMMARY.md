---
phase: 08-safe-rate-limit-default
plan: 04
subsystem: data/rate-limit + data/object-fetch
tags: [throttle, fetch, 429, rpm, tier-resolution]
requires:
  - extension/src/data/tier-pref.js (tierFor — from 08-01)
  - extension/src/data/rate-limit.js (TIER_SHARES, sleepMsForTier — from 08-01, TIER_SHARES exported in 08-03)
provides:
  - throttleBeforeNext(previousHeaders, tier) — widened signature; tier is required
  - nextLowerTier(tier) — pure helper, exported from rate-limit.js; mapping 2500→700, 700→400, 400→200, 200→200; out-of-set falls to 200
  - fetchAllPages tier-aware pacing — one tierFor read per build, threaded through every throttleBeforeNext call
  - D-10 second-429 error string — "zas: cache build hit rate limit. Try `rpm:N`." where N is nextLowerTier(activeTier)
affects:
  - Phase 8 closed (RATE-01 satisfied end-to-end)
tech-stack:
  added: []
  patterns:
    - "Tier resolved once per build at the top of the page loop, passed by value into the pacer — avoids per-page IDB transactions"
    - "Second-429 throw decorated with a copy-pasteable rpm:N hint; non-429 !res.ok retains its original verbatim message"
    - "D-09 byte-equivalence preserved by surgical edit: the if (res.status === 429) retry block is untouched; the new D-10 branch lives inside the subsequent if (!res.ok)"
key-files:
  created: []
  modified:
    - extension/src/data/rate-limit.js
    - extension/src/data/object-fetch.js
decisions:
  - "tier is a REQUIRED parameter on throttleBeforeNext, not optional. The only in-tree caller is object-fetch.js; widening to required forces the resolved tier through the call site and removes the DEFAULT_TIER_FOR_PACING placeholder that 08-01 deliberately left in place."
  - "nextLowerTier mapping encoded as a frozen object literal `{2500:700, 700:400, 400:200, 200:200}` rather than derived by sorting SUPPORTED_TIERS. The set is small and explicit is clearer; the helper is pure with no IDB or DOM dependency."
  - "D-10 hint string uses LITERAL backticks around `rpm:N` (e.g. \"Try `rpm:400`.\"). The spotlight error renderer already displays the message as plain text, so the backticks render as visible punctuation that signals 'copy-paste this' to both end users and developers reading SW console logs."
  - "Tier is read ONCE before the page loop, not per-page. The spotlight cannot interleave with an awaited build loop in the SW, so the value can't drift mid-build. Per-page reads would have multiplied IDB transactions by route × page count on a build-all (≈12 routes × N pages)."
  - "DEFAULT_TIER_FOR_PACING constant kept in rate-limit.js even though the new throttleBeforeNext path no longer references it directly — it is still used by sleepMsForTier's `??` fallback for an out-of-set tier, preserving the 08-01 safety net documented there."
metrics:
  duration: ~2m
  completed: 2026-05-21
requirements-completed: [RATE-01]
---

# Phase 08 Plan 04: Tier-Aware fetchAllPages + D-10 rpm: Hint Summary

**One-liner:** Widened `throttleBeforeNext(previousHeaders, tier)` and added `nextLowerTier`; `fetchAllPages` now reads `tierFor(tenantHost)` once before the page loop and threads the resolved tier through every throttle call, with a second-429 error string that suggests the next-lower `rpm:N` tier (D-10). Existing single-retry-with-Retry-After path (D-09) preserved byte-for-byte.

## Performance

- **Duration:** ~2 minutes
- **Started:** 2026-05-21T21:10:12Z
- **Completed:** 2026-05-21T21:12:06Z
- **Tasks:** 2
- **Files modified:** 2

## What Shipped

### `extension/src/data/rate-limit.js`

- `throttleBeforeNext(previousHeaders, tier)` — signature widened. `tier` is a required parameter, not optional. The default fall-through pace now calls `sleepMsForTier(tier)` instead of `sleepMsForTier(DEFAULT_TIER_FOR_PACING)`. The D-12 opportunistic `X-Rate-Limit-Remaining` branch is unchanged — it still consults the previous response headers and still uses `STRESS_THRESHOLD`.
- `nextLowerTier(tier)` — new exported pure helper. Mapping `2500 → 700, 700 → 400, 400 → 200, 200 → 200` (already the floor; returns self). Anything outside `SUPPORTED_TIERS` returns `200` (safe floor). JSDoc documents the consumer (`object-fetch.js`'s second-429 throw).
- JSDoc on `throttleBeforeNext` updated: dropped the 08-01 placeholder note about Plan 04 widening the signature; documented the new `tier` parameter, including the single-IDB-read-per-build contract and the trust assumption (callers resolve via `tier-pref.tierFor`).

### `extension/src/data/object-fetch.js`

- Imports updated: `nextLowerTier` pulled alongside `throttleBeforeNext` from `./rate-limit.js`; `tierFor` added from `./tier-pref.js`.
- `fetchAllPages` resolves the tier ONCE before the page loop: `const tier = await tierFor(tenantHost);`. Inline block comment documents the single-read rationale (per-page reads would multiply IDB transactions by route × page count on a build-all).
- The throttle call in the loop is now `await throttleBeforeNext(previousHeaders, tier);` — single-line edit threading the resolved tier through.
- The existing 429 retry block (D-09) is byte-identical: same Retry-After parsing, same sleep, same single retry, same `assertNotAborted(opts.signal)` placement, same fetch options. `git diff` confirms zero non-whitespace changes inside the `if (res.status === 429) { ... }` body.
- The `if (!res.ok)` block now branches on `res.status === 429` before falling through to the original throw:
  - On second 429: `throw new Error("zas: cache build hit rate limit. Try \`rpm:" + nextLowerTier(tier) + "\`.")` — backticks around `rpm:N` are literal in the user-visible message.
  - Otherwise: `throw new Error("zas: list fetch failed: HTTP " + res.status + " " + url)` — verbatim original.
- `fetchAllPages` function-level JSDoc updated: tier-resolution rationale block added before the page-loop description; "paces our 30% slice" replaced with "paces our share of the active tenant's rpm tier"; 429 paragraph rewritten to describe both D-09 (single retry) and D-10 (rpm:N hint on second 429); explicit note that `probeCount` is intentionally not paced.

## D-10 Error String Examples

| Active tier | Second 429 message                                          |
| ----------- | ----------------------------------------------------------- |
| `2500`      | ``zas: cache build hit rate limit. Try `rpm:700`.``         |
| `700`       | ``zas: cache build hit rate limit. Try `rpm:400`.``         |
| `400`       | ``zas: cache build hit rate limit. Try `rpm:200`.``         |
| `200`       | ``zas: cache build hit rate limit. Try `rpm:200`.``         |
| anything outside SUPPORTED_TIERS (defensive) | ``zas: cache build hit rate limit. Try `rpm:200`.`` |

At 200rpm the suggestion echoes the current tier — the user is already at the safe floor and there is nothing lower to step down to.

## Type Check

`tsc --allowJs --checkJs --noEmit --strict` reports zero diagnostics across `rate-limit.js`, `object-fetch.js`, `tier-pref.js`, `object-routes.js`, `cache-db.js`.

## Acceptance Grep Targets

### Task 1 (rate-limit.js)

| Target                                                              | Required | Actual |
| ------------------------------------------------------------------- | -------- | ------ |
| `throttleBeforeNext.*tier` or `tier.*throttleBeforeNext` (sig)      | ≥1       | 1      |
| `export const nextLowerTier`                                        | 1        | 1      |
| `sleepMsForTier(tier)` (new pacing call site)                       | ≥1       | 1      |
| `STRESS_THRESHOLD` (opportunistic branch intact)                    | ≥2       | 2      |

REPL spot-checks of the mapping:

- `nextLowerTier(2500) === 700`
- `nextLowerTier(700) === 400`
- `nextLowerTier(400) === 200`
- `nextLowerTier(200) === 200`
- `nextLowerTier(123) === 200`

### Task 2 (object-fetch.js)

| Target                                              | Required | Actual |
| --------------------------------------------------- | -------- | ------ |
| `import` from `./tier-pref.js`                      | ≥1       | 1      |
| `nextLowerTier` references (import + use)          | ≥1       | 2      |
| `await tierFor(tenantHost)` (single read per build) | 1        | 1      |
| `throttleBeforeNext(previousHeaders, tier)`         | 1        | 1      |
| `rpm:` (D-10 hint present in source)                | ≥1       | 1      |
| `cache build hit rate limit` (case-insensitive)     | ≥1       | 1      |
| `zas: list fetch failed: HTTP` (non-429 message)    | ≥1       | 1      |
| `"storage"` in manifest.json                        | 0        | 0      |

### D-09 byte-equivalence

`git diff` inspection of `object-fetch.js` shows the `if (res.status === 429)` retry block is untouched:

- Same `const retryAfterSec = Number(res.headers.get("Retry-After")) || 60;` line.
- Same `await new Promise((r) => setTimeout(r, (retryAfterSec + 1) * 1000));` line.
- Same `assertNotAborted(opts.signal);` placement.
- Same `res = await fetch(url, { credentials: "include", cache: "no-store", signal: opts.signal });` re-fetch.

Diff lines touching the string `429` are confined to (a) JSDoc paragraphs above the function and (b) the new `if (res.status === 429)` branch INSIDE the subsequent `if (!res.ok)` block — no edits inside the retry body itself.

## Deviations from Plan

None — plan executed exactly as written. The plan was specific enough (exact signatures, exact mapping, exact error string format with literal backticks, exact grep targets, exact location of the new branch within the `!res.ok` block) that no Rule 1–4 application was needed.

## Threat Flags

None. No new network surface, no new origin, no new permission, no new persistent schema. The new helper `nextLowerTier` is a pure function over a frozen mapping; the D-10 error string contains only the user's own active tier value (already trusted as it came from `tier-pref.js` IndexedDB write-validation). No tenant-identifying data is added to error messages.

## Known Stubs

None. `throttleBeforeNext` is the only in-tree consumer of the tier parameter, and `object-fetch.js` is its only caller — both are wired in this plan. The D-10 hint surfaces through the existing error propagation path that the spotlight already renders as an error row (verified during 08-03's render-state work).

## Task Commits

1. **Task 1: Widen `throttleBeforeNext` to accept tier; add `nextLowerTier` helper** — `e8566c7` (feat)
2. **Task 2: Read tier in `fetchAllPages` and apply the D-10 hint to the post-retry error** — `7331c0b` (feat)

## Next Phase Readiness

- **Phase 8 closed.** RATE-01 satisfied end-to-end: a fresh-install tenant paces at 200rpm × 80% (~375 ms/req); `rpm:N` lets the user step up to 400/700/2500 with the corresponding sleeps; a second 429 throws an Error whose message tells the user exactly which `rpm:N` to type next.
- D-09 preserved (single-retry path untouched); D-10 implemented (next-lower-tier hint on second 429).
- No new manifest permissions; v1.0.0 installed users will see no permission re-prompt on update.
- v1.1 next: Phase 9 (`.planning/ROADMAP.md` — search-relevance fixes per current roadmap).

## Self-Check: PASSED

- FOUND: `extension/src/data/rate-limit.js` (modified — `throttleBeforeNext` widened, `nextLowerTier` exported)
- FOUND: `extension/src/data/object-fetch.js` (modified — tier resolved once, threaded through throttle, D-10 hint on second 429)
- FOUND: commit `e8566c7` (Task 1)
- FOUND: commit `7331c0b` (Task 2)
- `tsc --allowJs --checkJs --noEmit --strict` reports zero diagnostics on the five touched/adjacent files (`rate-limit.js`, `object-fetch.js`, `tier-pref.js`, `object-routes.js`, `cache-db.js`).
- `grep '"storage"' extension/manifest.json` returns 0 (no new permissions).
- `grep '"webRequest"' extension/manifest.json` returns 0 (no new permissions).
- D-09 byte-equivalence verified via `git diff` on the `if (res.status === 429) { ... }` retry block — only JSDoc and the new D-10 branch in the subsequent `!res.ok` block were touched.

---
*Phase: 08-safe-rate-limit-default*
*Completed: 2026-05-21*
