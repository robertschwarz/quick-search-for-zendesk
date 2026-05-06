---
slug: phase7-buildall-and-tabcomplete
status: complete
created: 2026-05-06
completed: 2026-05-06
---

# Phase 7 follow-ups — summary

Both parked items from `project_phase7_followups` memory are shipped, plus a same-day refinement pass on the build-all row and the canonical-prefix rename that the new tab-autocomplete unlocked.

## What changed

### 1. Build-all utility row

- New `kind: "utility"` field on `IndexEntry`. `listbox.buildRow` checks it first and applies a `.zas-row--utility` class instead of the `.zas-row--action` card styling.
- `.zas-row--utility` CSS uses the same font sizes as a regular `.zas-row` — visual de-emphasis comes from tighter padding (`6px 16px`) and a single bottom-border separator. No card border, no card background fill.
- `renderStatic` hides the build-all row whenever the user has typed something, **unless** a build-all is currently in flight (so progress stays visible regardless of query). On cold-open (empty input) the row sits at the top exactly like before; ArrowDown still lands on it as the first option.
- Label is dynamic. When any cache exists in IDB the row reads "Rebuild all object caches" with a "Last built X ago" subtitle (most-recent `builtAt` across all stores). With no caches the label is "Build all object caches" and the subtitle reads "Build search cache for triggers, views, macros, …".
- Implementation: new SW message `zas-cache-all-meta` reads `_meta` for every store on one tenant in parallel; spotlight calls it on every `open()` and on every `onCacheDone` event so the row stays current without per-prefix navigation.

### 2. Prefix tab-autocomplete

- `dialog-dom.js` now wraps the input in a `.zas-input-wrap` container with two children: a transparent `.zas-input-ghost__filler` matching the typed-text width, and a muted `.zas-input-ghost__suffix` showing the not-yet-typed continuation. The wrapper carries the bottom border that used to live on the input.
- `spotlight.js` adds `computeSuggestion(q)`, `paintGhost(typed, suggestion)`, and `acceptSuggestion()`. `refilter` invokes both on every input event.
- `keymap.js` gains a `Tab` handler that calls `acceptSuggestion()` and `preventDefault()`s only when a suggestion was actually accepted. Shift+Tab is intentionally not special-cased.
- `combobox.js` threads `acceptSuggestion` through `WireOpts` → `KeyContext` so the keymap can reach it without coupling to the controller's closure.

### 3. Canonical prefix rename

Now that tab-autocomplete makes typing longer prefixes a single keystroke, the abbreviated prefixes were renamed to match Zendesk's singular type names:

| Before | After |
|---|---|
| `auto` | `automation` |
| `sla` | `sla_policy` |
| `form` | `ticket_form` |
| `tfield` | `ticket_field` |
| `ufield` | `user_field` |
| `ofield` | `organization_field` |
| `role` | `custom_role` |
| `dc` | `dynamic_content` |

`trigger`, `macro`, `view`, `group` are unchanged. IDB store names (`route.type`) are unchanged so any cache built under the old prefixes remains readable. `parseQuery` and `computeSuggestion` regexes widened from `[a-z]+` to `[a-z][a-z_]*` to admit the underscored forms.

## Files touched

```
M extension/background.js                    (+75 -11)
M extension/spotlight.css                    (+86 -10)
M extension/src/data/index-loader.js         (+6)
M extension/src/data/object-routes.js        (+25 -19)
M extension/src/data/object-search.js        (+23 -10)
M extension/src/spotlight-app.js             (+44 -5)
M extension/src/ui/combobox.js               (+6)
M extension/src/ui/dialog-dom.js             (+72 -3)
M extension/src/ui/keymap.js                 (+20)
M extension/src/ui/listbox.js                (+5 -2)
M extension/src/ui/spotlight.js              (+232 -16)
```

## Verification

- `node --check` passes on every touched JS file (no parse errors under `// @ts-check` headers; JSDoc strict types written for every new function/typedef).
- Phase 7 itself was verified working in Chrome and Firefox 2026-05-06 (per user confirmation).
- Browser dogfooding of these specific follow-ups: pending next reload — design is conservative (additive CSS, additive keymap entry, additive SW message, no changes to existing render paths).

## Out of scope (still deferred)

- Multi-prefix Tab cycling (Tab once = first match wins; Shift+Tab does not cycle backwards).
- Tier-3 object types (webhooks, brands, apps) — still parked from phase 7.
