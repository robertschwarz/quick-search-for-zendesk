---
phase: 11-v1-1-release-packaging
status: drafted
created: 2026-05-22
requirements: [REL-01, REL-02, REL-03, REL-04]
---

# Phase 11 — v1.1 release packaging

## Problem

Phases 8–10 shipped the v1.1 feature work but no release-packaging pass has run. v1.0.0 is still the on-disk version, no CHANGELOG exists at the repo root, and the store-listings docs still describe v1.0 only. Before pushing the branch + opening the v1.1 PR, all release-ship artifacts must catch up.

## Brief (verbatim, 2026-05-22)

> milestone not done yet. we implemented a minor update, so all documentation needs to be updated. also need a CHANGELOG.md file. files in docs/store-listings need to be updated too. chrome.md shouldn't use text markup, because chrome doesnt support it. also need 1 more .md file in that directory for changelog (used for addon marketplaces, not the same as changelog.md in main directory). finally, version must be bumped in all metions from 1.0.0 to 1.1.0. create a new phase in this milestone to tackle this.

## What this phase delivers

1. **Version bump 1.0.0 → 1.1.0** in every on-disk mention. Today that is `extension/manifest.json:4`. Sweep the repo for stragglers (`.md`, `.json`, JSDoc) at execution time; any new `1.0.0` mention added between now and execution must be caught.
2. **Root `CHANGELOG.md`** in [Keep a Changelog](https://keepachangelog.com/) format. Initial entry `[1.1.0] — 2026-05-XX` covers user-facing changes from Phases 8–10 plus the v1.1 UAT follow-ups (cogwheel, Options button + Ctrl/Cmd+, shortcut, stale tier picker, picker-only flow, discovery rows). Earlier shipped versions get a single backfilled `[1.0.0] — 2026-05-21` line referencing the GitHub release for full detail.
3. **`docs/store-listings/chrome.md` rewrite as plain text.** Chrome Web Store description fields strip markdown — no `**bold**`, no `# headings`, no list markers other than unicode bullets ("• " or "- " rendered literally). Content reflects v1.1 feature set.
4. **`docs/store-listings/firefox.md` refresh.** Update v1.0 copy to v1.1; markdown is acceptable for AMO.
5. **`docs/store-listings/changelog.md` (new).** Marketplace-formatted release notes. Distinct from the root `CHANGELOG.md` — terse, customer-facing, with per-store formatting hints inline so future contributors don't have to guess what's pasted where. Suggested split: AMO "What's New" section in markdown, Chrome "What's New" section in plain text, version-by-version sections going forward.
6. **Sweep adjacent docs.** README, contributing.md, release-process.md — any v1.0-anchored copy gets a v1.1 pass.

## Success criteria

1. `grep -rn "1\.0\.0" --include="*.md" --include="*.json"` outside `.planning/` returns only historical references (release notes for the original v1.0 release, etc.). The shipping version everywhere is `1.1.0`.
2. Root `CHANGELOG.md` exists, parses as Keep-a-Changelog, contains a non-empty `[1.1.0]` section.
3. `docs/store-listings/chrome.md` contains no markdown markup (`**`, `__`, `#`, `>`, ``` ``` ```, `[text](url)` syntax). Verified by inspection or a simple regex grep.
4. `docs/store-listings/changelog.md` exists and contains both AMO-formatted and Chrome-formatted release notes for v1.1.0, with inline comments naming which block goes where.

## Out of scope

- Pushing the branch / opening the PR / publishing to the stores — those are downstream of this phase. The CI release automation phase (standalone) handles the GitHub Release; this phase only prepares the artifacts the release process consumes.
- Image asset refreshes (screenshots, icons) — Phase 11 is text-only. Visual assets get their own pass if the store listings call for it.
- Backfilling CHANGELOG entries for v2.0 / v3.0 milestone releases — the project's release history pre-CHANGELOG lives in git tags and is not migrated here. The `[1.0.0]` backfill is the only historical entry; everything else starts from v1.1.0 forward.

## Plan hand-off

Run `/gsd-plan-phase 11` next. The plan should at minimum break down:
- Version bump (single atomic commit).
- Root `CHANGELOG.md` creation.
- `chrome.md` rewrite (with the plain-text validation step explicit).
- `firefox.md` refresh.
- New `docs/store-listings/changelog.md`.
- Adjacent-docs sweep (README, contributing, release-process).
- UAT: human reads each artifact, confirms version sweep is clean, signs off.
