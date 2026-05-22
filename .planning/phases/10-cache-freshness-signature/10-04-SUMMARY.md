---
phase: 10-cache-freshness-signature
plan: "04"
subsystem: ui-controller
tags: [stale-pref, control-prefix, spotlight, stale-ttl]
dependency_graph:
  requires: [10-02]
  provides: [currentStaleDays-cache, stale-control-prefix-dispatch]
  affects: [extension/src/ui/spotlight.js (plan 05 reads currentStaleDays)]
tech_stack:
  added: []
  patterns: [control-prefix-dispatch, fire-and-forget-cache, async-write-protection]
key_files:
  created: []
  modified:
    - extension/src/ui/spotlight.js
decisions:
  - "renderRpmControl extracted as named local helper to keep renderControl short; behavior identical to Phase 8"
  - "renderStaleControl added as parallel named helper alongside renderRpmControl; no inlining into renderControl switch"
  - "VALID_RANGE_DETAIL built from MIN_STALE_DAYS/MAX_STALE_DAYS constants per UI-SPEC Copywriting Contract"
  - "currentStaleDays default-seeded with DEFAULT_STALE_DAYS (not null) to keep Plan 05 badge path synchronous"
  - "refreshCurrentStaleDays re-render gated on parsed.kind === 'object' (not 'static') — stale TTL only consumed by object-mode badge"
  - "background.js tsc error (Expected 4 args, got 3 on writeCache) is pre-existing from plan 10-03; not introduced by this plan"
metrics:
  duration_seconds: 660
  completed: "2026-05-22"
  tasks_completed: 1
  tasks_total: 1
  files_created: 0
  files_modified: 1
---

# Phase 10 Plan 04: stale: control prefix — spotlight controller wiring Summary

`stale:` control prefix wired into spotlight.js controller with `currentStaleDays` cache + `refreshCurrentStaleDays` helper; all five UI-SPEC Component 2 render states implemented via `renderStaleControl`; `renderRpmControl` extracted as named helper to make room.

## Tasks Completed

| Task | Name | Commit | Files |
|------|------|--------|-------|
| 1 | Wire stale: prefix into spotlight controller | 08edcd7 | extension/src/ui/spotlight.js |

## What Was Built

### extension/src/ui/spotlight.js (modified)

Six coordinated changes:

**1. Import** `getStaleDays`, `setStaleDays`, `DEFAULT_STALE_DAYS`, `MIN_STALE_DAYS`, `MAX_STALE_DAYS` from `../data/stale-pref.js` (plan 02 output).

**2. `currentStaleDays` state** declared inside `createSpotlight` after `currentTier`. `@type {number}`, seeded with `DEFAULT_STALE_DAYS` (3), never null. JSDoc explains the default-seed rationale: Plan 05's badge logic runs synchronously on every render; seeding avoids the null-narrowing dance and ensures a sensible TTL threshold even during the initial IDB read.

**3. `refreshCurrentStaleDays()` helper** — fire-and-forget, mirrors `refreshCurrentTier` exactly. Calls `getStaleDays(host)`, assigns result to `currentStaleDays`, then re-renders only when `parsed.kind === "object"` (not "static" — stale TTL is consumed only by object-mode badge logic in Plan 05).

**4. `open()` updated** to invoke `refreshCurrentStaleDays()` immediately after `refreshCurrentTier()`. One line added, no other change.

**5. `renderControl` refactored** — now a pure router:
- Moves the host-availability check before the prefix dispatch (shared by both helpers)
- Dispatches to `renderRpmControl(parsed, host)` for `rpm:` prefix
- Dispatches to `renderStaleControl(parsed, host)` for `stale:` prefix
- Falls through to "Unknown control" error row for any other prefix

**6. `renderRpmControl(parsed, host)` extracted** — identical Phase 8 behavior, new helper signature. JSDoc notes the extraction rationale.

**7. `renderStaleControl(parsed, host)` added** — implements all five render states from 10-UI-SPEC Component 2:

| Input | State | Title | Detail |
|-------|-------|-------|--------|
| `stale:` (bare) | info | `stale: {currentStaleDays}` | `default · 1..30 days` (only when value === DEFAULT_STALE_DAYS) |
| `stale:N` valid, in-flight | info | `stale: {N}` | `saving…` (U+2026 ellipsis) |
| `stale:N` valid, saved | ok | `stale: {N} · saved` | `""` |
| `stale:N` invalid | error | `Unsupported value: {raw}` | `Valid range: 1..30 days` |
| `stale:N` save failure | error | `Couldn't save stale TTL` | `{error.message}` |

The `Valid range: 1..30 days` detail is built as `"Valid range: " + MIN_STALE_DAYS + ".." + MAX_STALE_DAYS + " days"` per UI-SPEC Copywriting Contract — future range changes update the user-facing copy via constants.

Async-write protection pattern mirrors `renderRpmControl`: after `setStaleDays` resolves, re-parse current input and abort render if user has typed past `stale:N`. On success, also updates `currentStaleDays = n` so Plan 05's badge logic sees the new TTL immediately.

## Verification

`tsc --strict` over spotlight.js and all data-layer dependencies passes clean:
```
npx -p typescript tsc --allowJs --checkJs --noEmit --strict \
  extension/src/ui/spotlight.js \
  extension/src/data/stale-pref.js \
  extension/src/data/tier-pref.js \
  extension/src/data/object-search.js \
  extension/src/data/filter.js \
  extension/src/data/object-routes.js \
  extension/src/ui/listbox.js \
  extension/src/ui/dialog-dom.js \
  extension/src/ui/combobox.js \
  extension/src/ui/keymap.js \
  extension/src/ui/navigation.js \
  extension/src/data/index-loader.js
# → clean
```

Note: `tsc --strict extension/background.js` has a pre-existing error (`writeCache` called with 3 args instead of 4 — the function signature was updated in plan 10-03's `cache-db.js` changes and plan 10-03's `background.js` rewrite is in a different worktree in this same wave). This error pre-dates plan 10-04's changes.

Manual UAT (to be performed on a live Zendesk tenant — 8 branches from the plan's done criteria):
1. `stale:` → info row, `stale: 3`, detail `default · 1..30 days`
2. `stale:5` → info row `saving…` → ok row `stale: 5 · saved`
3. `stale:` again → info row, `stale: 5`, detail `1..30 days` (no `default ·`)
4. `stale:0` → error row, `Unsupported value: 0`, `Valid range: 1..30 days`
5. `stale:31` → error row, `Unsupported value: 31`, `Valid range: 1..30 days`
6. `stale:3.5` → error row, `Unsupported value: 3.5`, `Valid range: 1..30 days`
7. `stale:abc` → error row, `Unsupported value: abc`, `Valid range: 1..30 days`
8. Backspace past `stale:` → static-mode admin index reappears

## Deviations from Plan

**Structural deviation: `renderStaleControl` implemented as named local helper (matches plan intent).**

The plan's action item 5 described restructuring `renderControl` with an inline dispatch switch. The implementation extracted both `renderRpmControl` and `renderStaleControl` as named local helpers alongside `renderControl` — this matches the plan's item 8 suggestion and the CLAUDE.md "single-purpose helpers with intent-revealing names" convention. The plan explicitly noted: "Extract the existing rpm logic into a local helper `renderRpmControl` to keep `renderControl` itself short." Executed as described.

No other deviations.

## Known Stubs

None. `renderStaleControl` is fully wired to `getStaleDays`/`setStaleDays` from plan 02's `stale-pref.js`. `currentStaleDays` is consumed by this plan's control render path; Plan 05 will also consume it for the object-mode badge.

## Threat Flags

None — no new network endpoints, no auth paths, no file access patterns, no schema changes at trust boundaries. The `stale-pref.js` IDB (`zas-prefs:<host>`) was established in Phase 8 and is the existing storage surface.

## Self-Check: PASSED
