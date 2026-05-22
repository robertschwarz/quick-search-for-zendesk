---
phase: 09-active-vs-inactive-records
plan: 03
subsystem: data-layer
tags: [filter, active, partition, search]
requires:
  - 09-01  # ObjectRecord.active optional field, pickActive normalizer
provides:
  - partitionByActive  # extension/src/data/object-search.js
affects:
  - extension/src/data/object-search.js
tech-stack:
  added: []
  patterns: ["single-pass partition", "JSDoc strict typedef-import"]
key-files:
  created: []
  modified:
    - extension/src/data/object-search.js
decisions:
  - "Reuse filter.js tokenize/entryMatchesAllTokens instead of duplicating substring logic — keeps two filter call sites consistent."
  - "Strict `item.active === false` check (not `!item.active`) — protects non-participating routes (undefined active) from being miscounted as inactive (D-04)."
  - "parseQuery left untouched — no includeInactive flag, no parser branch (D-09). Active/inactive is a filter concern, not a parsing concern."
  - "Route parameter kept on the signature (currently unused, eslint-ignored) — reserved for future per-route match-field tweaks; documented so future contributors don't drop it."
metrics:
  duration: "~5 min"
  completed: "2026-05-22"
  tasks: 1
  files_changed: 1
---

# Phase 09 Plan 03: partitionByActive helper Summary

Add `partitionByActive(items, query, route)` to `extension/src/data/object-search.js` — single O(n) pass returning `{active: ObjectRecord[], inactiveCount: number}`. Powers Phase 9's STATE-01 (active-by-default) + STATE-04 (count without extra API call).

## Function Signature

```javascript
/**
 * @param {ObjectRecord[]} items
 * @param {string} query
 * @param {ObjectRoute} route  (currently unused — reserved for per-route tweaks)
 * @returns {ActivePartition}  ({ active: ObjectRecord[], inactiveCount: number })
 */
export const partitionByActive = (items, query, route) => { ... };
```

## Behaviour

| Case                                | Active                    | inactiveCount |
| ----------------------------------- | ------------------------- | ------------- |
| `active: true` row matches query    | pushed                    | unchanged     |
| `active: false` row matches query   | NOT pushed                | +1            |
| `active: undefined` row matches     | pushed (non-participating)| unchanged     |
| Empty/whitespace query              | all `active !== false`    | counts `false`|
| Digit-only query                    | exact id match            | exact id `false` counted |
| Multi-token AND match               | substring AND over name   | substring AND over name |

## Single-pass enforcement

- One `for...of` loop over `items`.
- No `items.filter(...)` / `items.map(...)` over the cached list — confirmed via `grep -c "items.filter\|items.map"` → 0.
- No second pass to count inactive — `inactiveCount` is incremented in the same loop. The inactive row list is intentionally NOT returned (D-11: UI only needs the count for the toggle-row + empty-state copy).

## Implementation Notes

- Reuses `tokenize` + `entryMatchesAllTokens` from `./filter.js` (single-argument shape `{label: name, url: "", section: ""}`). Identical match semantics to the existing `filterObjectItems` in `spotlight.js`.
- `parseQuery` body byte-for-byte unchanged — verified with `diff` against `HEAD~1` before commit. D-09 enforced.
- Helper is pure (no DOM, no IDB, no fetch). Node-testable. Behavioural smoke-tested inline during execution:
  - substring active+inactive split → pass
  - inactive non-matching not counted → pass
  - non-participating shape (no `active` key) → pass
  - empty query → pass
  - digit-only query → pass
  - whitespace-only query → pass
  - multi-token AND match → pass

## Deviations from Plan

None — plan executed exactly as written. The plan called out the `route` parameter as currently-unused; flagged with an `eslint-disable-next-line no-unused-vars` comment so a future contributor sees the intent rather than silently dropping it.

## Verification

- `npx -p typescript tsc --allowJs --checkJs --noEmit --strict extension/src/data/object-search.js extension/src/data/filter.js extension/src/data/object-routes.js` → exit 0.
- `grep -c "export const partitionByActive" extension/src/data/object-search.js` → 1.
- `grep -c "items.filter\|items.map" extension/src/data/object-search.js` → 0 (single-pass gate).
- `diff` of `parseQuery` body before/after → identical (D-09 gate).
- 7/7 inline behaviour cases pass.

## Downstream Wiring (Plan 05)

`spotlight.js renderObject` will:

1. Import `partitionByActive` from `./data/object-search.js`.
2. Replace the existing local `filterObjectItems(cache.items, query, route)` call with `partitionByActive(cache.items, query, route)`.
3. Map `active` rows through the local `wrapObjectItem(it, route)` for listbox rendering.
4. Use `inactiveCount` to drive the toggle-row + empty-state copy per D-12.

## Commits

- `74f0c25` — feat(09-03): add partitionByActive helper to object-search.js

## Self-Check: PASSED

- `[ -f extension/src/data/object-search.js ]` → FOUND
- `git log --oneline | grep 74f0c25` → FOUND
- tsc strict → exit 0
- single-pass grep gate → 0 matches
- behaviour smoke-tests → 7/7 pass
