// @ts-check
"use strict";

/**
 * Deterministic content-signature helper for cache freshness checks.
 *
 * Exports a single hash function, `fnv1a32Hex`, that converts an array of
 * `{id, name}` records into an 8-character lowercase hex string.  The same
 * records in any caller-supplied order always produce the same output
 * (sort-by-id is internal).
 *
 * Invariants:
 *   - Only `id` and `name` are included in the payload.  The `active` field
 *     is intentionally skipped (D-01): Phase 9's filter handles active/inactive
 *     state at render time; including it would force a rebuild on every toggle
 *     without giving the user anything new.
 *   - Records are sorted by `id` ascending before hashing so caller order
 *     does not affect the result.
 *   - Fields within a record are joined with U+001F (unit separator — an ASCII
 *     control character that cannot appear in a Zendesk object name or id),
 *     and records are separated by U+001E (record separator) for the same reason.
 *
 * Why FNV-1a 32-bit (D-02):
 *   ~10 LOC of pure JS, zero dependencies, fast on up to ~1 000 records (the
 *   realistic upper bound for a single Zendesk object type), output is exactly
 *   8 lowercase hex characters.  Collision risk at this dataset size is
 *   negligible — a false-negative staleness signal would require a 1-in-4-billion
 *   hash collision on the exact payload, and the cost of a false negative is at
 *   worst one extra day before the user manually triggers a rebuild anyway.
 *   SubtleCrypto SHA-1 was rejected: async-only, 40-char output, cryptographic
 *   overkill for a non-security content hash.  djb2 was rejected: marginally
 *   smaller but FNV-1a is the standard choice and equally short.
 *
 * The `signatureAlgo` discriminator (`"fnv1a32"`) is persisted on every meta row
 * so a future comparator that reads a row with a different algo string can treat
 * it as "signature unknown" and trigger a clean rebuild without another schema
 * bump (D-14).
 *
 * No imports.  No DOM, no IndexedDB, no fetch.  Pure function module.
 */

/**
 * Discriminator constant persisted on every `_meta` row alongside the hash
 * value.  Allows future comparators to detect algorithm changes without a
 * DB schema bump — a row with a different `signatureAlgo` value is treated
 * as "signature unknown" and triggers a clean rebuild (D-14).
 *
 * @type {"fnv1a32"}
 */
export const SIGNATURE_ALGO = /** @type {"fnv1a32"} */ ("fnv1a32");

// ─── Internal helpers ────────────────────────────────────────────────────────

/**
 * Assemble the canonical string payload from a (possibly unsorted) array of
 * records.  Steps:
 *
 *   1. Sort a *copy* of `items` by `id` ascending (never mutate the caller's
 *      array).
 *   2. For each record, build the string `<id>\x1f<name>` where `\x1f` is the
 *      ASCII unit separator (U+001F) — safe delimiter because Zendesk ids are
 *      positive integers and names cannot contain this control character.
 *   3. Join the per-record strings with `\x1e` (ASCII record separator, U+001E).
 *
 * An empty `items` array produces an empty string; `hashString("")` still
 * produces a valid 8-char hex output (the FNV-1a hash of the empty string).
 *
 * @param {ReadonlyArray<{id: number, name: string}>} items
 * @returns {string}
 */
const buildPayload = (items) =>
  [...items]
    .sort((a, b) => a.id - b.id)
    .map((r) => r.id + "\x1f" + r.name)
    .join("\x1e");

/**
 * FNV-1a 32-bit hash of `payload`, returned as an 8-character lowercase hex
 * string.  Uses `Math.imul` for the 32-bit multiply and `>>> 0` at the end to
 * coerce the result to an unsigned 32-bit integer before converting to hex.
 *
 * Algorithm constants:
 *   - Offset basis (seed): 0x811c9dc5
 *   - Prime:               0x01000193
 *
 * Each UTF-16 code unit is fed into the hash independently via
 * `str.charCodeAt(i)`.  Zendesk names are almost entirely ASCII so the
 * UTF-16 code-unit scan is equivalent to UTF-8 byte-by-byte for the
 * realistic input set.
 *
 * @param {string} payload
 * @returns {string}  exactly 8 lowercase hex characters, zero-padded
 */
const hashString = (payload) => {
  let hash = 0x811c9dc5;
  for (let i = 0; i < payload.length; i++) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
};

// ─── Public API ──────────────────────────────────────────────────────────────

/**
 * Compute a deterministic 8-character lowercase hex content signature for an
 * array of cache records.
 *
 * The same records in any order produce the same output (sort-by-id is
 * internal).  Renaming any record's `name` changes the output (DIFF-01 fix).
 * Replacing one record with another while keeping the count constant changes
 * the output (DIFF-02 fix — different id set produces a different sorted
 * payload).  Toggling `active` does NOT change the output (D-01 — `active`
 * is excluded from the payload).
 *
 * Returns the FNV-1a 32-bit hash of the empty string when called with an
 * empty array.
 *
 * @param {ReadonlyArray<{id: number, name: string}>} items
 *   The cache records to hash.  Intentionally NOT typed as `ObjectRecord[]`
 *   from `cache-db.js` to avoid a back-import cycle: this module has no
 *   imports; it is structurally typed instead.
 * @returns {string}  exactly 8 lowercase hex characters
 */
export const fnv1a32Hex = (items) => hashString(buildPayload(items));
