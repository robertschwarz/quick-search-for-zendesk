// @ts-check
"use strict";

import { moveHighlight as moveListboxHighlight } from "./listbox.js";
import { keyHandlers } from "./keymap.js";

/**
 * Wire the spotlight input to its keyboard and refilter behavior.
 *
 * State (filtered list, highlight index) lives in the spotlight controller's
 * closure, not here. We accept it through getter/setter callbacks so this
 * module remains agnostic about how the controller chooses to persist it.
 * The trade-off is one indirection per state read; in exchange, no shared
 * mutable state crosses module boundaries.
 *
 * The keymap is dispatched through a record (`keyHandlers`) keyed by
 * `KeyboardEvent.key` — see `keymap.js`. Anything not in the record falls
 * through unhandled, which is the desired behavior (typing letters into the
 * input is filtered through the `input` event below).
 */

/** @typedef {import("../data/index-loader.js").IndexEntry} IndexEntry */

/**
 * @typedef {Object} WireOpts
 * @property {HTMLInputElement} input
 *   The combobox input. We bind both `input` and `keydown` here.
 * @property {HTMLUListElement} listbox
 *   The listbox UL. Used by the highlight mover to apply `aria-selected`
 *   and `--active` class transitions.
 * @property {(q: string) => void} refilter
 *   Called on each `input` event. Spotlight's refilter rerenders the list.
 * @property {(i: number, opts: { newTab: boolean }) => void} selectAt
 *   Commit the row at index `i`. The spotlight controller's `selectAt`
 *   knows how to dispatch by row kind (navigate / autofill prefix /
 *   activate action), so the keymap goes through it for parity with
 *   the mouse path.
 * @property {() => IndexEntry[]} getFiltered
 *   Latest filtered list. Read fresh on each keypress because the user can
 *   trigger key handlers between filter ticks.
 * @property {() => number} getHighlight
 *   Current highlight index.
 * @property {(h: number) => void} setHighlight
 *   Update the highlight index. The listbox renderer uses this value on
 *   the next render.
 * @property {() => boolean} acceptSuggestion
 *   Accept the current ghost-prefix suggestion (if any). Returns true
 *   if a suggestion was applied, false if there was nothing to accept.
 *   The Tab handler in `keymap.js` calls this and consults the boolean
 *   to decide whether to `preventDefault` on the event.
 * @property {() => boolean} isToggleRowVisible
 *   Phase 9: whether the include-inactive toggle row is currently
 *   rendered. The Alt+I handler in `keymap.js` consults this to apply
 *   the D-13 symmetric-suppression rule — the shortcut only fires
 *   when the visible affordance is also present, so the kbd hint on
 *   the toggle row stays the discoverability surface.
 * @property {() => void} toggleIncludeInactive
 *   Phase 9: flip the include-inactive flag for the current session.
 *   The controller's implementation re-renders against the current
 *   input value so the listbox reflects the new state immediately.
 * @property {() => void} toggleCogMenu
 *   v1.1: open or close the Options popover anchored to the footer's
 *   Options button. The Ctrl/Cmd+`,` handler in `keymap.js` calls this
 *   so the keyboard shortcut and the clickable button share one
 *   implementation in the spotlight controller.
 */

/**
 * Build the keymap dispatch context. Extracted because constructing it
 * inline inside the keydown listener pushed nesting to three levels and
 * obscured the actual dispatch line.
 *
 * @param {KeyboardEvent} event
 * @param {WireOpts} opts
 * @returns {import("./keymap.js").KeyContext}
 */
const buildKeyContext = (event, opts) => {
  const filtered = opts.getFiltered();
  return {
    event,
    filtered,
    highlight: opts.getHighlight(),
    moveHighlight: (delta) => {
      const next = moveListboxHighlight(
        opts.listbox,
        opts.input,
        opts.getHighlight(),
        delta,
        filtered.length,
      );
      opts.setHighlight(next);
    },
    commit: (navOpts) => {
      opts.selectAt(opts.getHighlight(), navOpts);
    },
    acceptSuggestion: () => opts.acceptSuggestion(),
    isToggleRowVisible: () => opts.isToggleRowVisible(),
    toggleIncludeInactive: () => opts.toggleIncludeInactive(),
    toggleCogMenu: () => opts.toggleCogMenu(),
  };
};

/**
 * Bind the input + keydown listeners on the spotlight input.
 *
 * `input` -> refilter on every keystroke. `keydown` -> route through the
 * keymap, ignoring unrecognized keys so they reach the input normally.
 *
 * @param {WireOpts} opts
 * @returns {void}
 */
export const wireCombobox = (opts) => {
  opts.input.addEventListener("input", () => opts.refilter(opts.input.value));
  opts.input.addEventListener("keydown", (event) => {
    const handler = keyHandlers[event.key];
    if (handler === undefined) return;
    handler(buildKeyContext(event, opts));
  });
};
