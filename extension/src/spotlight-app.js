// @ts-check
"use strict";

import { createSpotlight } from "./ui/spotlight.js";
import { loadIndex } from "./data/index-loader.js";
import { ROUTES } from "./data/object-routes.js";

/**
 * Iframe entry point. Runs at `chrome-extension://<id>/spotlight.html` —
 * inside an iframe injected by the page's content script.
 *
 * Architecture:
 *
 *   - The content script (`content.js`) shows/hides this iframe and
 *     tells us when to open or close via `postMessage`. The show
 *     payload also carries the page's `tenantHost` (the iframe is at
 *     extension origin and cannot read `location.hostname` itself).
 *   - We render the dialog inside our own DOM (extension-origin), so
 *     the host page cannot read the user's keystrokes, style us, or
 *     interfere with our listeners.
 *   - Navigation results bubble back to the parent as `zas-navigate`
 *     messages; the page is responsible for committing the URL change
 *     (it knows its origin and protocol; we do not, and shouldn't).
 *   - Object cache RPCs (`zas-cache-status`, `zas-cache-build`,
 *     `zas-cache-cancel`) go directly to the service worker via
 *     `chrome.runtime.sendMessage` — extension iframes share the
 *     extension's runtime channel with the SW, content.js doesn't
 *     need to relay. Cache events from the SW (progress / done /
 *     error) arrive via `chrome.runtime.onMessage` broadcasts; we
 *     filter on `tenantHost` so multiple open Zendesk tabs each only
 *     react to their own builds.
 *
 * Origin trust: we accept `postMessage` events only from
 * `https://*.zendesk.com` parents. Any other parent origin is
 * silently ignored.
 */

/** @typedef {import("./data/index-loader.js").IndexEntry} IndexEntry */

/**
 * Minimal shape of the chrome runtime API we use. The iframe's
 * extension context exposes `chrome.*`; on Firefox/Safari `browser.*`
 * is also available — we resolve via `chrome ?? browser`.
 *
 * @typedef {Object} Port
 * @property {(m: unknown) => void} postMessage
 * @property {() => void} disconnect
 * @property {{ addListener(fn: (m: unknown) => void): void }} onMessage
 * @property {{ addListener(fn: () => void): void }} onDisconnect
 *
 * @typedef {Object} RuntimeApi
 * @property {(msg: unknown) => Promise<unknown>} sendMessage
 * @property {{ addListener(fn: (msg: unknown) => void): void }} onMessage
 * @property {(opts: { name: string }) => Port} connect
 */

/** @type {RuntimeApi} */
const runtime =
  /** @type {any} */ (globalThis).chrome?.runtime ??
  /** @type {any} */ (globalThis).browser?.runtime;

/**
 * Match `https://<sub>.zendesk.com` exactly. Path/port disallowed;
 * scheme locked to https.
 */
const PARENT_ORIGIN_RE = /^https:\/\/[^/]+\.zendesk\.com$/;

/**
 * True iff a `MessageEvent` came from a trusted Zendesk parent.
 * @param {MessageEvent} e
 * @returns {boolean}
 */
const isTrustedParent = (e) => {
  if (typeof e.origin !== "string") return false;
  return PARENT_ORIGIN_RE.test(e.origin);
};

/**
 * Coerce an unknown theme value from the bridge into one of the two
 * supported strings.
 * @param {unknown} v
 * @returns {"dark" | "light"}
 */
const coerceTheme = (v) => (v === "dark" ? "dark" : "light");

/**
 * The mutable index the spotlight filters against in static mode.
 * Starts empty so the dialog can open on Alt+K before `loadIndex()`
 * resolves; the loader's `push` later fills it in, and the next
 * refilter picks the new entries up automatically.
 *
 * @type {IndexEntry[]}
 */
const index = [];

/**
 * Naive English pluralizer for the prefix-discovery labels. Only
 * meaningful word-end is `y` after a consonant ("policy" → "policies");
 * every other route label pluralizes by appending `s` ("trigger" →
 * "triggers", "schedule" → "schedules", "ticket field" → "ticket
 * fields"). No plans for irregular nouns — when one shows up the
 * one-off goes in the route's `label` itself.
 *
 * @param {string} s
 * @returns {string}
 */
const pluralize = (s) => (s.endsWith("y") ? s.slice(0, -1) + "ies" : s + "s");

/**
 * Discovery rows synthesized from `ROUTES`. One per route; selecting a
 * row (handled inside the spotlight controller) autofills the input
 * with `<prefix>:` instead of navigating. Derived from `ROUTES`
 * directly so the prefix list stays a single source of truth — adding
 * an object type in `object-routes.js` automatically grows this list,
 * no `prefixes.json` to keep in sync.
 *
 * The `label` carries the type name plural so a query like "field"
 * matches `tfield`/`ufield`/`ofield` rows; the `section` carries the
 * raw prefix so a query like "auto" matches the `auto` prefix row.
 * Both fields contribute to the AND-tokenize match in `filter.js`.
 *
 * @type {IndexEntry[]}
 */
const prefixEntries = Object.values(ROUTES).map((route) => ({
  label: "Search " + pluralize(route.label),
  url: "",
  section: "prefix: " + route.prefix,
  prefix: route.prefix,
}));

/**
 * Currently-active tenant hostname, set on every `zas-show`. The
 * cache RPCs and port-event filters all key on this. `null` until the
 * first show — guards in the callbacks early-return when null.
 *
 * @type {string | null}
 */
let currentTenantHost = null;

/**
 * Long-lived port to the SW for build commands and event streams.
 * Lazily opened on first build/cancel; reopened automatically if the
 * SW ever disconnects (Chrome SW idle timeout, etc.).
 *
 * Why a port instead of `runtime.sendMessage` broadcasts: Firefox MV3
 * doesn't reliably deliver SW-broadcast events to extension iframes,
 * so progress / done / error events would arrive in Chromium but not
 * Firefox — leaving the build UI stuck on "Building…" until reload.
 * Confirmed 2026-05-05.
 *
 * @type {Port | null}
 */
let buildPort = null;

/**
 * Open (or reuse) the build port. The first message sent through it
 * triggers the SW's `runtime.onConnect` listener; subsequent messages
 * flow through the same channel.
 *
 * @returns {Port}
 */
const ensureBuildPort = () => {
  if (buildPort !== null) return buildPort;
  const port = runtime.connect({ name: "zas-build" });
  port.onMessage.addListener(handlePortMessage);
  port.onDisconnect.addListener(() => {
    if (buildPort === port) buildPort = null;
  });
  buildPort = port;
  return port;
};

/**
 * Action row that kicks off a build of every route in `ROUTES` via
 * the SW. Surfaced at the top of the static-mode result list so a
 * fresh install can populate every cache in one click without
 * learning about prefixes first.
 *
 * The row's `section` text is updated dynamically by the spotlight
 * controller as build-all progress events arrive — this object only
 * carries the initial idle copy.
 *
 * @type {IndexEntry}
 */
const buildAllEntry = {
  label: "Build all object caches",
  url: "",
  section: "Build search cache for triggers, views, macros, …",
  onActivate: () => {
    if (currentTenantHost === null) return;
    try {
      ensureBuildPort().postMessage({
        type: "zas-cache-build-all",
        tenantHost: currentTenantHost,
      });
    } catch {
      /* SW unavailable — nothing kicks off. The action row stays in
         its idle state; user can retry. */
    }
  },
};

const spotlight = createSpotlight({
  index,
  prefixEntries,
  buildAllEntry,
  /**
   * Read the current cache state for one route from the SW. This stays
   * on `runtime.sendMessage` (one-shot request/response) because the
   * sendMessage pattern works fine for single-recipient queries in
   * both browsers — only the SW→iframe broadcast direction is the
   * Firefox quirk that pushed events onto the port.
   *
   * @param {string} routePrefix
   * @returns {Promise<{ items: { id: number, name: string }[], builtAt: string | null, count: number } | null>}
   */
  getObjectCache: async (routePrefix) => {
    if (currentTenantHost === null) return null;
    try {
      const reply = await runtime.sendMessage({
        type: "zas-cache-status",
        tenantHost: currentTenantHost,
        routePrefix,
      });
      if (reply === null || typeof reply !== "object") return null;
      const r = /** @type {any} */ (reply);
      if (typeof r.error === "string") return null;
      return {
        items: Array.isArray(r.items) ? r.items : [],
        builtAt: typeof r.builtAt === "string" ? r.builtAt : null,
        count: typeof r.count === "number" ? r.count : 0,
      };
    } catch {
      return null;
    }
  },
  /**
   * One-shot read of every prefix's `{builtAt, count}` for the active
   * tenant. The SW response shape is `{ metas: Record<prefix, ...> }`;
   * we unwrap and validate per-entry before returning. Failure modes
   * (no tenantHost, SW unavailable, malformed reply) all collapse to
   * an empty object — the spotlight treats that as "no caches yet".
   *
   * @returns {Promise<Record<string, { builtAt: string | null, count: number }>>}
   */
  getAllCacheMeta: async () => {
    if (currentTenantHost === null) return {};
    /** @type {unknown} */
    let reply;
    try {
      reply = await runtime.sendMessage({
        type: "zas-cache-all-meta",
        tenantHost: currentTenantHost,
      });
    } catch {
      return {};
    }
    if (reply === null || typeof reply !== "object") return {};
    const r = /** @type {{ metas?: unknown, error?: unknown }} */ (reply);
    if (typeof r.error === "string") return {};
    if (r.metas === null || typeof r.metas !== "object") return {};
    /** @type {Record<string, { builtAt: string | null, count: number }>} */
    const out = {};
    Object.entries(/** @type {Record<string, unknown>} */ (r.metas)).forEach(
      ([prefix, raw]) => {
        if (raw === null || typeof raw !== "object") return;
        const m = /** @type {{ builtAt?: unknown, count?: unknown }} */ (raw);
        out[prefix] = {
          builtAt: typeof m.builtAt === "string" ? m.builtAt : null,
          count: typeof m.count === "number" ? m.count : 0,
        };
      },
    );
    return out;
  },
  /**
   * Fire-and-forget cache build. SW emits progress/done/error events
   * back through the same port; `handlePortMessage` below dispatches
   * them to the spotlight controller.
   * @param {string} routePrefix
   * @returns {void}
   */
  requestBuild: (routePrefix) => {
    if (currentTenantHost === null) return;
    try {
      ensureBuildPort().postMessage({
        type: "zas-cache-build",
        tenantHost: currentTenantHost,
        routePrefix,
      });
    } catch {
      /* SW unavailable — drop. The build never starts; UI stays in
         whatever state it was. User can retry. */
    }
  },
  /**
   * Cancel the in-flight build for this prefix (if any). The SW
   * abort-signals the fetch loop; existing cache stays intact.
   * @param {string} routePrefix
   * @returns {void}
   */
  cancelBuild: (routePrefix) => {
    if (currentTenantHost === null) return;
    try {
      ensureBuildPort().postMessage({
        type: "zas-cache-cancel",
        tenantHost: currentTenantHost,
        routePrefix,
      });
    } catch {
      /* port already disconnected; the build (if any) was either
         already done or has been GC'd along with the prior port */
    }
  },
  /**
   * Expose the active tenant hostname to the spotlight controller so
   * the `rpm:` control prefix can read/write per-tenant tier prefs.
   * Returned as a callback (rather than captured statically at
   * `createSpotlight` time) because `currentTenantHost` updates on
   * every `zas-show` message — a single tab can navigate between
   * `*.zendesk.com` subdomains while the iframe stays mounted.
   *
   * @returns {string | null}
   */
  tenantHost: () => currentTenantHost,
});

/**
 * Dispatch a parent-origin `MessageEvent` to the spotlight controller.
 * Untrusted origins are dropped before payload parsing; unknown payload
 * types are silently ignored.
 *
 * @param {MessageEvent} e
 * @returns {void}
 */
const handleParentMessage = (e) => {
  if (!isTrustedParent(e)) return;
  const data = e.data;
  if (data === null || typeof data !== "object") return;
  const obj =
    /** @type {{ type?: unknown, theme?: unknown, tenantHost?: unknown }} */ (
      data
    );
  if (obj.type === "zas-show") {
    if (typeof obj.tenantHost === "string") {
      currentTenantHost = obj.tenantHost;
    }
    spotlight.open(coerceTheme(obj.theme));
  } else if (obj.type === "zas-hide") {
    spotlight.close();
  }
};

/**
 * Dispatch a cache event arriving on the SW port. We filter on
 * `tenantHost` so the same iframe — if reused across navigations —
 * doesn't act on events for a previously-open tenant. (Within one
 * tab, this is unlikely; defense in depth.)
 *
 * @param {unknown} msg
 * @returns {void}
 */
function handlePortMessage(msg) {
  if (msg === null || typeof msg !== "object") return;
  if (currentTenantHost === null) return;
  const m =
    /** @type {{ type?: unknown, tenantHost?: unknown, routePrefix?: unknown,
                 soFar?: unknown, total?: unknown,
                 builtAt?: unknown, count?: unknown, skipped?: unknown,
                 message?: unknown,
                 currentIndex?: unknown, totalRoutes?: unknown,
                 currentPrefix?: unknown }} */ (msg);
  if (m.tenantHost !== currentTenantHost) return;

  if (m.type === "zas-cache-build-all-progress") {
    spotlight.onBuildAllProgress(
      typeof m.currentIndex === "number" ? m.currentIndex : 0,
      typeof m.totalRoutes === "number" ? m.totalRoutes : 0,
      typeof m.currentPrefix === "string" ? m.currentPrefix : "",
    );
    return;
  }
  if (m.type === "zas-cache-build-all-done") {
    spotlight.onBuildAllDone();
    return;
  }

  if (typeof m.routePrefix !== "string") return;

  if (m.type === "zas-cache-progress") {
    spotlight.onCacheProgress(
      m.routePrefix,
      typeof m.soFar === "number" ? m.soFar : 0,
      typeof m.total === "number" ? m.total : null,
    );
  } else if (m.type === "zas-cache-done") {
    spotlight.onCacheDone(
      m.routePrefix,
      typeof m.builtAt === "string" ? m.builtAt : null,
      typeof m.count === "number" ? m.count : 0,
      m.skipped === true,
    );
  } else if (m.type === "zas-cache-error") {
    spotlight.onCacheError(
      m.routePrefix,
      typeof m.message === "string" ? m.message : "build failed",
    );
  }
}

/**
 * Kick off the static admin index load in the background. Empty index
 * just means the spotlight opens with a "Loading admin index…" empty
 * state until the load resolves — beats blocking Alt+K on a fetch.
 *
 * Once the entries arrive, push them in and ask the spotlight to
 * re-render; the user might already be staring at the loading message.
 *
 * @returns {void}
 */
const startIndexLoad = () => {
  void (async () => {
    const loaded = await loadIndex();
    index.push(...loaded);
    spotlight.refresh();
  })();
};

window.addEventListener("message", handleParentMessage);
startIndexLoad();
