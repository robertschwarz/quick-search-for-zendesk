# Roadmap — Zendesk Admin Shortcuts

## Milestones

- ✅ **v1.0 — Cmd+K focus** (abandoned 2026-05-04). Wrong target. Artifacts in `.planning/milestones/v1/`.
- ✅ **v2.0 — Spotlight overlay** (shipped 2026-05-04). 4 phases. Phase artifacts in `.planning/phase-{1..4}/` (not yet archived); roadmap section retained below for reference.
- ✅ **v3.0 — Object Search** (shipped 2026-05-06). 3 phases. See `.planning/milestones/v3-ROADMAP.md` and `.planning/milestones/v3-phases/`.

## Active

Standalone (no milestone — devex / release infrastructure):

- ⏳ **CI release automation** — GitHub Actions workflow that builds the extension as a `.zip` and creates a GitHub Release on PR merge into `main`. Release notes = the merged PR's body. Plan at `.planning/phase-ci-release/PLAN.md`.

---

# Roadmap — v2 Spotlight (archived)

**Project:** Zendesk Admin Shortcuts
**Milestone:** v2 — Spotlight overlay
**Granularity:** Coarse (single-purpose extension, ~400 LOC target)
**Phases:** 4
**Status:** SHIPPED 2026-05-04

## Overview

| # | Phase | Goal | Requirements | Success Criteria |
|---|---|---|---|---|
| 1 | Spotlight (Chromium) | Working Alt+K spotlight on Chromium with hardcoded admin index, full keyboard nav, navigation actions | All CORE, NAV, INDEX, UI, FOOT, COMPAT-01 | 6 |
| 2 | Maintainability Refactor | Modularize 404-LOC content.js into ES-module files; modern JS; no try/catch abuse; cross-browser runtime shim. No behavior changes. | (refactor only — no new requirements) | 10 |
| 3 | Cross-Browser | Verified on Firefox; Safari Web Extension wrapper produced | COMPAT-02, COMPAT-03 | 3 |
| 4 | OSS Release | MIT LICENSE, README, clean repo layout | DIST-01, DIST-02, DIST-03 | 3 |

(Full v2 phase details preserved verbatim in git history at commit before v3 close — see `git log -- .planning/ROADMAP.md`.)
