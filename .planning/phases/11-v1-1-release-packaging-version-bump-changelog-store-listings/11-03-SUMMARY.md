---
phase: 11-v1-1-release-packaging
plan: "03"
subsystem: docs/store-listings
tags: [store-listing, plain-text, v1.1, chrome-web-store]
dependency_graph:
  requires: []
  provides: [chrome-md-plain-text]
  affects: [docs/store-listings/chrome.md]
tech_stack:
  added: []
  patterns: [plain-text-description-copy, internal-markdown-contributor-reference]
key_files:
  modified:
    - docs/store-listings/chrome.md
decisions:
  - Strip all markdown from CWS description half; section labels bare Title Case (D-05)
  - Bullets ASCII hyphen (D-06); code examples 4-space indent (D-07)
  - v1.1 wins woven into existing sections, no separate "What's new" block (D-08)
  - Privacy practices answers block below --- retains markdown (D-09)
  - rpm: / cogwheel / Options placed in Open source paragraph for flow continuity
  - stale signal + stale: prefix placed as a standalone paragraph after cache intro
metrics:
  duration: ~10m
  completed: "2026-05-22"
  tasks_completed: 1
  files_changed: 1
---

# Phase 11 Plan 03: Chrome.md plain-text rewrite Summary

Plain-text rewrite of docs/store-listings/chrome.md description copy; v1.1 feature wins woven inline; internal privacy-practices block preserved with markdown.

## What Was Done

Single task: rewrote the top half (above `---`) of `docs/store-listings/chrome.md` as plain text per Chrome Web Store requirements. Bottom half (`## Chrome Web Store dashboard — Privacy practices answers`) unchanged.

### v1.1 wins — placement decisions

| Feature | Section placed in | Reasoning |
|---|---|---|
| Active-only default + Alt+I opt-in (Phase 9) | What you can search | Directly describes cache search behavior |
| Stale signal + stale: prefix (Phase 10) | What you can search (follow-on paragraph) | Continues the cache-freshness story from the same section |
| rpm: tier picker (Phase 8) | Open source paragraph | Natural home after "1,500 lines" sentence; rate-pacing is an implementation detail, not a primary search feature |
| Cogwheel / Options popover / Ctrl+,/Cmd+, (UAT) | Same Open source paragraph | Pairs with rpm: as the settings entry point |

No "What's new" subsection added — those live in `docs/store-listings/changelog.md` (plan 11-05) per D-08.

### Markup stripped from top half

- `**bold**` wrappers on all section labels and inline identifiers
- `# / ## heading` syntax (section labels are now bare Title Case lines)
- Backtick-fenced inline code (`Alt+K`, `chrome://extensions/shortcuts`)
- No fenced ``` code blocks were present; 4-space indented example block preserved as-is

### Word count

- v1.0: ~420 words in description half
- v1.1: 534 words in description half (target ~550 per D-08; within [400, 700] gate)
- Delta: +114 words from v1.1 feature prose

## Acceptance Criteria Results

All gates passed:

- Markup grep: no matches (no `**`, `#`, `>`, backticks, `[text](url)` in top half)
- Fenced code blocks: 0
- Leading `**` lines: 0
- `#`-style headings: 0
- Internal block heading (`## Chrome Web Store dashboard`): present (count = 1)
- Alt+I: 1 mention
- rpm: + stale: prefixes: 2+ mentions each
- Stale/rebuild language: present
- Cogwheel/Options/Ctrl+,/Cmd+,: present
- PII: no matches
- Real tenant subdomain: no matches
- Word count: 534 (in [400, 700])

## Deviations from Plan

None — plan executed exactly as written.

## Threat Flags

None — docs-only change, no new network endpoints, auth paths, or schema changes.

## Self-Check

- [x] docs/store-listings/chrome.md exists in worktree at correct path
- [x] Commit e557c5d exists on worktree-agent-a563ef8d
- [x] No file deletions in commit
- [x] All acceptance criteria verified via awk/grep gates

## Self-Check: PASSED
