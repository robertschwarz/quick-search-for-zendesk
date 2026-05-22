<!-- GSD:project-start source:PROJECT.md -->
## Project

**Quick Search for Zendesk**

A tiny, single-purpose browser extension. Press **Alt+K** anywhere on a `*.zendesk.com` page to open a spotlight overlay, type a few letters, hit Enter — you're on the right admin page. Also handles prefix-driven object search (`trigger:`, `macro:`, `view:`, ...) against a per-tenant local IndexedDB cache.

Open source. MIT-licensed. Zero analytics, zero tracking, zero remote network calls (only direct GETs to the user's own tenant's `/api/v2/*`, gated on explicit click). Vanilla JS + CSS, no build step.

**Core Value:** Alt+K on any Zendesk page (top frame or iframe) opens the overlay; navigation works.

If that doesn't work, the extension has failed.
<!-- GSD:project-end -->

<!-- GSD:stack-start source:STACK.md -->
## Technology Stack

- **Runtime:** Vanilla JS (ES2022 modules) + CSS. No bundler, no transpiler, no TypeScript compiler, no npm modules at runtime.
- **Type discipline:** `// @ts-check` + JSDoc on every file, as if TS strict mode were on. Sanity gate is `tsc --allowJs --checkJs --noEmit --strict` (run via `npx -p typescript`).
- **Extension APIs:** Manifest V3, `chrome.commands` for the global hotkey, content script with iframe injection for the modal, `runtime.connect` ports for SW↔iframe streams.
- **Storage:** IndexedDB per tenant (`zas-cache:<hostname>`), one store per object type, two-key rows (`{id, name}`).
- **Browser targets:** Chromium (Chrome/Edge/Brave), Firefox. Safari untested but should work via `safari-web-extension-converter`.
<!-- GSD:stack-end -->

<!-- GSD:conventions-start source:CONVENTIONS.md -->
## Conventions

### Hard constraints (project-wide — never violate)

- **This is a public repo with public commits.** Everything you write here — code, comments, planning docs, commit messages, PR descriptions — ships to the open internet. **Never** include: personal email addresses, real tenant subdomains (e.g. `acme.zendesk.com`), API keys or tokens, session cookies, real customer/admin record names or IDs, internal Slack/Linear/Notion URLs, local filesystem paths (`/home/...`, `/Users/...`, `/mnt/...`, `C:\Users\...`), or any other PII or tenant-specific context. Use placeholders instead (`your-tenant.zendesk.com`, `<TOKEN>`, `<id>`, "a live tenant"). This applies to **everyone** contributing — humans and AI assistants alike.
- **No third-party libraries, no npm modules, no CDNs, no build step.** Vanilla JS only.
- **No bundler, no transpiler, no TypeScript compiler.** TS source itself is forbidden.
- **No third-party network calls at runtime.** No analytics, no telemetry, no remote config. The only network requests are direct GETs to the user's own Zendesk tenant, gated on an explicit user click.
- **Single purpose.** No settings UI, no options page, no second shortcut. Alt+K, search, navigate. That's it.
- **Tiny codebase.** ~1,500 LOC of source — short enough to read in one sitting.

### Code style

- **JSDoc strict.** Every function gets `@param {Type}` and `@returns {Type}` annotations. Use union types (`string | null`), `?` for nullable, `@typedef` for shared shapes, `@type` on non-obvious locals. File-level JSDoc at the top of each module describing role, invariants, and non-obvious traps.
- **No optimistic handlers.** Narrow every `querySelector` result, every cast, every property access on a maybe-null value. If a TS strict checker would complain, narrow it.
- **No lazy fallthroughs.** Don't write happy-path-only code with the assumption that the missing branch "won't happen" — handle it.
- **Stable DOM selectors only.** In Zendesk's React + styled-components UI, class names rotate every build. Use `data-test-id` first, then ARIA, then `data-garden-id`, then attribute combinations. Never match on styled-components hashes.
- **Single-purpose helpers with intent-revealing names.** When nesting reaches 2+ levels, extract a named helper. The orchestrating function should read as prose at the call site.
- **Readability beats LOC budgets.** Going to ~150–200 LOC for explanatory JSDoc + named helpers is fine.

### Files

- Loadable extension lives in `extension/` (manifest at `extension/manifest.json` so "Load unpacked" works directly).
- Planning artifacts live in `.planning/` and are committed to git.
- Contributor docs live in `docs/`.
<!-- GSD:conventions-end -->

<!-- GSD:architecture-start source:ARCHITECTURE.md -->
## Architecture

Three small surfaces:

- **`extension/background.js`** — MV3 background script (service worker on Chromium, event page on Firefox). Listens for the `Alt+K` command, forwards `{ type: "zas-toggle" }` to the active tab. Also orchestrates cache builds.
- **`extension/content.js`** — page-side bridge. Lazily injects an extension-origin iframe (`spotlight.html`), samples the page's effective background to pick a light/dark theme, relays toggle/navigate/dismiss messages.
- **`extension/spotlight.html` + `extension/src/`** — the spotlight UI itself, served from `chrome-extension://<id>/spotlight.html`. Host page cannot read keystrokes, style the modal, or interfere with listeners. Navigation results bubble back via `postMessage`.

This split is what fixes the original `Cmd+K` problem: the keypress is captured by the browser before page JS runs, the modal isn't in the page DOM, and there's no per-iframe gymnastics.

**Data layer (`extension/src/data/`):** `index-loader.js` (bundled admin-page index), `filter.js` (substring matcher), `cache-db.js` (IndexedDB wrapper), `object-routes.js` (registry of supported prefixes), `object-fetch.js` (paginated API walker), `object-search.js` (cache-backed prefix search), `rate-limit.js` (30%-of-budget pacer).

**UI layer (`extension/src/ui/`):** `spotlight.js` (controller), `dialog-dom.js`, `combobox.js`, `keymap.js`, `listbox.js`, `navigation.js`, `theme.js`.
<!-- GSD:architecture-end -->

<!-- GSD:skills-start source:skills/ -->
## Project Skills

No project skills defined.
<!-- GSD:skills-end -->

<!-- GSD:workflow-start source:GSD defaults -->
## GSD Workflow Enforcement

This repo uses GSD-style planning artifacts in `.planning/` (PROJECT.md, ROADMAP.md, phase plans, milestone summaries). If you (or your Claude Code session) plan to make changes and have GSD installed, prefer routing through a GSD command so planning artifacts and execution context stay in sync:

- `/gsd-quick` for small fixes, doc updates, and ad-hoc tasks
- `/gsd-debug` for investigation and bug fixing
- `/gsd-execute-phase` for planned phase work

If GSD isn't installed, plain edits are fine — just keep them small and aligned with the conventions above.
<!-- GSD:workflow-end -->

## Working style for Claude Code sessions in this repo

This project values:

- **Terse, outcomes-first communication.** Skip filler and long preambles. Fragment-friendly, imperative.
- **Direct recommendations, not option menus.** Pick one approach and explain the tradeoff in a sentence. Don't list alternatives unless explicitly asked.
- **Code-first explanations.** Deliver the fix or change with minimal narration. Skip conceptual walkthroughs unless asked.
- **Hypothesis-driven debugging.** If a contributor offers a theory, validate or refute it before starting from scratch.
- **Stay in scope.** A bug fix doesn't need surrounding cleanup. A doc update doesn't need a refactor. Don't refactor working logic to be "cleaner" if the change risks behaviour.
- **Verify before asserting.** Don't claim a Zendesk DOM selector or API shape works unless you've checked. Selector breakage is the project's most common failure mode.
- **No new dependencies.** Ever. The hard constraints above are the point of the project.
