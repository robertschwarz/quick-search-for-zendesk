# Phase 4 — OSS Release

**Goal:** repo is publishable as-is. MIT LICENSE + disclaimer, README with install + screenshots, `extension/` is the load-unpacked target.

## Tasks

- [x] **4.1** Add `LICENSE` (MIT) at repo root with copyright `2026 Robert Schwarz <apps@robertschwarz.io>` and standard disclaimer.
- [x] **4.2** Write `README.md` covering: what it does (with screenshots), why Alt+K (iframe story), install for Chrome / Firefox, Safari note (untested), what's deliberately out, repo layout, contributing rules (no deps, no build, `// @ts-check` clean), license.
- [x] **4.3** Embed three screenshots from `assets/` (dark, light, in-Admin-Center).
- [x] **4.4** Confirm `extension/manifest.json` is the load-unpacked target — no extra steps, no symlinks. (Already true since v2.)

## Acceptance

| # | Criterion | Status |
|---|---|---|
| 1 | `LICENSE` at root, MIT + disclaimer, correct copyright line | ✅ |
| 2 | `README.md` covers what / why / install Chrome+Firefox / contributing / license | ✅ |
| 3 | `extension/` loads directly via "Load unpacked" with no build step | ✅ |
| 4 | At least one in-context screenshot in README | ✅ 3 screenshots |
| 5 | DIST-01, DIST-02, DIST-03 satisfied | ✅ |

## Status

All P4 tasks complete. v2 milestone code, docs, and release artifacts are in place.
