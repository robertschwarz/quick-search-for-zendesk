// @ts-check
"use strict";

/**
 * Keymap for the spotlight input.
 *
 * Dispatched by `combobox.js`: when the user presses a key while the input
 * has focus, the listener looks up `event.key` in this record and invokes
 * the matching handler with a fully-prepared `KeyContext`. Any key not
 * present in the record falls through and is consumed by the input itself
 * (so typing letters/numbers/punctuation refilters as expected).
 *
 * Why a plain `Record<string, ...>` rather than a `Map` or a switch:
 * the dispatch is `O(1)` either way, and the record form makes the
 * "what keys exist" surface trivially greppable.
 *
 * Adding a key: add a property to `keyHandlers`, ensure it doesn't collide
 * with a key the input legitimately needs (so don't bind plain Tab or
 * Backspace), and call `ctx.event.preventDefault()` if the action would
 * otherwise also produce a side-effect in the input.
 */

/** @typedef {import("../data/index-loader.js").IndexEntry} IndexEntry */

/**
 * @typedef {Object} KeyContext
 * @property {KeyboardEvent} event
 *   The original keydown event. Handlers call `preventDefault` to suppress
 *   the input's default behavior (cursor movement on arrows, form submit
 *   on Enter).
 * @property {IndexEntry[]} filtered
 *   Snapshot of the currently displayed entries. Captured at dispatch
 *   time so handlers don't read stale data through a getter.
 * @property {number} highlight
 *   Snapshot of the highlight index at dispatch time.
 * @property {(delta: number) => void} moveHighlight
 *   Move the highlight by `delta` (positive = down, negative = up). Wraps.
 * @property {(opts: { newTab: boolean }) => void} commit
 *   Commit the currently highlighted entry. Routes through the
 *   spotlight controller's `selectAt` so all row kinds (navigate,
 *   autofill-prefix, activate-action) behave identically with mouse
 *   and keyboard. `newTab` is honored only for navigate rows.
 * @property {() => boolean} acceptSuggestion
 *   Accept the current ghost-prefix suggestion if one is active.
 *   Returns true when a suggestion was applied, false otherwise.
 * @property {() => boolean} isToggleRowVisible
 *   Phase 9: whether the include-inactive toggle row is currently
 *   rendered. Read by the Alt+I handler to apply D-13's symmetric-
 *   suppression rule — Alt+I fires only when the toggle row is
 *   visible, so the kbd hint on the row stays the single
 *   discoverability surface.
 * @property {() => void} toggleIncludeInactive
 *   Phase 9: flip the include-inactive flag for the current session
 *   and re-render. Called by the Alt+I handler.
 */

/**
 * The dispatch table. Each handler receives a fully-built `KeyContext` and
 * returns nothing — side effects only.
 *
 * @type {Record<string, (ctx: KeyContext) => void>}
 */
export const keyHandlers = {
  /**
   * Move highlight down one row, wrapping at the bottom. Suppresses the
   * input's default cursor-end behavior so the caret stays put.
   */
  ArrowDown: (ctx) => {
    ctx.event.preventDefault();
    ctx.moveHighlight(1);
  },

  /**
   * Move highlight up one row, wrapping at the top. Suppresses cursor-home.
   */
  ArrowUp: (ctx) => {
    ctx.event.preventDefault();
    ctx.moveHighlight(-1);
  },

  /**
   * Commit the highlighted entry. Held Cmd/Ctrl opens navigation rows
   * in a new tab; ignored on prefix and action rows.
   *
   * No-op on an empty filtered list (e.g. user pressed Enter on a
   * query with zero matches).
   *
   * Dialog close is handled by the controller's `selectAt`: navigate
   * rows close after dispatch, prefix rows stay open so the user can
   * keep typing the autofilled query, action rows stay open so the
   * user can watch progress and interact further.
   */
  Enter: (ctx) => {
    ctx.event.preventDefault();
    if (ctx.filtered.length === 0) return;
    const newTab = ctx.event.metaKey || ctx.event.ctrlKey;
    ctx.commit({ newTab });
  },

  /**
   * Accept the prefix-autocomplete ghost suggestion, if any. With no
   * suggestion active, Tab falls through to the browser default
   * (which, in a focus-trapped dialog with no other tab stops, is a
   * no-op — the input keeps focus). With a suggestion active, the
   * input value is replaced with the full prefix + colon and the
   * default is suppressed so focus stays put.
   *
   * Shift+Tab is intentionally not special-cased: there is no second
   * suggestion to cycle to in the current design (first match wins),
   * so Shift+Tab also falls through cleanly.
   */
  Tab: (ctx) => {
    if (ctx.event.shiftKey) return;
    if (ctx.acceptSuggestion()) ctx.event.preventDefault();
  },
};
