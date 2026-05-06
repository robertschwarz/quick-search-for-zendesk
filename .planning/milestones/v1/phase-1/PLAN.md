# Phase 1 — Core Extension (Chromium)

**Goal:** Loadable MV3 extension. Cmd/Ctrl+K on a Zendesk Admin Center page focuses the search bar and selects any existing text. Vanilla JS, no deps, no network.

## Stable selectors (from observed DOM)

Class names are styled-components hashes (`StyledTooltipDialog-sc-iv3db-0 guDKfr ...`) — they will rotate on every Zendesk build. **Do not match on classes.** Use these stable attributes instead, ordered most → least preferred:

1. `[data-test-id="acf-header-search"]` — wrapping dialog. `acf` = Admin Center Framework. Zendesk-internal test ids are kept stable across releases.
2. `[data-test-id="acf-header-search"] input[type="search"]` — the actual input we focus.
3. Fallbacks if `data-test-id` ever disappears, in priority order:
   - `[role="dialog"][aria-label="Search"] input[type="search"]`
   - `input[type="search"][placeholder="Search admin center"]`
   - `input[type="search"][aria-controls="search-result-listbox"]`
4. Garden Design System ids (`data-garden-id="forms.media_input"`) are stable but generic — use only as a last-resort filter, not as primary selector.

The selector function tries them in order and returns the first match.

## URL match pattern

Zendesk subdomains follow `https://<tenant>.zendesk.com/admin/*`. Manifest content-script `matches`:

```
"https://*.zendesk.com/admin/*"
```

This restricts the script to admin pages only, satisfies CORE-03 (no global hotkey hijack), and avoids running on agent workspace, help center, or marketing pages.

## File layout

```
extension/
  manifest.json
  content.js
  icons/
    icon-16.png
    icon-48.png
    icon-128.png
```

Manifest at `extension/manifest.json` so users point Chrome's "Load unpacked" at `extension/` (supports DIST-03 in Phase 3).

## Tasks

### Task 1.1 — Skeleton + manifest

Create `extension/` directory with:

**`manifest.json`** (MV3):

```json
{
  "manifest_version": 3,
  "name": "Zendesk Admin Shortcuts",
  "version": "0.1.0",
  "description": "Cmd/Ctrl+K focuses the search bar in Zendesk Admin Center.",
  "icons": {
    "16": "icons/icon-16.png",
    "48": "icons/icon-48.png",
    "128": "icons/icon-128.png"
  },
  "content_scripts": [
    {
      "matches": ["https://*.zendesk.com/admin/*"],
      "js": ["content.js"],
      "run_at": "document_idle",
      "all_frames": false
    }
  ]
}
```

No `permissions`, no `host_permissions`, no background/service worker. Content script + URL match is sufficient — that's FOOT-02 satisfied.

Icons can be three solid-color PNG placeholders for now (16/48/128). Real artwork is not in scope for Phase 1; the icon files just need to exist so the manifest is valid.

**Acceptance:** `chrome://extensions` → Load unpacked → `extension/` loads with no manifest errors.

### Task 1.2 — Hotkey handler

Write `extension/content.js`. ~50–80 LOC, no helpers split into separate files (FOOT-04, single-purpose).

Behavior:

1. Listen for `keydown` on `document` in capture phase.
2. Match: `e.key === 'k' && (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey`.
   - `metaKey` covers macOS Cmd; `ctrlKey` covers Win/Linux. Letting both pass means a macOS user pressing Ctrl+K also works (acceptable — matches user intent).
3. If match → call `focusSearch()`. If `focusSearch()` returns true (input found and focused), call `e.preventDefault()` and `e.stopPropagation()`. If false (input not present yet — e.g. before initial render), do nothing and let the browser keystroke through. This satisfies CORE-04 (only suppress when we actually fire).
4. `focusSearch()` queries selectors in the priority order above. On first hit:
   - `input.focus()`
   - `input.select()` to select existing text (CORE-02)
   - Return `true`.

Edge cases:

- The dialog from the pasted HTML uses `data-garden-container-id="containers.focusjail"` — Garden's focus-jail traps focus once it has focus. That's fine; we focus the input, jail keeps it there.
- Some Zendesk pages render the search inside an iframe of `*.zendesk.com/admin/*`. `all_frames: false` keeps us on the top frame only. If the search lives in a child frame on some routes, flip to `true` later — defer until verified.
- Repeated rapid presses: focusing an already-focused input is a no-op; `select()` re-selects. Safe to fire on every match.

**Acceptance:** Manual test (see Task 1.3) passes.

### Task 1.3 — Manual verification (Chromium)

This is a manual gate, not an automated test. There is no test runner in this repo and adding one would violate FOOT-01.

Steps the developer runs once:

1. Load `extension/` unpacked in Chrome at `chrome://extensions` (Developer mode on).
2. Navigate to a Zendesk Admin Center URL (`<tenant>.zendesk.com/admin/...`). Click into the search bar and type `foo`. Click somewhere else to blur.
3. Press Cmd+K (mac) / Ctrl+K (Win/Linux). **Expected:** search input regains focus AND `foo` is selected (typing replaces it). → CORE-01, CORE-02 ✓.
4. Navigate to `https://example.com`. Press Cmd/Ctrl+K. **Expected:** browser default behavior (or nothing), no extension activity. → CORE-03 ✓.
5. DevTools → Network tab → reload the admin page. Filter by extension. **Expected:** zero requests originating from `content.js`. → FOOT-03 ✓.
6. Inspect the source tree. **Expected:** no `node_modules`, no `package.json`, total JS LOC under 200. → FOOT-01, FOOT-02, FOOT-04 ✓.

Record results inline in the commit message for Task 1.3 (one-liner per criterion).

## Out of scope for Phase 1

- Firefox / Safari testing — Phase 2.
- LICENSE / README / repo polish — Phase 3.
- Automated tests — never (constraint).
- Settings UI, multiple shortcuts, custom keybinding — never (constraint).

## Risk register

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| Zendesk renames `data-test-id="acf-header-search"` | Low–Medium | Fallback chain to role/aria/placeholder/garden-id selectors; visible failure (hotkey stops working) is acceptable for an open-source tool — fix in a patch release. |
| Search dialog mounts lazily (input absent on first key press) | Medium | `focusSearch()` returns false → we do not preventDefault → user sees no-op. Acceptable; second press after dialog mounts works. Optional follow-up: short MutationObserver wait. |
| Browsers map Cmd/Ctrl+K to address-bar search | High on some browsers | We `preventDefault` only when our handler actually focuses, on Admin Center URLs only. Off-domain behavior unchanged. |
| Garden focus-jail traps focus inside dialog after we focus | Designed behavior | Acceptable — that's exactly what a search-palette UX wants. |
