// @ts-check
"use strict";

import { SUPPORTED_TIERS } from "./tier-pref.js";

/**
 * Zendesk API rate-limit pacing.
 *
 * Zendesk's per-account rate limits are tiered by plan. Canonical
 * ceilings (raw requests-per-minute):
 *
 *   200, 400, 700, 2500
 *
 * Source of truth:
 * https://developer.zendesk.com/api-reference/introduction/rate-limits/
 * Per-plan ceiling table (which tier maps to which Zendesk plan):
 * https://developer.zendesk.com/api-reference/introduction/rate-limits/#zendesk-support-plan-limits
 *
 * Each tier has a configured *share* — the fraction of the bucket we
 * are willing to spend on a user-initiated cache build. The curve is
 * deliberately polite-tenant-shaped:
 *
 *   tier 200  → 80% share  (effective 160 rpm, ~375 ms/req)
 *   tier 400  → 60% share  (effective 240 rpm, ~250 ms/req)
 *   tier 700  → 40% share  (effective 280 rpm, ~215 ms/req)
 *   tier 2500 → 30% share  (effective 750 rpm,  ~80 ms/req)
 *
 * Rationale: small-bucket tenants are statistically unlikely to be
 * sharing the bucket with critical production integrations, so we can
 * take most of their allowance for an explicit user action. Large-bucket
 * tenants (Enterprise) almost certainly DO have other integrations on
 * the same allowance, so we take less of theirs.
 *
 * User affordance: the `rpm:` spotlight prefix is the only way to pick a
 * tier per-tenant. `rpm:200` / `rpm:400` / `rpm:700` / `rpm:2500` set
 * and persist via `tier-pref.js`; bare `rpm:` shows the current value.
 * No settings UI; no first-build prompt; silent default to 200rpm.
 *
 * Why no dynamic header-driven adaptation? Not impossible — *deliberately
 * not adopted.* Zendesk's wire-level responses do carry the rate-limit
 * headers (`X-Rate-Limit`, `X-Rate-Limit-Remaining`, `RateLimit-Reset`),
 * and curl can see them, but the Web Fetch spec restricts JS to a small
 * set of "CORS-safelisted" headers unless the server lists more in
 * `Access-Control-Expose-Headers`. Zendesk only exposes
 * `X-Zendesk-API-Warn`, so `Headers.get("X-Rate-Limit")` returns `null`
 * in the extension SW (confirmed in both Chromium and Firefox 2026-05).
 *
 * The standard workaround is `chrome.webRequest.onHeadersReceived`,
 * which can read the wire-level headers in observational mode. We tried
 * this and *rejected* it: adding `webRequest` to the manifest triggers
 * the "Read your browsing history on listed sites" install warning on
 * Chrome AND on update, which would re-prompt every existing v1.0.0
 * Chrome Web Store + Firefox AMO installed user. The tier-picker model
 * delivers correct-enough pacing without that permission cost. Revisit
 * only if Zendesk widens its `Access-Control-Expose-Headers` to include
 * the rate-limit headers.
 *
 * The opportunistic stress branch in `throttleBeforeNext` (below) reads
 * `X-Rate-Limit-Remaining` defensively: currently a no-op because
 * Zendesk does not expose that header via fetch CORS, but kept as
 * documentation-of-intent and to leave the fast-path wired if the
 * expose-list ever widens.
 */

/**
 * Fractional share of each tier's allowance we will consume. Frozen so
 * callers can't mutate it; the keys are EXACTLY the values in
 * `SUPPORTED_TIERS` and the relationship is asserted at module load by
 * `assertTierShareCoverage` below.
 *
 * @type {Readonly<Record<number, number>>}
 */
export const TIER_SHARES = Object.freeze({
  200: 0.8,
  400: 0.6,
  700: 0.4,
  2500: 0.3,
});

/**
 * The pacing module's local default tier. Matches `DEFAULT_TIER` in
 * `tier-pref.js` (200rpm). Duplicated rather than imported so the
 * pacing module remains self-contained — `throttleBeforeNext` must
 * still produce a safe pace even if the prefs DB is unavailable
 * mid-build (e.g., quota error, transient browser lock).
 */
const DEFAULT_TIER_FOR_PACING = 200;

/**
 * If a response *does* expose `X-Rate-Limit-Remaining` and the bucket
 * has dropped below this fraction, we wait until the per-minute window
 * resets instead of issuing the next request — preserves headroom for
 * other systems consuming the same tenant. Currently never fires
 * because Zendesk doesn't expose the header (see file preamble).
 */
const STRESS_THRESHOLD = 0.7;

/**
 * Compile-time-ish sanity check: every entry in `SUPPORTED_TIERS` MUST
 * have a corresponding share in `TIER_SHARES`. If a future contributor
 * adds a tier to `tier-pref.js#SUPPORTED_TIERS` without touching this
 * file, this throws at module load so the regression is caught the
 * first time the SW imports rate-limit.js.
 *
 * @returns {void}
 */
const assertTierShareCoverage = () => {
  SUPPORTED_TIERS.forEach((tier) => {
    if (typeof TIER_SHARES[tier] !== "number") {
      throw new Error(
        "zas: TIER_SHARES missing entry for supported tier " + tier,
      );
    }
  });
};
assertTierShareCoverage();

/**
 * Sleep duration (ms) for one request at the given tier. Pure function.
 *
 * Math: `ceil(60_000 / (tier * share))`. Examples:
 *   - 200rpm  × 80% → ceil(60000 / 160) = 375 ms
 *   - 400rpm  × 60% → ceil(60000 / 240) = 250 ms
 *   - 700rpm  × 40% → ceil(60000 / 280) = 215 ms
 *   - 2500rpm × 30% → ceil(60000 / 750) =  80 ms
 *
 * The `??` fallback handles a hypothetical malformed tier passed in
 * (e.g., a future caller wires a number outside the supported set
 * before validation): caller still gets the safe ~375 ms pace of the
 * default tier instead of a `NaN` sleep that would either no-op or
 * spike CPU.
 *
 * @param {number} tier
 * @returns {number}
 */
export const sleepMsForTier = (tier) => {
  const safeTier =
    typeof TIER_SHARES[tier] === "number" ? tier : DEFAULT_TIER_FOR_PACING;
  const share = TIER_SHARES[safeTier];
  return Math.ceil(60_000 / (safeTier * share));
};

/**
 * Read a numeric header. Headers in fetch responses are case-insensitive
 * by spec; `.get()` handles that. Returns `null` when the header is
 * absent (CORS-stripped or genuinely unsent) or unparseable.
 *
 * @param {Headers} headers
 * @param {string} name
 * @returns {number | null}
 */
const readNumericHeader = (headers, name) => {
  const raw = headers.get(name);
  if (raw === null) return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
};

/**
 * Sleep helper. Wraps `setTimeout` in a Promise. Service workers in
 * MV3 honor `setTimeout` natively; the SW stays alive for the duration
 * of an in-flight Promise it returned to its caller, so a sleep inside
 * an awaited build loop doesn't get cut off.
 *
 * @param {number} ms
 * @returns {Promise<void>}
 */
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Pace the next outbound request.
 *
 *   - First call (`previousHeaders === null`): no sleep — nothing to
 *     measure. Just go.
 *   - Subsequent calls:
 *       * If the previous response *did* expose both `X-Rate-Limit`
 *         and `X-Rate-Limit-Remaining` (currently a no-op in Chromium
 *         and Firefox — see file preamble — but harmless and wired so
 *         the fast path remains live if Zendesk's expose-list widens),
 *         and remaining has dropped below 70%, sleep until reset
 *         (`RateLimit-Reset`, seconds; falls back to a full minute when
 *         absent). The D-12 opportunistic branch is independent of the
 *         resolved tier — it always defers to the wire-level headers
 *         when available.
 *       * Otherwise sleep `sleepMsForTier(tier)` — paces our share of
 *         the active tenant's rpm tier.
 *
 * @param {Headers | null} previousHeaders
 * @param {number} tier
 *   Resolved Zendesk plan rpm tier for the active tenant. Caller
 *   (object-fetch.js) reads this once at the top of the page loop via
 *   `tierFor(tenantHost)` so we make one IDB read per build, not one
 *   per page. The value is trusted — callers resolve via
 *   `tier-pref.tierFor`, which always returns a member of
 *   `SUPPORTED_TIERS`. `sleepMsForTier` carries a defensive `??`
 *   fallback for an out-of-set tier anyway.
 * @returns {Promise<void>}
 */
export const throttleBeforeNext = async (previousHeaders, tier) => {
  if (previousHeaders === null) return;

  const total = readNumericHeader(previousHeaders, "X-Rate-Limit");
  const remaining = readNumericHeader(
    previousHeaders,
    "X-Rate-Limit-Remaining",
  );

  if (
    total !== null &&
    total > 0 &&
    remaining !== null &&
    remaining / total < STRESS_THRESHOLD
  ) {
    const resetSec = readNumericHeader(previousHeaders, "RateLimit-Reset");
    await sleep(((resetSec ?? 60) + 1) * 1000);
    return;
  }

  await sleep(sleepMsForTier(tier));
};

/**
 * Next-lower-tier mapping used to build the D-10 hint string when a
 * cache build hits a second consecutive 429. The mapping is encoded as
 * a frozen object literal rather than derived by sorting
 * `SUPPORTED_TIERS` — the set is small and explicit is clearer.
 *
 * Module-scope so the table is allocated once at load, not per-call.
 *
 * Behavior:
 *
 *   - `2500 → 700`
 *   - `700  → 400`
 *   - `400  → 200`
 *   - `200  → 200` (already the floor; return self)
 *
 * @type {Readonly<Record<number, number>>}
 */
const NEXT_LOWER_TIER = Object.freeze({
  2500: 700,
  700: 400,
  400: 200,
  200: 200,
});

/**
 * Look up the next-lower tier below `tier`. Pure function; no DOM, no
 * IDB. Anything outside `SUPPORTED_TIERS` falls through to the safe
 * floor (200rpm).
 *
 * Consumer: `object-fetch.js`'s second-429 error path embeds the
 * returned tier in a copy-pasteable `rpm:N` hint, so the user can type
 * the suggestion straight into the spotlight to step down.
 *
 * @param {number} tier
 * @returns {number}
 */
export const nextLowerTier = (tier) => NEXT_LOWER_TIER[tier] ?? 200;
