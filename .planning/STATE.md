# Project State

**Project:** Zendesk Admin Shortcuts
**Active milestone:** none — between milestones (v3 closed 2026-05-06)
**Status:** v3 — Object Search shipped. v1.0.0 public release live on Chrome Web Store and Firefox AMO (2026-05-21).

## Current Position

- **Last shipped:** v3 — Object Search, 2026-05-06. See `.planning/MILESTONES.md` for the full entry. Manifest at 1.0.0 → live on [Chrome Web Store](https://chromewebstore.google.com/detail/zendesk-admin-shortcuts/lamldmgmhblppcmfdocolflkljheplea) and [Firefox AMO](https://addons.mozilla.org/en-US/firefox/addon/zendesk-admin-shortcuts/) as of 2026-05-21.
- **Next action:** `/gsd-new-milestone` to start the next cycle.

### Quick Tasks Completed

| # | Description | Date | Commit | Directory |
|---|-------------|------|--------|-----------|
| 260521-ukl | README: lift Install to top; Firefox listed | 2026-05-21 | 2f4fc2c | [260521-ukl-readme-install-top](./quick/260521-ukl-readme-install-top/) |

Last activity: 2026-05-21 - Completed quick task 260521-ukl: README install-top + Firefox listed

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
