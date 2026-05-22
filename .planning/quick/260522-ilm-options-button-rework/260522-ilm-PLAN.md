---
quick_id: 260522-ilm
slug: options-button-rework
status: complete
created: 2026-05-22
follow_up_to: 260522-i7j
---

# Quick Task — Options button rework

## Context

Three UAT findings on the cogwheel shipped in `260522-i7j`:

1. **Icon too small / hard to click.** 22×22 button with a unicode glyph is a poor hit target.
2. **Missing keyboard shortcut.** Discovery affordance should expose `Ctrl/Cmd+,` inline so the binding and the button live together.
3. **Click-on-select closes the dialog.** Menu-item `mousedown` hid the popover before `mouseup` fired; the synthesized `click` then bubbled to the dialog backdrop with `target === dialog`, tripping the dismiss listener.

## Tasks

### Task 1 — Rework button visual + binding

`dialog-dom.js`: replace ⚙ glyph with a kbd-chip group — `[Ctrl][,] Options` (or `[⌘][,] Options` on Mac) — built from the same `buildKbd` helper used by the right-side hints. 28px height + 8px horizontal padding for hit area.

`spotlight.css`: cog selector restyled as a hint chip — flex row, gap 6px, transparent background, hover/focus/aria-expanded paint background with `--zas-row-hover`. The ⚙-specific sizing (`width/height: 22px`, `transform: translateY(0.5px)`) is gone.

### Task 2 — Add Ctrl/Cmd+, keyboard shortcut

`combobox.js`: add `toggleCogMenu` to `WireOpts` and `KeyContext`.

`keymap.js`: new `,` handler. Guards on **exactly one** of `ctrlKey` / `metaKey` (rejects shift/alt and both-mods together) so the binding is unambiguous across platforms and doesn't collide with chorded combos. `preventDefault` so Cmd+, doesn't open the browser preferences dialog in iframe context (browser may still intercept on some platforms — acceptable tradeoff for matching user convention).

`spotlight.js`: expose `toggleCogMenuRef` from the closure; wire it into the `wireCombobox` opts.

### Task 3 — Fix close-modal on select

`spotlight.js wireCogwheel`: switch menu-item selection from `mousedown` to `click`. Call `e.stopPropagation()` so the dialog's backdrop-dismiss listener (which fires on `click` with `target === dialog`) cannot trip after the popover hides mid-event. Same `stopPropagation` on the button click handler.

The fix also avoids the original `mousedown`-fires-before-mouseup race where the cursor coordinates could end up over a "barren" dialog region after the menu vanished. With `click` selection the event target is pinned to the `<li>`.

## Verify

- `tsc --strict` clean.
- Click Options chip → popover opens, modal stays open.
- Click `rpm:` / `stale:` → input fills, popover closes, modal stays open, input focused.
- Press Ctrl+, (or Cmd+, on Mac) with input focused → popover toggles open/closed.
- Escape inside open popover → closes, focus returns to Options button.
- Outside-click closes popover; backdrop-click still closes the dialog (intentional).
- Hit area: chip is ~70px wide × 28px tall, easy to click.
- Both themes.

## Done

- Commit `708b2fc`.
- SUMMARY.md captures the rework rationale.
- STATE.md table updated.
