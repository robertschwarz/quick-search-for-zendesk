// @ts-check
"use strict";

import { applyFilter, tokenize, entryMatchesAllTokens } from "../data/filter.js";
import {
  renderListbox,
  renderBuildProgress,
  renderObjectMeta,
  renderControlInfoRow,
  renderControlHeader,
  renderToggleRow,
} from "./listbox.js";
import { commitNavigation } from "./navigation.js";
import { buildDialogElements } from "./dialog-dom.js";
import { wireCombobox } from "./combobox.js";
import { parseQuery, partitionByActive, controlPrefixNames } from "../data/object-search.js";
import { findRoute, ROUTES } from "../data/object-routes.js";
import { tierFor, setTier, SUPPORTED_TIERS } from "../data/tier-pref.js";
import { getStaleDays, setStaleDays, DEFAULT_STALE_DAYS, SUPPORTED_STALE_DAYS } from "../data/stale-pref.js";

/**
 * Spotlight controller — runs inside the extension-origin iframe.
 *
 * Three search modes:
 *
 *   - **Static** (no prefix in input): filters the bundled admin
 *     index. The default mode, behaves exactly as v0.3.0 did.
 *   - **Object** (`prefix:rest` where `prefix` is in
 *     `src/data/object-routes.js`): filters a per-tenant cache held
 *     in IndexedDB by the SW. Reads via `getObjectCache(prefix)`,
 *     drives builds via `requestBuild(prefix)` /
 *     `cancelBuild(prefix)`. Build progress/done/error events arrive
 *     as `onCacheProgress` / `onCacheDone` / `onCacheError` calls
 *     from the parent (`spotlight-app.js`).
 *   - **Control** (`prefix:rest` where `prefix` is a registered control
 *     prefix in `object-search.js#CONTROL_PREFIXES`): in-spotlight
 *     controls that mutate per-tenant preferences and echo
 *     confirmation — no settings UI, no navigation. Current entries:
 *     `rpm:` (set / show the per-tenant rpm tier via `tier-pref.js`),
 *     `stale:` (set / show the per-tenant stale TTL via `stale-pref.js`
 *     — Phase 10 / DIFF-03).
 *
 * Mode-flip rules: the moment a recognized prefix is typed we switch
 * to object mode for that prefix. Bare input → static mode. The two
 * never blend results — `prefix:foo` searches *only* the trigger
 * cache, never the admin index.
 *
 * State model (closure, never on `window`):
 *   - `dialog`, `input`, `listbox` — DOM refs, populated lazily on
 *     first open.
 *   - `filtered` — current displayed entries (IndexEntry shape; for
 *     object mode, synthesized from `{id, name}` rows by gluing in the
 *     route's deep-link path and label as `section`).
 *   - `highlight` — index into `filtered` for the active row.
 *   - `objectCaches` — Map<prefix, {items, builtAt, count}>; the
 *     last cache snapshot we read for each prefix the user has touched.
 *     `"loading"` while an async read is in flight.
 *   - `buildStates` — Map<prefix, {kind, soFar?, total?, message?}>;
 *     non-empty entry means the prefix is currently building or has a
 *     failed build the user hasn't acknowledged.
 *
 * Theme is supplied per-`open` rather than detected here — we are
 * inside an iframe at extension origin and cannot read the host
 * page's computed styles.
 *
 * Dialog dismissal posts `zas-dismiss` up to the parent so the parent
 * can hide the iframe wrapper.
 */

/** @typedef {import("../data/index-loader.js").IndexEntry} IndexEntry */
/** @typedef {import("../data/object-routes.js").ObjectRoute} ObjectRoute */
/** @typedef {import("../data/object-routes.js").ObjectRecord} ObjectRecord */
/** @typedef {{ items: ObjectRecord[], builtAt: string | null, count: number }} CacheState */

/**
 * @typedef {Object} CreateOpts
 * @property {IndexEntry[]} index
 * @property {ReadonlyArray<IndexEntry>} prefixEntries
 *   Discovery rows synthesized from `ROUTES` upstream. Surfaced in
 *   static-mode results when the user has typed a query (hidden on
 *   the empty list to avoid cluttering the cold open). Selecting one
 *   autofills the input with `<entry.prefix>:` instead of navigating.
 * @property {IndexEntry} buildAllEntry
 *   Action row that kicks off a build of every cache. Pinned to the
 *   top of static-mode results. The controller mutates its `section`
 *   text in place to reflect build-all progress.
 * @property {(prefix: string) => Promise<CacheState | null>} getObjectCache
 * @property {() => Promise<Record<string, { builtAt: string | null, count: number }>>} getAllCacheMeta
 *   One-shot read of every cached prefix's `{builtAt, count}` for the
 *   active tenant. Used on dialog open to decide whether the build-all
 *   utility row should read "Build all object caches" or "Rebuild all
 *   object caches" + last-built age. Returning an empty object is
 *   harmless (treated as "nothing built yet").
 * @property {(prefix: string) => void} requestBuild
 * @property {(prefix: string) => void} cancelBuild
 * @property {(() => string | null)=} tenantHost
 *   Optional callback returning the active tenant hostname, or `null`
 *   when not yet known. A callback (not a static string) so the parent
 *   can update the value when the tab navigates between
 *   `*.zendesk.com` subdomains while the iframe stays mounted.
 *
 *   Required for the `rpm:` control prefix (per-tenant tier
 *   persistence keys on hostname). When undefined or returning null,
 *   `renderControl` renders an error row asking the user to open the
 *   spotlight from a Zendesk page — so the controller stays usable
 *   for static/object search even if the parent hasn't been updated.
 */

/**
 * @typedef {Object} Spotlight
 * @property {(theme: "dark" | "light") => void} open
 * @property {() => void} close
 * @property {() => void} refresh
 *   Re-render the listbox against the current input value. Called
 *   when the upstream static index changes (loadIndex resolves).
 * @property {(prefix: string, soFar: number, total: number | null) => void} onCacheProgress
 * @property {(prefix: string, builtAt: string | null, count: number, skipped: boolean) => void} onCacheDone
 * @property {(prefix: string, message: string) => void} onCacheError
 * @property {(currentIndex: number, totalRoutes: number, currentPrefix: string) => void} onBuildAllProgress
 *   Called when the SW advances to the next route during a build-all.
 * @property {() => void} onBuildAllDone
 *   Called when the SW finishes the last route in a build-all.
 */

/**
 * Build a spotlight controller bound to the given dependencies.
 *
 * `index` and the three callbacks are captured by closure. `index` is
 * mutated externally (`spotlight-app.js` pushes when `loadIndex`
 * resolves) — we always read it fresh during refilter, so updates are
 * picked up automatically.
 *
 * @param {CreateOpts} opts
 * @returns {Spotlight}
 */
export const createSpotlight = (opts) => {
  const {
    index,
    prefixEntries,
    buildAllEntry,
    getObjectCache,
    getAllCacheMeta,
    requestBuild,
    cancelBuild,
    tenantHost,
  } = opts;

  // Comma-separated literal "200, 400, 700, 2500" derived from the
  // canonical SUPPORTED_TIERS array in tier-pref.js. Surfaced verbatim
  // in info/error rows for the `rpm:` control so the valid set stays
  // a single source of truth — when SUPPORTED_TIERS grows, the
  // user-facing string follows.
  const SUPPORTED_TIERS_DISPLAY = SUPPORTED_TIERS.join(", ");

  /**
   * Comma-separated literal "1, 3, 5, 7" derived from the canonical
   * SUPPORTED_STALE_DAYS array in stale-pref.js. Surfaced in info/error
   * rows for the `stale:` control so the valid set stays a single
   * source of truth — when SUPPORTED_STALE_DAYS grows, the user-facing
   * string follows automatically.
   */
  const SUPPORTED_STALE_DAYS_DISPLAY = SUPPORTED_STALE_DAYS.join(", ");

  /**
   * IDB store names whose normalized rows carry `active: boolean`.
   * Mirrors PARTICIPATING_STORES in cache-db.js — kept in lockstep
   * manually because importing from cache-db.js would create a
   * dependency cycle (controller → cache-db). Per D-01 + D-12.
   *
   * Used to decide whether to render the include-inactive toggle row
   * for the currently-typed prefix. Non-participating prefixes
   * (groups, sla_policies, custom_roles, dynamic_content) never show
   * the row.
   *
   * @type {ReadonlyArray<string>}
   */
  const PARTICIPATING_TYPES = Object.freeze([
    "triggers", "automations", "macros", "views",
    "ticket_forms", "ticket_fields", "user_fields", "organization_fields",
  ]);

  /**
   * Whether the current prefix-search session should include inactive
   * records. Defaults to `false` (active-only) on every dialog open
   * per D-08 + UI-SPEC default-secure rule. Flipped by:
   *   - click on the toggle row,
   *   - Alt+I (when the toggle row is currently rendered, per D-13).
   *
   * Phase 9 scope reduction (option-a, per Plan 05 Task 2 decision —
   * defaulted to option-a per plan note "until the decision lands,
   * write the code with the SIMPLER approach"): the toggle row is NOT
   * reachable via arrow keys. Enter while keyboard-highlighted is not
   * supported; Alt+I is the documented keyboard activation path and
   * the kbd hint on the toggle row signals it. Screen-reader users
   * still perceive the row via `role="option" + aria-pressed`.
   *
   * Never persisted across opens. Never stored in the DOM (D-10).
   *
   * @type {boolean}
   */
  let includeInactive = false;

  /**
   * Whether the include-inactive toggle row is currently rendered.
   * Tracked alongside the listbox render path so the keymap (`Alt+I`)
   * can apply the symmetric-suppression rule per D-13 + the
   * "Alt+I ↔ toggle-row coupling" note in 09-UI-SPEC.md without
   * scraping the DOM for `.zas-control-row--toggle` (D-10).
   *
   * Updated by `renderObject` whenever it draws or skips the toggle
   * row. Reset to `false` at entry of `renderStatic`, `renderControl`,
   * and `renderObject` so a partial / early-return render leaves the
   * flag consistent — single source of truth is the populated-cache
   * branch in `renderObject` flipping it back to `true`.
   *
   * Read by `keymap.js` via the `isToggleRowVisible` callback surfaced
   * through `wireCombobox`.
   *
   * @type {boolean}
   */
  let toggleRowVisible = false;

  /**
   * Cached current rpm tier for the active tenant. Refreshed on every
   * dialog `open()` and after every successful `setTier`. `null` while
   * the first read is in flight or when the tenant host is unknown.
   *
   * Used in two places:
   *   - The `rpm` static-discovery row's right-column section (renders
   *     the current tier alongside "Select your Zendesk Rate Limit").
   *   - The bare-`rpm:` selector's "current" marker on the matching row.
   *
   * Reading from a cache keeps the static-mode render synchronous — the
   * row appears immediately on dialog open instead of flickering in
   * after an async tier read.
   *
   * @type {200 | 400 | 700 | 2500 | null}
   */
  let currentTier = null;

  /**
   * Cached per-tenant stale TTL (days) for the active tenant. Always
   * an integer in [MIN_STALE_DAYS, MAX_STALE_DAYS] — never `null`.
   *
   * Seeded with `DEFAULT_STALE_DAYS` (3) rather than `null` because
   * Plan 05's badge logic runs on every object-mode render and must
   * produce a synchronous boolean. A `null` seed would require
   * type-narrowing in every caller; the default seed means the badge
   * classifies staleness against 3 days until `refreshCurrentStaleDays`
   * resolves — which is the correct UX (a fresh dialog with a slow IDB
   * read still applies a sensible threshold).
   *
   * Refresh triggers:
   *   - Dialog `open()` — mirrors `currentTier` so a cross-tab
   *     `stale:N` change is picked up on the next open (10-UI-SPEC
   *     Cross-tab consistency note).
   *   - Successful `setStaleDays` write inside `renderStaleControl` —
   *     so the user's just-saved value applies immediately to the badge
   *     logic without a dialog reopen.
   *
   * State lives in this JS closure, never in the DOM (Phase 9 D-10).
   *
   * @type {number}
   */
  let currentStaleDays = DEFAULT_STALE_DAYS;

  /**
   * Milliseconds per day for the stale-cache TTL comparison. Per UI-SPEC
   * Interaction Contract → Read-time staleness rule:
   * `(Date.now() - Date.parse(cache.builtAt)) > staleDays * DAY_MS`.
   *
   * @type {number}
   */
  const DAY_MS = 86_400_000;

  const idleSection = buildAllEntry.section;

  /**
   * Per-prefix `{builtAt, count}` snapshot for every route the
   * spotlight knows about. Populated on every dialog open via
   * `getAllCacheMeta()` and updated incrementally on `onCacheDone`.
   * Used by `renderedBuildAllRow` to switch the row's label between
   * "Build all object caches" and "Rebuild all object caches", and
   * to render the most-recent-built timestamp on the right.
   *
   * Empty Map (no entries) is treated as "no caches exist" — equivalent
   * to "the user has never built anything".
   *
   * @type {Map<string, { builtAt: string | null, count: number }>}
   */
  const allCacheMeta = new Map();

  /**
   * Build-all run state. `null` when idle; populated while a build-all
   * is in flight so `renderStatic` can render the action row's
   * subtitle as live progress ("Building 3/13: macros…") instead of
   * the idle copy.
   *
   * @type {{ currentIndex: number, totalRoutes: number, currentPrefix: string } | null}
   */
  let buildAllState = null;

  /** @type {HTMLDialogElement | null} */ let dialog = null;
  /** @type {HTMLInputElement | null} */ let input = null;
  /** @type {HTMLUListElement | null} */ let listbox = null;
  /** @type {HTMLSpanElement | null} */ let ghostFiller = null;
  /** @type {HTMLSpanElement | null} */ let ghostSuffix = null;
  /** @type {IndexEntry[]} */ let filtered = [];
  let highlight = 0;

  /**
   * Currently-displayed prefix-autocomplete suggestion. Empty string
   * means no suggestion is active (input is in object mode, has no
   * matching prefix, or is empty). When non-empty, holds the full
   * `<prefix>:` string that Tab would commit.
   *
   * @type {string}
   */
  let currentSuggestion = "";

  /** @type {Map<string, CacheState | "loading">} */
  const objectCaches = new Map();

  /**
   * @typedef {{ kind: "building", soFar: number, total: number | null }
   *         | { kind: "error", message: string }} BuildState
   */
  /** @type {Map<string, BuildState>} */
  const buildStates = new Map();

  /**
   * Close the dialog if it exists and is open. No-op otherwise.
   * @returns {void}
   */
  const close = () => {
    if (dialog !== null && dialog.open) dialog.close();
  };

  /**
   * Commit row `i` from the current filtered view.
   *
   * Branches by row kind, in priority order:
   *   - **Action row** (`entry.onActivate` set): invoke the callback;
   *     dialog stays open so the user can watch progress and continue
   *     interacting. Used by build prompts, retry buttons, and the
   *     "build all caches" entrypoint.
   *   - **Prefix-discovery row** (`entry.prefix` set): autofill the
   *     input with `<prefix>:` and refilter; dialog stays open so the
   *     user can keep typing.
   *   - **Navigate row** (default): forward the path to the page-side
   *     bridge, then close. Covers static admin entries and object
   *     deep-links (the latter built upstream by `wrapObjectItem`).
   *
   * Out-of-range indices are silently ignored — the keymap can call
   * this with stale data during rapid filtering.
   *
   * @param {number} i
   * @param {{ newTab: boolean }} [navOpts]
   * @returns {void}
   */
  const selectAt = (i, navOpts = { newTab: false }) => {
    const entry = filtered[i];
    if (entry === undefined) return;
    if (entry.onActivate !== undefined) {
      entry.onActivate();
      return;
    }
    if (entry.prefix !== undefined && input !== null) {
      input.value = entry.prefix + ":";
      input.focus();
      refilter(input.value);
      return;
    }
    commitNavigation(entry, navOpts);
    close();
  };

  /**
   * Synthesize an `IndexEntry`-shaped row from an object record + its
   * route. Lets the listbox renderer treat object and static results
   * uniformly.
   *
   * @param {ObjectRecord} item
   * @param {ObjectRoute} route
   * @returns {IndexEntry}
   */
  const wrapObjectItem = (item, route) => ({
    label: item.name,
    url: route.deepLink(item.id),
    section: route.label,
  });

  /**
   * Re-collect every matching item (active + inactive together) when
   * `includeInactive === true`. Mirrors `partitionByActive`'s match
   * logic but doesn't split on `active`. Used only on the
   * include-inactive-on render — the default-secure path uses
   * `partitionByActive` directly and stays single-pass per D-11.
   *
   * The single-pass property of D-11 only constrains the default
   * (active-only) render; the user has explicitly opted in here, so
   * one extra filter walk over the already-cached items is a
   * negligible cost at typical cache sizes.
   *
   * Empty / whitespace query returns a defensive copy so the caller
   * doesn't accidentally mutate the cache through the returned array.
   *
   * @param {ObjectRecord[]} items
   * @param {string} query
   * @returns {ObjectRecord[]}
   */
  const collectAllMatching = (items, query) => {
    const trimmed = query.trim();
    if (trimmed.length === 0) return items.slice();
    if (/^\d+$/.test(trimmed)) {
      const wantedId = Number(trimmed);
      return items.filter((it) => it.id === wantedId);
    }
    const tokens = tokenize(trimmed);
    return items.filter((it) =>
      entryMatchesAllTokens({ label: it.name, url: "", section: "" }, tokens),
    );
  };

  /**
   * Filter object cache items by query (substring on name; exact on id
   * when input is digits). Returns the wrapped IndexEntry-shaped list
   * so the listbox renderer can consume it without knowing about the
   * `{id, name}` shape.
   *
   * Kept around for non-participating routes whose cache rows lack an
   * `active` field — the active/inactive partition has nothing to
   * split on there, so going through `partitionByActive` would be
   * wasted ceremony.
   *
   * @param {ObjectRecord[]} items
   * @param {string} query
   * @param {ObjectRoute} route
   * @returns {IndexEntry[]}
   */
  const filterObjectItems = (items, query, route) => {
    const trimmed = query.trim();
    if (trimmed.length === 0) return items.map((it) => wrapObjectItem(it, route));
    if (/^\d+$/.test(trimmed)) {
      const wantedId = Number(trimmed);
      return items
        .filter((it) => it.id === wantedId)
        .map((it) => wrapObjectItem(it, route));
    }
    const tokens = tokenize(trimmed);
    return items
      .filter((it) =>
        // Reuse the static-index AND-match logic by passing a
        // structurally-compatible shape. Section is empty so only `name`
        // contributes to the haystack.
        entryMatchesAllTokens(
          { label: it.name, url: "", section: "" },
          tokens,
        ),
      )
      .map((it) => wrapObjectItem(it, route));
  };

  /**
   * Notify the parent that the dialog has been dismissed.
   * @returns {void}
   */
  const notifyDismiss = () => {
    window.parent.postMessage({ type: "zas-dismiss" }, "*");
  };

  /**
   * Find the most recent `builtAt` timestamp across every known route.
   * ISO 8601 strings sort lexicographically so a string `>` comparison
   * is a valid recency check. Returns null when no cache has ever been
   * built (cold extension install, or the meta load hasn't resolved
   * yet).
   *
   * @returns {string | null}
   */
  const mostRecentBuiltAt = () => {
    /** @type {string | null} */
    let max = null;
    allCacheMeta.forEach((meta) => {
      if (meta.builtAt === null) return;
      if (max === null || meta.builtAt > max) max = meta.builtAt;
    });
    return max;
  };

  /**
   * Build the live build-all utility row. Decisions:
   *
   *   - Label flips from "Build" to "Rebuild" the moment any cache
   *     exists (per-route or build-all alike).
   *   - Section shows live progress when a build-all is in flight,
   *     "Last built X ago" when at rest with caches present, or the
   *     idle copy ("Build search cache for triggers, views, …") when
   *     no cache has ever been built.
   *   - `onActivate` is dropped while building so the row is
   *     non-actionable mid-run; restored otherwise so Enter / click
   *     kicks off a (re)build.
   *
   * @returns {IndexEntry}
   */
  const renderedBuildAllRow = () => {
    const recent = mostRecentBuiltAt();
    const hasAnyCache = recent !== null;
    const label = hasAnyCache
      ? "Rebuild all search caches"
      : "Build all search caches";

    if (buildAllState !== null) {
      const { currentIndex, totalRoutes, currentPrefix } = buildAllState;
      return {
        label,
        url: buildAllEntry.url,
        section:
          "Building " +
          (currentIndex + 1) +
          "/" +
          totalRoutes +
          ": " +
          currentPrefix +
          "…",
        kind: /** @type {"utility"} */ ("utility"),
      };
    }

    return {
      label,
      url: buildAllEntry.url,
      section: hasAnyCache ? formatLastBuilt(recent) : idleSection,
      onActivate: buildAllEntry.onActivate,
      kind: /** @type {"utility"} */ ("utility"),
      // v1.1 Phase 10 follow-up: when the most-recent meta row is older
      // than `currentStaleDays`, surface the amber `Stale` badge on the
      // build-all row so static-mode users see a refresh prompt without
      // having to type a prefix. `computeIsStale(null)` returns false so
      // cold caches stay un-badged.
      isStale: computeIsStale(recent),
    };
  };

  /**
   * Render path A — static-mode results from the bundled admin index.
   *
   * Layout:
   *   - "Build all object caches" utility row at the top, but only on
   *     cold-open (empty query) or while a build-all is in flight.
   *     A non-empty search shouldn't surface a setup-time action that
   *     competes with admin-page results; the user can still trigger
   *     build-all by clearing the input. Build-progress takes priority
   *     so the user can keep typing while a run finishes without losing
   *     visibility into it.
   *   - Admin pages from `index.json` follow.
   *   - Prefix-discovery rows are merged in only when the user has
   *     typed something — keeps the cold-open list uncluttered.
   *
   * `applyFilter` is run only over the index + prefix entries; the
   * pinned utility row (when shown) bypasses filtering so it never
   * disappears underneath an unrelated query.
   *
   * @param {string} q
   * @returns {void}
   */
  /**
   * Synthesize the `rpm` discovery row for static-mode results. Mirrors
   * the shape of `prefixEntries` (label + url:"" + section + prefix) so
   * the existing prefix-autofill branch in `selectAt` activates it:
   * Enter populates the input with `rpm:` and the bare-`rpm:` selector
   * renders the four tier rows.
   *
   * The section shows the current tier number (e.g. "200") — keeps the
   * right-column where the user expects category metadata, but uses it
   * as a one-glance status indicator. `currentTier === null` only on a
   * very-early type-before-load race; renders "rpm" as a fallback so
   * the row stays informative.
   *
   * @returns {IndexEntry}
   */
  const rpmDiscoveryRow = () => ({
    label: "Select your Zendesk Rate Limit",
    url: "",
    // Section format `"N rpm"` keeps the user-visible right column
    // looking like a status read ("200 rpm") AND makes the row match a
    // bare "rpm" substring query — `filter.js` matches against
    // `label + " " + section`. A bare "rpm" fallback covers the early
    // race where `currentTier` hasn't loaded yet.
    section: currentTier === null ? "rpm" : currentTier + " rpm",
    prefix: "rpm",
  });

  /**
   * Render path A — static-mode results from the bundled admin index.
   *
   * Layout:
   *   - "Build all object caches" utility row at the top, but only on
   *     cold-open (empty query) or while a build-all is in flight.
   *   - Admin pages from `index.json` follow.
   *   - Prefix-discovery rows + the `rpm` rate-limit-tier discovery row
   *     are merged in only when the user has typed something — keeps
   *     the cold-open list uncluttered.
   *
   * `applyFilter` is run only over the index + prefix entries; the
   * pinned utility row (when shown) bypasses filtering so it never
   * disappears underneath an unrelated query.
   *
   * @param {string} q
   * @returns {void}
   */
  const renderStatic = (q) => {
    if (dialog !== null) dialog.setAttribute("data-mode", "static");
    toggleRowVisible = false;
    const isEmptyQuery = q.trim().length === 0;
    const filterable = isEmptyQuery
      ? index
      : index.concat(prefixEntries).concat([rpmDiscoveryRow()]);
    const showBuildAll = isEmptyQuery || buildAllState !== null;
    const head = showBuildAll ? [renderedBuildAllRow()] : [];
    filtered = [...head, ...applyFilter(q, filterable)];
    highlight = 0;
    if (listbox !== null && input !== null) {
      const emptyMessage =
        index.length === 0 ? "Loading admin index…" : "No results";
      renderListbox(listbox, input, filtered, highlight, selectAt, emptyMessage);
    }
  };

  /**
   * Async-load a cache for a prefix and re-render once it's in. While
   * the load is in flight we set `objectCaches.set(prefix, "loading")`
   * so the renderer shows a loading state without re-triggering reads.
   *
   * @param {string} prefix
   * @returns {Promise<void>}
   */
  const loadCacheAndRerender = async (prefix) => {
    if (objectCaches.get(prefix) === "loading") return;
    objectCaches.set(prefix, "loading");
    const result = await getObjectCache(prefix);
    objectCaches.set(prefix, result ?? { items: [], builtAt: null, count: 0 });
    // Re-render against current input — but only if the user hasn't
    // navigated away from this prefix in the meantime.
    if (input !== null) {
      const parsed = parseQuery(input.value);
      if (parsed.kind === "object" && parsed.prefix === prefix) {
        refilter(input.value);
      }
    }
  };

  /**
   * Trigger a (re)build for `prefix` and re-render. Centralizes the
   * "set building state + post message + refilter" sequence so the
   * build-prompt, retry, and rebuild paths stay in sync.
   *
   * @param {string} prefix
   * @returns {void}
   */
  const triggerBuild = (prefix) => {
    buildStates.set(prefix, { kind: "building", soFar: 0, total: null });
    requestBuild(prefix);
    if (input !== null) refilter(input.value);
  };

  /**
   * Synthesize a single highlight-able action row. Used by the build
   * prompt and retry states so keyboard arrow nav + Enter work the
   * same way they do for normal result rows.
   *
   * @param {{ label: string, section: string, onActivate: () => void }} opts
   * @returns {IndexEntry}
   */
  const actionRow = (opts) => ({
    label: opts.label,
    url: "",
    section: opts.section,
    onActivate: opts.onActivate,
  });

  /**
   * Format the relative-time line for the build prompt's subtitle.
   * Mirrors the helper in `listbox.js` — duplicated rather than
   * exported because it's a one-line cosmetic concern, not a stable
   * API surface.
   *
   * @param {string | null} iso
   * @returns {string}
   */
  const formatLastBuilt = (iso) => {
    if (iso === null) return "Last built: never";
    const t = Date.parse(iso);
    if (Number.isNaN(t)) return "Last built: unknown";
    const deltaSec = Math.floor((Date.now() - t) / 1000);
    if (deltaSec < 30) return "Last built: just now";
    if (deltaSec < 3600) return "Last built: " + Math.floor(deltaSec / 60) + "m ago";
    if (deltaSec < 86400) return "Last built: " + Math.floor(deltaSec / 3600) + "h ago";
    return "Last built: " + Math.floor(deltaSec / 86400) + "d ago";
  };

  /**
   * Compute whether a cached builtAt timestamp is older than the per-tenant
   * TTL. Read-time predicate per UI-SPEC Interaction Contract → Read-time
   * staleness rule. Strictly greater than: exactly `currentStaleDays * DAY_MS`
   * ms old is NOT stale yet.
   *
   * The closure captures `currentStaleDays` directly (live ref to the
   * let-binding) — every invocation reads the current value, so a
   * `setStaleDays` mid-session is picked up on the next render without manual
   * cache invalidation.
   *
   * @param {string | null} cacheBuiltAt
   *   The cache's builtAt ISO timestamp, or null for cold caches.
   * @returns {boolean}
   *   true iff builtAt is non-null AND its age exceeds the cached
   *   `currentStaleDays` threshold. false for cold caches (cold ≠ stale per
   *   UI-SPEC Decision Rationale #7).
   */
  const computeIsStale = (cacheBuiltAt) => {
    if (cacheBuiltAt === null) return false;
    const t = Date.parse(cacheBuiltAt);
    if (Number.isNaN(t)) return false;
    return (Date.now() - t) > currentStaleDays * DAY_MS;
  };

  /**
   * Render path B — object-mode for `prefix`. Branches on build state
   * and cache state in priority order:
   *
   *   1. Active build → progress UI (passive, not navigable).
   *   2. Last build errored → error action row (Enter retries).
   *   3. Cache not yet read from IDB → progress placeholder.
   *   4. Cache empty (never built) → build-prompt action row.
   *   5. Cache populated → result rows + meta row (rebuild + last-built).
   *
   * @param {string} prefix
   * @param {string} query
   * @returns {void}
   */
  const renderObject = (prefix, query) => {
    if (dialog !== null) dialog.setAttribute("data-mode", "object");
    toggleRowVisible = false;
    const route = findRoute(prefix);
    if (route === undefined || listbox === null || input === null) return;

    filtered = [];
    highlight = 0;

    const buildState = buildStates.get(prefix);
    if (buildState !== undefined) {
      if (buildState.kind === "building") {
        renderBuildProgress(listbox, input, {
          label: route.label,
          soFar: buildState.soFar,
          total: buildState.total,
        });
        return;
      }
      // error → action row with retry
      filtered = [
        actionRow({
          label: "Retry build",
          section: "Couldn't build " + route.label + " cache: " + buildState.message,
          onActivate: () => {
            buildStates.delete(prefix);
            triggerBuild(prefix);
          },
        }),
      ];
      renderListbox(listbox, input, filtered, highlight, selectAt, "");
      return;
    }

    const cache = objectCaches.get(prefix);
    if (cache === undefined) {
      void loadCacheAndRerender(prefix);
      renderBuildProgress(listbox, input, {
        label: route.label,
        soFar: 0,
        total: null,
      });
      return;
    }
    if (cache === "loading") {
      renderBuildProgress(listbox, input, {
        label: route.label,
        soFar: 0,
        total: null,
      });
      return;
    }

    if (cache.count === 0 || cache.builtAt === null) {
      filtered = [
        actionRow({
          label: "Build " + route.label + " cache",
          section: formatLastBuilt(cache.builtAt),
          onActivate: () => triggerBuild(prefix),
        }),
      ];
      renderListbox(listbox, input, filtered, highlight, selectAt, "");
      return;
    }

    // Populated cache → partition + (optional) toggle row + meta row + rows.
    //
    // Per D-11: single-pass partition returns {active, inactiveCount}.
    // Per D-12: toggle row renders iff route is participating AND
    //   inactiveCount > 0.
    // Per UI-SPEC default-secure: when includeInactive === false, only
    //   the active partition is shown; when true, every matching row
    //   (active + inactive) is rendered and the inactive ones carry
    //   the badge via the `inactiveFlags` parallel array.
    const isParticipating = PARTICIPATING_TYPES.includes(route.type);
    /** @type {IndexEntry[]} */
    let rows;
    /** @type {ReadonlyArray<boolean> | undefined} */
    let inactiveFlags;
    /** @type {number} */
    let inactiveCount;
    /** @type {boolean} */
    let showToggleRow;
    if (isParticipating) {
      const partition = partitionByActive(cache.items, query, route);
      inactiveCount = partition.inactiveCount;
      showToggleRow = inactiveCount > 0;
      if (includeInactive) {
        const allMatching = collectAllMatching(cache.items, query);
        inactiveFlags = allMatching.map((it) => it.active === false);
        rows = allMatching.map((it) => wrapObjectItem(it, route));
      } else {
        inactiveFlags = undefined;
        rows = partition.active.map((it) => wrapObjectItem(it, route));
      }
    } else {
      // Non-participating routes never carry `active`. Fall back to the
      // existing wrapped-filter path; toggle row never renders.
      inactiveCount = 0;
      showToggleRow = false;
      inactiveFlags = undefined;
      rows = filterObjectItems(cache.items, query, route);
    }
    filtered = rows;
    toggleRowVisible = showToggleRow;

    // Empty-state copy branches on whether there were inactive matches
    // hidden by the OFF toggle. When the toggle is ON we never want the
    // "N inactive hidden" hint because the user has already opted in,
    // so zero out the count we pass through.
    const emptyMessage = "No matching " + route.label + "s";
    const emptyInactiveCount = includeInactive ? 0 : inactiveCount;

    renderListbox(
      listbox,
      input,
      filtered,
      highlight,
      selectAt,
      emptyMessage,
      inactiveFlags,
      emptyInactiveCount,
    );
    /** @type {HTMLLIElement | null} */
    let toggleLi = null;
    if (showToggleRow) {
      toggleLi = renderToggleRow(listbox, {
        on: includeInactive,
        // Phase 9 scope reduction (option-a, see top-of-file JSDoc on
        // `includeInactive`): toggle row is never keyboard-highlighted
        // — Alt+I is the documented keyboard activation path. Mouse
        // click still flips the toggle via the row's mousedown handler.
        isHighlighted: false,
        onToggle: () => {
          includeInactive = !includeInactive;
          if (input !== null) refilter(input.value);
        },
      });
    }
    const isStale = computeIsStale(cache.builtAt);
    renderObjectMeta(listbox, {
      label: route.label,
      builtAt: cache.builtAt,
      onRebuild: () => triggerBuild(prefix),
      isStale,
    });
    // Promote the toggle row to the very top of the listbox, ABOVE the
    // meta row, per UI-SPEC placement: "First row of the listbox when
    // a prefix-search has results AND there is at least one inactive
    // record". `renderToggleRow` appends; `renderObjectMeta` uses
    // `insertBefore(meta, firstChild)`. Re-promote the toggle so the
    // final top-to-bottom order is: toggle row → meta row → result rows.
    if (toggleLi !== null) {
      listbox.insertBefore(toggleLi, listbox.firstChild);
    }
  };

  /**
   * Resolve the active tenant hostname via the parent-supplied
   * callback. Returns `null` when the parent didn't pass a callback,
   * or the callback returns `null` (e.g., the iframe is mounted but
   * the parent hasn't sent its first `zas-show` payload yet). The
   * `rpm:` handler converts a null result into a user-visible error
   * row rather than throwing — keeps the control gracefully
   * non-functional instead of breaking the spotlight outright.
   *
   * @returns {string | null}
   */
  const resolveTenantHost = () => {
    if (tenantHost === undefined) return null;
    const host = tenantHost();
    return typeof host === "string" && host.length > 0 ? host : null;
  };

  /**
   * Render path C — control mode. Dispatches on `parsed.prefix` to
   * per-control helpers: `renderRpmControl` (Phase 8 / rpm:N) and
   * `renderStaleControl` (Phase 10 / stale:N). Each helper owns its
   * render-state table; this function only routes.
   *
   * Pre-empts `renderObject` / `renderStatic` because control prefixes
   * dispatch on `parsed.kind === "control"` from `parseQuery`.
   *
   * Filtered + highlight are zeroed before any render so Enter is a
   * no-op (the row is non-navigable by design, but `selectAt`
   * defending against a stale index is cheaper than reasoning about
   * timing).
   *
   * The host availability check runs here — before the dispatch — so
   * both `rpm:` and `stale:` share a single error path instead of
   * each helper duplicating it.
   *
   * Citations: 08-CONTEXT.md D-04/D-05/D-06 (rpm:N); 10-CONTEXT.md
   * D-08/D-09 (stale:N); 10-UI-SPEC Component 2 (stale render states).
   *
   * @param {{ prefix: string, value: string, valid: boolean }} parsed
   * @returns {void}
   */
  const renderControl = (parsed) => {
    if (dialog !== null) dialog.setAttribute("data-mode", "control");
    toggleRowVisible = false;
    if (listbox === null || input === null) return;
    filtered = [];
    highlight = 0;

    const host = resolveTenantHost();
    if (host === null) {
      renderControlInfoRow(listbox, input, {
        variant: "error",
        title: "Tenant hostname unavailable",
        detail: "Open the spotlight from a Zendesk page and retry.",
      });
      return;
    }

    if (parsed.prefix === "rpm") {
      renderRpmControl(parsed, host);
      return;
    }
    if (parsed.prefix === "stale") {
      renderStaleControl(parsed, host);
      return;
    }
    // Unknown control — surface rather than silently no-op. Any future
    // entry in CONTROL_PREFIXES that reaches here means the controller
    // hasn't been updated to match the parser; this row makes it obvious.
    renderControlInfoRow(listbox, input, {
      variant: "error",
      title: "Unknown control",
      detail: parsed.prefix + ":",
    });
  };

  /**
   * Per-control render helper for `rpm:N`. Extracted in Phase 10 to
   * make room for the parallel `stale:` dispatch in `renderControl`;
   * behavior is identical to the Phase 8 implementation.
   *
   * Render states per 08-CONTEXT.md D-04, D-05, D-06:
   *   - Bare `rpm:` → one selectable row per tier (D-06 revised after
   *     Phase 8 UAT; tier picker reads as "pick one").
   *   - `rpm:N` with N in {200, 400, 700, 2500} → persist tier and echo
   *     confirmation (D-05 valid branch).
   *   - `rpm:N` with N outside the valid set → error row listing
   *     accepted values; nothing persisted (D-05 invalid branch).
   *
   * Per-plan ceilings:
   * https://developer.zendesk.com/api-reference/introduction/rate-limits/#zendesk-support-plan-limits
   *
   * Async-write protection: after `setTier` resolves we re-parse the
   * current input value and abort the render if the user has typed past
   * `rpm:`. Same idiom as `loadCacheAndRerender`.
   *
   * @param {{ prefix: string, value: string, valid: boolean }} parsed
   * @param {string} host
   * @returns {void}
   */
  const renderRpmControl = (parsed, host) => {
    if (listbox === null || input === null) return;

    // Bare `rpm:` — render one selectable row per tier (D-06 revised
    // after Phase 8 UAT). Each row uses `kind: "plain"` so it renders
    // visually identical to a normal navigation row instead of the
    // heavier `--action` card; the tier picker reads as "pick one"
    // rather than "execute this action". `currentTier` may still be
    // `null` if the dialog opened too recently for the cached read to
    // land — rows render anyway, just without the "current" marker.
    if (parsed.value === "") {
      filtered = SUPPORTED_TIERS.map((tier) => {
        /** @type {string[]} */
        const marks = [];
        if (tier === currentTier) marks.push("current");
        if (tier === 200) marks.push("default");
        return {
          label: "rpm:" + tier,
          url: "",
          section: marks.join(" · "),
          kind: /** @type {"plain"} */ ("plain"),
          onActivate: () => {
            void (async () => {
              try {
                await setTier(host, tier);
                currentTier = tier;
              } catch {
                // Persisting the tier is best-effort. A throw here is
                // rare (DB-open failure on a live tenant) and would
                // otherwise leave the spotlight in a half-state; silent
                // swallow keeps the failure mode consistent with
                // `tierFor`'s "fall back to default" stance.
              }
              // Stay open and re-render so the "current" marker moves
              // to the newly-selected row immediately. Guards against
              // the user typing past `rpm:` while the write was in
              // flight (e.g. picked a tier, then started typing
              // something else) — only re-render if we're still on the
              // bare-`rpm:` view.
              if (input === null) return;
              const stillBare = parseQuery(input.value);
              if (
                stillBare.kind === "control" &&
                stillBare.prefix === "rpm" &&
                stillBare.value === ""
              ) {
                refilter(input.value);
              }
            })();
          },
        };
      });
      // Preselect the current row so Enter is a no-op confirm (rather
      // than re-saving). Falls back to the first row (200) when the
      // cache hasn't loaded yet.
      const idx = currentTier === null ? 0 : SUPPORTED_TIERS.indexOf(currentTier);
      highlight = idx >= 0 ? idx : 0;
      renderListbox(listbox, input, filtered, highlight, selectAt, "No results");
      // Prepend the rationale header so a first-time user understands
      // why they're being asked to pick at all. Kept short and factual:
      // the why (no permission to read headers), the what (you pick),
      // the safety (capped under each tier's limit). See 08-CONTEXT.md
      // D-11 for the same framing in JSDoc on rate-limit.js.
      renderControlHeader(
        listbox,
        "To keep this extension low-permission and client-side only, it can't read your Zendesk's rate limits. Set it yourself here — the extension caps its calls under each tier's limit to avoid breaching it.",
      );
      return;
    }

    // Invalid value (D-05 invalid branch). Validator already ran in
    // parseQuery; nothing is persisted.
    if (!parsed.valid) {
      renderControlInfoRow(listbox, input, {
        variant: "error",
        title: "Unsupported tier: " + parsed.value,
        detail: "Valid options: " + SUPPORTED_TIERS_DISPLAY,
      });
      return;
    }

    // Valid value (D-05 valid branch). parsed.value is guaranteed to
    // be one of the supported-tier strings by the parser; Number()
    // produces 200 | 400 | 700 | 2500 verbatim.
    const tierNum = Number(parsed.value);
    /** @type {200 | 400 | 700 | 2500} */
    // SUPPORTED_TIERS membership is enforced by the parser's
    // RPM_VALID_VALUES list; this cast narrows to the union for the
    // pacing-detail helper.
    const tier =
      tierNum === 200 || tierNum === 400 || tierNum === 700 || tierNum === 2500
        ? tierNum
        : 200;
    renderControlInfoRow(listbox, input, {
      variant: "info",
      title: "rpm: " + tier,
      detail: "saving…",
    });
    void (async () => {
      try {
        await setTier(host, tier);
      } catch (err) {
        if (input === null || listbox === null) return;
        const message =
          err instanceof Error ? err.message : "unknown error";
        renderControlInfoRow(listbox, input, {
          variant: "error",
          title: "Couldn't save tier",
          detail: message,
        });
        return;
      }
      if (input === null || listbox === null) return;
      const stillSame = parseQuery(input.value);
      if (
        stillSame.kind !== "control" ||
        stillSame.prefix !== "rpm" ||
        stillSame.value !== parsed.value
      ) {
        return;
      }
      currentTier = tier;
      renderControlInfoRow(listbox, input, {
        variant: "ok",
        title: "rpm: " + tier + " · saved",
        detail: "",
      });
    })();
  };

  /**
   * Per-control render helper for `stale:`.
   *
   * v1.1 UAT (`260522-jjp`): reworked from a continuous 1..30 range
   * with a single info row to a discrete tier picker that mirrors
   * `renderRpmControl`. The original info-only bare branch was
   * unfriendly — users had no in-UI hint about reasonable values and
   * had to type a number with only a "1..30" range to guide them.
   *
   * Render states:
   *   - Bare `stale:` → one selectable row per supported day count
   *     (kind: "plain", same picker shape as rpm tiers), preselected
   *     to the current value, prefaced by a `renderControlHeader`
   *     explanation of what stale TTL controls.
   *   - `stale:N` with N ∈ SUPPORTED_STALE_DAYS → in-flight info row
   *     (`saving…`); on success → ok row (`stale: N · saved`).
   *   - `stale:N` with N not in the supported set → error row with
   *     `Valid options: 1, 3, 5, 7 days` detail; nothing persisted.
   *   - `stale:N` where the `setStaleDays` write throws → error row
   *     with the caught error's message as detail.
   *
   * The valid-set string is built from `SUPPORTED_STALE_DAYS` so a
   * future list change updates the copy in one place. The ellipsis in
   * `saving…` MUST be U+2026 (HORIZONTAL ELLIPSIS).
   *
   * Async-write protection mirrors `renderRpmControl`: after
   * `setStaleDays` resolves we re-parse the current input and abort
   * the render if the user has typed past `stale:N`.
   *
   * @param {{ prefix: string, value: string, valid: boolean }} parsed
   * @param {string} host
   * @returns {void}
   */
  const renderStaleControl = (parsed, host) => {
    if (listbox === null || input === null) return;

    const VALID_OPTIONS_DETAIL =
      "Valid options: " + SUPPORTED_STALE_DAYS_DISPLAY + " days";

    // Bare `stale:` — render one selectable row per supported day count.
    // Visual treatment matches `renderRpmControl`'s tier picker exactly
    // so the two control surfaces read as a single pattern. The
    // explanatory header sits above the rows.
    if (parsed.value === "") {
      filtered = SUPPORTED_STALE_DAYS.map((days) => {
        /** @type {string[]} */
        const marks = [];
        if (days === currentStaleDays) marks.push("current");
        if (days === DEFAULT_STALE_DAYS) marks.push("default");
        return {
          label: "stale:" + days,
          url: "",
          section: marks.join(" · "),
          kind: /** @type {"plain"} */ ("plain"),
          onActivate: () => {
            void (async () => {
              try {
                await setStaleDays(host, days);
                currentStaleDays = days;
              } catch {
                // Persisting is best-effort; rare DB-open failure on a
                // live tenant. Silent swallow matches `getStaleDays`'s
                // "fall back to default" stance (08-CONTEXT.md D-03)
                // and the same pattern in `renderRpmControl`.
              }
              // Stay open + re-render so the "current" marker moves
              // to the newly-selected row immediately. Guard against
              // the user typing past `stale:` while the write was in
              // flight — only re-render if we're still on the bare
              // view.
              if (input === null) return;
              const stillBare = parseQuery(input.value);
              if (
                stillBare.kind === "control" &&
                stillBare.prefix === "stale" &&
                stillBare.value === ""
              ) {
                refilter(input.value);
              }
            })();
          },
        };
      });
      // Preselect the current value so Enter is a no-op confirm. Falls
      // back to the default index if the cached read hasn't landed.
      const idx = SUPPORTED_STALE_DAYS.indexOf(currentStaleDays);
      const defaultIdx = SUPPORTED_STALE_DAYS.indexOf(DEFAULT_STALE_DAYS);
      highlight = idx >= 0 ? idx : (defaultIdx >= 0 ? defaultIdx : 0);
      renderListbox(listbox, input, filtered, highlight, selectAt, "No results");
      // Rationale header — short, factual, mirrors the rpm: framing.
      // Explains what stale TTL is, why the user might want to tune it,
      // and what changing it does.
      renderControlHeader(
        listbox,
        "Show a Stale badge when a search cache is older than N days, prompting a rebuild. Lower values catch admin changes sooner at the cost of more rebuild prompts; the default (3) balances both.",
      );
      return;
    }

    // Invalid value — validator already ran in parseQuery; nothing is
    // persisted. Title uses `Unsupported value:` (not `Unsupported
    // tier:`) for consistency with prior copy.
    if (!parsed.valid) {
      renderControlInfoRow(listbox, input, {
        variant: "error",
        title: "Unsupported value: " + parsed.value,
        detail: VALID_OPTIONS_DETAIL,
      });
      return;
    }

    // Valid value. The parser enforced canonical-integer form via the
    // /^[1-9][0-9]*$/ regex pre-check, AND membership in
    // SUPPORTED_STALE_DAYS via isValidStaleDays. Number(parsed.value)
    // is therefore guaranteed to be one of 1/3/5/7.
    const n = Number(parsed.value);

    // In-flight row rendered synchronously; save fires asynchronously.
    // Ellipsis is U+2026 per 10-UI-SPEC Copywriting Contract.
    renderControlInfoRow(listbox, input, {
      variant: "info",
      title: "stale: " + n,
      detail: "saving…",
    });

    void (async () => {
      try {
        await setStaleDays(host, n);
      } catch (err) {
        if (input === null || listbox === null) return;
        const message = err instanceof Error ? err.message : "unknown error";
        renderControlInfoRow(listbox, input, {
          variant: "error",
          title: "Couldn't save stale TTL",
          detail: message,
        });
        return;
      }
      // Async-write protection: abort render if the user has typed past
      // `stale:N` while the write was in flight (mirrors rpm: pattern).
      if (input === null || listbox === null) return;
      const stillSame = parseQuery(input.value);
      if (
        stillSame.kind !== "control" ||
        stillSame.prefix !== "stale" ||
        stillSame.value !== parsed.value
      ) {
        return;
      }
      // Update the cached value immediately so Plan 05's badge logic
      // reflects the new TTL on the next object-mode render without
      // requiring a dialog reopen.
      currentStaleDays = n;
      renderControlInfoRow(listbox, input, {
        variant: "ok",
        title: "stale: " + n + " · saved",
        detail: "",
      });
    })();
  };

  /**
   * Compute the prefix-autocomplete suggestion for the current input.
   *
   * Suggestion fires only when:
   *   - The input is non-empty and matches `^[a-z]+$` (no colon yet,
   *     no uppercase, no digits) — the same shape `parseQuery` would
   *     classify as static.
   *   - At least one `ROUTES` key starts with that input AND the input
   *     is not already a complete prefix (typing the full word
   *     shouldn't ghost a `:` — Tab on a complete prefix would feel
   *     like cycling through routes, which we don't support).
   *
   * Returns the full `<prefix>:` string if a suggestion is active,
   * empty string otherwise. First matching prefix wins (ROUTES is
   * declaration-ordered and stable; the user-visible "first match"
   * is whichever route was registered first with that letter).
   *
   * @param {string} q
   * @returns {string}
   */
  const computeSuggestion = (q) => {
    if (!/^[a-z][a-z_]*$/.test(q)) return "";
    const prefixes = Object.keys(ROUTES);
    for (const p of prefixes) {
      if (p === q) return "";
      if (p.startsWith(q)) return p + ":";
    }
    return "";
  };

  /**
   * Update the ghost overlay DOM to reflect `suggestion`. The filler
   * span must carry the typed portion exactly so its rendered width
   * pushes the suffix to the right pixel position; the suffix span
   * carries only the not-yet-typed continuation.
   *
   * Both spans are emptied when there is no suggestion so the input
   * looks unchanged.
   *
   * @param {string} typed
   * @param {string} suggestion
   * @returns {void}
   */
  const paintGhost = (typed, suggestion) => {
    if (ghostFiller === null || ghostSuffix === null) return;
    if (suggestion === "") {
      ghostFiller.textContent = "";
      ghostSuffix.textContent = "";
      return;
    }
    ghostFiller.textContent = typed;
    ghostSuffix.textContent = suggestion.slice(typed.length);
  };

  /**
   * Apply the active prefix-autocomplete suggestion. Called by the
   * Tab handler in `keymap.js`. No-op (returning false) if there is
   * no suggestion to accept; consumers use the boolean to decide
   * whether to swallow the Tab event.
   *
   * @returns {boolean}
   */
  const acceptSuggestion = () => {
    if (currentSuggestion === "" || input === null) return false;
    input.value = currentSuggestion;
    refilter(currentSuggestion);
    return true;
  };

  /**
   * Top-level render dispatch. Parses the query and delegates to the
   * matching path. Also recomputes the ghost-suggestion text so the
   * overlay tracks every keystroke.
   *
   * @param {string} q
   * @returns {void}
   */
  const refilter = (q) => {
    const parsed = parseQuery(q);
    switch (parsed.kind) {
      case "static":
        renderStatic(q);
        break;
      case "object":
        renderObject(parsed.prefix, parsed.query);
        break;
      case "control":
        renderControl(parsed);
        break;
    }
    currentSuggestion = parsed.kind === "static" ? computeSuggestion(q) : "";
    paintGhost(q, currentSuggestion);
  };

  /**
   * Re-render against the current input value. Called when upstream
   * data changes (static index loaded; cache rebuild finished). No-op
   * if the dialog hasn't been built yet.
   *
   * @returns {void}
   */
  const refresh = () => {
    if (input === null) return;
    refilter(input.value);
  };

  /**
   * Wire the dialog-level listeners we own here:
   *   - `close` event: notify parent so it hides the iframe.
   *   - backdrop `click`: close when the user clicks outside the panel.
   * @param {HTMLDialogElement} d
   * @returns {void}
   */
  const wireDialogChrome = (d) => {
    d.addEventListener("close", notifyDismiss);
    d.addEventListener("click", (e) => {
      if (e.target === d) close();
    });
  };

  /** @type {() => void} */
  let toggleCogMenuRef = () => {};

  /**
   * Populate the Options popover with one menu item per registered
   * control prefix and wire open/close/select behavior.
   *
   * Behavior contract:
   *   - Click Options button → toggle popover. `aria-expanded` mirrors
   *     `hidden`.
   *   - Click menu item → set input value to `<prefix>:`, place caret
   *     at end, dispatch `input` event so the existing combobox handler
   *     re-runs `refilter` and routes into control mode, close popover,
   *     return focus to the input.
   *   - Escape inside open menu → close, focus the Options button.
   *   - ArrowDown/ArrowUp inside open menu → roving focus across items.
   *   - Click outside the menu (anywhere not in the cog wrap) → close.
   *   - Ctrl/Cmd+, on the input → toggle the popover (bound via keymap).
   *
   * Selection runs on `click`, not `mousedown`. The `mousedown`
   * iteration we shipped first hid the menu before `mouseup` fired,
   * and the synthesized `click` event then bubbled to the dialog with
   * `target === dialog` (because the cursor coordinates were over a
   * dialog area without children once the popover vanished), tripping
   * the backdrop-dismiss handler. Switching to `click` keeps `target`
   * pinned to the `<li>`, and the explicit `stopPropagation()` blocks
   * the dialog's click listener regardless of cursor drift.
   *
   * @param {HTMLButtonElement} button
   * @param {HTMLUListElement} menu
   * @param {HTMLInputElement} inputEl
   * @returns {void}
   */
  const wireCogwheel = (button, menu, inputEl) => {
    /** @type {(open: boolean) => void} */
    const setOpen = (open) => {
      menu.hidden = !open;
      button.setAttribute("aria-expanded", open ? "true" : "false");
    };
    /** @type {HTMLLIElement[]} */
    const items = controlPrefixNames.map((prefix) => {
      const li = document.createElement("li");
      li.className = "zas-footer__cog-item";
      li.setAttribute("role", "menuitem");
      li.setAttribute("tabindex", "-1");
      li.dataset.prefix = prefix;
      li.textContent = prefix + ":";
      li.addEventListener("click", (e) => {
        // Stop the dialog's backdrop-dismiss click listener from firing
        // after this handler completes — the dialog listens for clicks
        // whose target is the dialog itself, and our menu may close
        // mid-event leaving the cursor over an "empty" dialog area.
        e.stopPropagation();
        const value = prefix + ":";
        inputEl.value = value;
        inputEl.setSelectionRange(value.length, value.length);
        inputEl.dispatchEvent(new Event("input", { bubbles: true }));
        setOpen(false);
        inputEl.focus();
      });
      menu.appendChild(li);
      return li;
    });
    /** @type {() => void} */
    const toggle = () => {
      const isOpen = !menu.hidden;
      setOpen(!isOpen);
      if (!isOpen && items.length > 0) items[0].focus();
      else inputEl.focus();
    };
    toggleCogMenuRef = toggle;
    button.addEventListener("click", (e) => {
      // Same backdrop-dismiss guard as the menu items — stop the click
      // from propagating to the dialog's click listener.
      e.stopPropagation();
      toggle();
    });
    // Roving focus inside an open menu — ArrowDown / ArrowUp wrap, Escape
    // closes and returns focus to the Options button. Tab is allowed to
    // exit naturally (no preventDefault) so users can keyboard-escape.
    menu.addEventListener("keydown", (e) => {
      if (items.length === 0) return;
      const activeIdx = items.indexOf(/** @type {HTMLLIElement} */ (document.activeElement));
      if (e.key === "ArrowDown") {
        e.preventDefault();
        const next = activeIdx < 0 ? 0 : (activeIdx + 1) % items.length;
        items[next].focus();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        const next = activeIdx < 0 ? items.length - 1 : (activeIdx - 1 + items.length) % items.length;
        items[next].focus();
      } else if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        if (activeIdx >= 0) items[activeIdx].click();
      } else if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
        button.focus();
      }
    });
    // Outside-click handler: capture phase so it sees the click before
    // the menu item's mousedown commits. Skip when click target is the
    // button itself (the button's own click handler manages toggle) or
    // any descendant of the menu (item mousedown handles selection).
    document.addEventListener("mousedown", (e) => {
      if (menu.hidden) return;
      const t = /** @type {Node} */ (e.target);
      if (button.contains(t) || menu.contains(t)) return;
      setOpen(false);
    }, true);
  };

  /**
   * First-open path: build DOM, store refs, wire listeners, attach to
   * the iframe document, return the dialog. Subsequent opens reuse
   * the cache.
   * @returns {HTMLDialogElement}
   */
  const buildDialog = () => {
    const built = buildDialogElements();
    dialog = built.dialog;
    input = built.input;
    listbox = built.listbox;
    ghostFiller = built.ghostFiller;
    ghostSuffix = built.ghostSuffix;
    wireDialogChrome(dialog);
    document.body.appendChild(dialog);
    wireCogwheel(built.cogButton, built.cogMenu, input);
    wireCombobox({
      input, listbox, refilter, selectAt,
      getFiltered: () => filtered,
      getHighlight: () => highlight,
      setHighlight: (h) => { highlight = h; },
      acceptSuggestion,
      isToggleRowVisible: () => toggleRowVisible,
      toggleIncludeInactive: () => {
        includeInactive = !includeInactive;
        if (input !== null) refilter(input.value);
      },
      toggleCogMenu: () => toggleCogMenuRef(),
    });
    return dialog;
  };

  /**
   * Open the spotlight: lazy-build on first call, theme the dialog,
   * clear the input, prime the listbox, focus + select, then
   * `showModal` if not already open.
   *
   * Idempotent: if the dialog is already open we still reset input +
   * theme + focus so the user lands on a fresh state, but skip
   * `showModal` — calling it twice throws.
   *
   * Resets `includeInactive` to false so each new prefix-search
   * session starts active-only (D-08, default-secure per UI-SPEC).
   * `toggleRowVisible` is NOT reset here — it's a render-derived
   * flag, not user-facing state; the immediate `refilter("")` lands
   * in `renderStatic`, which resets the flag to `false` itself.
   *
   * @param {"dark" | "light"} theme
   * @returns {void}
   */
  const open = (theme) => {
    const d = dialog ?? buildDialog();
    d.setAttribute("data-theme", theme);
    if (input !== null) input.value = "";
    includeInactive = false;
    refilter("");
    if (!d.open) d.showModal();
    if (input !== null) {
      input.focus();
      input.select();
    }
    loadAllCacheMeta();
    refreshCurrentTier();
    refreshCurrentStaleDays();
  };

  /**
   * Lazy-read the active tenant's rpm tier into `currentTier`. Called
   * on every dialog open so the static-mode `rpm` row's right-column
   * value reflects any tier change made since the last open (including
   * changes made from another tab on the same tenant). Tenant host may
   * be null on the very first cold open (parent hasn't sent `zas-show`
   * payload yet); in that case the read is skipped and `currentTier`
   * stays at whatever it was — the row falls back to rendering "rpm"
   * in the section until a real value lands.
   *
   * Fire-and-forget by design: the listbox is fully usable before the
   * read resolves; once it does we re-render only if the user is still
   * on the static-mode listing so the new value appears without a
   * jarring relayout.
   *
   * @returns {void}
   */
  const refreshCurrentTier = () => {
    const host = resolveTenantHost();
    if (host === null) return;
    void tierFor(host).then((t) => {
      currentTier = t;
      if (input === null) return;
      const parsed = parseQuery(input.value);
      if (parsed.kind === "static") refilter(input.value);
    });
  };

  /**
   * Fire-and-forget read of the per-tenant stale TTL into
   * `currentStaleDays`. Mirrors `refreshCurrentTier` exactly.
   *
   * Called on every dialog `open()` so a freshly-opened dialog picks
   * up cross-tab `stale:N` changes (10-UI-SPEC Cross-tab consistency
   * note). Also called after a successful `setStaleDays` write inside
   * `renderStaleControl` so the badge logic in Plan 05 sees the
   * just-saved value immediately without requiring a dialog reopen.
   *
   * On null host (parent hasn't sent `zas-show` yet) the read is
   * skipped and `currentStaleDays` stays at its current value — the
   * default (3) or a previously-loaded per-tenant value.
   *
   * Re-render is gated on `parsed.kind === "object"` (not "static")
   * because `currentStaleDays` is consumed by the object-mode
   * meta-row badge (Plan 05); a static-mode re-render would produce
   * no visible change and would be wasteful.
   *
   * @returns {void}
   */
  const refreshCurrentStaleDays = () => {
    const host = resolveTenantHost();
    if (host === null) return;
    void getStaleDays(host).then((n) => {
      currentStaleDays = n;
      if (input === null) return;
      const parsed = parseQuery(input.value);
      if (parsed.kind === "object") refilter(input.value);
    });
  };

  /**
   * Background-fetch the per-prefix `{builtAt, count}` snapshot from
   * the SW and refresh the build-all utility row.
   *
   * Fire-and-forget by design: the spotlight is fully usable before
   * the meta resolves; once it does we re-render only if the user is
   * still on the static-mode listing (typing a `prefix:` query while
   * the load is in flight is fine — they're not looking at the
   * build-all row anyway).
   *
   * @returns {void}
   */
  const loadAllCacheMeta = () => {
    void (async () => {
      let metas;
      try {
        metas = await getAllCacheMeta();
      } catch {
        return; // SW unavailable; row stays in its current state
      }
      Object.entries(metas).forEach(([prefix, meta]) => {
        allCacheMeta.set(prefix, meta);
      });
      if (input === null) return;
      const parsed = parseQuery(input.value);
      if (parsed.kind === "static") refilter(input.value);
    })();
  };

  /**
   * Cache-progress event from the SW. Update `buildStates` and
   * re-render if the user is currently looking at this prefix.
   * @param {string} prefix
   * @param {number} soFar
   * @param {number | null} total
   * @returns {void}
   */
  const onCacheProgress = (prefix, soFar, total) => {
    buildStates.set(prefix, { kind: "building", soFar, total });
    if (input === null) return;
    const parsed = parseQuery(input.value);
    if (parsed.kind === "object" && parsed.prefix === prefix) {
      refilter(input.value);
    }
  };

  /**
   * Cache-done event from the SW. Wipe build state, refresh cache,
   * re-render. `skipped` (precheck count match) is treated identically
   * — both refresh `builtAt` and the user sees "Just now".
   * @param {string} prefix
   * @param {string | null} builtAt
   * @param {number} count
   * @param {boolean} _skipped
   * @returns {void}
   */
  const onCacheDone = (prefix, builtAt, count, _skipped) => {
    buildStates.delete(prefix);
    // Force-refresh cache from SW; the existing `objectCaches` entry
    // is now stale.
    objectCaches.delete(prefix);
    // Update the all-meta map so the build-all utility row reflects
    // the new builtAt without waiting for the next dialog open. We
    // intentionally set even when `builtAt === null` (malformed SW
    // reply) — `mostRecentBuiltAt` already filters nulls out, and
    // keeping the stale pre-build timestamp would mislead the user
    // into thinking the rebuild succeeded.
    allCacheMeta.set(prefix, { builtAt, count });
    if (input === null) return;
    const parsed = parseQuery(input.value);
    if (parsed.kind === "object" && parsed.prefix === prefix) {
      refilter(input.value);
    } else if (parsed.kind === "static") {
      // Re-render so the build-all row's "Last built" subtitle
      // refreshes if the user is currently on the static list.
      refilter(input.value);
    }
  };

  /**
   * Cache-error event from the SW. Park the message in `buildStates`
   * so the renderer shows an error UI; user can retry.
   * @param {string} prefix
   * @param {string} message
   * @returns {void}
   */
  const onCacheError = (prefix, message) => {
    buildStates.set(prefix, { kind: "error", message });
    if (input === null) return;
    const parsed = parseQuery(input.value);
    if (parsed.kind === "object" && parsed.prefix === prefix) {
      refilter(input.value);
    }
  };

  /**
   * Build-all progress event from the SW. Updates state so the next
   * static-mode render shows live progress in the action row's
   * subtitle. Re-renders only if the user is currently in static
   * mode; in object mode the build-all row isn't visible so a
   * re-render would be wasted DOM work.
   *
   * @param {number} currentIndex
   * @param {number} totalRoutes
   * @param {string} currentPrefix
   * @returns {void}
   */
  const onBuildAllProgress = (currentIndex, totalRoutes, currentPrefix) => {
    buildAllState = { currentIndex, totalRoutes, currentPrefix };
    if (input === null) return;
    const parsed = parseQuery(input.value);
    if (parsed.kind === "static") refilter(input.value);
  };

  /**
   * Build-all done event from the SW. Wipe state so the action row
   * goes back to its idle copy. Wipe per-route cache snapshots too —
   * any prefix the user opens next should fetch the freshly-built
   * cache from IDB rather than reusing a stale "loading" or empty
   * snapshot from before the build.
   *
   * @returns {void}
   */
  const onBuildAllDone = () => {
    buildAllState = null;
    objectCaches.clear();
    if (input === null) return;
    const parsed = parseQuery(input.value);
    if (parsed.kind === "static") refilter(input.value);
  };

  return {
    open,
    close,
    refresh,
    onCacheProgress,
    onCacheDone,
    onCacheError,
    onBuildAllProgress,
    onBuildAllDone,
  };
};
