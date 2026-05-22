---
phase: 11-v1-1-release-packaging
plan: 02
subsystem: docs/release
tags: [changelog, release-notes, keep-a-changelog, v1.1]

dependency_graph:
  requires:
    - phase: 08-safe-rate-limit-default
      provides: rpm: tier picker, second-429 hint, Suite Team fix
    - phase: 09-active-vs-inactive-records
      provides: active-only default, inactive toggle (Alt+I), inactive badge
    - phase: 10-cache-freshness-signature
      provides: signature freshness, stale badge, stale: picker
  provides:
    - Root CHANGELOG.md in Keep-a-Changelog format (source of truth for plan 05)
  affects:
    - docs/store-listings/changelog.md (plan 05 condenses this into marketplace voice)

tech_stack:
  added: []
  patterns:
    - "Keep-a-Changelog format with non-standard ### UI polish subsection (D-04)"
    - "One-line bullets; (#{n}) issue refs on cache/search-fix bullets; no ref on UAT-only polish"

key_files:
  created:
    - CHANGELOG.md
  modified: []

decisions:
  - "### UI polish placed as 4th subsection under [1.1.0] (D-04) — separates UAT-polish entry-point work from the customer-facing cache/search-fix story"
  - "Picker-only settings flow (260522-j1r) and discovery rows (260522-j5x) split across Added and UI polish respectively — the picker behavioral change belongs in Added; the static-mode row rendering belongs in UI polish"
  - "staleDiscoveryRow bullet under UI polish (not Added) because it is purely a discoverability affordance, not a new user capability"
  - "[1.0.0] backfill is exactly one line per D-03 — no sub-bullets, no content, only the GitHub release URL"

metrics:
  duration: ~5min
  completed: 2026-05-22
---

# Phase 11 Plan 02: CHANGELOG.md Summary

Root CHANGELOG.md created in Keep-a-Changelog format. [1.1.0] entry covers all Phase 8/9/10 user-facing wins plus UAT polish quick tasks. [1.0.0] backfill points to the GitHub release.

## Performance

- **Duration:** ~5 minutes
- **Tasks:** 1
- **Files created:** 1

## [1.1.0] Entries Written (reference for plan 05)

### Added
- `rpm:N` rate-limit tier picker (Phase 8 / RATE-01)
- `stale:N` freshness threshold picker (Phase 10 / quick 260522-irs)
- In-spotlight inactive record toggle with Alt+I shortcut and inactive badge (#8)
- `[⌘/Ctrl][,] Options` button with cogwheel popover (quick 260522-i7j + 260522-ilm)
- `rpmDiscoveryRow()` and `staleDiscoveryRow()` static-mode discovery rows (quick 260522-j5x)
- Picker-only settings flow — save on confirm, footer "Select" hint (quick 260522-j1r)

### Changed
- Cache freshness uses id+name signature (FNV-1a 32-bit) instead of count (#7)
- Active-only default for 8 participating object types (#8)

### Fixed
- Suite Team 429 spam during cache builds (#12)
- Rename-blind freshness check (#7)
- Equal-count churn blindness (#7)
- Inactive records leaking into prefix-search results (#8)

### UI polish
- Stale badge on "Rebuild all search caches" static row (quick 260522-i7j)
- Cogwheel popover listing rpm: + stale: with current values (quick 260522-i7j)
- Options button hit-area + modal-close fix (quick 260522-ilm)
- stale: tier picker mirroring rpm: shape (quick 260522-irs)
- Picker-only flow + "Select" footer hint for settings rows (quick 260522-j1r)
- Static-mode discovery rows for rpm: and stale: (quick 260522-j5x)

## Task Commits

| Task | Name | Commit | Files |
|------|------|--------|-------|
| 1 | Create CHANGELOG.md | ae0333c | CHANGELOG.md (created) |

## Deviations from Plan

None — plan executed exactly as written.

## Known Stubs

None.

## Threat Flags

None. CHANGELOG.md is a static text document with no network surface, no auth paths, no schema changes.

## Self-Check: PASSED

- FOUND: CHANGELOG.md at repo root
- FOUND: commit ae0333c
- `grep -c '^## \[' CHANGELOG.md` → 2 (exactly [1.1.0] and [1.0.0])
- `grep -nE '^### ' CHANGELOG.md` → 4 matches in order: Added (10), Changed (19), Fixed (24), UI polish (31)
- Issue refs: 7 matches for (#7|#8|#12) — satisfies ≥4 requirement
- GitHub v1.0.0 URL: exactly 1 match
- PII grep: CLEAN
- Real-tenant grep: CLEAN
- Bold headings leak: CLEAN

---
*Phase: 11-v1-1-release-packaging*
*Completed: 2026-05-22*
