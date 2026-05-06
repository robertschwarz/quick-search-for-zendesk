# Project State

**Project:** Zendesk Admin Shortcuts
**Active milestone:** none — between milestones (v3 closed 2026-05-06)
**Status:** v3 — Object Search shipped. Manifest at 1.0.0. Public OSS init commit pending.

## Current Position

- **Last shipped:** v3 — Object Search, 2026-05-06. See `.planning/MILESTONES.md` for the full entry. Manifest version bumped to 1.0.0 for public release.
- **Next action:** initial public commit → upload to Chrome Web Store / AMO. Or `/gsd-new-milestone` to start the next cycle.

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
  - **Rate limit:** hardcoded 30% of 700 rpm (~286ms between requests). `X-Rate-Limit-Remaining` read opportunistically.
- Public release repo: separate, single init commit; no per-tag history mirrored from this dev repo.
