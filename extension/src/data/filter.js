// @ts-check
"use strict";

/**
 * Pure substring-based filtering for the spotlight result list.
 *
 * The matching strategy is intentionally dumb: tokenize the query on
 * whitespace, then keep entries whose `label + " " + section` contains
 * every token (case-insensitive). No fuzzy matching, no scoring, no
 * highlighting — we already ship a small static index, and a clear "all
 * tokens must appear" rule is easier for users to predict than ranking.
 *
 * Everything here is pure (no DOM, no I/O) so the whole module is trivially
 * unit-testable in Node by importing the named exports.
 */

/** @typedef {import("./index-loader.js").IndexEntry} IndexEntry */

/**
 * Tokenize a free-text query: lowercase, trim, split on any run of
 * whitespace, drop empty fragments.
 *
 * Lowercasing here (not at match-time) means callers can cache the result
 * if they want, though current callers don't bother.
 *
 * @param {string} query
 * @returns {string[]}
 */
export const tokenize = (query) =>
  query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length > 0);

/**
 * AND-match: every token must appear as a substring of the haystack
 * `label + " " + section` (lowercased).
 *
 * The space separator between label and section prevents accidental
 * cross-field matches (e.g. label ending in "X" + section starting with
 * "Y" should not match the token "XY").
 *
 * @param {IndexEntry} entry
 * @param {string[]} tokens
 *   Already lowercased — see `tokenize`. Passing un-tokenized strings will
 *   produce wrong results.
 * @returns {boolean}
 */
export const entryMatchesAllTokens = (entry, tokens) => {
  const hay = (entry.label + " " + entry.section).toLowerCase();
  return tokens.every((t) => hay.includes(t));
};

/**
 * Apply the substring filter. Empty/whitespace-only query short-circuits
 * to a shallow copy of `index` so callers can mutate the result without
 * affecting the source array.
 *
 * @param {string} query
 * @param {IndexEntry[]} index
 * @returns {IndexEntry[]}
 *   New array. Order is preserved from `index`.
 */
export const applyFilter = (query, index) => {
  const tokens = tokenize(query);
  if (tokens.length === 0) return index.slice();
  return index.filter((entry) => entryMatchesAllTokens(entry, tokens));
};
