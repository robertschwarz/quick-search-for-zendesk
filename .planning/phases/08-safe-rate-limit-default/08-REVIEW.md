---
phase: 08-safe-rate-limit-default
reviewed: 2026-05-21T00:00:00Z
depth: standard
files_reviewed: 7
files_reviewed_list:
  - extension/src/data/object-fetch.js
  - extension/src/data/object-search.js
  - extension/src/data/rate-limit.js
  - extension/src/data/tier-pref.js
  - extension/src/spotlight-app.js
  - extension/src/ui/listbox.js
  - extension/src/ui/spotlight.js
findings:
  critical: 0
  warning: 5
  info: 6
  total: 11
status: issues_found
---

# Phase 8: Code Review Report

**Reviewed:** 2026-05-21
**Depth:** standard
**Files Reviewed:** 7
**Status:** issues_found

## Summary

Phase 8 implementation is solid. Tier persistence is gated through a clean IDB wrapper with silent-default fallbacks at every error boundary. The `rpm:` control prefix dispatch is correctly ordered before ROUTES lookup. All user-supplied text inside the new info-row renderer goes through `textContent` — no XSS exposure. 429 retry preserves the original single-retry behavior; the next-tier hint is appended on the second-429 branch only.

No critical defects found. Warnings concentrate around two themes: (1) defensive-fallback paths that silently mask bugs (tier=0 leading to a 24.8-day sleep, blocked-DB rejection leaving a dangling open request) and (2) a few stale-state holes around concurrent IDB connections and async re-checks. The dead-code marker `void guardedClose` should be removed or wired. Info items are small duplications and ARIA-pattern questions that don't impair correctness.

## Warnings

### WR-01: `sleepMsForTier` produces Infinity for `tier === 0`

**File:** `extension/src/data/rate-limit.js:134-137`
**Issue:** The `??` fallback rescues only the *share* lookup, not the tier itself. If a caller ever passes `tier = 0` (e.g., a future caller wires a default-initialized number, or a corrupted in-memory state), the calculation becomes `Math.ceil(60_000 / (0 * 0.8)) = Math.ceil(Infinity) = Infinity`. `setTimeout(fn, Infinity)` is clamped by browsers to ~24.8 days (32-bit signed timeout). A single bad call would suspend the entire build loop for the lifetime of the SW.

Today this is unreachable because `tierFor` is the only producer and it returns from `SUPPORTED_TIERS`, but the file's own JSDoc advertises a defensive `??` fallback — that fallback is incomplete.

**Fix:**
```js
export const sleepMsForTier = (tier) => {
  const safeTier =
    typeof TIER_SHARES[tier] === "number" ? tier : DEFAULT_TIER_FOR_PACING;
  const share = TIER_SHARES[safeTier];
  return Math.ceil(60_000 / (safeTier * share));
};
```

---

### WR-02: `openPrefsDb` rejects on `blocked` but leaves the open request live

**File:** `extension/src/data/tier-pref.js:147-158`
**Issue:** The `blocked` event fires *while waiting* for other connections to close; it is not a terminal failure. By rejecting the Promise on `blocked` we report failure to the caller (which silently falls back to `DEFAULT_TIER`), but the underlying `IDBOpenDBRequest` is still pending. If the other connection closes a moment later, `success` fires on a request whose Promise has already rejected — the resulting `IDBDatabase` is leaked (open, never `.close()`'d).

This is a slow leak, not a crash, but it accumulates one zombie connection per `tierFor`/`setTier` call that races a Chrome cross-tab open. On a public extension running on many simultaneous tabs this is reachable.

**Fix:** Add a `success` listener that closes the late-arriving handle when the Promise has already settled, e.g.:
```js
const openPrefsDb = (tenantHost) =>
  new Promise((resolve, reject) => {
    let settled = false;
    const request = indexedDB.open(dbNameFor(tenantHost), DB_VERSION);
    request.addEventListener("upgradeneeded", () => installSchema(request.result));
    request.addEventListener("success", () => {
      if (settled) request.result.close();
      else { settled = true; resolve(request.result); }
    });
    request.addEventListener("error", () => {
      if (!settled) { settled = true; reject(request.error); }
    });
    request.addEventListener("blocked", () => {
      if (!settled) {
        settled = true;
        reject(new Error("zas: prefs db open blocked by another connection"));
      }
    });
  });
```
(Apply the same fix to `cache-db.js#openCacheDb` if it shares the pattern.)

---

### WR-03: `nextLowerTier` mapping rebuilt on every call

**File:** `extension/src/data/rate-limit.js:240-249`
**Issue:** The mapping object is created and frozen inside the function body. Each second-429 error path allocates a fresh frozen object. This is correctness-irrelevant but the JSDoc claims the mapping "is encoded as a frozen object literal" — implying module-level constancy. The intent and the implementation drifted.

More importantly, the inline mapping won't be picked up by `assertTierShareCoverage`-style sanity checks if more tiers are ever added — the floor-value (`200`) is hard-coded in two places (the mapping for `200 → 200` *and* the `?? 200` fallback). A future addition of a sub-200 tier would silently break the hint.

**Fix:** Hoist to module scope alongside `TIER_SHARES`:
```js
/** @type {Readonly<Record<number, number>>} */
const NEXT_LOWER_TIER = Object.freeze({
  2500: 700, 700: 400, 400: 200, 200: 200,
});
export const nextLowerTier = (tier) => NEXT_LOWER_TIER[tier] ?? 200;
```

---

### WR-04: `onCacheDone` leaves `allCacheMeta` stale when `builtAt === null`

**File:** `extension/src/ui/spotlight.js:991-1010`
**Issue:** `objectCaches.delete(prefix)` runs unconditionally, but `allCacheMeta.set(prefix, ...)` only runs when `builtAt !== null`. If the SW emits a `zas-cache-done` event with `builtAt: null` (the message-handler in `spotlight-app.js:399` already coerces a non-string builtAt to null, so this is reachable on a malformed SW reply), the per-prefix cache snapshot is cleared but the build-all utility row's "Last built X ago" subtitle keeps showing the pre-build timestamp.

User-visible symptom: rebuild appears to succeed (rows refresh), but the build-all row shows a stale "Last built 2h ago" until the next dialog open.

**Fix:** Either drop the `if` and always update (accepting `builtAt: null` into the map — `mostRecentBuiltAt` already filters those out), or also delete the meta entry when builtAt is null so the row falls through to the idle copy.

---

### WR-05: Dead `guardedClose` left in source with `void` marker

**File:** `extension/src/ui/spotlight.js:1038-1045`
**Issue:** `guardedClose` is defined, then immediately suppressed with `void guardedClose; // currently unused; kept for symmetry, may be wired later`. The comment promises future use but no caller exists today. CLAUDE.md's hard constraints call for a tiny codebase — speculative dead code with a `void` marker is exactly the pattern that accretes. Either wire it or delete it.

**Fix:** Delete the function and the `void` line. The 150ms debounce comment claims parity with v0.3.0; if that parity is actually needed, wire the function to a real call site rather than parking it.

## Info

### IN-01: `formatRelative` (listbox.js) duplicates `formatLastBuilt` (spotlight.js)

**File:** `extension/src/ui/listbox.js:52-61`, `extension/src/ui/spotlight.js:476-485`
**Issue:** Two near-identical algorithms (>30s/<3600s/<86400s/else branches) with different output prefixes. The spotlight.js version itself flags "duplicated rather than exported because it's a one-line cosmetic concern" — but it's nine lines, not one, and the algorithm is the load-bearing part.

**Fix:** Export a single helper from `listbox.js` (or a new `relative-time.js`) that takes a prefix string, e.g. `formatRelative(iso, prefix = "")`. Caller passes `"Last built: "` for the spotlight-side use.

---

### IN-02: `rate-limit.js` STRESS_THRESHOLD branch documented as no-op

**File:** `extension/src/data/rate-limit.js:204-213`
**Issue:** The opportunistic-stress branch reads `X-Rate-Limit` / `X-Rate-Limit-Remaining`, which Zendesk does not expose to JS per the module preamble. The code is correct-by-construction (CORS strips the headers → branch never fires), but it's a maintenance trap: future contributors don't read 60 lines of preamble before editing. A `console.debug` smoke statement is rejected by project conventions; the cheapest signal is a comment at the conditional itself.

**Fix:** Add a one-line comment at the `if (total !== null && total > 0 && ...)` site referencing the preamble: `// no-op in 2026: see preamble — Zendesk doesn't expose X-Rate-Limit via CORS.`

---

### IN-03: `renderObjectMeta` focusable rebuild span inside `role="listbox"`

**File:** `extension/src/ui/listbox.js:362-387`
**Issue:** The Rebuild span has `role="button"` and `tabindex="0"`, nested inside an `<li>` inside `<ul role="listbox">`. ARIA listbox descendants are expected to be options (or nothing focusable). Some screen readers treat the focusable span as a navigation anomaly. This is pre-existing (not introduced by Phase 8) but surfaces during the new `rpm:` info-row pattern review since both share the "non-option LI inside listbox" decision.

**Fix:** Out of scope for Phase 8 — flag for v1.2 a11y pass. If addressed, move the rebuild action out of the listbox (e.g., into a dialog footer) or expose it as a listbox option with `role="option"`.

---

### IN-04: `renderControl` cast block to `200 | 400 | 700 | 2500` is dead code

**File:** `extension/src/ui/spotlight.js:720-728`
**Issue:** The parser's `RPM_VALID_VALUES` literal-set check guarantees `Number(parsed.value)` is one of the four supported tiers when `parsed.valid` is true. The fallback `: 200` branch is unreachable; same with the explicit `tierNum === 200 || ...` chain. The comment acknowledges this ("parsed.value is guaranteed to be one of the supported-tier strings by the parser"). Could collapse to a JSDoc cast or an `isSupportedTier` guard call.

**Fix:**
```js
const tier = Number(parsed.value);
if (!isSupportedTier(tier)) return; // parser invariant — guard for the type checker
```
Or: lean on the existing `isSupportedTier` import (already imported from `tier-pref.js`) for the narrowing.

---

### IN-05: `Retry-After` HTTP-date format silently coerced to 60 seconds

**File:** `extension/src/data/object-fetch.js:220`
**Issue:** `Number(res.headers.get("Retry-After"))` only handles the delta-seconds form. The HTTP spec also permits `Retry-After: Wed, 21 Oct 2015 07:28:00 GMT`. `Number(httpDate) === NaN`, so `|| 60` falls back to a fixed 60-second sleep. In practice Zendesk emits delta-seconds, so this is theoretical. Pre-existing behavior preserved by D-09. Flag only.

**Fix:** No change recommended for Phase 8 — but documenting the limitation in the JSDoc would prevent future confusion.

---

### IN-06: `paintRow.scrollIntoView` not guarded against pre-render call

**File:** `extension/src/ui/listbox.js:202-206`
**Issue:** `paintRow` calls `row.scrollIntoView({ block: "nearest" })` unconditionally for the active row. In an iframe at extension origin this is safe; in a host page some browsers historically scrolled the parent document. Pre-existing — not introduced by Phase 8. Noted for future cross-origin scroll audits.

**Fix:** No change needed; flag-only.

---

_Reviewed: 2026-05-21_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
