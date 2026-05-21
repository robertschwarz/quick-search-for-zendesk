---
gsd_state_version: 1.0
milestone: v1.1
milestone_name: Cache & search fixes
status: "Roadmap drafted (Phases 8–10). Addresses GitHub issues #7, #8, #12 against v1.0 public release."
last_updated: "2026-05-21T20:41:49.421Z"
last_activity: 2026-05-21 — v1.1 roadmap created (Phases 8–10, 10/10 requirements mapped)
progress:
  total_phases: 3
  completed_phases: 0
  total_plans: 0
  completed_plans: 0
  percent: 0
---

# Project State

**Project:** Zendesk Admin Shortcuts
**Active milestone:** v1.1 — Cache & search fixes
**Status:** Roadmap drafted (Phases 8–10). Addresses GitHub issues #7, #8, #12 against v1.0 public release.

## Current Position

Phase: 8 — Safe rate-limit default
Plan: —
Status: Not started
Last activity: 2026-05-21 — v1.1 roadmap created (Phases 8–10, 10/10 requirements mapped)

### Quick Tasks Completed

| # | Description | Date | Commit | Directory |
|---|-------------|------|--------|-----------|
| 260521-ukl | README: lift Install to top; Firefox listed | 2026-05-21 | 2f4fc2c | [260521-ukl-readme-install-top](./quick/260521-ukl-readme-install-top/) |

Last activity: 2026-05-21 — v1.1 roadmap created

## Milestone History

| Version | Status | Notes |
|---|---|---|
| v1.0 — Cmd+K focus | abandoned 2026-05-04 | Wrong target. Artifacts in `.planning/milestones/v1/`. |
| v2.0 — Spotlight | shipped 2026-05-04 | OSS release. Phase artifacts at `.planning/phase-{1..4}/` (not yet archived). |
| v3.0 — Object Search | shipped 2026-05-06 | Phase artifacts at `.planning/milestones/v3-phases/`. Roadmap at `.planning/milestones/v3-ROADMAP.md`. |

## Notes

- Workflow profile: minimal (YOLO, coarse, no research, no plan-check, no verifier).
- Code style: vanilla JS + CSS, `// @ts-check` + JSDoc strict on every file.
- Architecture (current, post-v3):
  - **Hotkey:** MV3 commands API (browser-level Alt+K).
  - **Modal:** extension-origin iframe (`chrome-extension://<id>/spotlight.html`); page DOM is touched only by a single `<iframe>` element.
  - **Search corpora:** static admin-page index (bundled JSON) for bare queries; per-tenant IndexedDB cache for object queries (`trigger:foo`, etc.). 12 object types supported.
  - **SW ↔ iframe channel:** `runtime.connect` ports for build event streams; `runtime.sendMessage` for one-shot status reads.
  - **Rate limit:** hardcoded 30% of 700 rpm (~286ms between requests) — known wrong on lowest plan tier (#12), fixed in Phase 8.
- Public release repo: separate, single init commit; no per-tag history mirrored from this dev repo.
- v1.1 numbering: continues from v3.0 (ended at Phase 7). v1.1 = Phases 8–10. No reset.
