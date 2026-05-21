// @ts-check
"use strict";

import { ROUTES } from "./object-routes.js";

/**
 * Pure parser that classifies a user query as one of three kinds:
 *
 *   - **Static** search (search the bundled admin index),
 *   - **Object** search (search a cached object store keyed by prefix), or
 *   - **Control** prefix (in-spotlight control that mutates per-tenant
 *     preferences and echoes confirmation; does not navigate, does not
 *     filter a cache).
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
 *     since `xyz` isn't in `CONTROL_PREFIXES` or `ROUTES`).
 *   - `^([a-z][a-z_]*):(.*)$` where the left side is in
 *     `CONTROL_PREFIXES` → control prefix. The control dispatch runs
 *     BEFORE the ROUTES lookup so a control-prefix typo (or a future
 *     contributor mistakenly adding the same key to ROUTES) never
 *     silently falls through to object search.
 *   - `^([a-z][a-z_]*):(.*)$` where the left side is in `ROUTES` →
 *     object search. The remainder (possibly empty, possibly with
 *     leading whitespace) is the query passed to the cache filter.
 *
 * Underscores are allowed inside the prefix (after the leading letter)
 * because the canonical Zendesk type names use them — `ticket_form`,
 * `dynamic_content`, etc. The leading character is restricted to a
 * letter so a stray `_foo:` is treated as a static query.
 *
 * ## Control prefixes
 *
 * Control prefixes are a fast-path for in-spotlight controls that
 * don't navigate or filter a cache — they mutate per-tenant preferences
 * (e.g. the active rpm tier) and echo confirmation through the listbox.
 * They are NOT in `ROUTES`; they live in their own small registry
 * (`CONTROL_PREFIXES`) keyed by prefix word.
 *
 * Each registry entry has shape `{ validate: (rawValue) => boolean }`.
 * The validator receives the trimmed, non-empty raw text right of the
 * colon and returns `true` iff that text is an accepted value for the
 * prefix. Empty-value (bare prefix, e.g. just `rpm:`) is handled in
 * `parseQuery` itself — the validator is never called with an empty
 * string. Adding a future control prefix (e.g. `theme:`, `debug:`) is
 * one entry in `CONTROL_PREFIXES`; `parseQuery` doesn't change.
 *
 * The registry is module-local — UI code consumes the `ParsedQuery`
 * result (`kind === "control"`), not the registry itself.
 *
 * Pure: no DOM, no IDB, no fetch. Trivially testable in Node by
 * importing `parseQuery`.
 */

/**
 * @typedef {{ kind: "static", query: string }} StaticSearch
 * @typedef {{ kind: "object", prefix: string, query: string }} ObjectSearch
 * @typedef {{ kind: "control", prefix: string, value: string, valid: boolean }} ControlSearch
 * @typedef {StaticSearch | ObjectSearch | ControlSearch} ParsedQuery
 */

/**
 * Per-control-prefix entry. The validator receives the trimmed raw
 * value (guaranteed non-empty — empty-value handling lives in
 * `parseQuery`) and returns whether the value is accepted for this
 * prefix. Validators are pure: no storage I/O, no side effects.
 *
 * @typedef {Object} ControlPrefixEntry
 * @property {(rawValue: string) => boolean} validate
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
 * Valid rpm-tier values per Phase 8 / D-01. Literal-set membership
 * check on the trimmed raw string keeps this module dependency-free
 * from the data layer (no import from `tier-pref.js`) and avoids
 * `Number("")===0` / `Number("700abc")===NaN` traps.
 *
 * @type {ReadonlyArray<string>}
 */
const RPM_VALID_VALUES = ["200", "400", "700", "2500"];

/**
 * Registry of control prefixes. Keyed by the prefix word (the literal
 * the user types before the colon). Adding a future control prefix —
 * `theme:`, `debug:`, etc. — is one entry here, with no change to
 * `parseQuery`. Frozen at module-load so callers can rely on the shape
 * staying stable for the life of the page.
 *
 * Disjoint from `ROUTES` by convention: a control prefix mutates a
 * per-tenant preference and echoes a confirmation row, while a route
 * filters a cached object list. The `parseQuery` dispatch ordering
 * enforces this — if a contributor accidentally adds the same key to
 * both maps, the control branch wins and the route entry is dead code.
 *
 * @type {Readonly<Record<string, ControlPrefixEntry>>}
 */
const CONTROL_PREFIXES = Object.freeze({
  rpm: {
    validate: (rawValue) => RPM_VALID_VALUES.includes(rawValue),
  },
});

/**
 * Parse the user's input. Always returns a value — never throws. The
 * result is small and immutable; callers can compare `.kind` and route
 * on it.
 *
 * Dispatch order (top to bottom — IMPORTANT for D-07):
 *
 *   1. No `prefix:rest` match → `{ kind: "static", query: input }`.
 *   2. `prefix` in `CONTROL_PREFIXES` → `{ kind: "control", ... }`.
 *      Runs BEFORE the ROUTES lookup so a control prefix never falls
 *      through to object search, even if a future contributor adds the
 *      same key to ROUTES.
 *   3. `prefix` in `ROUTES` → `{ kind: "object", prefix, query }`.
 *   4. Otherwise → `{ kind: "static", query: input }` (unknown prefix).
 *
 * Trim is intentional only on the right side (the query/value). The
 * full input is *not* trimmed because the user might be in the middle
 * of typing a prefix and we should classify `"trigger: "` as
 * `{kind: "object", prefix: "trigger", query: ""}` rather than
 * `{kind: "static", query: "trigger:"}`.
 *
 * For control prefixes, `valid` is `true` iff the trimmed value is
 * empty (bare prefix — info-row case per D-06) OR the registered
 * validator returns `true` for the trimmed value.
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
  const trimmed = rest.trim();
  if (Object.prototype.hasOwnProperty.call(CONTROL_PREFIXES, prefix)) {
    const entry = CONTROL_PREFIXES[prefix];
    const valid = trimmed === "" || entry.validate(trimmed);
    return { kind: "control", prefix, value: trimmed, valid };
  }
  if (!Object.prototype.hasOwnProperty.call(ROUTES, prefix)) {
    return { kind: "static", query: input };
  }
  return { kind: "object", prefix, query: trimmed };
};
