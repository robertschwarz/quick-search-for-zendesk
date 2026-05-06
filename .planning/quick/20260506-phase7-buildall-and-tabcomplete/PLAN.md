---
slug: phase7-buildall-and-tabcomplete
status: in-progress
created: 2026-05-06
---

# Phase 7 follow-ups

Two parked items from the phase-7 follow-ups memory, addressed together.

## 1. Build-all row visual rework

**Problem:** the "Build all object caches" row currently renders as a `.zas-row--action` (boxed card with border, prominent typography). Pinned at top of every static-mode result list, it competes visually with admin-page results and feels too loud.

**Fix:**
- Add `kind: "utility"` field to `IndexEntry` and a `.zas-row--utility` CSS class — single-line, no card, smaller font, no background fill. Same hover/active highlight semantics as a normal row.
- Mark the build-all entry as `kind: "utility"` in `renderedBuildAllRow()`.
- Hide the row when the user is actively searching (`q.trim().length > 0`) UNLESS a build-all is currently in flight (so progress stays visible regardless of query).
- In cold-open (empty input), the utility row is the very first list item; the user can ArrowDown to it just like before.

## 2. Prefix tab-autocomplete

**Problem:** to enter object-search mode the user must type the full prefix (`trigger:`) or ArrowDown to a discovery row. Both are more keystrokes than a tab-complete.

**Fix:**
- Wrap `.zas-input` in a `.zas-input-wrap` container; add a sibling `.zas-input-ghost` with two children: a transparent `__filler` span (width-matches the typed text) and a muted `__suffix` span showing the rest of the matching prefix + `:`.
- On every `refilter`, compute suggestion: if static-mode AND input is `^[a-z]+$` AND some `ROUTES` key starts with that input → set ghost; else clear ghost.
- Add `Tab` handler to `keyHandlers`: if `acceptSuggestion()` returns true, prevent default. Otherwise Tab falls through (default browser behavior).
- `acceptSuggestion()` writes the full matching prefix + `:` into the input and refilters.

## Files touched

- `extension/src/data/index-loader.js` — extend `IndexEntry` typedef
- `extension/src/ui/listbox.js` — `kind === "utility"` branch in `buildRow`
- `extension/src/ui/dialog-dom.js` — input wrap + ghost element
- `extension/src/ui/spotlight.js` — ghost state, conditional build-all visibility
- `extension/src/ui/combobox.js` — thread `acceptSuggestion` through wire opts
- `extension/src/ui/keymap.js` — `Tab` handler
- `extension/spotlight.css` — utility row + ghost styles

## Out of scope

- Any change to the build-all flow itself (still kicks off `zas-cache-build-all`).
- Multi-prefix suggestion cycling (Tab once = first match; no Shift+Tab to cycle).
- Suggestion when colon is already present (`trigger:fo` → no ghost; user is already in object mode).
