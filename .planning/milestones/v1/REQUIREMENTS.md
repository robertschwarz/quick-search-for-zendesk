# Requirements

## v1 Requirements

### Core Behavior

- [ ] **CORE-01**: Pressing Cmd+K (macOS) or Ctrl+K (Windows/Linux) on any Zendesk Admin Center page focuses the search bar
- [ ] **CORE-02**: When focusing, any existing text in the search bar is selected (so typing replaces it)
- [ ] **CORE-03**: The shortcut only activates on Zendesk Admin Center URLs; on all other sites the keystroke is left untouched
- [ ] **CORE-04**: The default browser behavior of Cmd/Ctrl+K is suppressed only when the shortcut fires on an Admin Center page

### Compatibility

- [ ] **COMPAT-01**: Manifest V3 manifest works on Chromium browsers (Chrome, Edge, Brave, etc.)
- [ ] **COMPAT-02**: Same manifest/code works on Firefox (MV3)
- [ ] **COMPAT-03**: Web Extension is packaged for Safari via Xcode wrapper

### Footprint

- [ ] **FOOT-01**: No third-party libraries, no npm modules, no CDNs — vanilla JS only
- [ ] **FOOT-02**: No background/service worker unless strictly required — content script only
- [ ] **FOOT-03**: No network requests of any kind from the extension at runtime
- [ ] **FOOT-04**: Total source code stays small (target under ~200 LOC)

### Distribution

- [ ] **DIST-01**: Repository contains MIT LICENSE file with copyright and standard liability disclaimer
- [ ] **DIST-02**: README explains what it does, how to load unpacked in Chrome/Firefox, and how to build the Safari wrapper (or links to it)
- [ ] **DIST-03**: Repository structure makes "load unpacked" trivial (manifest at the root of the loadable directory)

## v2 Requirements

(Deferred — none planned. Single-purpose extension.)

## Out of Scope

- Settings or options UI — hardcoded behavior, no configuration surface
- Telemetry, analytics, error reporting — privacy by absence
- Customizable keybinding — Cmd/Ctrl+K only
- Multiple shortcuts or command palette — single hotkey, single action
- Support for Zendesk agent workspace or non-admin surfaces — Admin Center only
- Auto-update outside the browser store mechanism — store handles it
- CI/CD, automated browser store publishing — manual for now

## Traceability

Filled by roadmap phase mapping.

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
