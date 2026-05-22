// @ts-check
"use strict";

/**
 * Page-side bridge for the spotlight.
 *
 * Three responsibilities:
 *
 *   1. Lazily inject an extension-origin iframe (`spotlight.html`) on the
 *      first toggle. The iframe sits at `position: fixed; inset: 0;
 *      z-index: max` and toggles `display:none/block`. Its document is
 *      `chrome-extension://<id>/spotlight.html` — fully isolated from the
 *      host page's DOM, listeners, and styles.
 *
 *   2. Receive `zas-toggle` from the service worker (Alt+K) and tell the
 *      iframe to open or close.
 *
 *   3. Receive `zas-navigate` and `zas-dismiss` from the iframe; the page
 *      is the only frame that can navigate itself, so navigation always
 *      bubbles back here.
 *
 * Theme detection lives here too — the iframe is at extension origin and
 * cannot read the host page's computed background. We sample the page's
 * effective background per-open and post `"dark" | "light"` along with
 * the show message.
 *
 * The whole thing is wrapped in `boot()` rather than left at module scope
 * so we can early-return cleanly when the extension API is missing (which
 * shouldn't happen but is cheap to defend against).
 */

/**
 * Minimal shape we actually call on the page-side extension API. The
 * project ships no `@types/chrome` dependency, so we declare only what
 * we use and cast in once.
 *
 * @typedef {Object} RuntimeApi
 * @property {(p: string) => string} getURL
 * @property {{ addListener(fn: (msg: unknown) => void): void }} onMessage
 */

/**
 * Resolve the page-side runtime. Firefox/Safari expose `browser.runtime`;
 * Chromium exposes `chrome.runtime`. Both share the surface we use here
 * (`getURL` to resolve the WAR-served `spotlight.html`, and
 * `onMessage.addListener` to receive `zas-toggle` from the SW).
 *
 * @returns {RuntimeApi | undefined}
 */
const resolveRuntime = () => {
  /** @type {RuntimeApi | undefined} */
  const b = /** @type {any} */ (globalThis).browser?.runtime;
  /** @type {RuntimeApi | undefined} */
  const c = /** @type {any} */ (globalThis).chrome?.runtime;
  return b ?? c;
};

/**
 * Match `rgb()`/`rgba()` in either comma- or space-separated CSS syntax.
 * Inline regex (rather than imported from `theme.js`, which is gone)
 * because we only need a single match path here and the iframe — where
 * the dialog actually renders — runs at extension origin and cannot read
 * computed styles cross-origin.
 */
const RGB_RE =
  /rgba?\(\s*(\d+(?:\.\d+)?)\s*[ ,]\s*(\d+(?:\.\d+)?)\s*[ ,]\s*(\d+(?:\.\d+)?)\s*(?:[ ,/]\s*(\d+(?:\.\d+)?%?))?\s*\)/;

/**
 * Parse the optional alpha capture group from a `RegExpMatchArray`
 * produced by `RGB_RE`. Missing group means `rgb(...)` (alpha=1); a
 * trailing `%` divides by 100 (CSS allows it in modern syntax).
 *
 * @param {string | undefined} raw
 * @returns {number}
 */
const parseAlpha = (raw) => {
  if (raw === undefined) return 1;
  if (raw.endsWith("%")) return Number(raw.slice(0, -1)) / 100;
  return Number(raw);
};

/**
 * Walk up from the document's body and return `"dark"` or `"light"` based
 * on the first non-transparent computed background's sRGB luma.
 *
 * Defaults to `"light"` if nothing in the chain has a background, which
 * matches the browser's default canvas. Sampled per open so the dialog
 * always tracks Zendesk's own theme toggle (which mutates `body`
 * background without remounting).
 *
 * @returns {"dark" | "light"}
 */
const detectTheme = () => {
  /** @type {Element | null} */
  let node = document.body ?? document.documentElement;
  while (node !== null) {
    const css = window.getComputedStyle(node).backgroundColor;
    const m = typeof css === "string" ? css.match(RGB_RE) : null;
    if (m !== null) {
      const r = Number(m[1]);
      const g = Number(m[2]);
      const b = Number(m[3]);
      const a = parseAlpha(m[4]);
      const valid =
        !Number.isNaN(r) &&
        !Number.isNaN(g) &&
        !Number.isNaN(b) &&
        !Number.isNaN(a);
      if (valid && a > 0) {
        const luma = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
        return luma < 0.5 ? "dark" : "light";
      }
    }
    node = node.parentElement;
  }
  return "light";
};

/**
 * Compose a fully-qualified URL from an admin path. The iframe sends raw
 * paths because it cannot read our origin (cross-origin reads are
 * blocked); we prepend `protocol + host` here.
 *
 * String concatenation (rather than `new URL(path, location.href)`) keeps
 * any existing query string and hash on the path verbatim — `index.json`
 * is the source of truth for those, and we don't want URL normalization
 * to silently drop or rewrite components.
 *
 * @param {string} path
 *   Admin path beginning with `/`. Caller-trusted; comes from
 *   `index.json` via the iframe.
 * @returns {string}
 */
const buildFullUrl = (path) =>
  window.location.protocol + "//" + window.location.host + path;

/**
 * Build and parent the spotlight iframe. Inline styles are used (rather
 * than a separate stylesheet injected into the page) because we want zero
 * CSS surface in the host page — class names could collide, and an
 * injected `<style>` tag could be removed by an overzealous SPA.
 *
 * `z-index: 2147483647` is the maximum 32-bit signed int — Zendesk's own
 * components will not stack above this. `color-scheme: normal` prevents
 * the host's `color-scheme` cascade from forcing a dark form-control
 * palette into our (themed-ourselves) iframe.
 *
 * `aria-hidden="true"` is set when the iframe is collapsed; we remove it
 * on show so AT users hear the dialog content normally.
 *
 * @param {RuntimeApi} rt
 * @param {() => void} onLoad
 *   Fired exactly once, when the iframe document has finished loading.
 *   Caller uses it to flip a `frameLoaded` flag so subsequent posts can
 *   skip the deferred-listener path.
 * @returns {HTMLIFrameElement}
 */
const buildFrame = (rt, onLoad) => {
  const f = document.createElement("iframe");
  f.src = rt.getURL("spotlight.html");
  f.setAttribute("aria-hidden", "true");
  f.setAttribute("title", "Quick Search for Zendesk");
  f.style.cssText = [
    "position:fixed",
    "inset:0",
    "width:100%",
    "height:100%",
    "border:0",
    "margin:0",
    "padding:0",
    "background:transparent",
    "color-scheme:normal",
    "z-index:2147483647",
    "display:none",
  ].join(";");
  f.addEventListener("load", onLoad, { once: true });
  document.documentElement.appendChild(f);
  return f;
};

/**
 * Boot the bridge. Wraps everything that needs the runtime so the early-
 * return for "no extension API" reads as a single guard.
 *
 * @returns {void}
 */
const boot = () => {
  const rt = resolveRuntime();
  if (rt === undefined) return;

  /** @type {HTMLIFrameElement | null} */
  let frame = null;
  let visible = false;
  let frameLoaded = false;

  /**
   * Cached target origin for messages we post into the iframe. The iframe
   * lives at the extension origin (`chrome-extension://<id>`); we compute
   * it once from the iframe's own `src` rather than hard-coding the id.
   *
   * Populated on first frame build; before then we have no iframe and no
   * reason to post.
   *
   * @type {string | null}
   */
  let frameOrigin = null;

  /**
   * Post a message to the iframe document.
   *
   * `f.contentDocument` is `null` cross-origin, so we cannot inspect
   * `readyState` from here. Instead we track loaded state explicitly via
   * the one-shot `load` listener attached in `buildFrame`. Before that
   * fires, each call registers its own `once` listener — iframe load
   * fires once and they all flush in registration order.
   *
   * @param {HTMLIFrameElement} f
   * @param {Record<string, unknown>} msg
   * @returns {void}
   */
  const postToFrame = (f, msg) => {
    if (frameOrigin === null) frameOrigin = new URL(f.src).origin;
    const targetOrigin = frameOrigin;
    if (frameLoaded) {
      f.contentWindow?.postMessage(msg, targetOrigin);
      return;
    }
    f.addEventListener(
      "load",
      () => {
        f.contentWindow?.postMessage(msg, targetOrigin);
      },
      { once: true },
    );
  };

  /**
   * Lazily build the iframe on first call; idempotent thereafter. The
   * `frameLoaded` flag is set by the one-shot `load` listener registered
   * inside `buildFrame`.
   *
   * @returns {HTMLIFrameElement}
   */
  const ensureFrame = () => {
    if (frame !== null) return frame;
    frame = buildFrame(rt, () => {
      frameLoaded = true;
    });
    return frame;
  };

  /**
   * Show the iframe and tell its document to open the dialog with the
   * current host theme and tenant hostname. The hostname goes along
   * because the iframe is at extension origin and cannot read the
   * page's `location.hostname` itself — but it needs it to scope cache
   * lookups + cache-build RPCs to the right tenant.
   *
   * Order matters: we flip `display:block` *before* posting `zas-show`.
   * `<dialog>.showModal()` inside the iframe assumes the dialog is in a
   * rendered tree — calling it on a `display:none` ancestor's child has
   * worked in our testing, but we don't rely on it.
   *
   * @returns {void}
   */
  const show = () => {
    const f = ensureFrame();
    visible = true;
    f.style.display = "block";
    f.removeAttribute("aria-hidden");
    postToFrame(f, {
      type: "zas-show",
      theme: detectTheme(),
      tenantHost: window.location.hostname,
    });
  };

  /**
   * Hide the iframe and tell its document to close the dialog (so the
   * dialog state is reset for the next show).
   *
   * Idempotent: calling `hide` when already hidden is a no-op except for
   * the redundant `zas-hide` post, which the iframe also treats as a
   * no-op.
   *
   * @returns {void}
   */
  const hide = () => {
    if (frame === null) return;
    visible = false;
    frame.style.display = "none";
    frame.setAttribute("aria-hidden", "true");
    postToFrame(frame, { type: "zas-hide" });
  };

  /**
   * Service-worker -> page bridge. The SW posts `{ type: "zas-toggle" }`
   * each time Alt+K fires; we flip iframe visibility accordingly.
   *
   * Other message types are reserved for future use and ignored here.
   *
   * @param {unknown} msg
   * @returns {void}
   */
  const handleBackgroundMessage = (msg) => {
    if (msg === null || typeof msg !== "object") return;
    const t = /** @type {{ type?: unknown }} */ (msg).type;
    if (t !== "zas-toggle") return;
    if (visible) hide();
    else show();
  };

  /**
   * Iframe -> page bridge: navigate, or dismiss. The dispatched type
   * decides which side-effect to run.
   *
   * @param {unknown} data
   * @returns {void}
   */
  const handleIframeData = (data) => {
    if (data === null || typeof data !== "object") return;
    const obj = /** @type {{ type?: unknown, url?: unknown, newTab?: unknown }} */ (
      data
    );
    if (obj.type === "zas-dismiss") {
      hide();
      return;
    }
    if (obj.type !== "zas-navigate") return;
    if (typeof obj.url !== "string") return;
    const fullUrl = buildFullUrl(obj.url);
    if (obj.newTab === true) {
      window.open(fullUrl, "_blank", "noopener");
    } else {
      window.location.assign(fullUrl);
    }
  };

  /**
   * Top-level `message` listener. We accept only events whose `source` is
   * our own iframe's `contentWindow` — random page scripts spamming
   * `postMessage` at us are rejected before any data parsing.
   *
   * @param {MessageEvent} e
   * @returns {void}
   */
  const handleWindowMessage = (e) => {
    if (frame === null || e.source !== frame.contentWindow) return;
    handleIframeData(e.data);
  };

  rt.onMessage.addListener(handleBackgroundMessage);
  window.addEventListener("message", handleWindowMessage);
};

boot();
