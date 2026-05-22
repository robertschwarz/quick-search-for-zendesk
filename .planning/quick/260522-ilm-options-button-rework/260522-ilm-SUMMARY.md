---
quick_id: 260522-ilm
slug: options-button-rework
status: complete
created: 2026-05-22
completed: 2026-05-22
follow_up_to: 260522-i7j
---

# Quick Task Summary — Options button rework

Follow-up to `260522-i7j` that addressed three UAT findings on the
cogwheel-style settings button.

## What shipped (single commit: `708b2fc`)

### 1. Visual rework — kbd-chip hint group instead of tiny ⚙

`dialog-dom.js#buildFooterCog` now builds the button as
`[mod][,] Options` using the same `buildKbd` helper as the right-side
keyboard hints. The unicode gear glyph is gone — the keyboard caps and
the literal "Options" label are now the affordance. `aria-label` set
to "Options" (was "Settings"). On Mac the mod-glyph chip shows `⌘`,
elsewhere `Ctrl`, matching the existing platform-aware pattern used
for the New Tab hint.

`spotlight.css#.zas-footer__cog` selector restyled: 28px height, 0
8px padding, 6px flex gap, `border-radius: 6px`, transparent
background, hover/focus/aria-expanded paint `--zas-row-hover`. The
old 22×22 fixed-size rules (width, height, font-size 14px,
transform: translateY(0.5px)) are gone.

### 2. Ctrl/Cmd+, keyboard shortcut

`combobox.js`: `WireOpts` and `KeyContext` typedefs gain a
`toggleCogMenu: () => void` property.

`keymap.js`: new `","` dispatch entry. Guard rules:
- Rejects when `altKey` or `shiftKey` are held.
- Requires **exactly one** of `ctrlKey` or `metaKey` (the `===`
  guard rejects both-zero and both-one — the latter is the rare case
  where the user holds Ctrl+Cmd+, together).
- `preventDefault` to suppress the browser-preferences default on
  Cmd+,. On some Chromium builds the browser may still intercept
  before the event reaches the iframe; a comment documents the
  tradeoff and a future rebind option if it surfaces in practice.

`spotlight.js`: `toggleCogMenuRef` is a closure-scoped mutable that
`wireCogwheel` assigns when the menu is built. `buildDialog` plumbs
it into the `wireCombobox` opts as `toggleCogMenu`.

### 3. Click-on-select no longer closes the modal

Root cause: menu items selected on `mousedown` with `preventDefault`.
That hid the popover before `mouseup` fired, and the synthesized
`click` event then bubbled to the dialog. With the popover gone, the
cursor coordinates often landed over a "barren" region of the dialog
(below the listbox content, above the footer), making `event.target`
resolve to the `<dialog>` itself — which is exactly what the
backdrop-dismiss listener watches for (`if (e.target === d) close()`).

Fix: switch menu-item selection from `mousedown` to `click`. With
`click`, the event target is pinned to the `<li>` regardless of
cursor drift, and an explicit `e.stopPropagation()` blocks the
dialog's listener as a belt-and-braces guard. The button's own click
handler also gets `stopPropagation` so toggling the popover never
trips backdrop-dismiss.

Keyboard activation inside the popover (Enter/Space on a focused
item) calls `items[activeIdx].click()` instead of dispatching a
synthetic `MouseEvent("mousedown")`, keeping the keyboard and mouse
paths on one code branch.

## Files changed

| File | Change |
|------|--------|
| `extension/src/ui/dialog-dom.js` | `buildFooterCog` builds kbd-chip group + label; aria-label "Options" |
| `extension/src/ui/spotlight.js` | `wireCogwheel`: click+stopPropagation selection; expose `toggleCogMenuRef`; thread into wireCombobox opts |
| `extension/src/ui/combobox.js` | WireOpts + KeyContext gain `toggleCogMenu`; passed through |
| `extension/src/ui/keymap.js` | New `","` handler with strict modifier guard |
| `extension/spotlight.css` | `.zas-footer__cog` restyled as hint-chip with 28px hit area |

## Verification

- `tsc --allowJs --checkJs --noEmit --strict` clean across the changed files plus the broader source set.

UAT in browser, both themes:
- Options chip visible in footer left; ~70px wide × 28px tall hit area.
- Click → popover opens, modal stays open.
- Click `rpm:` → input becomes `rpm:`, tier picker renders, popover closes, modal stays open, focus returns to input.
- Click `stale:` → input becomes `stale:`, current TTL row renders, modal stays open.
- Ctrl+, (Win/Linux) / Cmd+, (Mac) with input focused → popover toggles open/closed; preventDefault suppresses any browser preferences default.
- Escape inside open popover → closes, focus returns to Options button.
- Click outside menu (not on backdrop) → popover closes, modal stays open.
- Click on backdrop → modal closes (intentional — unchanged behavior).
