# Phase 3 — Cross-Browser

**Goal:** confirm Firefox works; document browser shim; defer Safari.

## Approach

Minimal: Firefox is the daily dev browser, so COMPAT-02 is already validated by ongoing usage. Safari (COMPAT-03) is not on the verification path — no Mac in the loop. The shim in `extension/src/platform/browser.js` handles `browser` vs `chrome` namespace resolution; that's the only cross-browser risk surface.

## Tasks

- [x] **3.1** Verify Firefox runtime — Alt+K opens overlay on `*.zendesk.com` top frame and inside Admin Center settings iframe; ArrowUp/Down + Enter + Cmd/Ctrl+Enter all work. (Validated through daily dev use.)
- [x] **3.2** Document browser quirks inline at top of `extension/src/platform/browser.js` (single comment block — Chromium / Firefox / Safari).
- [x] **3.3** Decide Safari path: not verified, not pursued in v2. If a Safari user files an issue post-release, run `xcrun safari-web-extension-converter` then.

## Acceptance

| # | Criterion | Status |
|---|---|---|
| 1 | Firefox MV3 load + Alt+K behavior verified | ✅ daily use |
| 2 | Shim doc lists Chromium / Firefox / Safari quirks | ✅ inline |
| 3 | `tsc --strict --checkJs` clean after edits | ✅ exit 0 |

## Status

COMPAT-02 ✅ validated. COMPAT-03 — defer; Safari assumed-working via shared `browser.*` path but unverified, will address reactively.
