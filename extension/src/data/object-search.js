// @ts-check
"use strict";

import { ROUTES } from "./object-routes.js";
import { tokenize, entryMatchesAllTokens } from "./filter.js";
// Imports the integer-range validator from `stale-pref.js` because `stale:`
// accepts 30 values and a literal-set would be unwieldy. Asymmetric with
// `rpm:` which uses an inline `RPM_VALID_VALUES` array — accepted tradeoff
// (10-CONTEXT.md Discretion: stale-pref mirrors tier-pref's shape but the
// dispatch slot's validator may legitimately differ).
import { isValidStaleDays } from "./stale-pref.js";

/**
 * @typedef {import("./object-routes.js").ObjectRecord} ObjectRecord
 * @typedef {import("./object-routes.js").ObjectRoute} ObjectRoute
 */

/**
 * Phase 9 (v1.1) adds `partitionByActive` — a single-pass filter that
 * splits matching cached items into the active rows + the count of
 * matching-but-inactive rows. parseQuery stays a pure classifier (D-09);
 * the active/inactive split is a separate concern, owned by the filter
 * helper below, so the parser doesn't gain a flag-bearing branch.
 *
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
 * The `rpm` validator uses an inline literal-set (`RPM_VALID_VALUES`);
 * the `stale` validator imports `isValidStaleDays` from `stale-pref.js`
 * because its range is too large to enumerate inline.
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
 * Current entries:
 *   - `rpm:` (set / show the per-tenant rpm tier via `tier-pref.js`).
 *   - `stale:` (set / show the per-tenant stale TTL via `stale-pref.js`;
 *     integer days 1..30; default 3 per 10-CONTEXT.md D-09).
 *
 * @type {Readonly<Record<string, ControlPrefixEntry>>}
 */
const CONTROL_PREFIXES = Object.freeze({
  rpm: {
    validate: (rawValue) => RPM_VALID_VALUES.includes(rawValue),
  },
  stale: {
    validate: (rawValue) => {
      // Reject leading-zero numerics like "03" and decimals like "3.0"
      // pre-Number-coercion — Number("03") === 3 would otherwise pass.
      // The regex enforces canonical form so the round-trip
      // rawValue → Number → isValidStaleDays is bijective (no two distinct
      // user inputs map to the same persisted value).
      if (!/^[1-9][0-9]*$/.test(rawValue)) return false;
      const n = Number(rawValue);
      return isValidStaleDays(n);
    },
  },
});

/**
 * Read-only list of control-prefix names, in registry order. Exposed
 * so the dialog footer's settings cogwheel can build its popover from
 * a single source of truth: when a contributor adds a third entry to
 * `CONTROL_PREFIXES`, the cogwheel automatically picks it up — no UI
 * file needs editing.
 *
 * Frozen array, frozen at module-load alongside `CONTROL_PREFIXES`.
 *
 * @type {ReadonlyArray<string>}
 */
export const controlPrefixNames = Object.freeze(Object.keys(CONTROL_PREFIXES));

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

/**
 * Result of splitting a cached object list into the active rows the UI
 * should render and the count of matching-but-inactive rows the UI uses
 * to gate the toggle-row + empty-state copy (D-11, D-12).
 *
 * @typedef {Object} ActivePartition
 * @property {ObjectRecord[]} active
 *   Matching rows with `active !== false`. Includes both participating
 *   `active === true` rows and non-participating `active === undefined`
 *   rows (D-04). Order preserved from `items`.
 * @property {number} inactiveCount
 *   Count of matching rows with `active === false`. Always `0` when the
 *   input list is from a non-participating route (no `active` key on any
 *   row). The full inactive row list is intentionally not returned —
 *   D-11: UI only needs the count.
 */

/**
 * Single-pass partition of a cached object list into matching active
 * rows + count of matching-but-inactive rows. The same query semantics
 * as the existing spotlight filter:
 *
 *   - Empty / whitespace-only query → every item is a match. Counts as
 *     "match" for the active/inactive split — i.e. all `active !== false`
 *     rows go into `active`, and every `active === false` row increments
 *     `inactiveCount`. Mirrors the existing `filterObjectItems`
 *     short-circuit so the empty-query case behaves identically apart
 *     from the inactive-row removal.
 *   - Digit-only query → exact-id match (mirrors `filterObjectItems`).
 *   - Otherwise → AND-match over whitespace-separated tokens against the
 *     row's `name` (substring, case-insensitive). Reuses `tokenize` +
 *     `entryMatchesAllTokens` from `./filter.js` (single-argument shape:
 *     `{ label: name, url: "", section: "" }`).
 *
 * Active/inactive split:
 *
 *   - `item.active === false` → counted in `inactiveCount`, NOT pushed
 *     into `active`. The strict `=== false` check is intentional;
 *     `!item.active` would wrongly fold `undefined` (non-participating
 *     routes per D-04) into the inactive bucket.
 *   - `item.active === true` OR `item.active === undefined` → pushed
 *     into `active`. Non-participating routes (groups, custom_roles,
 *     sla_policies, dynamic_content) have no `active` key on any row,
 *     so `inactiveCount === 0` for those routes by construction. The
 *     toggle-row gate at the consumer level (D-12) handles whether to
 *     show the inactive count to the user.
 *
 * Single O(n) pass over `items`: one `for...of` loop, no chained
 * `.filter(...)` / `.map(...)` over the cached list, no second pass
 * over an inactive sub-array (D-11 — the count is enough).
 *
 * The helper returns raw `ObjectRecord` values; the caller (Plan 05)
 * decides when to wrap into the listbox `IndexEntry` shape via
 * `wrapObjectItem`. Keeping this pure means the helper is trivially
 * Node-testable and reusable for non-listbox consumers (debug rows,
 * count-only callers, etc.).
 *
 * Pure: no DOM, no IDB, no fetch.
 *
 * @param {ObjectRecord[]} items
 *   Cached items from `readCache`.
 * @param {string} query
 *   Raw query text (the same value the existing `filterObjectItems`
 *   receives as its second argument). Trimmed internally.
 * @param {ObjectRoute} route
 *   Currently unused by the partition logic itself — present for
 *   symmetry with the call site and reserved for future per-route
 *   tweaks (e.g. routes that need to match on a different field).
 *   A future contributor should not drop the parameter; doing so will
 *   change every call site.
 * @returns {ActivePartition}
 */
// eslint-disable-next-line no-unused-vars
export const partitionByActive = (items, query, route) => {
  const trimmed = query.trim();
  const isDigitQuery = trimmed.length > 0 && /^\d+$/.test(trimmed);
  const wantedId = isDigitQuery ? Number(trimmed) : null;
  const tokens = !isDigitQuery && trimmed.length > 0 ? tokenize(trimmed) : [];
  /** @type {ObjectRecord[]} */
  const active = [];
  let inactiveCount = 0;
  for (const item of items) {
    /** @type {boolean} */
    let matches;
    if (trimmed.length === 0) {
      matches = true;
    } else if (isDigitQuery) {
      matches = item.id === wantedId;
    } else {
      matches = entryMatchesAllTokens(
        { label: item.name, url: "", section: "" },
        tokens,
      );
    }
    if (!matches) continue;
    if (item.active === false) {
      inactiveCount += 1;
      continue;
    }
    active.push(item);
  }
  return { active, inactiveCount };
};
