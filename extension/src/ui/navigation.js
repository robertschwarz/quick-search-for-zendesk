// @ts-check
"use strict";

/**
 * Navigation primitive — turn an `IndexEntry` into a navigation request
 * that the parent (page-side content script) actually commits.
 *
 * In the iframe-isolated architecture, we cannot navigate the host page
 * from in here: the iframe is on `chrome-extension://` origin and the
 * page is on `*.zendesk.com`, so cross-origin assignment to
 * `window.parent.location` would throw. We also do not know the page's
 * protocol/host (cross-origin reads are blocked). Instead, we post the
 * raw admin path up to the parent; the parent prepends its own origin
 * and decides whether to use `location.assign` or `window.open`.
 *
 * The `targetOrigin` is `"*"` because we don't carry the parent's
 * origin in this module; the parent verifies `e.source` (must be the
 * iframe's `contentWindow`) and validates the message shape. The
 * payload contains no secrets — just an admin path the parent already
 * owns — so widening the targetOrigin is acceptable.
 */

/** @typedef {import("../data/index-loader.js").IndexEntry} IndexEntry */

/**
 * Forward a navigation request to the page-side content script.
 *
 * The dialog is *not* closed here. The spotlight controller owns close
 * sequencing — when the user picks a row, controller calls this then
 * closes the dialog, which posts a separate `zas-dismiss` to the parent.
 * Two messages, predictable order.
 *
 * @param {IndexEntry} entry
 * @param {{ newTab: boolean }} opts
 * @returns {void}
 */
export const commitNavigation = (entry, opts) => {
  window.parent.postMessage(
    { type: "zas-navigate", url: entry.url, newTab: opts.newTab },
    "*",
  );
};
