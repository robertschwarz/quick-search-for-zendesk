// @ts-check
"use strict";

import { ROUTES } from "./object-routes.js";

/**
 * Pure parser that classifies a user query as either:
 *
 *   - **Static** search (search the bundled admin index), or
 *   - **Object** search (search a cached object store keyed by prefix).
 *
 * Prefix-or-static is the project's hard rule: we never mix the two.
 * Bare input → admin index only. `prefix:query` → that one cache only,
 * even if `query` is empty (which displays the entire cached list).
 *
 * The grammar is deliberately tiny:
 *
 *   - Anything that doesn't match `^[a-z][a-z_]*:` is static. Includes
 *     queries that contain a colon mid-string (`:00 task`), capitalized
 *     prefixes (`Trigger:foo`), or unrecognized prefixes (`xyz:foo` —
 *     since `xyz` isn't in `ROUTES`).
 *   - `^([a-z][a-z_]*):(.*)$` where the left side is in `ROUTES` →
 *     object search. The remainder (possibly empty, possibly with
 *     leading whitespace) is the query passed to the cache filter.
 *
 * Underscores are allowed inside the prefix (after the leading letter)
 * because the canonical Zendesk type names use them — `ticket_form`,
 * `dynamic_content`, etc. The leading character is restricted to a
 * letter so a stray `_foo:` is treated as a static query.
 *
 * Pure: no DOM, no IDB, no fetch. Trivially testable in Node by
 * importing `parseQuery`.
 */

/**
 * @typedef {{ kind: "static", query: string }} StaticSearch
 * @typedef {{ kind: "object", prefix: string, query: string }} ObjectSearch
 * @typedef {StaticSearch | ObjectSearch} ParsedQuery
 */

/**
 * Match `prefix:rest`. Anchored at start; left side is a lowercase
 * letter followed by zero-or-more lowercase letters/underscores; right
 * side captures everything after the colon (may be empty). Capitalized
 * prefixes intentionally fall through to static — the project's prefix
 * vocabulary is lowercase + underscore only, and matching `Trigger:`
 * to `trigger:` would mask typos.
 */
const PREFIX_RE = /^([a-z][a-z_]*):(.*)$/;

/**
 * Parse the user's input. Always returns a value — never throws. The
 * result is small and immutable; callers can compare `.kind` and route
 * on it.
 *
 * Trim is intentional only on the right side (the query). The full
 * input is *not* trimmed because the user might be in the middle of
 * typing a prefix and we should classify `"trigger: "` as
 * `{kind: "object", prefix: "trigger", query: ""}` rather than
 * `{kind: "static", query: "trigger:"}`.
 *
 * @param {string} input
 * @returns {ParsedQuery}
 */
export const parseQuery = (input) => {
  const match = input.match(PREFIX_RE);
  if (match === null) {
    return { kind: "static", query: input };
  }
  const prefix = match[1];
  const rest = match[2];
  if (!Object.prototype.hasOwnProperty.call(ROUTES, prefix)) {
    return { kind: "static", query: input };
  }
  return { kind: "object", prefix, query: rest.trim() };
};
