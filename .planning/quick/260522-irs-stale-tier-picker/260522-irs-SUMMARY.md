---
quick_id: 260522-irs
slug: stale-tier-picker
status: complete
created: 2026-05-22
completed: 2026-05-22
follow_up_to: 260522-i7j
---

# Quick Task Summary — stale: tier picker

## What shipped (commit `d5a7318`)

Bare `stale:` now renders the same tier-picker UX as `rpm:` — selectable rows, "current" / "default" markers, rationale header. Continuous 1..30 range is replaced by a discrete `SUPPORTED_STALE_DAYS = [1, 3, 5, 7]`.

### Data layer (`extension/src/data/stale-pref.js`)

- `MIN_STALE_DAYS` / `MAX_STALE_DAYS` exports removed.
- `SUPPORTED_STALE_DAYS = Object.freeze([1, 3, 5, 7])` exported.
- `isValidStaleDays` rewritten as a `typeof === "number"` guard + membership check.
- `setStaleDays` throw message now lists the supported set verbatim ("zas: stale TTL must be one of 1, 3, 5, 7 days").
- `DEFAULT_STALE_DAYS = 3` unchanged (and is now an explicit member of the supported set; the JSDoc records that invariant).

### Controller (`extension/src/ui/spotlight.js`)

- Import line swapped: `SUPPORTED_STALE_DAYS` in, `MIN_STALE_DAYS` / `MAX_STALE_DAYS` out.
- `SUPPORTED_STALE_DAYS_DISPLAY` literal added next to `SUPPORTED_TIERS_DISPLAY`.
- `renderStaleControl` bare branch rewritten to mirror `renderRpmControl`:
  - One plain row per supported day count.
  - Section text shows `current` / `default` markers.
  - `onActivate` runs `setStaleDays`, updates `currentStaleDays`, re-renders only if still on bare `stale:` (async-write protection).
  - Highlight preselected to the current value's index (falls back to DEFAULT_STALE_DAYS index, then 0).
  - `renderControlHeader` rationale: "Show a Stale badge when a search cache is older than N days, prompting a rebuild. Lower values catch admin changes sooner at the cost of more rebuild prompts; the default (3) balances both."
- Invalid-value row copy updated: `Valid options: 1, 3, 5, 7 days` (was `Valid range: 1..30 days`).
- Valid-value branch unchanged — the existing in-flight → ok-or-error transition still runs; `setStaleDays` now rejects any non-supported value at the write boundary as the secondary validation gate.

## Files changed

| File | Change |
|------|--------|
| `extension/src/data/stale-pref.js` | Discrete supported set; membership validator; updated throw message |
| `extension/src/ui/spotlight.js` | Tier-picker bare branch; rationale header; copy updates; import swap |

## Verification

- `tsc --allowJs --checkJs --noEmit --strict` clean across the changed files plus the broader source set.

UAT in browser, both themes:
- `stale:` → 4 selectable rows visible (1, 3, 5, 7) with the current value preselected; "default" mark on row 3, "current" mark on the active row; rationale header reads above the rows.
- Click `stale:5` → save runs, picker re-renders with "current" mark on 5.
- Type `stale:2` → error row with "Valid options: 1, 3, 5, 7 days".
- Type `stale:5` directly → in-flight → ok row with `stale: 5 · saved`.
- Cogwheel ► Options ► `stale:` still routes correctly into the picker (single-source-of-truth registry kept intact).

## Notes

The 10-UI-SPEC document still describes the original continuous 1..30 range — left unmodified by this quick task. UI-SPEC.md is a frozen design contract for a completed phase; the discrete-picker pivot is a v1.1 UAT-driven amendment recorded here rather than as a UI-SPEC revision. Future work that builds on stale: should refer to `SUPPORTED_STALE_DAYS` in the code as canonical.
