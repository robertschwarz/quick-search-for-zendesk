// @ts-check
"use strict";

import { throttleBeforeNext } from "./rate-limit.js";

/**
 * Paginated fetch loop for one Zendesk object type, run from the
 * service worker.
 *
 * Two entry points:
 *
 *   - `probeCount(tenantHost, route)` — single cheap request to the
 *     route's `countUrl`. Used by `background.js` for both the rebuild
 *     precheck (skip if cached count matches live count) and to learn
 *     the denominator for the in-progress UX (`240 / 487`).
 *   - `fetchAllPages(tenantHost, route, opts)` — walks every page of
 *     the route's list endpoint with rate-limited spacing, emits
 *     progress between pages, and resolves to the full `ObjectRecord[]`.
 *
 * Authentication travels via the user's Zendesk session cookies
 * (`credentials: "include"`). The SW runs at extension origin, but
 * Zendesk's CORS allows cookie-bearing requests from extensions whose
 * `host_permissions` cover the tenant.
 *
 * Cancellation is via `AbortSignal`: the loop checks `signal.aborted`
 * after each `throttleBeforeNext` and after each response. On abort,
 * we throw `AbortError` so the SW orchestrator knows not to call
 * `writeCache` (the previous cache stays valid).
 */

/** @typedef {import("./object-routes.js").ObjectRoute} ObjectRoute */
/** @typedef {import("./object-routes.js").ObjectRecord} ObjectRecord */

/**
 * Caller-supplied dependencies and signals for `fetchAllPages`. We pass
 * `knownTotal` separately rather than calling `probeCount` internally
 * so the SW can reuse the count it already fetched for the rebuild
 * precheck — saves one round-trip on the rebuild path.
 *
 * @typedef {Object} FetchOpts
 * @property {AbortSignal} signal
 *   Caller's cancellation token. The loop checks `signal.aborted` at
 *   every yield point.
 * @property {(soFar: number, total: number | null) => void} onProgress
 *   Invoked after each successful page parse. `total` is `null` when
 *   the route has no `countUrl` and the SW did not pre-probe.
 * @property {number | null} knownTotal
 *   The denominator for `onProgress`'s `total` argument. Set to
 *   `route.countUrl`'s count if probed up-front; `null` otherwise.
 */

/**
 * Compose the absolute URL for a tenant-relative path.
 * @param {string} tenantHost
 * @param {string} path
 * @returns {string}
 */
const absUrl = (tenantHost, path) => "https://" + tenantHost + path;

/**
 * Throw if the abort signal has already fired. Called at every yield
 * point in the build loop so cancellation is observed promptly without
 * us racing the next `fetch`.
 *
 * @param {AbortSignal} signal
 * @returns {void}
 */
const assertNotAborted = (signal) => {
  if (signal.aborted) {
    throw new DOMException("zas: build cancelled", "AbortError");
  }
};

/**
 * One cheap request to the route's `countUrl`. Returns the integer
 * count from the response body, or `null` if the route has no count
 * endpoint (caller falls back to "always rebuild").
 *
 * Zendesk's `?per_page=1` style returns the full list-endpoint shape
 * with a top-level `count` field — we parse just that. Body shape:
 * `{ triggers: [...], count: 487, next_page: "...", ... }`.
 *
 * `cache: "no-store"` because Firefox's HTTP cache layer otherwise
 * sometimes returns conditional 304 responses that surface to JS with
 * `res.ok === false`. We always want a fresh body for this — the call
 * is small and this path runs at most once per build.
 *
 * @param {string} tenantHost
 * @param {ObjectRoute} route
 * @returns {Promise<number | null>}
 */
export const probeCount = async (tenantHost, route) => {
  if (route.countUrl === null) return null;
  const res = await fetch(absUrl(tenantHost, route.countUrl), {
    credentials: "include",
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(
      "zas: count probe failed: HTTP " + res.status + " " + route.countUrl,
    );
  }
  const body = /** @type {{ count?: unknown }} */ (await res.json());
  if (typeof body.count !== "number" || !Number.isFinite(body.count)) {
    return null;
  }
  return body.count;
};

/**
 * Pull the records array off a list-endpoint response. Defensive:
 * unexpected shapes return `[]` so a malformed page doesn't crash the
 * whole build (we drop the page and stop walking).
 *
 * @param {unknown} body
 * @param {string} listKey
 * @returns {unknown[]}
 */
const pullRecords = (body, listKey) => {
  if (body === null || typeof body !== "object") return [];
  const o = /** @type {Record<string, unknown>} */ (body);
  const list = o[listKey];
  return Array.isArray(list) ? list : [];
};

/**
 * Pull the cursor-pagination meta off a list-endpoint response.
 * Returns `{has_more: false, after_cursor: null}` for any malformed
 * shape — caller treats that as "stop walking".
 *
 * @param {unknown} body
 * @returns {{ hasMore: boolean, afterCursor: string | null }}
 */
const pullMeta = (body) => {
  if (body === null || typeof body !== "object") {
    return { hasMore: false, afterCursor: null };
  }
  const o = /** @type {{ meta?: unknown }} */ (body);
  if (o.meta === null || typeof o.meta !== "object") {
    return { hasMore: false, afterCursor: null };
  }
  const m = /** @type {{ has_more?: unknown, after_cursor?: unknown }} */ (
    o.meta
  );
  return {
    hasMore: m.has_more === true,
    afterCursor: typeof m.after_cursor === "string" ? m.after_cursor : null,
  };
};

/**
 * Walk every page of `route`'s list endpoint, normalize each record,
 * and resolve to the full collected array.
 *
 * Page loop:
 *   1. Throttle before the next request (paces our 30% slice).
 *   2. Check abort.
 *   3. Fetch page; abort propagation via `signal` passed to `fetch`.
 *   4. Pull records via `route.listKey`; normalize; drop nulls; append.
 *   5. Emit `onProgress(soFar, knownTotal)`.
 *   6. Read `meta.has_more`; if false or no `after_cursor`, stop.
 *
 * On 429, we read `Retry-After` (in seconds), sleep that long, and
 * retry the same cursor *once*. A second 429 propagates as an error.
 * The 30% throttle should make 429s rare; the retry is a courtesy for
 * "another integration burned the bucket while we were waiting".
 *
 * @param {string} tenantHost
 * @param {ObjectRoute} route
 * @param {FetchOpts} opts
 * @returns {Promise<ObjectRecord[]>}
 */
export const fetchAllPages = async (tenantHost, route, opts) => {
  /** @type {ObjectRecord[]} */
  const collected = [];
  /** @type {Headers | null} */
  let previousHeaders = null;
  /** @type {string | null} */
  let cursor = null;
  let firstIteration = true;

  while (firstIteration || cursor !== null) {
    firstIteration = false;
    await throttleBeforeNext(previousHeaders);
    assertNotAborted(opts.signal);

    const url = absUrl(tenantHost, route.fetchUrl(cursor));
    let res = await fetch(url, {
      credentials: "include",
      cache: "no-store",
      signal: opts.signal,
    });

    if (res.status === 429) {
      const retryAfterSec = Number(res.headers.get("Retry-After")) || 60;
      await new Promise((r) => setTimeout(r, (retryAfterSec + 1) * 1000));
      assertNotAborted(opts.signal);
      res = await fetch(url, {
        credentials: "include",
        cache: "no-store",
        signal: opts.signal,
      });
    }
    if (!res.ok) {
      throw new Error(
        "zas: list fetch failed: HTTP " + res.status + " " + url,
      );
    }
    previousHeaders = res.headers;

    const body = /** @type {unknown} */ (await res.json());
    const raws = pullRecords(body, route.listKey);
    raws
      .map((raw) => route.normalize(raw))
      .filter((rec) => rec !== null)
      .forEach((rec) => collected.push(/** @type {ObjectRecord} */ (rec)));

    opts.onProgress(collected.length, opts.knownTotal);

    const meta = pullMeta(body);
    cursor = meta.hasMore ? meta.afterCursor : null;
  }

  return collected;
};
