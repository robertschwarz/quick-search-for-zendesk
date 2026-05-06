# Phase 2 — Maintainability Refactor

**Goal:** Same runtime behavior. Make the source readable for humans. Split the 404-LOC `content.js` into small ES-module files. Replace dense one-liners, `for` loops, and if-chains with named functions and modern array methods. Stop wrapping unrelated steps in a single `try/catch`. Replace optimistic `chrome.*` access with a cross-browser shim.

**No behavior changes.** Phase 1 success criteria must still pass after this phase. Total LOC budget can grow — readability beats LOC.

---

## Concrete Violations to Fix

Cited against current `extension/content.js`:

| # | File:Line | Smell | Fix |
|---|---|---|---|
| V1 | `content.js:62-78` | One `try/catch` wrapping `fetch` + `res.ok` check + `res.json()` + array validation + assignment. If any step throws, error site is ambiguous; `res.ok` is a non-throw branch glued in for no reason. | Split: `loadIndex()` returns `Promise<IndexEntry[]>`. Network errors handled at the await boundary in the caller. JSON validation is a separate pure function. No nested concerns in one `try`. |
| V2 | `content.js:64` | `chrome.runtime.getURL(...)` — assumes Chrome global. Breaks on Firefox/Safari which use `browser.*`. | New `src/browser.js` exports a `runtime` accessor: `globalThis.browser?.runtime ?? globalThis.chrome?.runtime`. Throws explicitly if neither exists. |
| V3 | `content.js:297-326` | Imperative `for (let i = 0; i < filtered.length; i++)` building rows; mixes loop control + DOM build + listener wiring + selection state. | `filtered.map(buildRow)` where `buildRow(entry, i, isActive)` is a pure factory; listener attachment is one named `attachRowClick` call. |
| V4 | `content.js:339-346` | Imperative `for` over NodeList, conditional toggling. | `Array.from(rows).forEach(applyActiveState)` with a dedicated `applyActiveState(row, idx, activeIdx)` function. |
| V5 | `content.js:379-399` | Three-branch `if`-chain in `keydown` handler with mixed concerns (preventDefault, branch logic, navigation). | Replace with a `keyHandlers` lookup map: `{ ArrowDown, ArrowUp, Enter }` → handler. Top-level handler is two lines: lookup + call. |
| V6 | `content.js:124-126` and `144-160` | `parseColor` regex with inline numeric coercion and ternary alpha parsing all in one body. | Split into `matchRgbString`, `parseAlpha`, `toRgba`. |
| V7 | `content.js:238-250` | `message` listener does origin validation + type validation + dispatch all inline with negative-guard chain. | `isTrustedZendeskOrigin(origin)` + `isToggleMessage(data)` + dispatch. Each one named. |
| V8 | `content.js:198-210` and `216-222` | `openDialog` and `toggle` reach into module-scope mutable `dialog`/`input` directly. | Encapsulate in a `createSpotlight()` factory that returns `{ open, close, toggle }`. State stays inside the closure; module top-level holds only the singleton. |
| V9 | `content.js:36-54` (iframe) and `225-235` (top) | Two near-identical `keydown` handlers with the hotkey shape duplicated. | One `installHotkey(target, onFire)` helper. Iframe path passes `() => top.postMessage(...)`. Top path passes `spotlight.toggle`. |
| V10 | `content.js:43-47` | Empty `catch {}` swallowing `postMessage` failures silently — exactly the "no-op catch" anti-pattern. | Either remove the `try` (`postMessage` to a same-origin window won't throw in normal use) or log and re-decide. Default: remove; if origin mismatch is a real concern, gate with a feature check, not a `try`. |

---

## Module Structure

Loadable extension stays at `extension/`. New layout:

```
extension/
├── manifest.json          # updated: content script = thin loader; web_accessible_resources lists src/*.js
├── overlay.css            # unchanged
├── index.json             # unchanged
├── content.js             # ≤15 LOC: dynamic-imports src/main.js via runtime.getURL
└── src/
    ├── browser.js         # cross-browser runtime shim (chrome | browser)
    ├── hotkey.js          # isHotkey, installHotkey
    ├── iframe-bridge.js   # iframe → top postMessage forwarder
    ├── message-bus.js     # top-frame postMessage listener (origin + payload validation)
    ├── index-loader.js    # loadIndex(): Promise<IndexEntry[]>
    ├── theme.js           # parseColor, effectiveBackground, detectHostTheme
    ├── filter.js          # applyFilter(query, index): IndexEntry[] (pure)
    ├── listbox.js         # renderListbox, moveHighlight, buildRow
    ├── navigation.js      # commitNavigation
    ├── keymap.js          # keyHandlers table
    ├── spotlight.js       # createSpotlight() factory — owns dialog state
    └── main.js            # entry: detect frame, wire iframe-bridge or top spotlight
```

**Why dynamic-import loader instead of multi-file `content_scripts.js` array:**
The classic-script multi-file approach forces a `window.ZAS` global namespace and breaks `// @ts-check` cross-file inference. Dynamic-import-from-`web_accessible_resources` is a documented MV3 pattern (Chrome, Firefox, Safari all support it), keeps real `import`/`export`, and stays zero-build.

**`extension/content.js` (the loader) shape:**

```js
// @ts-check
"use strict";
import("./").catch(() => {}); // placeholder — see Task 2.2 for real form
```

Real form uses the browser shim and `runtime.getURL("src/main.js")`. Kept tiny on purpose.

---

## Tasks

### Task 2.1 — Cross-browser shim (`src/browser.js`)

- Export `runtime` getter: returns `globalThis.browser?.runtime ?? globalThis.chrome?.runtime`.
- Throw `Error("zas: no extension runtime")` if neither exists. Don't fall back silently — the extension is unusable without it.
- Export `getURL(path: string): string` wrapping `runtime.getURL`.
- File ≤ 25 LOC.

### Task 2.2 — Loader (`extension/content.js`)

- Resolve `src/main.js` via the shim's `getURL`.
- `await import(url)` and discard the module value.
- One named `bootstrap()` function. No top-level IIFE clutter, no inline `void` discards.
- Update `manifest.json`:
  - `web_accessible_resources` adds `src/*.js` (Chrome requires explicit listing; glob OK on Firefox).
  - `content_scripts.js` stays `["content.js"]`.

### Task 2.3 — Hotkey module (`src/hotkey.js`)

- Export `isHotkey(e: KeyboardEvent): boolean` — same semantics as today, but split into `hasOnlyAlt(e)` + `isLetterK(e)` + `!e.repeat`. Top-level fn is `return hasOnlyAlt(e) && !e.repeat && isLetterK(e);`.
- Export `installHotkey(target: EventTarget, onFire: (e: KeyboardEvent) => void): () => void` — returns an uninstaller.

### Task 2.4 — Iframe bridge (`src/iframe-bridge.js`)

- Export `forwardHotkeyToTop(): void`.
- Uses `installHotkey(document, dispatchToTop)`.
- `dispatchToTop` calls `window.top?.postMessage({ type: "zas-toggle" }, "*")`. **No `try/catch`.** If `window.top` is null (sandboxed frames), early-return.
- Drops the empty-catch from V10.

### Task 2.5 — Index loader (`src/index-loader.js`)

- Export `loadIndex(): Promise<IndexEntry[]>`.
- Two stages, each with its own narrow error handling:
  - `fetchIndexJson(): Promise<unknown>` — uses `getURL`, throws on `!res.ok`. Network/HTTP errors here.
  - `parseIndex(raw: unknown): IndexEntry[]` — pure, returns `[]` if shape wrong, no exceptions.
- `loadIndex` calls them sequentially; logs on rejection from `fetchIndexJson` and returns `[]`. Single concern per `try`.
- Removes V1.

### Task 2.6 — Theme module (`src/theme.js`)

- Move `parseColor`, `effectiveBackground`, `detectHostTheme` here.
- Split `parseColor` into `matchRgbString` + `parseAlpha` + `toRgba` (V6).
- `effectiveBackground` rewrites the `while` walk as a recursive helper or `findFirst` over an iterator that yields `el` then ancestors. Pick the readable form, not the cute one.

### Task 2.7 — Filter module (`src/filter.js`)

- Export `applyFilter(query: string, index: IndexEntry[]): IndexEntry[]` — pure, no side effects, no module-scope state.
- Tokenization extracted to `tokenize(query): string[]`.
- Match predicate extracted to `entryMatchesAllTokens(entry, tokens): boolean`.

### Task 2.8 — Listbox module (`src/listbox.js`)

- `buildRow(entry: IndexEntry, index: number, isActive: boolean, onSelect: (i: number) => void): HTMLLIElement` — factory.
- `renderListbox(listbox, input, entries, activeIdx, onSelect)` — uses `entries.map(buildRow)` (V3). Renders empty state via dedicated `renderEmptyState(listbox)`.
- `moveHighlight(listbox, input, current, delta)` — pure index math + `applyActiveState` over `Array.from(rows)` (V4).

### Task 2.9 — Navigation module (`src/navigation.js`)

- Export `commitNavigation(entry: IndexEntry, opts: { newTab: boolean }): void`.
- URL composition is its own `buildFullUrl(path: string): string`.
- No reference to dialog state — caller closes the dialog.

### Task 2.10 — Keymap (`src/keymap.js`)

- Export `keyHandlers: Record<string, (ctx: KeyContext) => void>`.
- `KeyContext` = `{ event, filtered, highlight, moveHighlight, commitNavigation, close }`.
- One handler per key. `ArrowDown`, `ArrowUp`, `Enter`. Top-level keydown handler is: `const fn = keyHandlers[e.key]; if (fn !== undefined) fn(ctx);` (V5).

### Task 2.11 — Spotlight factory (`src/spotlight.js`)

- Export `createSpotlight(index: IndexEntry[]): { open(): void; close(): void; toggle(): void }`.
- Owns `dialog`, `input`, `listbox`, `lastFocused`, `filtered`, `highlight` inside the closure (V8).
- `buildDialog`, `wireCombobox` are inner helpers.

### Task 2.12 — Message bus (`src/message-bus.js`)

- Export `installToggleListener(onToggle: () => void): void`.
- `isTrustedZendeskOrigin(origin: string): boolean` and `isToggleMessage(data: unknown): boolean` are exported sub-predicates (V7).

### Task 2.13 — Main entry (`src/main.js`)

- ≤ 30 LOC.
- If `window.top !== window.self`: `forwardHotkeyToTop()`. Done.
- Else: `loadIndex()` → `createSpotlight(index)` → `installHotkey(document, spotlight.toggle)` → `installToggleListener(spotlight.toggle)`.

### Task 2.14 — Delete old monolith

- `extension/content.js` is now the loader, not the implementation.
- Verify with `// @ts-check` and JSDoc on every new file. Run `npx -p typescript tsc --allowJs --checkJs --noEmit --target es2022 --module es2022 --moduleResolution bundler extension/src/*.js` once locally as a sanity gate (one-shot, not a build step).

### Task 2.15 — Manual verification

- Reload unpacked extension in Chrome. Walk Phase 1's 15-step checklist. All must still pass.
- Spot-check Firefox load (full Phase 3 verification stays in the renumbered cross-browser phase).

---

## Acceptance Criteria

1. No source file in `extension/src/` exceeds **80 LOC** including JSDoc.
2. No function body has more than **one** `if/else` branch point. Multi-branch dispatch goes through a lookup table or extracted predicate.
3. No `for (let i ...)` loops. `forEach`, `map`, `filter`, `find`, `some`, `every` only.
4. Every `try/catch` wraps **exactly one** statement (or one `await` expression). No multi-step `try` blocks.
5. Zero references to `chrome.*` outside `src/browser.js`.
6. Zero empty `catch {}` blocks.
7. All Phase 1 success criteria still pass on Chrome (15-step manual checklist).
8. `// @ts-check` clean on every file under `extension/`.
9. `extension/content.js` ≤ 15 LOC.
10. `extension/src/main.js` ≤ 30 LOC.

---

## Out of Scope

- Behavior changes (no new hotkeys, no settings, no UI tweaks).
- Cross-browser **verification** (that's the renumbered Phase 3).
- Tests (this project doesn't run tests; `tsc --checkJs` is the closest gate and stays one-shot).
- Performance work.
