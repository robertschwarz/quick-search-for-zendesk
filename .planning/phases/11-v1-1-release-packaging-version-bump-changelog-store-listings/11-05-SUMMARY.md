---
phase: 11-v1-1-release-packaging
plan: "05"
subsystem: docs/store-listings
tags: [marketplace, release-notes, amo, chrome-web-store, v1.1]
dependency_graph:
  requires: [11-02]
  provides: [docs/store-listings/changelog.md]
  affects: []
tech_stack:
  added: []
  patterns: [per-marketplace-changelog, amo-markdown-subset, chrome-plain-text]
key_files:
  created:
    - docs/store-listings/changelog.md
  modified: []
decisions:
  - "AMO block uses **bold** + dash bullets + one-line headline per D-11/D-12"
  - "Chrome block uses plain text (no markup, bare rpm:/stale:/Alt+I/Ctrl/Cmd+,) per D-05/D-06/D-12"
  - "4 bullets chosen (rate-limit tier picker, active-only default+Alt+I, signature stale detection, cogwheel/Options) — covers all user-visible v1.1 wins within D-11 3-5 limit"
  - "Paste-target hints placed directly under each ### heading per D-12"
metrics:
  duration: "~4 minutes"
  completed: "2026-05-22"
  tasks_completed: 1
  tasks_total: 1
  files_created: 1
  files_modified: 0
---

# Phase 11 Plan 05: Marketplace Changelog Summary

One-liner: `docs/store-listings/changelog.md` created with `## 1.1.0` section, `### AMO` markdown block and `### Chrome` plain-text block carrying the same 4-bullet v1.1 customer copy.

## Tasks Completed

| Task | Name | Commit | Files |
|------|------|--------|-------|
| 1 | Create docs/store-listings/changelog.md | 289692b | docs/store-listings/changelog.md |

## Bullet Copy Chosen

**Headline:** `v1.1 — cache & search fixes`

**4 bullets (same content, dual-formatted):**

1. Rate-limit tier picker (`rpm:N`) — prevents 429 errors on Suite Team and lower tiers; pick 200/400/700/2500.
2. Active-only search by default for prefix searches (`trigger:`, `macro:`, `view:`, …); press Alt+I to include inactive records.
3. Smarter stale detection — id+name signature (not just count) catches renames and equal-count churn; tune with `stale:N` days.
4. Settings entry point — cogwheel in spotlight footer or Ctrl/Cmd+, opens Settings popover.

**Drift vs. CHANGELOG.md source:** Minor terser-voice edits. The CHANGELOG (contributor-facing) lists `rpmDiscoveryRow()` / `staleDiscoveryRow()` and picker-only flow as separate bullets; those are merged into bullet 4 here as internal UX detail rather than user-visible wins. Stale detection is consolidated from three separate Fix bullets into one customer-facing bullet. Acceptable per D-11 guidance (terse customer voice).

## Acceptance Criteria Results

| Check | Result |
|-------|--------|
| File exists | PASS |
| `## 1.1.0` count = 1 | PASS (1) |
| `### AMO` count = 1 | PASS (1) |
| `### Chrome` count = 1 | PASS (1) |
| No `**bold**` in Chrome block | PASS (0) |
| No fenced code in Chrome block | PASS (0) |
| AMO bullet count 3-7 | PASS (4) |
| Chrome bullet count 3-7 | PASS (4) |
| v1.1 wins represented (≥4 matches) | PASS (8) |
| Paste-into hints ≥ 2 | PASS (2) |
| No PII | PASS |
| No real tenant subdomain | PASS |

## Deviations from Plan

None — plan executed exactly as written.

## Threat Flags

None. File is documentation-only (markdown), no network endpoints, no auth paths, no schema changes.

## Self-Check: PASSED

- `docs/store-listings/changelog.md` exists: CONFIRMED
- Commit `289692b` exists: CONFIRMED (`git log --oneline` shows `289692b docs(11-05): add marketplace release notes for v1.1.0`)
