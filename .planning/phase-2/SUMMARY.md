# Phase 2 — Maintainability Refactor — SUMMARY

**Status:** code complete; manual verification (Task 2.15) pending.

## What changed

Split the 404-LOC monolith `extension/content.js` into a 12-line dynamic-import loader plus 14 ES-module files under `extension/src/`. Behavior is unchanged.

| File | LOC | Role |
|---|---:|---|
| `extension/content.js` | 12 | loader: resolves `src/main.js` via runtime, dynamic-imports it |
| `src/browser.js` | 35 | cross-browser runtime shim (`browser`/`chrome`), throws if neither |
| `src/hotkey.js` | 51 | `isHotkey` (split into `hasOnlyAlt` + `isLetterK` + `!repeat`) + `installHotkey` |
| `src/iframe-bridge.js` | 26 | `forwardHotkeyToTop` (drops V10 empty-catch) |
| `src/index-loader.js` | 62 | `loadIndex`: split into `fetchIndexJson` + pure `parseIndex`; narrow try (V1) |
| `src/theme.js` | 79 | `parseColor` split into `matchRgbString`+`parseAlpha`+`toRgba` (V6); `effectiveBackground` walks via generator iterator |
| `src/filter.js` | 39 | pure `applyFilter` + `tokenize` + `entryMatchesAllTokens` |
| `src/listbox.js` | 78 | `buildRow` factory (V3); `renderListbox` uses `entries.map(buildRow)`; `moveHighlight` over `Array.from(rows)` (V4) |
| `src/navigation.js` | 29 | `commitNavigation` + `buildFullUrl` (no dialog reach) |
| `src/keymap.js` | 33 | `keyHandlers` lookup table — replaces 3-branch if-chain (V5) |
| `src/dialog-dom.js` | 35 | pure DOM construction for the dialog |
| `src/combobox.js` | 49 | wires input + keydown via `keyHandlers` table |
| `src/spotlight.js` | 80 | `createSpotlight` factory; encapsulates dialog/input/listbox/lastFocused/filtered/highlight (V8) |
| `src/message-bus.js` | 45 | `installToggleListener` + exported `isTrustedZendeskOrigin`/`isToggleMessage` (V7) |
| `src/main.js` | 25 | entry: top-frame boots spotlight + listeners; iframe forwards hotkey |

Total: **678 LOC** including JSDoc (vs. 404 monolith). Readability beats LOC, per phase goal.

## Acceptance criteria

| # | Criterion | Status |
|---|---|---|
| 1 | No file in `extension/src/` exceeds 80 LOC including JSDoc | ✅ max 80 (`spotlight.js`) |
| 2 | No function body > 1 if/else branch point; multi-branch via lookup or predicate | ✅ keymap lookup; ArrowDown/Up split |
| 3 | No `for (let i …)` loops | ✅ confirmed via grep |
| 4 | Every try/catch wraps exactly one statement | ✅ only one try in `loadIndex`, wraps a single await |
| 5 | Zero `chrome.*` outside `src/browser.js` | ✅ confirmed via grep (single ref left is a JSDoc comment) |
| 6 | Zero empty `catch {}` blocks | ✅ confirmed via grep |
| 7 | Phase 1 success criteria still pass on Chrome | ⏳ Task 2.15 (manual) |
| 8 | `// @ts-check` clean on every file | ✅ `tsc --strict --checkJs` exit 0 |
| 9 | `extension/content.js` ≤ 15 LOC | ✅ 12 |
| 10 | `src/main.js` ≤ 30 LOC | ✅ 25 |

## How the loader works (MV3)

`extension/manifest.json` registers `content.js` as a classic content script and lists `src/*.js` under `web_accessible_resources`. `content.js` resolves the runtime (browser/chrome shim inline, since static `import` is not available in classic content scripts) and dynamic-imports `src/main.js`. From there everything is real ES modules with `import`/`export`. Zero build step.

## Live-load behavior

Original code kicked off `indexReady` and let `applyFilter("")` read the live `INDEX` array. Phase 2 preserves this with a closure-captured array reference: `main.js` passes an empty array to `createSpotlight`, then mutates it via `index.push(...await loadIndex())`. The spotlight's `applyFilter` reads the array at open time, so:

- Alt+K before index loads → empty list (no crash, same as v0.2.0).
- Alt+K after index loads → full filtered results.

## Sanity gate

```
npx -p typescript tsc --allowJs --checkJs --noEmit \
  --target es2022 --module es2022 --moduleResolution bundler \
  --strict --lib es2022,dom,dom.iterable \
  extension/src/*.js extension/content.js
# exit 0
```

## Manual verification (Task 2.15) — TODO

1. Reload unpacked at `chrome://extensions` → `extension/`.
2. Walk Phase 1's 15-step checklist on a Zendesk admin tab.
3. Spot-check: open from iframe, open from top, ArrowDown/Up wrap, Enter same-tab, Cmd/Ctrl+Enter new tab, click row, click backdrop closes, ESC closes (native dialog behavior), refocus restores `lastFocused`.
4. Console: should show `[zas] index load error:` only if `index.json` truly fails — never on a healthy load.

## Out of scope (carried forward)

- Cross-browser **verification** — Phase 3.
- OSS release prep — Phase 4.
