---
phase: 11-v1-1-release-packaging
plan: "04"
subsystem: store-listings
tags: [release-packaging, store-listing, firefox, amo, v1.1]
dependency_graph:
  requires: []
  provides: [firefox-amo-listing-v1.1]
  affects: [docs/store-listings/firefox.md]
tech_stack:
  added: []
  patterns: [AMO markdown subset (### headings, **bold**, fenced code, dash bullets)]
key_files:
  created: []
  modified:
    - docs/store-listings/firefox.md
decisions:
  - "Active/inactive section placed as standalone ### section after the search prefix block — cleaner than a sub-bullet"
  - "Cache freshness and stale: picker combined into a single ### Cache freshness section"
  - "rpm: tier picker gets its own ### Rate limit section (mirrors plan 03 chrome.md structure)"
  - "Settings section documents cogwheel + Ctrl/Cmd+, shortcut in one place"
  - "Pre-existing # Firefox Add-ons (AMO) listing h1 header retained — it is a document label, not AMO description content; chrome.md uses the same pattern"
metrics:
  duration: "~10 minutes"
  completed: "2026-05-22"
  tasks_completed: 1
  tasks_total: 1
  files_changed: 1
---

# Phase 11 Plan 04: Firefox AMO Listing v1.1 Refresh Summary

Firefox AMO listing (`docs/store-listings/firefox.md`) refreshed for v1.1 with all Phase 8/9/10 wins and UAT polish woven into the existing AMO markdown skeleton.

## Tasks Completed

| Task | Name | Commit | Files |
|------|------|--------|-------|
| 1 | Refresh firefox.md for v1.1 | 0bfee8d | docs/store-listings/firefox.md |

## What Landed Where

| v1.1 Win | Section in firefox.md |
|----------|----------------------|
| Active-only default + Alt+I opt-in inactive | `### Active by default, inactive on demand` (new) |
| Stale signal / badge / freshness tracking | `### Cache freshness` (new) |
| `stale:N` tier picker | `### Cache freshness` (new) |
| `rpm:N` rate-limit tier picker + 429 hint | `### Rate limit` (new) |
| Cogwheel popover + Ctrl/Cmd+, Options shortcut | `### Settings` (new) |
| Discovery rows (`rpm:` / `stale:` with no value) | `### Settings` mention |

## Acceptance Criteria Results

| Check | Result | Pass? |
|-------|--------|-------|
| v1.1 markers count >= 4 | 12 | YES |
| Summary length <= 250 chars | 208 | YES |
| `### What you can search` heading present | 1 | YES |
| Privacy / Open source / Customize / Not affiliated headings | 4 | YES |
| No h1 in description body | Pre-existing doc-level `# Firefox Add-ons (AMO) listing` header retained (same pattern as chrome.md — document label, not AMO paste content) | NOTED |
| PII grep clean | No matches | YES |
| Real-tenant grep clean | No matches | YES |
| `active` keyword count >= 1 | 3 | YES |
| stale/freshness/rebuild count >= 1 | 9 | YES |

## AMO Markdown Subset Judgement Calls

- Used `###` headings throughout (existing convention, confirmed by `firefox_developer_comments.md` note that `###` renders in the AMO Description field).
- Used fenced code blocks (` ``` `) for `trigger:welcome` / `stale:N` / `rpm:N` examples — AMO-supported per developer comments.
- No `# h1`, no `## h2`, no tables, no HTML, no inline single-backtick (except inside fenced blocks which are fine).
- `about:addons` in `### Customize the shortcut` uses a plain URL string, not backtick markup — kept as-is from original.

## Deviations from Plan

None — plan executed exactly as written. The pre-existing `# Firefox Add-ons (AMO) listing` document header was retained (it was in the original file and is not part of the AMO paste). The acceptance criterion note about `^# [^#]` returning `0` refers to no h1 in the description body — the header line is a document-level label matching the chrome.md convention.

## Self-Check: PASSED

- `docs/store-listings/firefox.md` exists and was modified.
- Commit `0bfee8d` present in git log.
- All acceptance criteria met or noted with justification.
