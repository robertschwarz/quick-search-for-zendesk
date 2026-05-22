---
quick_id: 260522-i7j
slug: footer-cogwheel-stale-on-rebuild-all
status: complete
created: 2026-05-22
completed: 2026-05-22
---

# Quick Task Summary — Footer cogwheel + stale on Rebuild-all

## What shipped

Two coordinated UI extensions surfaced from Phase 10 UAT.

### Task 1 — Stale badge on the Rebuild-all utility row

`IndexEntry` now carries an optional `isStale` flag. `buildRow` renders the existing `staleBadgeSpan()` inside the row's `.zas-row__trailing` wrapper when set — same visual treatment as object-mode meta rows. `renderedBuildAllRow` computes `isStale: computeIsStale(mostRecentBuiltAt())` so the static-mode "Rebuild all search caches" row gets the amber badge whenever the most-recent cached object type is older than `currentStaleDays`. Cold caches stay un-badged because `computeIsStale(null)` returns `false`.

Commit: `e6c058f` feat(260522-i7j): stale badge on Rebuild-all utility row

### Task 2 — Footer cogwheel + control-prefix popover

Added a ⚙ button to the dialog footer's left side. Clicking opens a popover anchored above the button listing every control prefix (`rpm:`, `stale:` today; auto-extends as registry grows). Selecting an item fills `<prefix>:` into the searchbar, dispatches an `input` event so the existing combobox handler routes into control mode, and closes the popover.

Key design choices:
- **Single source of truth:** `controlPrefixNames` is exported from `object-search.js` as `Object.freeze(Object.keys(CONTROL_PREFIXES))`. The UI builds the menu from this — adding a new prefix in the registry automatically populates the menu.
- **Unicode glyph (`⚙`, U+2699):** Matches the existing keyboard-hint idiom (⌘ / ⏎ / ↑ / ↓), so no SVG asset or third-party icon library is needed (vanilla constraint).
- **ARIA:** `aria-haspopup="menu"` + `aria-expanded` on the button, `role="menu"` / `role="menuitem"` on the popover, roving `tabindex="-1"` on items.
- **Keyboard:** ArrowUp/Down navigate, Enter/Space select, Escape closes and returns focus to the button.
- **Outside-click:** capture-phase `mousedown` listener on `document` closes the popover; skipped when target is inside the cog wrap or menu.
- **CSS:** Footer flips from `justify-content: flex-end` to `space-between` so the cog claims the left and the hint group stays pinned right. Popover anchors with `position: absolute; bottom: calc(100% + 6px); left: 0` so it opens upward from the footer. Both light and dark theme tokens covered.

Commit: `70fc3a8` feat(260522-i7j): footer cogwheel popover for control-prefix discovery

## Files changed

| File | Change |
|------|--------|
| `extension/src/data/index-loader.js` | Add `isStale?: boolean` to `IndexEntry` typedef |
| `extension/src/ui/listbox.js` | `buildRow` renders stale badge in trailing wrapper when `entry.isStale === true` |
| `extension/src/ui/spotlight.js` | `renderedBuildAllRow` sets `isStale`; new `wireCogwheel` controller; cog wired in `buildDialog`; import of `controlPrefixNames` |
| `extension/src/data/object-search.js` | Export `controlPrefixNames` (frozen array, registry order) |
| `extension/src/ui/dialog-dom.js` | `buildFooterCog` helper; `buildFooter` returns `{footer, cogButton, cogMenu}`; `buildDialogElements` threads refs |
| `extension/spotlight.css` | Footer `flex-end` → `space-between`; `.zas-footer__cog` button + `.zas-footer__cog-menu` popover styles (both themes) |

## Verification

`tsc --allowJs --checkJs --noEmit --strict` clean across all changed files plus the broader source set.

UAT (browser, both themes):
- ⚙ button visible in footer, no layout shift on the hint group.
- Click ⚙ → popover opens with two items (`rpm:`, `stale:`).
- Click `rpm:` → input becomes `rpm:`, tier picker renders, popover closes.
- Click `stale:` → input becomes `stale:`, current TTL row renders, popover closes.
- Escape closes popover, focus returns to ⚙.
- Click outside menu closes popover.
- ArrowUp/Down roves between items; Enter selects.
- Build-all row shows amber `Stale` badge when set `stale:1` + cache > 24h.
- Cold cache → no badge on Rebuild-all row.

## Follow-ups

- This quick task also closes the Phase 10 UAT gap (DIFF-03 visibility on the build-all row). The Phase 10 human-verify checkpoint can be marked approved.
