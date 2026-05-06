# Phase 1 — Spotlight (Chromium) — SUMMARY

**Status:** code complete, awaiting manual verification (Task 1.6).

## What was built

Chromium MV3 extension at `extension/`:

| File | LOC | Purpose |
|---|---|---|
| `manifest.json` | 18 | MV3 content script in all frames on `*.zendesk.com` |
| `content.js` | 347 | Hotkey, dialog, combobox, navigation, iframe postMessage forwarder |
| `overlay.css` | 126 | Dialog/backdrop/list styling, auto light/dark via `prefers-color-scheme` |
| `index.json` | 44 | 42-entry hardcoded admin index (UNVERIFIED seed) |

Total source ≈ 473 LOC. Plan target was ~400, hard cap 600.

## Tasks → commits

| Task | Commit | Notes |
|---|---|---|
| 1.1 — manifest + skeleton | `feat(phase-1): scaffold extension/...` | Loadable empty stub. |
| 1.2 — seed index | `feat(phase-1): seed admin index with 42 entries (UNVERIFIED)` | URLs not verified against a live tenant. **TODO before shipping.** |
| 1.3 + 1.4 — content.js | `feat(phase-1): content.js — bootstrap, dialog, combobox, navigation` | Bundled — combobox tightly coupled to dialog wiring. |
| 1.5 — overlay.css | `feat(phase-1): overlay.css — dialog/backdrop/list with auto light/dark` | |
| 1.6 — manual verify | (pending — user task) | |

## Architectural decisions worth knowing

- **Single dialog, top-frame owned.** Iframes detect Alt+K and `postMessage({type:'zas-toggle'})` to `window.top`. Top frame validates origin (`*.zendesk.com` or current origin) before reacting. Solves CORE-01 (iframe path).
- **No shadow DOM.** `zas-` prefix on every selector + scoping under `dialog[data-test-id="zas-dialog"]`. Trades absolute isolation for simpler focus / dialog semantics.
- **Index URL substitution at runtime.** Entries store `url` as `/admin/...` path. `commitNavigation` joins with `location.protocol + location.host`. Same shipped index works on any `<tenant>.zendesk.com`.
- **`fetch(chrome.runtime.getURL('index.json'))` is a packaged-resource read**, not a runtime network call (FOOT-03). DevTools network panel will show a `chrome-extension://` request, not an external host.
- **Strict null narrowing everywhere.** Every `querySelector`, every `window.top`, every `e.source` is checked before use, per project convention (no optimistic handlers).

## Known gaps / risks

1. **`index.json` URLs unverified.** Wrong paths produce 404s on Enter. Walk a real Zendesk admin and correct before shipping.
2. **LOC over 400 target.** `content.js` is 347 LOC, mostly JSDoc + null guards. Could shave ~30 LOC by stripping defensive null checks but would violate project "no optimistic handlers" rule.
3. **Phase 2 (Firefox/Safari) not yet exercised.** The `chrome.*` namespace is used directly in one place (`chrome.runtime.getURL`). Phase 2 will add a `chrome ?? browser` shim if Firefox needs it.

## Manual verification (Task 1.6) — what you do next

Walk the 15-step checklist in `PLAN.md` § Task 1.6:

1. Load `extension/` via `chrome://extensions` → Dev mode → Load unpacked. Manifest must load with **zero warnings**.
2. On any `*.zendesk.com` page (top frame focus): Alt+K opens overlay, full index visible, input focused.
3. Alt+K again closes; Esc closes; backdrop click closes.
4. Type "trig" → list filters; ArrowDown/ArrowUp wrap; Enter navigates same tab; Cmd/Ctrl+Enter opens new tab.
5. "asdfgh" → "No results" row; Enter is a no-op.
6. Inside an Admin Center settings iframe (Triggers editor, Automations editor): click into the iframe, Alt+K still opens the full-window overlay.
7. OS dark mode (or DevTools Rendering → emulate prefers-color-scheme dark): theme flips.
8. DevTools Network → reload → filter zendesk.com: zero requests from content.js to external hosts. A `chrome-extension://<id>/index.json` request is fine.
9. Source tree: only `extension/{manifest.json,content.js,overlay.css,index.json}`. No `node_modules`, no `package.json`, no `tsconfig.json`.
10. Inspect dialog DOM: `<input role="combobox" aria-expanded aria-controls aria-activedescendant>`, `<ul role="listbox">`, rows have `role="option"` + `aria-selected`.

Record per-criterion pass/fail when filing the verification commit.
