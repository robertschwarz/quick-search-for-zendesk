// @ts-check
"use strict";

/**
 * Listbox rendering and highlight movement.
 *
 * The listbox is the visible result list inside the spotlight dialog.
 * Rendering is fully replace-on-change: we tear down all rows and rebuild,
 * which is cheap because the index is small (a few hundred entries at most)
 * and the filtered list is usually much smaller.
 *
 * Highlight movement is in-place (no rerender) for two reasons:
 *   - it preserves any cosmetic transition CSS may apply to row classes,
 *   - it lets us call `scrollIntoView` on the new active row, which is
 *     the entire reason highlight movement exists separately from rendering.
 *
 * ARIA wiring:
 *   - Each row carries `role="option"` and `aria-selected` reflecting
 *     whether it is the current highlight.
 *   - The input's `aria-activedescendant` points at the active row's `id`,
 *     which is how screen readers know which option is "focused" without
 *     real DOM focus moving off the input.
 *
 * Phase 9 (v1.1) adds an inline `.zas-row__badge--inactive` to rows whose
 * item.active===false (passed via `inactiveFlags` parallel array), a
 * `renderToggleRow` helper for the in-spotlight include-inactive control,
 * and an empty-state branch for `No active matches — N inactive hidden`.
 */

/** @typedef {import("../data/index-loader.js").IndexEntry} IndexEntry */

/**
 * Build a `<span>` with class and text content. Used for the two
 * inline children inside each row (label and section).
 *
 * @param {string} cls
 * @param {string} text
 * @returns {HTMLSpanElement}
 */
const span = (cls, text) => {
  const s = document.createElement("span");
  s.className = cls;
  s.textContent = text;
  return s;
};

/**
 * Format an ISO8601 timestamp as a relative phrase: "just now",
 * "5m ago", "3h ago", "2d ago". Returns "never" for `null`.
 *
 * Uses `Date.now()` as the reference, so the string is correct only
 * at render time — that's fine, every render computes fresh.
 *
 * @param {string | null} iso
 * @returns {string}
 */
const formatRelative = (iso) => {
  if (iso === null) return "never";
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "unknown";
  const deltaSec = Math.floor((Date.now() - t) / 1000);
  if (deltaSec < 30) return "just now";
  if (deltaSec < 3600) return Math.floor(deltaSec / 60) + "m ago";
  if (deltaSec < 86400) return Math.floor(deltaSec / 3600) + "h ago";
  return Math.floor(deltaSec / 86400) + "d ago";
};

/**
 * Build the inactive-marker badge span. Phase 9 inserts this between the
 * label and section spans on any row whose backing record has
 * `active === false`. Text is hardcoded ("Inactive"), set via
 * `textContent` (not innerHTML), so there is no CSS-injection surface
 * from caller data.
 *
 * Per UI-SPEC: `aria-label="inactive"` (lowercase) so screen readers read
 * the row as "{label}, inactive, {section}" rather than yelling.
 *
 * @returns {HTMLSpanElement}
 */
const badgeSpan = () => {
  const s = document.createElement("span");
  s.className = "zas-row__badge zas-row__badge--inactive";
  s.setAttribute("aria-label", "inactive");
  s.textContent = "Inactive";
  return s;
};

/**
 * Build the stale-marker badge span. Phase 10 (v1.1) inserts this between
 * the `.zas-object-meta__text` separator and the `.zas-object-meta__action`
 * Rebuild span on populated-cache meta rows whose builtAt is older than the
 * per-tenant TTL. Text is hardcoded ("Stale"), set via `textContent` (not
 * innerHTML), so there is no CSS-injection surface from caller data. Per
 * UI-SPEC Component 1: `aria-label="stale"` (lowercase) so screen readers
 * read the row as "Last built 5d ago, stale, Rebuild button" rather than
 * yelling.
 *
 * @returns {HTMLSpanElement}
 */
const staleBadgeSpan = () => {
  const s = document.createElement("span");
  s.className = "zas-row__badge zas-row__badge--stale";
  s.setAttribute("aria-label", "stale");
  s.textContent = "Stale";
  return s;
};

/**
 * Build one row LI for `entry` at position `index`.
 *
 * `mousedown` is bound (not `click`) and calls `preventDefault` so the
 * focus does not leave the input — clicking on a row would otherwise blur
 * the input, fire a `blur` handler the dialog might respond to, and feel
 * laggy. With `mousedown` + `preventDefault`, focus stays on the input
 * even as the click commits.
 *
 * @param {IndexEntry} entry
 * @param {number} index
 *   Position in the filtered list. Becomes part of the row's DOM `id`
 *   so `aria-activedescendant` can point at it.
 * @param {boolean} isActive
 *   Whether this row is the currently highlighted one.
 * @param {(i: number, opts: { newTab: boolean }) => void} onSelect
 *   Called with `index` and a newTab flag on mousedown. Held Ctrl or Cmd
 *   (or middle-click) routes to `newTab: true`, mirroring the link-modifier
 *   convention used by the Enter keymap.
 * @param {boolean} [inactive=false]
 *   When true, prepend a `.zas-row__badge--inactive` span before the
 *   section inside `.zas-row__trailing`. Per UI-SPEC, badge text is the
 *   literal "Inactive" with `aria-label="inactive"`. Active rows
 *   (default) get NO badge — absence of badge means active, which
 *   reduces visual noise.
 * @returns {HTMLLIElement}
 */
export const buildRow = (entry, index, isActive, onSelect, inactive = false) => {
  const row = document.createElement("li");
  const isAction = typeof entry.onActivate === "function";
  const isUtility = entry.kind === "utility";
  const isPlain = entry.kind === "plain";
  /** @type {string[]} */
  const classes = ["zas-row"];
  // Style modifier precedence: utility > plain > action.
  //
  //   - `"utility"` → quiet single-line row (build-all entrypoint).
  //   - `"plain"` → opt out of card styling even though the row has
  //     `onActivate`. Used by rows that ARE actionable but should read
  //     visually like a normal navigation row (e.g. the `rpm:` tier
  //     picker — selecting sets a preference, but the per-tier rows
  //     should look identical to admin-page rows so the user sees them
  //     as "pick one" rather than "execute this action card").
  //   - default `--action` card style for build/retry prompts whose
  //     visual weight is appropriate.
  if (isUtility) classes.push("zas-row--utility");
  else if (isAction && !isPlain) classes.push("zas-row--action");
  if (isActive) classes.push("zas-row--active");
  row.className = classes.join(" ");
  row.id = "zas-row-" + index;
  row.setAttribute("role", "option");
  row.setAttribute("aria-selected", isActive ? "true" : "false");
  row.appendChild(span("zas-row__label", entry.label));
  // Phase 9: badge + section share a `.zas-row__trailing` wrapper so the
  // top-level flex (label vs trailing) pins both trailing elements to
  // the right edge — the badge sits immediately left of the section
  // instead of drifting with label width.
  const trailing = document.createElement("span");
  trailing.className = "zas-row__trailing";
  if (inactive === true) trailing.appendChild(badgeSpan());
  // v1.1 Phase 10 follow-up: utility rows (currently only the build-all
  // row) can opt into the stale badge via `entry.isStale`. Object-mode
  // meta rows render the same badge via `renderObjectMeta`; the badge
  // logic is intentionally duplicated rather than centralised because
  // the two surfaces differ in DOM containment (row trailing vs. meta
  // row internals).
  if (entry.isStale === true) trailing.appendChild(staleBadgeSpan());
  trailing.appendChild(span("zas-row__section", entry.section));
  row.appendChild(trailing);
  row.addEventListener("mousedown", (e) => {
    e.preventDefault();
    const newTab = e.ctrlKey || e.metaKey || e.button === 1;
    onSelect(index, { newTab });
  });
  return row;
};

/**
 * Format the Phase-9 inactive-aware empty-state copy. Caller passes the
 * count of inactive matches the user could opt into; this returns the
 * UI-SPEC literal string with singular/plural form correct.
 *
 * Singular form (N=1): `1 inactive hidden` (no "s").
 * Plural form  (N>1): `N inactive hidden` ("inactive" still singular, "hidden" still singular — only the count changes).
 *
 * Uses U+2014 em-dash exactly as written in UI-SPEC.
 *
 * @param {number} inactiveCount
 * @returns {string}
 */
const formatInactiveHiddenMessage = (inactiveCount) =>
  "No active matches — " +
  inactiveCount +
  " inactive hidden (Alt+I to include)";

/**
 * Render the empty state. The single `<li class="zas-empty">` row is not
 * itself a listbox option (no `role="option"`), so screen readers won't
 * try to "select" it. We also strip `aria-activedescendant` because there
 * is nothing to point at.
 *
 * The message text is caller-supplied so the spotlight can distinguish
 * "we have no matches for your query" from "the index hasn't finished
 * loading yet", which look identical from this module's perspective
 * (both produce a zero-length entries array).
 *
 * Phase 9: when `inactiveCount > 0`, the caller-supplied `message` is
 * overridden with the UI-SPEC empty-state copy that tells the user how
 * many inactive matches were hidden and how to opt in. `inactiveCount`
 * defaults to 0, which preserves the pre-Phase-9 behavior for all
 * existing callers (static admin index, rpm: picker, etc.).
 *
 * @param {HTMLUListElement} listbox
 * @param {HTMLInputElement} input
 * @param {string} message
 * @param {number} [inactiveCount=0]
 *   Number of inactive matches that exist in the cache for the current
 *   query but were filtered out because the include-inactive toggle is
 *   OFF. Only meaningful in object-mode prefix search; static-mode
 *   callers should omit or pass 0.
 * @returns {void}
 */
const renderEmptyState = (listbox, input, message, inactiveCount = 0) => {
  const li = document.createElement("li");
  li.className = "zas-empty";
  li.textContent =
    inactiveCount > 0 ? formatInactiveHiddenMessage(inactiveCount) : message;
  listbox.appendChild(li);
  input.removeAttribute("aria-activedescendant");
};

/**
 * Replace the listbox contents with rendered rows for `entries` and update
 * `aria-activedescendant` on the input to point at the active row.
 *
 * @param {HTMLUListElement} listbox
 * @param {HTMLInputElement} input
 * @param {IndexEntry[]} entries
 * @param {number} activeIdx
 *   Index of the currently highlighted entry. Caller must keep this within
 *   `[0, entries.length)`; we trust them rather than clamping.
 * @param {(i: number, opts: { newTab: boolean }) => void} onSelect
 *   Forwarded into each row's mousedown handler.
 * @param {string} emptyMessage
 *   Shown when `entries` is empty. Spotlight passes "Loading admin index…"
 *   while the bundled JSON is still in flight, "No results" once the
 *   index is loaded but the active query has no matches.
 * @param {ReadonlyArray<boolean>=} inactiveFlags
 *   Phase 9: parallel array to `entries`. `inactiveFlags[i] === true`
 *   renders entry `i` with the inactive badge. Omit (or pass undefined)
 *   when no entries are inactive — the default static-mode path. When
 *   passed, length MUST equal `entries.length`; mismatch is a caller
 *   bug and we deliberately do not defensively clamp.
 * @param {number} [inactiveCount=0]
 *   Phase 9: number of inactive matches hidden for the current query.
 *   Only consulted when `entries.length === 0`; forwarded to
 *   `renderEmptyState` so the empty branch can switch to the
 *   "N inactive hidden" copy. Defaults to 0 — every static-mode caller
 *   skips this and gets the existing behavior.
 * @returns {void}
 */
export const renderListbox = (
  listbox,
  input,
  entries,
  activeIdx,
  onSelect,
  emptyMessage,
  inactiveFlags,
  inactiveCount = 0,
) => {
  listbox.textContent = "";
  if (entries.length === 0) {
    renderEmptyState(listbox, input, emptyMessage, inactiveCount);
    return;
  }
  const frag = document.createDocumentFragment();
  entries
    .map((e, i) =>
      buildRow(e, i, i === activeIdx, onSelect, inactiveFlags?.[i] ?? false),
    )
    .forEach((row) => frag.appendChild(row));
  listbox.appendChild(frag);
  input.setAttribute("aria-activedescendant", "zas-row-" + activeIdx);
};

/**
 * Collect every `.zas-row` inside `listbox` as `HTMLElement[]`.
 *
 * `querySelectorAll` returns a `NodeListOf<Element>`; we narrow each entry
 * to `HTMLElement` because the highlight update calls `.classList`,
 * `.setAttribute`, and `.scrollIntoView`, none of which exist on plain
 * `Element` under strict checks.
 *
 * @param {HTMLUListElement} listbox
 * @returns {HTMLElement[]}
 */
const collectRows = (listbox) => {
  /** @type {HTMLElement[]} */
  const rows = [];
  listbox.querySelectorAll(".zas-row").forEach((node) => {
    if (node instanceof HTMLElement) rows.push(node);
  });
  return rows;
};

/**
 * Update one row's "I am the active option" presentation. Pulled out of
 * the iteration body so the loop in `moveHighlight` reads as "for each
 * row, paint it active or not".
 *
 * @param {HTMLElement} row
 * @param {boolean} active
 * @returns {void}
 */
const paintRow = (row, active) => {
  row.setAttribute("aria-selected", active ? "true" : "false");
  row.classList.toggle("zas-row--active", active);
  if (active) row.scrollIntoView({ block: "nearest" });
};

/**
 * Move the highlight by `delta`, wrapping at the ends, and update the
 * affected row presentation in-place (no full rerender).
 *
 * `length === 0` short-circuits with the unchanged `current` so callers
 * don't need to guard against an empty listbox before dispatching.
 *
 * @param {HTMLUListElement} listbox
 * @param {HTMLInputElement} input
 * @param {number} current
 *   Current highlight index in the filtered list.
 * @param {number} delta
 *   Signed step; +1 for down, -1 for up.
 * @param {number} length
 *   Length of the filtered list. Used for modulo wrap.
 * @returns {number}
 *   New highlight index.
 */
export const moveHighlight = (listbox, input, current, delta, length) => {
  if (length === 0) return current;
  const next = (current + delta + length) % length;
  collectRows(listbox).forEach((row, i) => paintRow(row, i === next));
  input.setAttribute("aria-activedescendant", "zas-row-" + next);
  return next;
};

// -----------------------------------------------------------------------
// Object-search render paths
// -----------------------------------------------------------------------

/**
 * Wipe the listbox and remove `aria-activedescendant`. Shared first
 * step for the progress render path. Stops screen readers from
 * announcing a stale option as "selected" while we render new content.
 *
 * @param {HTMLUListElement} listbox
 * @param {HTMLInputElement} input
 * @returns {void}
 */
const clearListbox = (listbox, input) => {
  listbox.textContent = "";
  input.removeAttribute("aria-activedescendant");
};

/**
 * Render the in-progress build state: numeric counter + thin
 * percentage bar. `total === null` (route has no count endpoint, or
 * the precheck wasn't run) collapses to "Building… 240" with an
 * indeterminate-looking bar at 0% width.
 *
 * Rendered as a non-`role="option"` LI: progress is passive display,
 * not a navigable target. Arrow keys are no-ops while building.
 *
 * @param {HTMLUListElement} listbox
 * @param {HTMLInputElement} input
 * @param {{ label: string, soFar: number, total: number | null }} opts
 * @returns {void}
 */
export const renderBuildProgress = (listbox, input, opts) => {
  clearListbox(listbox, input);
  const wrap = document.createElement("li");
  wrap.className = "zas-build-progress";
  const text = document.createElement("div");
  text.className = "zas-build-progress__text";
  text.textContent =
    opts.total === null
      ? "Building " + opts.label + " cache… " + opts.soFar
      : "Building " +
        opts.label +
        " cache… " +
        opts.soFar +
        " / " +
        opts.total;
  const barOuter = document.createElement("div");
  barOuter.className = "zas-build-progress__bar";
  const barInner = document.createElement("div");
  barInner.className = "zas-build-progress__bar-inner";
  const pct =
    opts.total === null || opts.total === 0
      ? 0
      : Math.min(100, Math.round((opts.soFar / opts.total) * 100));
  barInner.style.width = pct + "%";
  barOuter.appendChild(barInner);
  wrap.appendChild(text);
  wrap.appendChild(barOuter);
  listbox.appendChild(wrap);
};

/**
 * Render a single passive info/status row for control prefixes (`rpm:`
 * being the only one today). Third instance of the existing
 * non-navigable-row pattern, after `zas-empty` and `zas-build-progress`.
 *
 * Variant classes (`--info` / `--ok` / `--error`) are appended to the
 * base class so styling can branch on render kind without the renderer
 * caring. No CSS rules are required for the row to function — it falls
 * through to default LI rendering when unstyled.
 *
 * ARIA wiring:
 *   - No `role="option"` so arrow-key navigation in `moveHighlight`
 *     (which collects `.zas-row` only) doesn't move the highlight onto
 *     this row. Mirrors `renderEmptyState` and `renderBuildProgress`.
 *   - `aria-live="polite"` so screen readers announce the row's
 *     contents when it appears or its text changes, without stealing
 *     focus from the input.
 *   - No event listeners. Enter is a no-op because the controller sets
 *     `filtered = []` before rendering this row, so `selectAt` finds
 *     nothing to commit; Esc is handled at the dialog level.
 *
 * @param {HTMLUListElement} listbox
 * @param {HTMLInputElement} input
 * @param {{ variant: "info" | "ok" | "error", title: string, detail: string }} opts
 * @returns {void}
 */
export const renderControlInfoRow = (listbox, input, opts) => {
  clearListbox(listbox, input);
  // Literal variant-class lookup. Spelled out so all three modifier
  // strings (`zas-control-row--info`, `zas-control-row--ok`,
  // `zas-control-row--error`) appear in source for grep + future CSS.
  const variantClass =
    opts.variant === "info"
      ? "zas-control-row--info"
      : opts.variant === "ok"
        ? "zas-control-row--ok"
        : "zas-control-row--error";
  const li = document.createElement("li");
  li.className = "zas-control-row " + variantClass;
  // aria-live="polite" announces the row's text without stealing
  // keyboard focus from the input.
  li.setAttribute("aria-live", "polite");
  const title = document.createElement("div");
  title.className = "zas-control-row__title";
  title.textContent = opts.title;
  const detail = document.createElement("div");
  detail.className = "zas-control-row__detail";
  detail.textContent = opts.detail;
  li.appendChild(title);
  li.appendChild(detail);
  listbox.appendChild(li);
};

/**
 * Prepend a passive explanatory header to a listbox that already has
 * rendered selectable rows. Used by the `rpm:` tier picker to surface a
 * one-shot rationale ("why is the user even being asked to pick a rate
 * limit") above the tier rows.
 *
 * Not a `role="option"` — arrow-key navigation skips it; it's a
 * read-only annotation in the screen-reader sense. `aria-live="polite"`
 * lets screen readers announce the text without stealing focus from the
 * input.
 *
 * Caller convention: call this AFTER `renderListbox(...)` so the header
 * lands above the rendered rows.
 *
 * @param {HTMLUListElement} listbox
 * @param {string} text
 * @returns {void}
 */
export const renderControlHeader = (listbox, text) => {
  const header = document.createElement("li");
  header.className = "zas-control-header";
  header.setAttribute("aria-live", "polite");
  header.textContent = text;
  listbox.insertBefore(header, listbox.firstChild);
};

/**
 * Prepend a meta row to a listbox that already has rendered rows.
 * Shows "Last built X · Rebuild". The row is not a `role="option"` so
 * arrow-key navigation skips it; the rebuild action is keyboard-
 * accessible via tab + Enter.
 *
 * Caller convention: call this *after* `renderListbox(...)` so the
 * meta row lands above the rendered rows.
 *
 * @param {HTMLUListElement} listbox
 * @param {{ label: string, builtAt: string | null, onRebuild: () => void, isStale?: boolean }} opts
 *   opts.isStale (Phase 10, default false): render the amber "Stale" badge
 *   between the separator and the Rebuild span when the cache age exceeds the
 *   per-tenant TTL. Computed by the controller as
 *   `(Date.now() - Date.parse(opts.builtAt)) > currentStaleDays * DAY_MS`
 *   per UI-SPEC Interaction Contract → Read-time staleness rule. Defaults to
 *   `false` so existing callers are unaffected.
 * @returns {void}
 */
export const renderObjectMeta = (listbox, opts) => {
  const isStale = opts.isStale === true;
  const meta = document.createElement("li");
  meta.className = "zas-object-meta";
  if (isStale === true) {
    meta.classList.add("zas-object-meta--stale");
  }
  const label = document.createElement("span");
  label.className = "zas-object-meta__text";
  label.textContent =
    "Last built: " + formatRelative(opts.builtAt) + " · ";
  const action = document.createElement("span");
  action.className = "zas-object-meta__action";
  action.setAttribute("role", "button");
  action.setAttribute("tabindex", "0");
  action.textContent = "Rebuild";
  action.addEventListener("mousedown", (e) => {
    e.preventDefault();
    opts.onRebuild();
  });
  action.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      opts.onRebuild();
    }
  });
  if (isStale === true) label.appendChild(staleBadgeSpan());
  label.appendChild(action);
  meta.appendChild(label);
  listbox.insertBefore(meta, listbox.firstChild);
};

// -----------------------------------------------------------------------
// Phase 9 — include-inactive toggle row
// -----------------------------------------------------------------------

/**
 * Build the left-side label span for the toggle row. UI-SPEC copy:
 *   OFF: `Show inactive records too`
 *   ON : `✓ Showing inactive records` (U+2713 checkmark prefix).
 *
 * @param {boolean} on
 * @returns {HTMLSpanElement}
 */
const buildToggleLabel = (on) =>
  span(
    "zas-control-row__label",
    on === true ? "✓ Showing inactive records" : "Show inactive records too",
  );

/**
 * Build the right-side keyboard-hint cluster `Alt + I`. Two `kbd` children
 * inside a wrapper span, mirroring the existing footer kbd convention.
 *
 * @returns {HTMLSpanElement}
 */
const buildToggleHint = () => {
  const hint = document.createElement("span");
  hint.className = "zas-control-row__hint";
  const altKbd = document.createElement("kbd");
  altKbd.className = "zas-kbd";
  altKbd.textContent = "Alt";
  const iKbd = document.createElement("kbd");
  iKbd.className = "zas-kbd";
  iKbd.textContent = "I";
  hint.appendChild(altKbd);
  hint.appendChild(iKbd);
  return hint;
};

/**
 * Render the in-spotlight include-inactive toggle row. Lives inside the
 * listbox as a `role="option"` LI so arrow-key navigation can land on it
 * and Enter commits the toggle. Per UI-SPEC:
 *
 *   - OFF: muted muted-foreground text, transparent background, label
 *     reads "Show inactive records too".
 *   - ON : full-strength text, `--zas-row-hover` background, label reads
 *     "✓ Showing inactive records" (with U+2713 checkmark prefix).
 *   - Keyboard-highlighted: standard `.zas-row--active` accent overrides
 *     both OFF and ON visuals — same "this is what Enter commits" signal
 *     as any other row.
 *
 * `aria-pressed` reflects the actual toggle state (separate from the
 * highlight). Screen readers read "Include inactive records, toggle,
 * pressed" / "not pressed". No `aria-live` — the row itself is the
 * announcement surface.
 *
 * `mousedown` (not `click`) with `preventDefault` keeps focus in the
 * input, identical to `buildRow`.
 *
 * Caller convention: the controller (Plan 05) builds the listbox order,
 * then calls this helper. The returned LI is the toggle row, in case the
 * controller wants to scroll it into view.
 *
 * @param {HTMLUListElement} listbox
 * @param {{ on: boolean, isHighlighted: boolean, onToggle: () => void }} opts
 * @returns {HTMLLIElement}
 */
export const renderToggleRow = (listbox, opts) => {
  const li = document.createElement("li");
  /** @type {string[]} */
  const classes = ["zas-control-row", "zas-control-row--toggle"];
  if (opts.on === true) classes.push("zas-control-row--toggle-on");
  if (opts.isHighlighted === true) classes.push("zas-row--active");
  li.className = classes.join(" ");
  li.setAttribute("role", "option");
  li.setAttribute("aria-selected", opts.isHighlighted === true ? "true" : "false");
  li.setAttribute("aria-pressed", opts.on === true ? "true" : "false");
  li.setAttribute("data-zas-toggle", "include-inactive");
  li.appendChild(buildToggleLabel(opts.on));
  li.appendChild(buildToggleHint());
  li.addEventListener("mousedown", (e) => {
    e.preventDefault();
    opts.onToggle();
  });
  listbox.appendChild(li);
  return li;
};
