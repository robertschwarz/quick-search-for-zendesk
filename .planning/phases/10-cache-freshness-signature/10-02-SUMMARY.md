---
phase: 10-cache-freshness-signature
plan: "02"
subsystem: data-layer
tags: [stale-pref, control-prefix, idb, object-search]
dependency_graph:
  requires: []
  provides: [stale-pref.js, stale-CONTROL_PREFIX]
  affects: [extension/src/data/object-search.js, extension/src/ui/spotlight.js (plan 04)]
tech_stack:
  added: []
  patterns: [idb-prefs-module, control-prefix-registry]
key_files:
  created:
    - extension/src/data/stale-pref.js
  modified:
    - extension/src/data/object-search.js
decisions:
  - "isValidStaleDays uses individual guard lines (no collapsed boolean) per project no-lazy-fallthroughs rule"
  - "stale validator in CONTROL_PREFIXES uses regex pre-check for canonical integer form before Number() coercion, preventing '03' round-trip ambiguity"
  - "stale-pref.js duplicates promisifyRequest/promisifyTransaction/installSchema/openPrefsDb from tier-pref.js (intentional per existing tier-pref.js standalone-module rationale)"
  - "DB_VERSION=1 locked to tier-pref.js; both modules open same zas-prefs:<host> DB; installSchema is idempotent"
metrics:
  duration_seconds: 150
  completed: "2026-05-22"
  tasks_completed: 2
  tasks_total: 2
  files_created: 1
  files_modified: 1
---

# Phase 10 Plan 02: stale-pref.js + CONTROL_PREFIXES stale entry Summary

Per-tenant stale TTL persistence module plus the `stale:` control-prefix dispatch slot. Pure data layer — no UI wiring in this plan.

## Tasks Completed

| Task | Name | Commit | Files |
|------|------|--------|-------|
| 1 | Create stale-pref.js | 80a9dd0 | extension/src/data/stale-pref.js (new) |
| 2 | Register stale in CONTROL_PREFIXES | 8eff6e9 | extension/src/data/object-search.js |

## What Was Built

### extension/src/data/stale-pref.js (new)

Direct shape-sibling of `tier-pref.js`. Exports:

- `DEFAULT_STALE_DAYS = 3` — silent fallback for missing/malformed rows and DB-open failures
- `MIN_STALE_DAYS = 1` — lower bound; zero would permanently mark every cache stale
- `MAX_STALE_DAYS = 30` — defensive ceiling per 10-CONTEXT.md D-09
- `isValidStaleDays(value)` — type guard `value is number`; accepts only finite integers in [1, 30]; each guard on its own line per no-lazy-fallthroughs rule
- `getStaleDays(host)` — `Promise<number>`; silent-default contract from 08-CONTEXT.md D-03
- `setStaleDays(host, n)` — validates before opening DB; throws `"zas: stale TTL must be an integer 1..30"` verbatim (that message IS the user-facing error copy)

Same `zas-prefs:<host>` IDB, same `DB_VERSION = 1`, same `prefs` store as `tier-pref.js`. Both modules open the same DB concurrently without conflict because `installSchema` is idempotent (checks `objectStoreNames.contains` before `createObjectStore`).

### extension/src/data/object-search.js (modified)

Two changes:

1. New import: `import { isValidStaleDays } from "./stale-pref.js"` — with inline comment explaining the asymmetry vs `rpm`'s literal-set approach.

2. New `stale` entry in `CONTROL_PREFIXES`:
   - Regex pre-check `/^[1-9][0-9]*$/` rejects leading zeros (`"03"`) and non-integer strings (`"3.5"`, `"abc"`) before `Number()` coercion. Enforces canonical form so the rawValue → Number → isValidStaleDays round-trip is bijective.
   - Delegates to `isValidStaleDays(Number(rawValue))` for the range check.

3. Updated module-level JSDoc and `CONTROL_PREFIXES` block JSDoc to document both current entries and the validator asymmetry.

`parseQuery` itself is untouched — the dispatch loop already routes any prefix in `CONTROL_PREFIXES` to the control branch.

## Verification

`tsc --strict` passes over both files and their direct imports:
```
npx -p typescript tsc --allowJs --checkJs --noEmit --strict \
  extension/src/data/stale-pref.js extension/src/data/tier-pref.js
# → clean

npx -p typescript tsc --allowJs --checkJs --noEmit --strict \
  extension/src/data/object-search.js extension/src/data/stale-pref.js \
  extension/src/data/filter.js extension/src/data/object-routes.js
# → clean
```

Expected `parseQuery` behaviour (not yet runnable in Node without a module shim, but confirmed by reading the dispatch logic):

| Input | Expected |
|-------|----------|
| `stale:` | `{kind:"control", prefix:"stale", value:"", valid:true}` |
| `stale:3` | `{kind:"control", prefix:"stale", value:"3", valid:true}` |
| `stale:31` | `{kind:"control", prefix:"stale", value:"31", valid:false}` |
| `stale:0` | `{kind:"control", prefix:"stale", value:"0", valid:false}` |
| `stale:3.5` | `{kind:"control", prefix:"stale", value:"3.5", valid:false}` |
| `stale:abc` | `{kind:"control", prefix:"stale", value:"abc", valid:false}` |
| `stale: 7 ` | `{kind:"control", prefix:"stale", value:"7", valid:true}` |
| `rpm:200` | existing rpm-control result (no regression) |
| `trigger:foo` | `{kind:"object", prefix:"trigger", query:"foo"}` (no regression) |

## Deviations from Plan

None — plan executed exactly as written.

## Known Stubs

None — pure data-layer module with no UI rendering or data source wiring in this plan. Plan 04 (controller) and Plan 05 (badge render) consume these exports.

## Threat Flags

None — no new network endpoints, no auth paths, no file access patterns, no schema changes at trust boundaries. The `stale-pref.js` module uses the existing `zas-prefs:<host>` IDB that was established in Phase 8.

## Self-Check: PASSED
