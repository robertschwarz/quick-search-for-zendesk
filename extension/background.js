// @ts-check
"use strict";

import {
  openCacheDb,
  readCache,
  readMeta,
  writeCache,
  touchBuiltAt,
} from "./src/data/cache-db.js";
import { fnv1a32Hex, SIGNATURE_ALGO } from "./src/data/signature.js";
import { findRoute, ROUTES } from "./src/data/object-routes.js";
import { fetchAllPages, probeCount } from "./src/data/object-fetch.js";

/**
 * MV3 background script.
 *
 * Two responsibilities:
 *
 *   1. **Hotkey forward.** Receive the `toggle-spotlight` keyboard
 *      command (Alt+K) and forward `{ type: "zas-toggle" }` to the
 *      active tab's content script. This is the v0.3.0 architecture
 *      (commands API instead of in-page keydown).
 *
 *   2. **Object cache orchestration.** Receive `zas-cache-*` messages
 *      from the spotlight iframe (extension origin, talks to us via
 *      `chrome.runtime.sendMessage` directly), drive the build flow:
 *
 *        a. Resolve the route from `routePrefix`. Unknown → error event.
 *        b. Probe `route.countUrl` (when present) to seed the progress
 *           denominator. The probe result is NOT used as a skip gate
 *           (replaced in v1.1 Phase 10 per 10-CONTEXT.md D-13; v1.0 used
 *           a count-only precheck that missed renames and equal-count churn
 *           — issue #7. v1.1 Phase 10 replaces it with the signature
 *           compare per 10-CONTEXT.md D-13.)
 *        c. Always `fetchAllPages` and stream `zas-cache-progress` events
 *           per page.
 *        d. Compute `fnv1a32Hex` over the fetched items. If the live
 *           signature matches the cached `signature` AND `signatureAlgo`,
 *           call `touchBuiltAt` and emit `zas-cache-done` with
 *           `skipped: true`. Otherwise call
 *           `writeCache(db, type, items, signature)` and emit
 *           `skipped: false`.
 *
 *      Cancellation: a `zas-cache-cancel` message aborts the controller
 *      for that prefix. The fetch loop sees `signal.aborted` between
 *      pages, throws `AbortError`, the orchestrator catches it and
 *      emits `zas-cache-error` (the existing cache stays intact since
 *      we never reach `writeCache`).
 *
 * Cross-browser background-script compat:
 *
 *   - Chrome / Edge / Brave (Chromium MV3) load this file as a `service
 *     worker` (`manifest.background.service_worker`). The SW is ephemeral
 *     and is killed after ~30s of inactivity; that's fine for hotkey
 *     forwarding (listeners re-register synchronously) but the cache
 *     orchestrator holds promise-bound state for the duration of an
 *     in-flight build, which keeps the SW alive (Chrome treats pending
 *     async work as a keep-alive).
 *   - Firefox <121 (MV3) does not implement `service_worker`; it loads
 *     this file as a non-persistent event page via
 *     `manifest.background.scripts`. Firefox 121+ does support
 *     `service_worker`, but `web-ext` (Mozilla's lint/run CLI) still
 *     requires `scripts` to be present for a clean run. The manifest
 *     declares both keys; Chrome ignores `scripts`, Firefox picks
 *     whichever it supports.
 *   - Safari (Web Extension wrapper) supports `service_worker` since
 *     Safari 17. Same code path as Chrome.
 *
 * The code uses only `chrome.commands.*`, `chrome.tabs.*`, and
 * `chrome.runtime.*` APIs, which exist on every supported runtime and
 * have identical shapes between service-worker and event-page contexts.
 * There are no DOM, `window`, or `document` references — both contexts
 * run without any of those. IndexedDB and `fetch` are also available
 * in both.
 */

/**
 * Minimal shape we actually call on the extension API. Declared here
 * because the project ships no `@types/chrome` dependency (no npm allowed)
 * and we still want strict-checked code.
 *
 * @typedef {Object} CommandsApi
 * @property {{ addListener(fn: (cmd: string) => void): void }} onCommand
 *
 * @typedef {Object} TabRef
 * @property {number} [id]
 *
 * @typedef {Object} TabsApi
 * @property {(q: { active: boolean, lastFocusedWindow: boolean }) => Promise<TabRef[]>} query
 * @property {(tabId: number, msg: unknown) => Promise<unknown>} sendMessage
 *
 * @typedef {Object} RuntimeOnMessageListener
 * @property {(fn: (msg: unknown, sender: any, sendResponse: (r: unknown) => void) => boolean | void) => void} addListener
 *
 * @typedef {Object} Port
 * @property {string} name
 * @property {(m: unknown) => void} postMessage
 * @property {() => void} disconnect
 * @property {{ addListener(fn: (m: unknown) => void): void }} onMessage
 * @property {{ addListener(fn: () => void): void }} onDisconnect
 *
 * @typedef {Object} OnConnectListener
 * @property {(fn: (port: Port) => void) => void} addListener
 *
 * @typedef {Object} RuntimeApi
 * @property {RuntimeOnMessageListener} onMessage
 * @property {OnConnectListener} onConnect
 *
 * @typedef {Object} ExtensionApi
 * @property {CommandsApi} commands
 * @property {TabsApi} tabs
 * @property {RuntimeApi} runtime
 */

/**
 * Resolve the extension API. Chrome exposes only `chrome.*`; Firefox/Safari
 * expose both `browser.*` and a `chrome.*` alias. We prefer `chrome` here
 * because the service-worker surface is identical and `chrome` exists on
 * every browser we ship to — keeps the cast count to one.
 *
 * @type {ExtensionApi}
 */
const ext = /** @type {any} */ (globalThis).chrome ??
  /** @type {any} */ (globalThis).browser;

// -----------------------------------------------------------------------
// Hotkey forward (commands API → tabs.sendMessage)
// -----------------------------------------------------------------------

/**
 * Find the tab the user is currently looking at. Returns `undefined` when
 * the active tab has no id (rare — happens for devtools-detached tabs and
 * during the brief window after a tab close). Caller treats `undefined`
 * as "give up silently".
 *
 * `lastFocusedWindow: true` is important on multi-window setups: without
 * it, `active: true` matches the active tab in *every* window, and the
 * order of results is undefined. Limiting to the focused window matches
 * what the user just typed Alt+K into.
 *
 * @returns {Promise<TabRef | undefined>}
 */
const findActiveTab = async () => {
  const tabs = await ext.tabs.query({
    active: true,
    lastFocusedWindow: true,
  });
  const tab = tabs[0];
  if (tab === undefined || tab.id === undefined) return undefined;
  return tab;
};

/**
 * Handle one `toggle-spotlight` command fire. Looks up the active tab and
 * posts `{ type: "zas-toggle" }` to its content script. If no content
 * script is listening (non-Zendesk page, locked-down chrome:// page,
 * etc.), `sendMessage` rejects — we swallow that case because it just
 * means the user pressed Alt+K somewhere we can't help.
 *
 * @param {string} cmd
 *   The command name as registered in `manifest.json`. We only act on
 *   `toggle-spotlight`; any other value is ignored, which leaves room
 *   for future commands without changing the dispatch shape.
 * @returns {Promise<void>}
 */
const handleCommand = async (cmd) => {
  if (cmd !== "toggle-spotlight") return;
  const tab = await findActiveTab();
  if (tab === undefined || tab.id === undefined) return;
  try {
    await ext.tabs.sendMessage(tab.id, { type: "zas-toggle" });
  } catch {
    /* no content script on this tab — non-Zendesk page, give up silently */
  }
};

ext.commands.onCommand.addListener(handleCommand);

// -----------------------------------------------------------------------
// Object cache orchestration
// -----------------------------------------------------------------------

/**
 * Per-prefix in-flight build state. Each entry binds the build's
 * `AbortController` to the iframe `Port` that requested it — events
 * stream back through the same port, and a port disconnect aborts
 * its owned builds.
 *
 * Keyed by `prefix` (not `prefix+tenantHost`) because we only allow
 * one build per prefix at a time. Running two trigger builds in
 * parallel for the same tenant would double the rate-limit
 * consumption; cross-tenant is rare enough to serialize.
 *
 * @typedef {{ controller: AbortController, port: Port }} BuildState
 * @type {Map<string, BuildState>}
 */
const inFlightBuilds = new Map();

/**
 * Send a cache event to one specific port (the one that initiated the
 * build). Wrapped in try/catch because `port.postMessage` throws if the
 * port has disconnected — caller doesn't want to crash a still-running
 * build orchestration just because the iframe was closed.
 *
 * Per-port (rather than broadcast via `runtime.sendMessage`) because
 * Firefox MV3's broadcast doesn't reliably reach extension-origin
 * iframes: events fired from the SW arrive in Chromium iframes but
 * silently go nowhere in Firefox. Ports work in both. Confirmed
 * 2026-05-05.
 *
 * @param {Port} port
 * @param {Record<string, unknown>} event
 * @returns {void}
 */
const emit = (port, event) => {
  try {
    port.postMessage(event);
  } catch {
    /* port disconnected — iframe closed; build continues silently and
       will writeCache to IDB on completion, the user's next dialog
       open just sees the populated cache */
  }
};

/**
 * Read the current cache state for one route. Used to answer
 * `zas-cache-status` and to feed the prefix-search code path with the
 * full record list.
 *
 * @param {string} tenantHost
 * @param {string} routePrefix
 * @returns {Promise<{ items: import("./src/data/cache-db.js").ObjectRecord[], builtAt: string | null, count: number }>}
 */
const readCacheState = async (tenantHost, routePrefix) => {
  const route = findRoute(routePrefix);
  if (route === undefined) {
    return { items: [], builtAt: null, count: 0 };
  }
  const db = await openCacheDb(tenantHost);
  return readCache(db, route.type);
};

/**
 * Run a full build for one route on one tenant, streaming events via
 * the supplied `port`.
 *
 * Step-by-step:
 *
 *   1. Resolve route. Unknown prefix → emit error and stop.
 *   2. Open IDB.
 *   3. Probe `route.countUrl` (when present) for the progress
 *      denominator only (D-15). Always attempted for routes that have a
 *      count endpoint — cold builds now benefit too ("120 / 487" vs
 *      bare "120"). Probe failure falls back to null denominator.
 *   4. Walk pagination with abort + throttle. Emit `progress` per page.
 *   5. Compute `fnv1a32Hex` over the fetched items. Match → `touchBuiltAt`
 *      + emit `done(skipped:true)`. Mismatch → `writeCache(db, type,
 *      items, signature)` + emit `done(skipped:false)` (D-13, D-14, D-16).
 *
 * Errors propagate as `error` events rather than throws. Cancellation
 * (`AbortError`) is treated like an error event with a stable string
 * the iframe can recognize.
 *
 * @param {string} tenantHost
 * @param {string} routePrefix
 * @param {Port} port
 *   The connection port that requested this build. Events stream back
 *   through it; on port disconnect, the build is aborted.
 * @returns {Promise<void>}
 */
const runBuild = async (tenantHost, routePrefix, port) => {
  const route = findRoute(routePrefix);
  if (route === undefined) {
    emit(port, {
      type: "zas-cache-error",
      tenantHost,
      routePrefix,
      message: "Unknown prefix: " + routePrefix,
    });
    return;
  }

  // Cancel any prior in-flight build for the same prefix; UI rule is
  // "rebuild always supersedes". Old controller's signal fires and the
  // running orchestrator falls into its catch block. The prior build's
  // own port (which may differ from `port` if the request came from a
  // different iframe) gets a cancelled error event.
  const prior = inFlightBuilds.get(routePrefix);
  if (prior !== undefined) prior.controller.abort();

  const controller = new AbortController();
  inFlightBuilds.set(routePrefix, { controller, port });

  try {
    const db = await openCacheDb(tenantHost);

    // `readMeta` exports a narrow `{builtAt, count}` shape for back-compat
    // with the cold-cache fallback (returns `{builtAt: null, count: 0}`
    // without signature fields). Widen locally for the v1.1 Phase 10
    // signature compare (D-13, D-14). The cast is safe: the full CacheMeta
    // row does carry `signature` + `signatureAlgo`; only the fallback path
    // omits them, which is the intended "cold cache → treat as mismatch"
    // signal.
    /**
     * @typedef {{ builtAt: string | null, count: number, signature?: string, signatureAlgo?: string }} RebuildCacheMeta
     */
    const cachedMeta = /** @type {RebuildCacheMeta} */ (
      await readMeta(db, route.type)
    );

    // D-15: Probe the count endpoint (when present) to seed the progress
    // denominator. No longer gated on `cachedMeta.count > 0` — cold builds
    // now benefit from a denominator too ("120 / 487" vs bare "120"). Do NOT
    // use the probe result as a skip gate (that was the v1.0 bug — issue #7).
    /** @type {number | null} */
    let knownTotal = null;
    if (route.countUrl !== null) {
      knownTotal = await probeCount(tenantHost, route);
      if (controller.signal.aborted) {
        throw new DOMException("zas: build cancelled", "AbortError");
      }
    }

    // D-13: Always fetchAllPages — no count-comparison skip path.
    const items = await fetchAllPages(tenantHost, route, {
      signal: controller.signal,
      knownTotal,
      onProgress: (soFar, total) => {
        emit(port, {
          type: "zas-cache-progress",
          tenantHost,
          routePrefix,
          soFar,
          total,
        });
      },
    });

    // D-14: Compute the live signature synchronously over the fully-fetched
    // items array. `fnv1a32Hex` is pure CPU work — no abort check needed
    // between the fetch and here; `fetchAllPages` already threw on cancel.
    const liveSig = fnv1a32Hex(items);

    // D-16: Decide between touch-only (signature match) and full writeCache
    // (signature mismatch, algo mismatch, or cold cache).
    //
    // Comparison requires BOTH fields to match:
    //   - `cachedMeta.signature === liveSig`  — hash value matches
    //   - `cachedMeta.signatureAlgo === SIGNATURE_ALGO`  — algo matches
    //
    // The asymmetric algo check is intentional (D-14 "future-proof
    // discriminator"): if a future contributor migrates to SHA-256, the
    // live fnv1a32Hex output cannot be compared against the cached SHA-256
    // row — treat as mismatch and rewrite.
    //
    // Edge cases, each treated as mismatch → fall through to writeCache:
    //   • Cold cache: `cachedMeta.signature === undefined` (meta row
    //     absent; readMeta's cold-cache fallback omits both fields). The
    //     v3→v4 destructive upgrade guarantees this is the universal case
    //     on the user's first rebuild post-upgrade.
    //   • Signature present but wrong algo: `cachedMeta.signatureAlgo`
    //     differs from SIGNATURE_ALGO. Treat as "signature unknown".
    //   • `cachedMeta.count === 0`: cold-cache fallback; signature absent.
    if (
      cachedMeta.signature === liveSig &&
      cachedMeta.signatureAlgo === SIGNATURE_ALGO
    ) {
      // Signatures match — content unchanged. Bump builtAt only (D-16,
      // skipped: true branch). The signature and signatureAlgo on the meta
      // row flow through touchBuiltAt's spread unchanged.
      await touchBuiltAt(db, route.type);
      const refreshed = await readMeta(db, route.type);
      emit(port, {
        type: "zas-cache-done",
        tenantHost,
        routePrefix,
        builtAt: refreshed.builtAt,
        count: refreshed.count,
        skipped: true,
      });
      return;
    }

    // Signature differs, algo differs, or cold cache — full writeCache.
    // Fixes DIFF-01 (rename: any name change flips the signature) and
    // DIFF-02 (equal-count churn: id set changes → different sorted payload
    // → different signature). Pass precomputed liveSig as the 4th arg.
    await writeCache(db, route.type, items, liveSig);

    const meta = await readMeta(db, route.type);
    emit(port, {
      type: "zas-cache-done",
      tenantHost,
      routePrefix,
      builtAt: meta.builtAt,
      count: meta.count,
      skipped: false,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "zas: unknown build error";
    emit(port, {
      type: "zas-cache-error",
      tenantHost,
      routePrefix,
      message,
    });
  } finally {
    // Only clear if we're still the registered controller — a newer
    // build may have replaced us.
    const entry = inFlightBuilds.get(routePrefix);
    if (entry !== undefined && entry.controller === controller) {
      inFlightBuilds.delete(routePrefix);
    }
  }
};

/**
 * Run every route's build sequentially. Used by the "Build all object
 * caches" entrypoint in the spotlight: a single user click triggers
 * 13 builds in a row, rate-limited so the tenant's API budget isn't
 * blown on a cold install.
 *
 * Sequencing is intentional. Running builds in parallel would all
 * compete for the same tenant API budget — `rate-limit.js` throttles
 * a single request stream against the 30% cap, but parallel builds
 * each have their own throttle state and would collectively breach
 * it. Serial keeps the math honest.
 *
 * Per-route progress / done / error events still emit via `runBuild`
 * exactly like a single-route build. We additionally emit a
 * `zas-cache-build-all-progress` event before each route starts, so
 * the iframe can show "Building 3/13: macros…" without having to
 * itself enumerate `ROUTES` and count.
 *
 * Errors on individual routes don't abort the whole run — `runBuild`
 * catches its own errors and emits a `zas-cache-error` event, then
 * resolves cleanly. We move on to the next route. Worst case: a
 * tenant with one renamed admin endpoint loses one cache and gets
 * the other twelve.
 *
 * @param {string} tenantHost
 * @param {Port} port
 * @returns {Promise<void>}
 */
const runBuildAll = async (tenantHost, port) => {
  const routes = Object.values(ROUTES);
  for (const [i, route] of routes.entries()) {
    emit(port, {
      type: "zas-cache-build-all-progress",
      tenantHost,
      currentIndex: i,
      totalRoutes: routes.length,
      currentPrefix: route.prefix,
    });
    await runBuild(tenantHost, route.prefix, port);
  }
  emit(port, {
    type: "zas-cache-build-all-done",
    tenantHost,
  });
};

/**
 * `chrome.runtime.onConnect` handler — port-based bidirectional
 * channel for build commands and event streams. Ports are reliable in
 * both Chromium and Firefox MV3 (unlike `runtime.sendMessage`
 * broadcasts, which Firefox doesn't deliver to extension iframes).
 *
 * Each connected iframe owns its own port. Multiple ports can coexist
 * (multiple Zendesk tabs each with the spotlight open); each gets its
 * own event stream. Port disconnects (iframe destroyed by extension
 * reload, page unload, etc.) abort any builds the port owned.
 *
 * @param {Port} port
 * @returns {void}
 */
const handlePortConnect = (port) => {
  if (port.name !== "zas-build") return;

  port.onMessage.addListener((msg) => {
    if (msg === null || typeof msg !== "object") return;
    const m = /** @type {{ type?: unknown, tenantHost?: unknown, routePrefix?: unknown }} */ (
      msg
    );
    if (typeof m.type !== "string") return;
    if (typeof m.tenantHost !== "string") return;

    // build-all has no `routePrefix`; handle it before the per-route
    // dispatchers so the missing-routePrefix guard doesn't drop it.
    if (m.type === "zas-cache-build-all") {
      void runBuildAll(m.tenantHost, port);
      return;
    }

    if (typeof m.routePrefix !== "string") return;
    if (m.type === "zas-cache-build") {
      void runBuild(m.tenantHost, m.routePrefix, port);
    } else if (m.type === "zas-cache-cancel") {
      const entry = inFlightBuilds.get(m.routePrefix);
      if (entry !== undefined) entry.controller.abort();
    }
  });

  port.onDisconnect.addListener(() => {
    // Abort any builds this port still owned. The orchestrator's catch
    // block emits a (now-undeliverable) cache-error and `emit` swallows
    // the post failure; finally{} cleans the map entry.
    inFlightBuilds.forEach((entry, prefix) => {
      if (entry.port === port) entry.controller.abort();
      void prefix;
    });
  });
};

ext.runtime.onConnect.addListener(handlePortConnect);

/**
 * Read meta (`builtAt` + `count`) for every route the spotlight knows
 * about, on a single tenant. Used by the build-all utility row to
 * decide whether to display "Build…" vs "Rebuild…" + last-built age.
 *
 * Each prefix is read independently; missing/empty stores resolve to
 * `{ builtAt: null, count: 0 }`. Read failures on individual stores
 * degrade to the same null shape rather than failing the whole call —
 * the row only needs the aggregate "any cache exists" signal, not
 * per-route fidelity.
 *
 * @param {string} tenantHost
 * @returns {Promise<Record<string, { builtAt: string | null, count: number }>>}
 */
const readAllCacheMeta = async (tenantHost) => {
  const db = await openCacheDb(tenantHost);
  const prefixes = Object.keys(ROUTES);
  /** @type {Record<string, { builtAt: string | null, count: number }>} */
  const out = {};
  await Promise.all(
    prefixes.map(async (prefix) => {
      const route = ROUTES[prefix];
      try {
        const meta = await readMeta(db, route.type);
        out[prefix] = meta;
      } catch {
        out[prefix] = { builtAt: null, count: 0 };
      }
    }),
  );
  return out;
};

/**
 * `chrome.runtime.onMessage` dispatch for one-shot RPC from the iframe.
 * Two message types: `zas-cache-status` (per-prefix items + meta) and
 * `zas-cache-all-meta` (per-prefix meta only, all prefixes at once).
 * Build/cancel still flow through the port — event delivery is the
 * unreliable Firefox path.
 *
 * @param {unknown} msg
 * @param {any} _sender
 * @param {(r: unknown) => void} sendResponse
 * @returns {boolean | void}
 */
const handleRuntimeMessage = (msg, _sender, sendResponse) => {
  if (msg === null || typeof msg !== "object") return;
  const m = /** @type {{ type?: unknown, tenantHost?: unknown, routePrefix?: unknown }} */ (
    msg
  );

  if (m.type === "zas-cache-status") {
    if (typeof m.tenantHost !== "string" || typeof m.routePrefix !== "string") {
      return;
    }
    void readCacheState(m.tenantHost, m.routePrefix)
      .then(sendResponse)
      .catch((err) => {
        sendResponse({
          error: err instanceof Error ? err.message : "zas: cache read error",
        });
      });
    return true; // async sendResponse
  }

  if (m.type === "zas-cache-all-meta") {
    if (typeof m.tenantHost !== "string") return;
    void readAllCacheMeta(m.tenantHost)
      .then((metas) => sendResponse({ metas }))
      .catch((err) => {
        sendResponse({
          error: err instanceof Error ? err.message : "zas: cache meta error",
        });
      });
    return true; // async sendResponse
  }

  return;
};

ext.runtime.onMessage.addListener(handleRuntimeMessage);
