# Roadmap

**Project:** Zendesk Admin Shortcuts
**Granularity:** Coarse (single-purpose extension, ~200 LOC target)
**Phases:** 3

## Overview

| # | Phase | Goal | Requirements | Success Criteria |
|---|-------|------|--------------|------------------|
| 1 | Core Extension (Chromium) | MV3 extension that focuses the Admin Center search bar on Cmd/Ctrl+K, working in Chrome | CORE-01, CORE-02, CORE-03, CORE-04, COMPAT-01, FOOT-01, FOOT-02, FOOT-03, FOOT-04 | 4 |
| 2 | Cross-Browser (Firefox + Safari) | Same extension verified on Firefox; Safari Web Extension wrapper produced | COMPAT-02, COMPAT-03 | 3 |
| 3 | Open Source Release | MIT LICENSE, README, clean repo layout, initial commit pushed | DIST-01, DIST-02, DIST-03 | 3 |

## Phase Details

### Phase 1: Core Extension (Chromium)

**Goal:** A loadable Chromium extension where pressing Cmd/Ctrl+K on a Zendesk Admin Center page focuses the search bar with existing text selected, scoped strictly to Admin Center URLs, with no dependencies and no network calls.

**Requirements covered:** CORE-01, CORE-02, CORE-03, CORE-04, COMPAT-01, FOOT-01, FOOT-02, FOOT-03, FOOT-04

**Success criteria:**
1. Loading the unpacked extension in Chrome and pressing Cmd/Ctrl+K on a Zendesk Admin Center page focuses the search bar
2. Existing text in the search bar is selected after focus (typing replaces it)
3. The same keystroke on a non-Admin-Center page produces no extension behavior
4. Source tree contains only manifest.json, one content script, and any required static assets — no node_modules, no build step, no network requests

**UI hint:** no

### Phase 2: Cross-Browser (Firefox + Safari)

**Goal:** Verify the same content script + manifest works on Firefox; produce a Safari Web Extension wrapper using Apple's converter so the extension can be loaded/installed on Safari.

**Requirements covered:** COMPAT-02, COMPAT-03

**Success criteria:**
1. Loading the same extension as a temporary add-on in Firefox produces the same Cmd/Ctrl+K behavior on Admin Center pages
2. `safari-web-extension-converter` (or equivalent) produces an Xcode project that builds and runs the extension in Safari
3. Any browser-specific shims (e.g., `browser.*` vs `chrome.*`) are minimal and documented in the source

**UI hint:** no

### Phase 3: Open Source Release

**Goal:** Repository is publishable as-is — MIT license with liability disclaimer, README that explains install + usage, layout that supports `Load unpacked` directly.

**Requirements covered:** DIST-01, DIST-02, DIST-03

**Success criteria:**
1. Root contains `LICENSE` (MIT) with copyright line and standard disclaimer
2. Root contains `README.md` explaining what it does, how to install in Chrome/Firefox/Safari, and a one-line liability disclaimer
3. The loadable extension lives in a clearly named subdirectory (or repo root) so users can point Chrome's "Load unpacked" at it without extra steps

**UI hint:** no

## Coverage Validation

All 14 v1 requirements mapped to exactly one phase. ✓

| REQ-ID | Phase |
|--------|-------|
| CORE-01 | 1 |
| CORE-02 | 1 |
| CORE-03 | 1 |
| CORE-04 | 1 |
| COMPAT-01 | 1 |
| COMPAT-02 | 2 |
| COMPAT-03 | 2 |
| FOOT-01 | 1 |
| FOOT-02 | 1 |
| FOOT-03 | 1 |
| FOOT-04 | 1 |
| DIST-01 | 3 |
| DIST-02 | 3 |
| DIST-03 | 3 |
