// @ts-check
"use strict";

/**
 * Bundled admin-route index loader.
 *
 * Runs inside the spotlight iframe (extension origin), so we fetch the
 * bundled JSON directly with an absolute path. No `runtime.getURL`
 * indirection needed — same-origin to the document.
 *
 * The extension ships a static `assets/index.json` listing every Admin
 * Center page we know about (label + URL + section). At runtime the
 * spotlight needs that list to filter against, so this module fetches
 * and parses it.
 *
 * Failure modes are absorbed: a missing or malformed file returns an
 * empty array rather than throwing. The spotlight already handles the
 * "no entries" case (empty results banner), so degrading gracefully here
 * keeps Alt+K from breaking just because the index is unavailable.
 *
 * Schema validation is structural: we accept any JSON array whose items
 * have the three required string fields. Unknown extra fields are
 * tolerated so future schema additions don't break old extension builds.
 */

/**
 * @typedef {Object} IndexEntry
 * @property {string} label    — human-readable page name shown in the row
 * @property {string} url      — admin path beginning with `/admin/`. Empty
 *                                string for prefix-discovery rows since
 *                                those don't navigate.
 * @property {string} section  — breadcrumb-ish category (shown muted)
 * @property {string} [prefix]
 *   Present only on prefix-discovery rows synthesized from `ROUTES`.
 *   Selecting such a row autofills the input with `<prefix>:` instead
 *   of navigating.
 * @property {() => void} [onActivate]
 *   Present only on action rows (build-cache prompts, retry buttons,
 *   "build all caches" entrypoint). Selecting such a row invokes the
 *   callback; no navigation, no autofill, dialog stays open. Mutually
 *   exclusive with `prefix` in practice.
 * @property {"utility" | "plain"} [kind]
 *   Optional row-style marker.
 *   - `"plain"` → opt out of the `.zas-row--action` card styling even
 *     though the row has `onActivate`. Renders identical to a normal
 *     navigation row. Used by the `rpm:` tier picker, where each row
 *     is a one-tap preference set rather than a heavy action prompt.
 *   - `"utility"` → subtle single-line row (no card border, smaller
 *     font); used by the build-all
 *   row, which is omnipresent in static mode and shouldn't visually
 *   compete with admin-page search results.
 * @property {boolean} [isStale]
 *   Optional staleness marker (v1.1 Phase 10 follow-up). When `true`,
 *   `buildRow` renders the amber `Stale` badge in the row's trailing
 *   wrapper — currently consumed by the build-all utility row so a
 *   stale aggregate cache is visible in static mode just like the
 *   per-object-type meta row gets badged in object mode.
 */

/**
 * Fetch the bundled `assets/index.json` and JSON-parse it. Throws on any
 * network failure or non-2xx response so the caller can decide how to
 * recover (currently: log and return []).
 *
 * `/assets/index.json` is absolute on the extension origin, which is what
 * the iframe's document is loaded from.
 *
 * @returns {Promise<unknown>}
 */
const fetchIndexJson = async () => {
  const res = await fetch("/assets/index.json");
  if (!res.ok) throw new Error("zas: index fetch failed: " + res.status);
  return res.json();
};

/**
 * Type guard for a single `IndexEntry`. Returns `false` for null,
 * non-objects, or any object missing one of the three required string
 * fields. Extra fields are allowed.
 *
 * @param {unknown} v
 * @returns {v is IndexEntry}
 */
const isEntry = (v) => {
  if (v === null || typeof v !== "object") return false;
  const o = /** @type {Record<string, unknown>} */ (v);
  return (
    typeof o.label === "string" &&
    typeof o.url === "string" &&
    typeof o.section === "string"
  );
};

/**
 * Pure shape-validator. Returns `[]` for any non-array input and filters out
 * any individual entries that do not match the schema. Never throws.
 *
 * @param {unknown} raw
 * @returns {IndexEntry[]}
 */
const parseIndex = (raw) => {
  if (!Array.isArray(raw)) return [];
  return raw.filter(isEntry);
};

/**
 * Load and validate the admin index. Logs and returns `[]` on any failure
 * (network, HTTP, JSON parse, schema). Never rejects.
 *
 * @returns {Promise<IndexEntry[]>}
 */
export const loadIndex = async () => {
  /** @type {unknown} */
  let raw;
  try {
    raw = await fetchIndexJson();
  } catch (err) {
    console.warn("[zas] index load error:", err);
    return [];
  }
  return parseIndex(raw);
};
