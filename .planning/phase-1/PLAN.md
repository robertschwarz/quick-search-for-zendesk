# Phase 1 — Spotlight (Chromium)

**Goal:** Loadable Chromium MV3 extension. Alt+K — pressed anywhere on `*.zendesk.com`, including inside Admin Center settings iframes — opens a native-`<dialog>` spotlight overlay. User types to filter a hardcoded admin index, ArrowUp/Down highlights, Enter navigates same tab, Cmd/Ctrl+Enter opens new tab. Auto light/dark theme. Vanilla JS + CSS, ~400 LOC budget.

## Architecture

### File layout

```
extension/
  manifest.json        # MV3, content script in all frames
  content.js           # bootstrap, hotkey, dialog, combobox, navigation
  overlay.css          # dialog/backdrop/list styling, dark+light
  index.json           # static admin-page index ({label, url, section}[])
```

No background/service worker. No popup. No options page. Manifest at `extension/manifest.json` so "Load unpacked" points at `extension/`.

### Iframe strategy — single-dialog via postMessage

Each frame on `*.zendesk.com` runs its own content script (`all_frames: true`). To avoid the dialog covering only the iframe's viewport, only the **top frame** owns a dialog:

- Top frame (`window.top === window.self`):
  - Owns the `<dialog>` element + listbox + state
  - Listens for global `keydown` (catches Alt+K when top frame has focus)
  - Listens for `message` with `data.type === 'zas-toggle'` (fired from iframes)
  - Validates `event.origin` ends with `.zendesk.com` before reacting
- Iframe (`window.top !== window.self`):
  - Listens for global `keydown` (catches Alt+K when iframe has focus)
  - On match: `window.top.postMessage({ type: 'zas-toggle' }, '*')` and `preventDefault()`
  - Never creates a dialog of its own

This is ~20 LOC of branching at bootstrap. Same-origin posts are safe; cross-subdomain (`*.zendesk.com`) is also same-origin policy-permissive for `postMessage` because we explicitly target `window.top` and validate origin.

### Index loading

`index.json` is a packaged extension resource. Top-frame bootstrap reads it via:

```js
fetch(chrome.runtime.getURL('index.json')).then(r => r.json())
```

This is a `chrome-extension://...` URL read of a bundled file — **not a runtime network call**. FOOT-03 ("zero runtime network calls") is satisfied because no traffic leaves the user's machine; the document calls this out so a reviewer doesn't flag the literal `fetch()` token.

Manifest needs `web_accessible_resources` so the iframe-side code (or any future caller) can also read it; only the top frame actually reads it in v2.

### URL substitution

`index.json` entries store `url` as a **path** (`/admin/objects-rules/...`). When rendering or navigating, content script combines with the live `window.location.host`:

```js
const fullUrl = `${location.protocol}//${location.host}${entry.url}`;
```

So the same shipped index works on `acme.zendesk.com`, `foo.zendesk.com`, etc. (INDEX-04).

### Filter

Case-insensitive substring match on `(label + ' ' + section).toLowerCase()`. Tokenized — split query on whitespace, every token must appear. No fuzzy lib (Fuse is 10KB and overkill). 10–15 LOC.

### Keyboard

| Key | Where | Action |
|---|---|---|
| `Alt+K` | document (capture) | toggle dialog (in iframe → postMessage to top) |
| `Esc` | dialog | close (browser-native; we just hook `cancel` event for focus restoration) |
| `ArrowDown` | dialog input | move highlight +1, wrap |
| `ArrowUp` | dialog input | move highlight −1, wrap |
| `Enter` | dialog input | navigate same tab to highlighted entry |
| `Cmd/Ctrl+Enter` | dialog input | open highlighted entry in new tab via `window.open(url, '_blank')` |
| backdrop click | document | close (handle via `dialog`'s `click` event, target===dialog means backdrop) |

### ARIA

```
<input role="combobox" aria-expanded="true" aria-controls="zas-list" aria-activedescendant="zas-row-{i}">
<ul role="listbox" id="zas-list">
  <li role="option" id="zas-row-{i}" aria-selected="true|false">...</li>
</ul>
```

### CSS scoping

No shadow DOM (extra complexity, focus-trap interactions). Use `zas-` class prefix on every selector. CSS file is small (~80 LOC) so collision risk is bounded; `data-test-id="zas-dialog"` lets us scope rules tightly without `!important`.

## Tasks

### Task 1.1 — Manifest + dir skeleton

Create `extension/manifest.json`:

```json
{
  "manifest_version": 3,
  "name": "Zendesk Admin Shortcuts",
  "version": "0.2.0",
  "description": "Alt+K spotlight search for Zendesk Admin Center.",
  "content_scripts": [
    {
      "matches": ["https://*.zendesk.com/*"],
      "js": ["content.js"],
      "css": ["overlay.css"],
      "run_at": "document_idle",
      "all_frames": true
    }
  ],
  "web_accessible_resources": [
    {
      "resources": ["index.json"],
      "matches": ["https://*.zendesk.com/*"]
    }
  ]
}
```

No `permissions`, no `host_permissions` (covered by `matches`). Empty `extension/index.json` (`[]`), empty `extension/content.js`, empty `extension/overlay.css` to make the manifest valid for load-unpacked smoke test.

**Acceptance:** `chrome://extensions` Load unpacked succeeds, no manifest warnings.

### Task 1.2 — Seed admin index

Populate `extension/index.json` with **at minimum** these top-level Admin Center sections (one entry per section landing page, plus a few key sub-pages per section). Goal is a useful seed; contributors can expand via PR later.

Sections to cover (entries are `{label, url, section}` with `url` as a path):
- **Tickets / Objects & Rules** — Ticket fields, Ticket forms, Triggers, Automations, Macros, Views, SLA policies
- **People** — Team members, Roles, Groups, End-user tags, Organizations
- **Channels** — Email, Messaging, Talk, Chat, Web Widget
- **Workspaces** — Agent workspace, Contextual workspaces
- **Apps & Integrations** — Zendesk Support apps, Integrations, Webhooks, API & SDK settings, Connections
- **Account** — Security, Billing/Subscription, Audit log, Sandbox, Branding
- **Bots & Automations** — Bots, Intents

Aim for **30–50 entries** in this first pass. Verify each URL by navigating in a real Zendesk instance and copying the `/admin/...` path. Do NOT guess — wrong URLs break the core action.

Format (single file, top-level array):

```json
[
  { "label": "Triggers", "url": "/admin/objects-rules/business-rules/triggers", "section": "Objects & Rules" },
  { "label": "Automations", "url": "/admin/objects-rules/business-rules/automations", "section": "Objects & Rules" },
  ...
]
```

**Acceptance:** ≥30 entries, no duplicate URLs, every URL starts with `/admin/`, every entry has all three fields, JSON parses with `node -e "JSON.parse(require('fs').readFileSync('extension/index.json'))"`.

### Task 1.3 — Content script: bootstrap + dialog shell

Write the top of `extension/content.js`:

- `// @ts-check` directive at top
- IIFE wrapper, `"use strict"`
- Detect frame role: `const isTop = window.top === window.self;`
- Register `keydown` capture listener for Alt+K detection (matcher reused from v1 logic but with `altKey` instead of `metaKey/ctrlKey`)
  - Match: `e.altKey && !e.metaKey && !e.ctrlKey && !e.shiftKey && (e.key === 'k' || e.key === 'K') && !e.repeat`
- If **iframe** path: on match → `window.top.postMessage({ type: 'zas-toggle' }, '*')` + `preventDefault()` + `stopPropagation()`. End of iframe code.
- If **top** path:
  - Register `message` listener: validate `event.source !== null`, `event.origin.endsWith('.zendesk.com')` or equals current origin, and `event.data?.type === 'zas-toggle'` → call `toggle()`
  - Lazy-create dialog the first time `toggle()` runs (don't pollute DOM until needed)
  - `toggle()` → if dialog is open, `dialog.close()`; else `openDialog()`
  - `openDialog()`: ensure dialog exists, store `lastFocused = document.activeElement`, refresh data, render full list, `dialog.showModal()`, focus input
  - Hook `dialog.addEventListener('close', () => lastFocused?.focus?.())` for focus restoration (CORE-06)
  - Hook `dialog.addEventListener('cancel', e => { /* ESC; default close handles it */ })`
  - Hook backdrop click: `dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); })`
- Index load: top frame fetches `chrome.runtime.getURL('index.json')` once at bootstrap, stores result in `INDEX`. If fetch fails (shouldn't), log to console and `INDEX = []` (degraded mode — empty list).

JSDoc every function. Define `@typedef {Object} IndexEntry` with `label`, `url`, `section`.

**Acceptance (manual):** Loading the extension on `*.zendesk.com`, pressing Alt+K opens an empty dialog; pressing again closes it; Esc closes; clicking outside the dialog area closes; on close, focus returns to whatever was focused before opening.

### Task 1.4 — Content script: combobox + navigation

Add to `extension/content.js`:

- DOM construction: input, listbox (`<ul role="listbox">`), result rows
- State: `filtered: IndexEntry[]`, `highlight: number` (default 0)
- `applyFilter(query)`:
  - Empty query → `filtered = INDEX.slice()` (full list)
  - Otherwise: tokenize query → keep entries whose `(label + ' ' + section).toLowerCase()` contains every token
  - Reset highlight to 0
  - Re-render listbox
- `renderListbox()`:
  - Empty `filtered` → render single non-selectable `<li>` "No results" (don't include in highlight cycle)
  - Otherwise: build `<li role="option" id="zas-row-N" aria-selected>` for each. Each row shows `label` + `section` (e.g. "Triggers — Objects & Rules"). Update `aria-activedescendant` on input.
- Input listener: `input.addEventListener('input', () => applyFilter(input.value))`
- Input keydown listener (separate from global Alt+K):
  - `ArrowDown` → `highlight = (highlight + 1) % filtered.length`, re-paint highlight, scroll into view, `preventDefault`
  - `ArrowUp` → `highlight = (highlight - 1 + filtered.length) % filtered.length`, re-paint, scroll into view, `preventDefault`
  - `Enter` → if `filtered[highlight]` exists, `navigate(entry, e.metaKey || e.ctrlKey)`, then `dialog.close()`, `preventDefault`
  - (Optional) Tab → close dialog, return focus to lastFocused. Browser default is fine; explicit only if focus trap acts weird.
- `navigate(entry, newTab)`:
  - `const url = ${location.protocol}//${location.host}${entry.url}`
  - `newTab` → `window.open(url, '_blank', 'noopener')`
  - Same-tab → `window.location.assign(url)`

Highlight repaint strategy: cheapest is to set/remove `aria-selected` and a `.zas-row--active` class on the rows; CSS handles visual styling. Also `input.setAttribute('aria-activedescendant', 'zas-row-' + highlight)`.

**Acceptance (manual):** Index loads visibly. Typing filters correctly. Arrow keys cycle with wrap. Enter navigates same tab. Cmd/Ctrl+Enter opens new tab. "No results" shows for nonsense queries.

### Task 1.5 — overlay.css

Vanilla CSS in `extension/overlay.css`. Every selector prefixed `zas-` or scoped under `dialog[data-test-id="zas-dialog"]`.

Layout:
- `dialog[data-test-id="zas-dialog"]`: position fixed centered-ish (top ~20vh), width `min(600px, calc(100vw - 32px))`, max-height `60vh`, padding 0, border 0, border-radius 12px, overflow hidden, box-shadow large
- `dialog[data-test-id="zas-dialog"]::backdrop`: `background: rgba(0,0,0,0.4); backdrop-filter: blur(2px);`
- `.zas-input`: full-width, ~48px tall, no border, padding 16px, font-size 16px, outline none, border-bottom 1px solid border-color
- `.zas-listbox`: list-style none, margin 0, padding 8px 0, max-height calc(60vh - 64px), overflow-y auto
- `.zas-row`: padding 10px 16px, cursor default, display flex, justify-content space-between, gap 12px
- `.zas-row[aria-selected="true"]`: background highlight color, color contrast text
- `.zas-row__label`: font-weight 500
- `.zas-row__section`: opacity 0.6, font-size 0.875em
- `.zas-empty`: padding 16px, opacity 0.6, font-style italic

Theme: define color tokens at `:root` light values, override inside `@media (prefers-color-scheme: dark)`. Do NOT toggle classes — pure CSS-media-query, no JS state (UI-03).

```css
:root {
  --zas-bg: #fff;
  --zas-fg: #111;
  --zas-border: rgba(0,0,0,0.08);
  --zas-row-hover: #f3f4f6;
  --zas-row-active-bg: #2563eb;
  --zas-row-active-fg: #fff;
  --zas-section-fg: #6b7280;
}
@media (prefers-color-scheme: dark) {
  :root {
    --zas-bg: #1f1f23;
    --zas-fg: #f5f5f5;
    --zas-border: rgba(255,255,255,0.08);
    --zas-row-hover: #2a2a30;
    --zas-row-active-bg: #3b82f6;
    --zas-row-active-fg: #fff;
    --zas-section-fg: #9ca3af;
  }
}
```

Apply tokens via `var(--zas-bg)` etc. Visible focus ring on input: `outline: 2px solid var(--zas-row-active-bg); outline-offset: -2px;` only when `:focus-visible`.

**Acceptance (manual):** Looks reasonable on light and dark OS settings. Highlighted row clearly visible. Backdrop dims page.

### Task 1.6 — Manual verification (Chromium)

Manual gate. No test runner (would violate FOOT-01).

Steps:

1. `chrome://extensions` → Dev mode → Load unpacked → `extension/`. Manifest loads clean.
2. Open a `*.zendesk.com` admin URL with focus on the **top frame**. Press Alt+K. Overlay opens, input focused, full index visible. → CORE-01, CORE-05, NAV-05 ✓
3. Press Alt+K again. Overlay closes. → CORE-02 ✓
4. Re-open. Press Esc. Closes. → CORE-03 ✓
5. Re-open. Click backdrop (outside dialog). Closes. → CORE-04 ✓
6. Open again, type "trig". List filters to Triggers (and any other matches). → NAV-01 ✓
7. ArrowDown / ArrowUp wrap correctly through filtered list. Highlighted row is visible. → NAV-02, UI-04 ✓
8. With a result highlighted, press Enter. Same tab navigates to that admin URL. → NAV-03 ✓
9. Reopen, type a query, hold Cmd/Ctrl, press Enter. New tab opens with the URL; current tab unchanged. → NAV-04 ✓
10. Type "asdfgh" (nonsense). "No results" row visible. Pressing Enter does nothing. → NAV-06 ✓
11. Navigate to an Admin Center settings page that's served via iframe (Triggers editor, Automations editor — most settings detail pages are iframes). Click into the iframe content so it has focus. Press Alt+K. **Overlay still opens, covering the full window** (top frame's dialog). → CORE-01 (iframe path) ✓
12. Toggle OS to dark mode (or use Chrome DevTools' Rendering panel: emulate prefers-color-scheme dark). Reopen overlay. Theme flips. → UI-03 ✓
13. Open DevTools → Network tab → Reload. Filter for `zendesk.com` and for the extension. **Zero requests originate from `content.js` to any external host.** A request to `chrome-extension://<id>/index.json` is fine — that's a packaged-resource read. → FOOT-03 ✓
14. Source tree check: only `extension/{manifest.json, content.js, overlay.css, index.json}`. No `node_modules`, no `package.json`, no `tsconfig.json`. Total source LOC under 400. Every JS file has `// @ts-check` and JSDoc on every function. → FOOT-01, FOOT-02, FOOT-04, FOOT-05 ✓
15. Inspect dialog DOM: `<input role="combobox" aria-expanded="true" aria-controls="zas-list" aria-activedescendant>`, `<ul role="listbox" id="zas-list">`, rows have `role="option"` + `aria-selected`. → UI-05 ✓

Record per-criterion pass/fail in the commit message for Task 1.6 (one short line each).

## Risk register

| Risk | Likelihood | Mitigation |
|---|---|---|
| `dialog.showModal()` inside iframe covers iframe only, not full viewport | High | postMessage upgrade — iframe forwards Alt+K to top frame; only top owns the dialog |
| Wrong/stale URLs in `index.json` (different Zendesk plan tiers expose different pages) | Medium | Document curation procedure; broken Enter = harmless 404, fix in PR |
| Some browser intercepts Alt+K (e.g. menu activation in older Firefox) | Medium | Capture phase listener + `preventDefault` when match. Phase 2 will verify Firefox actually delivers the event |
| Conflicting CSS from Zendesk leaks into our dialog | Medium | All selectors prefixed `zas-` or scoped under `dialog[data-test-id="zas-dialog"]`. Reset margins/padding on our root. No shadow DOM (chosen for simplicity) |
| Index load race: Alt+K pressed before fetch resolves | Low | First `openDialog()` calls `await INDEX_PROMISE` (or shows a "Loading…" row that swaps when ready) |
| `chrome.runtime.getURL` not available before document_idle | Negligible | We run at `document_idle`; runtime is always present in MV3 content scripts |
| LOC overrun beyond 400 budget | Medium | If overrun: drop ARIA "live region" announcements (UI-05 still satisfied via aria-activedescendant), drop "No results" custom row in favor of empty list, inline overlay.css into JS as a string. Treat 400 as a target, 600 as hard cap |

## Out of scope for Phase 1

- Firefox / Safari testing (Phase 2)
- LICENSE / README (Phase 3)
- Live nav-DOM scraping, fuzzy match, recents, pinning (deferred / out of v2)
- Live API search (out of scope this milestone entirely)
- Settings UI / customizable keybinding / second hotkey (never)

## Definition of done

- Phase 1 success criteria 1–6 from ROADMAP.md all manually verified
- All Task 1.6 checks ✓
- LOC actual vs target reported in final commit message
- `extension/` is loadable via Chrome's "Load unpacked" with zero warnings
