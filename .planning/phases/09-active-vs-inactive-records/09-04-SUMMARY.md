---
phase: 09-active-vs-inactive-records
plan: 04
subsystem: ui
tags: [ui, listbox, css, accessibility, phase-09]
requires:
  - extension/src/ui/listbox.js (existing buildRow, renderListbox, renderEmptyState)
  - extension/spotlight.css (existing theme token blocks)
provides:
  - listbox.js renderToggleRow named export
  - buildRow inactive param (5th positional)
  - renderListbox inactiveFlags + inactiveCount params (7th/8th positional)
  - renderEmptyState inactiveCount param (4th positional)
  - CSS tokens --zas-badge-inactive-bg + --zas-badge-inactive-fg in both themes
  - CSS classes .zas-row__badge--inactive + .zas-control-row--toggle + .zas-control-row__hint
affects:
  - extension/src/ui/spotlight.js (Plan 05 — will wire renderToggleRow + pass inactiveFlags/inactiveCount)
tech_stack:
  added: []
  patterns:
    - parallel-array flag (inactiveFlags) for per-row metadata without polluting IndexEntry typedef
    - control-row variant pattern (extends Phase 8 .zas-control-row--info/--ok/--error)
key_files:
  created:
    - .planning/phases/09-active-vs-inactive-records/09-04-SUMMARY.md
  modified:
    - extension/src/ui/listbox.js
    - extension/spotlight.css
decisions:
  - inactive flag delivered as parallel array (inactiveFlags) rather than mutated IndexEntry — keeps the static admin-index typedef in index-loader.js semantically clean
  - renderEmptyState branches on inactiveCount > 0 internally (caller passes count, not pre-formatted message) so the singular/plural copy lives in one place
  - renderToggleRow returns the LI it created so Plan 05's controller can scrollIntoView if needed; calling code may discard
metrics:
  duration_minutes: 8
  completed: 2026-05-22
  tasks_completed: 2
  files_modified: 2
---

# Phase 09 Plan 04: Inactive badge + toggle-row render paths + CSS Summary

Land the visual + DOM side of Phase 9 per `09-UI-SPEC.md`: inline "Inactive" badge for `active===false` rows, new `.zas-control-row--toggle` with OFF/ON/keyboard-highlighted states, modified empty-state copy when zero active matches + N inactive hidden, two new CSS tokens per theme. Render paths + CSS only — controller state, Alt+I keymap, and the actual wiring decisions live in Plan 05.

## What Shipped

### Updated signatures (extension/src/ui/listbox.js)

```javascript
export const buildRow = (entry, index, isActive, onSelect, inactive = false)
  → HTMLLIElement
// Emits <span class="zas-row__badge zas-row__badge--inactive"
//   aria-label="inactive">Inactive</span> between label and section
//   when inactive === true. Active rows get NO badge (UI-SPEC).

export const renderListbox = (
  listbox, input, entries, activeIdx, onSelect, emptyMessage,
  inactiveFlags?,   // ReadonlyArray<boolean> — parallel to entries
  inactiveCount = 0 // number — hidden inactive matches for empty state
) → void
// Forwards inactiveFlags?.[i] ?? false into buildRow.
// Forwards inactiveCount into renderEmptyState.

const renderEmptyState = (listbox, input, message, inactiveCount = 0) → void
// inactiveCount > 0 overrides `message` with the UI-SPEC copy:
//   "No active matches — N inactive hidden (Alt+I to include)"
// (singular form for N=1, em-dash U+2014).

export const renderToggleRow = (listbox, opts) → HTMLLIElement
// opts: { on: boolean, isHighlighted: boolean, onToggle: () => void }
// Builds <li class="zas-control-row zas-control-row--toggle"
//   role="option" aria-selected aria-pressed
//   data-zas-toggle="include-inactive">
//   <span class="zas-control-row__label">…</span>
//   <span class="zas-control-row__hint">
//     <kbd class="zas-kbd">Alt</kbd><kbd class="zas-kbd">I</kbd>
//   </span>
// </li>
// OFF copy: "Show inactive records too"
// ON  copy: "✓ Showing inactive records" (U+2713 prefix)
```

### New CSS tokens (extension/spotlight.css)

Light theme block:
```css
--zas-badge-inactive-bg: rgba(0, 0, 0, 0.08);
--zas-badge-inactive-fg: #6b7280;
```

Dark theme block:
```css
--zas-badge-inactive-bg: rgba(255, 255, 255, 0.08);
--zas-badge-inactive-fg: #9ca3af;
```

### New CSS classes

- `.zas-row__badge--inactive` — inline-flex pill, 4px 8px padding, 4px border-radius, 11px / 600 weight, letter-spacing 0.02em, token-backed bg/fg
- `.zas-row--active .zas-row__badge--inactive` (+ aria-selected variant) — white-on-accent override for keyboard-highlighted rows
- `.zas-control-row--toggle` — base flex layout, 10px 16px padding, border-bottom, muted text (OFF state)
- `.zas-control-row--toggle:hover` — hover surface
- `.zas-control-row--toggle.zas-control-row--toggle-on` — ON state (`--zas-row-hover` bg, `--zas-fg` text)
- `.zas-control-row--toggle.zas-row--active` (+ aria-selected variant) — accent override for keyboard highlight
- `.zas-control-row__hint` — right-side kbd cluster (inline-flex, 6px gap)
- `.zas-control-row--toggle.zas-row--active .zas-kbd` (+ aria-selected variant) — kbd legibility against accent

## Commits

| Task | Hash    | Description |
| ---- | ------- | ----------- |
| 1    | ad95d7e | feat(09-04): badge + toggle-row + empty-state branches in listbox.js |
| 2    | bcf8984 | feat(09-04): badge + toggle-row CSS + two new theme tokens |

## Verification

- `npx -p typescript tsc --allowJs --checkJs --noEmit --strict extension/src/ui/listbox.js extension/src/ui/spotlight.js extension/src/ui/combobox.js` → exit 0
- `grep "zas-badge-inactive" extension/spotlight.css` → 4 hits (2 tokens × 2 themes)
- `grep "zas-control-row--toggle" extension/spotlight.css` → multiple hits (base + hover + ON + 2 highlighted variants + 2 kbd-override variants)
- `grep "renderToggleRow" extension/src/ui/listbox.js` → present as named export
- `git diff --stat` showed +174/-5 in listbox.js, +78/-0 in spotlight.css (additive only for CSS; listbox edits localized to buildRow + renderListbox + renderEmptyState regions + new renderToggleRow block)
- `moveHighlight`, `renderControlInfoRow`, `renderControlHeader`, `renderBuildProgress`, `renderObjectMeta` function bodies unchanged (visual diff confirms only signatures touched were the three listed in the plan)

## Deviations from Plan

None — plan executed exactly as written. UI-SPEC copy, ARIA wiring, CSS values, signature order, and default-zero parameter shape all match the plan.

## Worktree Note

Spawn-time worktree HEAD pointed at `main` rather than the phase branch `gsd/v1.1-cache-search-fixes` which holds the planning artifacts. Reset the worktree branch to the phase branch tip before executing — the worktree branch had no commits of its own to lose. Per-task commits land on the worktree branch as designed.

## Plan 05 Hand-off

Plan 05 (controller wiring) will:

1. Maintain session-scoped `includeInactive` boolean in spotlight.js, default `false`, reset on every spotlight open (default-secure per CONTEXT D-3).
2. Compute `inactiveFlags` parallel array and `inactiveCount` from cache hits before calling `renderListbox`.
3. Call `renderToggleRow(listbox, { on, isHighlighted, onToggle })` BEFORE `renderListbox` when route participates AND `inactiveCount > 0`.
4. Wire `Alt+I` into the keymap to flip `includeInactive` + re-render.
5. Plumb the toggle row's highlight position into `moveHighlight` (it counts as a `role="option"` row — `collectRows` already picks up `.zas-row` only, so the toggle row needs the `zas-row--active` class added/removed by the controller, or `collectRows` needs widening). Decision deferred to Plan 05 author.

## Self-Check: PASSED

- extension/src/ui/listbox.js: FOUND
- extension/spotlight.css: FOUND
- Commit ad95d7e: FOUND
- Commit bcf8984: FOUND
- renderToggleRow exported: FOUND (grep confirmed)
- .zas-row__badge--inactive selector: FOUND
- .zas-control-row--toggle selector: FOUND
- Both light + dark --zas-badge-inactive-bg/-fg: FOUND (4 matches)
- tsc --strict on listbox.js + spotlight.js + combobox.js: exit 0
