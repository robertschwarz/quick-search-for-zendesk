---
quick_id: 260522-j1r
slug: picker-only-settings
status: complete
created: 2026-05-22
completed: 2026-05-22
follow_up_to: 260522-irs
---

# Quick Task Summary — Picker-only settings + "Select" footer hint

## What shipped (commit `b0870f5`)

### 1. Picker-only `rpm:` and `stale:` (no auto-save on typed input)

`renderRpmControl` and `renderStaleControl` in `extension/src/ui/spotlight.js` were three-branch trees (bare / valid-typed / invalid-typed). The valid-typed branch ran `setTier(host, tier)` / `setStaleDays(host, n)` on every keystroke; the invalid branch rendered an error row.

Both helpers collapse to a single picker render:

- Always render the tier rows (SUPPORTED_TIERS for rpm, SUPPORTED_STALE_DAYS for stale).
- Preselect `highlight` to: typed N (if a finite number AND a member of the supported set), else the current cached value's index, else the default's index, else 0.
- Save runs only from `onActivate` — click on a row or arrow-key + Enter.
- The "Unsupported value" error rows are gone; unrecognised typed values silently fall through to the current preselection.

Net effect: `rpm:400` no longer saves on every keystroke. The user sees the picker with 400 preselected and confirms with Enter (or clicks).

Dropped two now-dead locals: `SUPPORTED_TIERS_DISPLAY` and `SUPPORTED_STALE_DAYS_DISPLAY` (only consumers were the removed error rows). A comment block explains why and points future error-row callers at the canonical source arrays.

### 2. Footer "Open Link" → "Select" on settings rows

`buildHint(keys, label)` in `extension/src/ui/dialog-dom.js` now returns `{ root, label }` instead of just the root span — callers that need to mutate the label text can hold a direct ref. `buildFooter` captures the open-hint's label span and exposes it as `openHintLabel`. `buildDialogElements` threads it through.

In `spotlight.js`:

- `let openHintLabel: HTMLSpanElement | null = null` closure ref, assigned in `buildDialog` from `built.openHintLabel`.
- `refreshOpenHintLabel()` helper reads `filtered[highlight]?.kind` + `onActivate` to decide:
  - `kind === "plain"` AND `typeof onActivate === "function"` → `"Select"` (the tier-picker rows match this signature)
  - anything else → `"Open Link"`
- Called from end of `refilter` (covers initial render after every input change) and from `setHighlight` (covers arrow-key navigation in the listbox).

JSDoc on the helper documents the heuristic and flags that a future non-settings reuse of `kind: "plain"` would require introducing a dedicated `kind: "setting"` variant.

## Files changed

| File | Change |
|------|--------|
| `extension/src/ui/spotlight.js` | renderRpmControl + renderStaleControl collapsed to picker-only; refreshOpenHintLabel helper; openHintLabel ref + wiring |
| `extension/src/ui/dialog-dom.js` | buildHint returns {root, label}; buildFooter exposes openHintLabel; buildDialogElements threads it through |

`+173 / -270` net — most of the diff is removed (auto-save branches + error rows + their JSDoc).

## Verification

- `tsc --allowJs --checkJs --noEmit --strict` clean across the changed files plus the broader source set.

UAT in browser, both themes:
- Type `rpm:` → picker; current preselected; footer hint shows "⏎ Select".
- Type `rpm:400` → picker with 400 preselected; no save fires; footer "⏎ Select".
- Enter → save runs; picker re-renders with "current" mark on 400.
- Type `rpm:99` → picker; current still preselected (99 not in supported set).
- Arrow-down to a regular row (after typing a static query) → footer flips to "⏎ Open Link".
- Same flow on `stale:` / `stale:N`.
- Backspace from `rpm:400` to `rpm:` and back → preselection follows correctly.

## Notes

- The async-write protection block that re-parsed `input.value` after `setStaleDays`/`setTier` resolved is simplified: with picker-only flow, the only state-change after a save is the `current` marker shift, so the only race is "user typed past the control prefix entirely". A single `parseQuery(input.value).kind === "control" && .prefix === <expected>` check is sufficient.
- `renderControlInfoRow` is still imported and used by `renderControl`'s tenant-host-unavailable and unknown-control error branches — kept.
