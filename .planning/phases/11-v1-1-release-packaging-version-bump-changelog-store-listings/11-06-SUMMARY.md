---
phase: 11-v1-1-release-packaging
plan: 06
subsystem: docs
tags: [docs, readme, version-sweep, release-prep]
requires:
  - 11-01 (manifest 1.1.0 bump — anchor for version sweep gate)
provides:
  - README.md v1.1 refresh (intro, features, object-search, how-it-works)
  - docs/release-process.md line 8 illustrative example bumped
  - Repo-wide sweep gate passing (only CHANGELOG [1.0.0] backfill remains)
affects:
  - README.md
  - docs/release-process.md
tech-stack:
  added: []
  patterns:
    - "Adjacent-docs sweep pattern: scan all *.md and *.json outside .planning/, triage each 1.0.0 hit as shipping-version (bump) or historical (keep)"
key-files:
  created: []
  modified:
    - README.md
    - docs/release-process.md
decisions:
  - "contributing.md and firefox_developer_comments.md contained zero 1.0.0 literals — no edits needed (both files are version-agnostic prose)"
  - "README refresh bounded per D-13: intro + features + object-search + how-it-works refreshed; Install/Privacy/License/Repo layout sections untouched"
  - "release-process.md: surgical one-line edit on line 8 only per D-14"
metrics:
  duration: ~6m
  completed: 2026-05-22
requirements-completed: [REL-01]
---

# Phase 11 Plan 06: Adjacent Docs Sweep Summary

**One-liner:** README refreshed with rpm:/stale:/Alt+I/cogwheel v1.1 wins; release-process.md example bumped to 1.1.0; repo-wide sweep gate passes with only the intentional CHANGELOG [1.0.0] backfill remaining.

## Performance

- **Duration:** ~6 minutes
- **Completed:** 2026-05-22
- **Tasks:** 4
- **Files modified:** 2 (README.md, docs/release-process.md)

## What Shipped

### Task 1 — README.md v1.1 refresh

Bounded per D-13 (intro + features + object-search + how-it-works only; Install/Privacy/License/Repo layout untouched).

**Intro:** Added mention of 12-type object search being shipped in v1.1; added `trigger:` / `macro:` prefix example.

**Features section:** Added 4 new bullets:
- Tier-aware cache build pacing (`rpm:N` prefix, default 200rpm × 80%, second-429 hint)
- Active-only default + `Alt+I` inactive toggle (Phase 9)
- Stale-cache signal with Stale badge, signature-based freshness, `stale:N` threshold picker (Phase 10)
- Cogwheel / Options entry point — footer cogwheel popover + `Ctrl/Cmd+,` (UAT polish)

**Object search section:** Replaced "throttled to 30% of the tenant's rate limit" with tier-aware pacing description; added `rpm:N` and `stale:N` inline docs; updated build-all row description to mention Stale badge; updated meta-row description to mention Stale badge.

**How it works section:** Added schema v4 (Phase 10), tier-aware rate limiter in background.js, control-prefix dispatch in object-search.js, active/inactive toggle for 8 participating types (Phase 9).

### Task 2 — docs/release-process.md

Line 8 illustrative example: `1.0.0` → `1.0.1` changed to `1.1.0` → `1.1.1` per D-14. Exactly one line changed.

### Task 3 — docs/contributing.md + docs/store-listings/firefox_developer_comments.md

**Result: No edits required.** Both files contained zero `1.0.0` literals. Both are version-agnostic prose — contributing.md describes process and code rules without naming a shipping version; firefox_developer_comments.md describes the stack and privacy model without naming a version. No changes committed.

### Task 4 — Repo-wide version-string sweep gate

Sweep command: `grep -rn "1\.0\.0" --include="*.md" --include="*.json" . | grep -v '^\./\.planning/'`

**All 1.0.0 hits triaged:**

| File | Line | Content | Disposition |
|------|------|---------|-------------|
| `CHANGELOG.md` | 40 | `## [1.0.0] — 2026-05-21` | KEPT — intentional backfill (D-03) |
| `CHANGELOG.md` | 42 | `...releases/tag/v1.0.0 for full notes.` | KEPT — companion URL to backfill line |

Filtered sweep (excluding .planning/ and the two CHANGELOG backfill lines) returns empty. **Gate: PASS.**

Additional acceptance:
- `jq -r .version extension/manifest.json` → `1.1.0` (no regression vs. plan 01)
- `grep -c '\[1\.0\.0\] — 2026-05-21' CHANGELOG.md` → `1` (backfill preserved)

## Deviations from Plan

### No-op Tasks

**Task 3 (contributing.md + firefox_developer_comments.md):** Plan anticipated possible `1.0.0` literals to bump. Both files contained zero occurrences — no changes needed. Documented here per plan output spec ("document each occurrence and disposition in the SUMMARY").

All other tasks executed exactly as written.

## Known Stubs

None.

## Threat Flags

None. This plan touches doc files only — no network surface, no new permissions, no schema changes, no auth paths.

## Task Commits

| Task | Commit | Files |
|------|--------|-------|
| 1 | `a43584a` | README.md |
| 2 | `7e5db3f` | docs/release-process.md |
| 3 | _(no-op — zero 1.0.0 occurrences found)_ | — |
| 4 | _(verification-only — gate passed, no edits needed)_ | — |

## Self-Check: PASSED
