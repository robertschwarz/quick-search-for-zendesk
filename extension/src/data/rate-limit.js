// @ts-check
"use strict";

/**
 * Zendesk API rate-limit pacing.
 *
 * Original design (since reverted) probed `/api/v2/users/me.json`,
 * read its `X-Rate-Limit` header, and capped our usage at 30% of the
 * tenant's allowance. **That doesn't work in browser fetch.**
 * The Web Fetch spec restricts JavaScript to a small set of
 * "CORS-safelisted" response headers unless the server explicitly
 * lists more in `Access-Control-Expose-Headers`. Zendesk only exposes
 * `X-Zendesk-API-Warn` — `X-Rate-Limit` and `X-Rate-Limit-Remaining`
 * are present on the wire (curl can see them) but invisible to
 * `Headers.get()` from a fetch in the extension SW. Confirmed in both
 * Chromium and Firefox 2026-05-05.
 *
 * Workaround: don't probe. Pace at a hardcoded conservative rate that
 * sits well under any realistic Zendesk plan's per-minute allowance.
 * If a future fetch ever does expose the remaining-bucket headers
 * (e.g., Zendesk widens its expose list, or we use `webRequest` to
 * intercept response headers), `throttleBeforeNext` already reads them
 * opportunistically — when present, it backs off harder; when absent,
 * it falls through to the default pace.
 *
 * Reference: [Zendesk API rate limits](https://developer.zendesk.com/api-reference/introduction/rate-limits/).
 *
 * Default rate math: Zendesk's smallest plan tier is ~700 rpm. We cap
 * at 30% of that → 210 rpm → ~286ms between requests. A tenant on a
 * larger plan still gets the same 286ms pacing — we never go faster
 * than our default cap, but we never go slower than necessary either.
 * The user explicitly opted into building a cache; that's their
 * authorization to spend their share of the budget.
 */

/**
 * Conservative default for tenants on the smallest Zendesk plan
 * (Suite Team / Foundational Support is 700 rpm). Larger plans get the
 * same throttle even though we could push more — keeps the code simple
 * and avoids ever needing the per-tenant probe that browser CORS makes
 * unreliable.
 */
const DEFAULT_TOTAL_RPM = 700;

/**
 * Fraction of the tenant's total allowance we're willing to consume.
 * Hard-coded rather than user-configurable because user-facing knobs
 * conflict with the project's "no settings UI" principle (CLAUDE.md).
 * 30% leaves 70% for the customer's own integrations.
 */
const OUR_SHARE = 0.3;

/**
 * If a response *does* expose `X-Rate-Limit-Remaining` and the bucket
 * has dropped below this fraction, we wait until the per-minute window
 * resets instead of issuing the next request — preserves headroom for
 * other systems consuming the same tenant.
 */
const STRESS_THRESHOLD = 0.7;

/**
 * Sleep duration (ms) between regular requests when no bucket-stress
 * signal is available. `60_000 / (700 * 0.3)` → 286ms.
 */
const DEFAULT_SLEEP_MS = Math.ceil(60_000 / (DEFAULT_TOTAL_RPM * OUR_SHARE));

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
 *         and `X-Rate-Limit-Remaining` (rare in current browsers but
 *         possible if Zendesk widens its expose list), and remaining
 *         has dropped below 70%, sleep until reset (`RateLimit-Reset`,
 *         seconds; falls back to a full minute when absent).
 *       * Otherwise sleep `DEFAULT_SLEEP_MS` (286ms) — paces our 30%
 *         share of a 700 rpm bucket.
 *
 * @param {Headers | null} previousHeaders
 * @returns {Promise<void>}
 */
export const throttleBeforeNext = async (previousHeaders) => {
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

  await sleep(DEFAULT_SLEEP_MS);
};
