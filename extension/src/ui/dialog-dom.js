// @ts-check
"use strict";

/**
 * Pure DOM construction for the spotlight dialog.
 *
 * Split out from `spotlight.js` so the building of element shape/ARIA wiring
 * is independent of the lifecycle and state held by the controller. No event
 * listeners are attached here — the controller owns the closure that those
 * listeners need to reference, so wiring lives there.
 *
 * Selectors and ARIA attributes are chosen for stability under Zendesk's
 * styled-components churn:
 *   - `data-test-id="zas-dialog"` for the host page or e2e tests to query.
 *   - `role="combobox"` on the input + `role="listbox"` on the UL +
 *     `aria-controls` link between them — this is the standard ARIA 1.2
 *     combobox pattern. `aria-activedescendant` is set by the listbox
 *     module as the highlighted row changes.
 */

/**
 * Build the input element with the full ARIA combobox surface plus the
 * usability flags (autocomplete off, no spellcheck, search-style placeholder).
 *
 * Extracted from `buildDialogElements` so each element's purpose reads as a
 * single named function rather than a wall of `setAttribute` calls.
 * @returns {HTMLInputElement}
 */
const buildInput = () => {
  const input = document.createElement("input");
  input.type = "text";
  input.className = "zas-input";
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-expanded", "true");
  input.setAttribute("aria-controls", "zas-list");
  input.setAttribute("aria-autocomplete", "list");
  input.setAttribute("aria-label", "Search Zendesk admin");
  input.placeholder = "Search admin\u2026";
  input.autocomplete = "off";
  input.spellcheck = false;
  return input;
};

/**
 * Build the ghost-suggestion overlay shown behind the input when a
 * partial prefix can be auto-completed. Two inline children:
 *
 *   - `.zas-input-ghost__filler` — invisible spacer matching the
 *     user's typed text width, so the suffix lines up exactly where
 *     their cursor sits.
 *   - `.zas-input-ghost__suffix` — the muted continuation, e.g.
 *     "igger:" when they typed "tr".
 *
 * The wrapper is `aria-hidden="true"` so screen readers ignore it
 * (the suggestion is purely visual; Tab still accepts it programmatically
 * via the keymap, which is what assistive users would use anyway).
 *
 * @returns {{ ghost: HTMLSpanElement, filler: HTMLSpanElement, suffix: HTMLSpanElement }}
 */
const buildGhost = () => {
  const ghost = document.createElement("span");
  ghost.className = "zas-input-ghost";
  ghost.setAttribute("aria-hidden", "true");
  const filler = document.createElement("span");
  filler.className = "zas-input-ghost__filler";
  const suffix = document.createElement("span");
  suffix.className = "zas-input-ghost__suffix";
  ghost.appendChild(filler);
  ghost.appendChild(suffix);
  return { ghost, filler, suffix };
};

/**
 * Wrap the input + ghost overlay in a `position: relative` container.
 * The wrapper carries the bottom border so the ghost sits flush against
 * the input visually; the input itself drops its own border (handled
 * in CSS via `.zas-input-wrap > .zas-input`).
 *
 * @param {HTMLInputElement} input
 * @param {HTMLSpanElement} ghost
 * @returns {HTMLDivElement}
 */
const buildInputWrap = (input, ghost) => {
  const wrap = document.createElement("div");
  wrap.className = "zas-input-wrap";
  wrap.appendChild(ghost);
  wrap.appendChild(input);
  return wrap;
};

/**
 * Build the empty listbox shell. ID `zas-list` is referenced by the input's
 * `aria-controls`; if either is renamed, both must move together.
 * @returns {HTMLUListElement}
 */
const buildListbox = () => {
  const listbox = document.createElement("ul");
  listbox.className = "zas-listbox";
  listbox.id = "zas-list";
  listbox.setAttribute("role", "listbox");
  return listbox;
};

/**
 * Build the dialog shell. `data-test-id` is set so the host page or e2e
 * harnesses can query the dialog without depending on class names (which
 * may be themed differently across Zendesk skins).
 * @returns {HTMLDialogElement}
 */
const buildDialog = () => {
  const dialog = document.createElement("dialog");
  dialog.setAttribute("data-test-id", "zas-dialog");
  dialog.className = "zas-dialog";
  return dialog;
};

/**
 * True iff we are running on a Mac. Used to swap the Cmd glyph (⌘) in for
 * the "Ctrl" text on the new-tab hint chip — matching what the user
 * physically presses on their keyboard, not the synthetic event modifier.
 *
 * `navigator.userAgentData.platform` is the modern API but is not yet
 * everywhere; fall back to `navigator.platform` (deprecated but present
 * on every browser we care about).
 *
 * @returns {boolean}
 */
const isMacPlatform = () => {
  /** @type {{ userAgentData?: { platform?: string }, platform?: string }} */
  const nav = navigator;
  const p = nav.userAgentData?.platform ?? nav.platform ?? "";
  return /Mac|iP(hone|od|ad)/.test(p);
};

/**
 * Build a single key-cap element. `<kbd>` is the semantically-correct tag
 * for keyboard input; we style it as a small chip in CSS.
 *
 * @param {string} text
 * @param {string} [extraClass]
 * @returns {HTMLElement}
 */
const buildKbd = (text, extraClass) => {
  const k = document.createElement("kbd");
  k.className = extraClass === undefined ? "zas-kbd" : "zas-kbd " + extraClass;
  k.textContent = text;
  return k;
};

/**
 * Build one hint group: `[kbd][kbd?]…  label`. Used three times in the
 * footer (navigate, open, new tab).
 *
 * Returns the root span AND the label span so callers that need to
 * mutate the label text at runtime (e.g. the "Open Link" → "Select"
 * swap when the keyboard-active row is a settings picker) can hold a
 * direct ref instead of querying for it.
 *
 * @param {ReadonlyArray<HTMLElement>} keys
 *   Pre-built `<kbd>` elements rendered left-to-right.
 * @param {string} label
 *   Caption shown after the keys, e.g. "Open Link".
 * @returns {{ root: HTMLSpanElement, label: HTMLSpanElement }}
 */
const buildHint = (keys, label) => {
  const span = document.createElement("span");
  span.className = "zas-hint";
  keys.forEach((k) => span.appendChild(k));
  const text = document.createElement("span");
  text.className = "zas-hint__label";
  text.textContent = label;
  span.appendChild(text);
  return { root: span, label: text };
};



/**
 * Build the Options button + popover menu on the footer's left side.
 *
 * Visually the button mirrors the right-side keyboard-hint chips (kbd
 * caps + label) — `[Ctrl][,] Options` (or `[⌘][,] Options` on Mac) —
 * so the keyboard shortcut is discoverable next to the affordance that
 * triggers it. Tradeoff vs. the tiny ⚙ icon we shipped first: bigger
 * hit area, clearer intent, and the binding is documented inline rather
 * than hidden behind a tooltip.
 *
 * The menu itself is built empty here — `spotlight.js` populates the
 * items from the `controlPrefixNames` registry on dialog mount, so the
 * footer stays in sync as new prefixes are added without dialog-dom
 * needing to know about the data layer.
 *
 * ARIA: `aria-haspopup="menu"` + `aria-expanded` on the button, plus
 * `role="menu"` / `role="menuitem"` on the popover. The popover is
 * `hidden` by default; the controller toggles `hidden` and flips
 * `aria-expanded` together on open/close.
 *
 * @returns {{ wrap: HTMLSpanElement, button: HTMLButtonElement, menu: HTMLUListElement }}
 */
const buildFooterCog = () => {
  const wrap = document.createElement("span");
  wrap.className = "zas-footer__cog-wrap";
  const button = document.createElement("button");
  button.type = "button";
  button.className = "zas-footer__cog";
  button.setAttribute("aria-haspopup", "menu");
  button.setAttribute("aria-expanded", "false");
  button.setAttribute("aria-label", "Options");
  // Build the kbd chip group inline: `[mod][,]` + " Options" label.
  // Mirrors `buildHint(...)` structurally so the visual treatment lands
  // identical to the right-side keyboard hints — the button is a hint
  // chip that also happens to be clickable.
  const modGlyph = isMacPlatform() ? "⌘" : "Ctrl";
  button.appendChild(buildKbd(modGlyph, "zas-kbd--mod"));
  button.appendChild(buildKbd(","));
  const label = document.createElement("span");
  label.className = "zas-hint__label";
  label.textContent = "Options";
  button.appendChild(label);
  const menu = document.createElement("ul");
  menu.className = "zas-footer__cog-menu";
  menu.setAttribute("role", "menu");
  menu.hidden = true;
  wrap.appendChild(button);
  wrap.appendChild(menu);
  return { wrap, button, menu };
};

/**
 * Build the footer hint bar shown along the bottom of the dialog.
 *
 * Layout:
 *   left  — settings cogwheel (⚙) opening a control-prefix popover.
 *   right — keyboard hints: Navigate, Open Link, New Tab.
 *
 * The modifier glyph adapts to platform (⌘ on Mac, "Ctrl" otherwise)
 * so the hint always matches what the user would actually press.
 *
 * @returns {{ footer: HTMLElement, cogButton: HTMLButtonElement, cogMenu: HTMLUListElement, openHintLabel: HTMLSpanElement }}
 */
const buildFooter = () => {
  const footer = document.createElement("footer");
  footer.className = "zas-footer";

  const cog = buildFooterCog();

  const right = document.createElement("span");
  right.className = "zas-footer__right";

  const navHint = buildHint(
    [buildKbd("↑"), buildKbd("↓")],
    "Navigate",
  );

  const openHint = buildHint([buildKbd("⏎")], "Open Link");

  const modGlyph = isMacPlatform() ? "⌘" : "Ctrl";
  const newTabHint = buildHint(
    [buildKbd(modGlyph, "zas-kbd--mod"), buildKbd("⏎")],
    "New Tab",
  );

  right.appendChild(navHint.root);
  right.appendChild(openHint.root);
  right.appendChild(newTabHint.root);
  footer.appendChild(cog.wrap);
  footer.appendChild(right);
  return {
    footer,
    cogButton: cog.button,
    cogMenu: cog.menu,
    openHintLabel: openHint.label,
  };
};

/**
 * Build the dialog/input/listbox triple plus the footer hint bar, parent
 * them all into the dialog, and hand the three interactive refs back. The
 * caller appends the dialog to the document and wires event listeners.
 *
 * The footer is intentionally not returned — it is presentational only and
 * the controller does not need a handle to it.
 *
 * @returns {{
 *   dialog: HTMLDialogElement,
 *   input: HTMLInputElement,
 *   listbox: HTMLUListElement,
 *   ghostFiller: HTMLSpanElement,
 *   ghostSuffix: HTMLSpanElement,
 *   cogButton: HTMLButtonElement,
 *   cogMenu: HTMLUListElement,
 *   openHintLabel: HTMLSpanElement,
 * }}
 *   Same-named refs the controller stores in its closure. The two
 *   ghost spans are exposed so the controller can update the
 *   suggestion text on every refilter; the wrapping ghost element
 *   itself is presentational and not returned. The cog button + menu
 *   are exposed so the controller can populate the menu items from
 *   `controlPrefixNames` and wire toggle/select/escape behavior.
 *   `openHintLabel` is the label span of the "⏎ Open Link" hint so
 *   the controller can swap it to "Select" when the keyboard-active
 *   row is a settings picker.
 */
export const buildDialogElements = () => {
  const dialog = buildDialog();
  const input = buildInput();
  const { ghost, filler, suffix } = buildGhost();
  const inputWrap = buildInputWrap(input, ghost);
  const listbox = buildListbox();
  const { footer, cogButton, cogMenu, openHintLabel } = buildFooter();
  dialog.appendChild(inputWrap);
  dialog.appendChild(listbox);
  dialog.appendChild(footer);
  return {
    dialog,
    input,
    listbox,
    ghostFiller: filler,
    ghostSuffix: suffix,
    cogButton,
    cogMenu,
    openHintLabel,
  };
};
