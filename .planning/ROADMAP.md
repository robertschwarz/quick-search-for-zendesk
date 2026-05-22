# Roadmap — Zendesk Admin Shortcuts

## Milestones

- ✅ **v1.0 — Cmd+K focus** (abandoned 2026-05-04). Wrong target. Artifacts in `.planning/milestones/v1/`.
- ✅ **v2.0 — Spotlight overlay** (shipped 2026-05-04). Phases 1–4. Artifacts in `.planning/phase-{1..4}/`.
- ✅ **v3.0 — Object Search** (shipped 2026-05-06). Phases 5–7. See `.planning/milestones/v3-ROADMAP.md` and `.planning/milestones/v3-phases/`.
- ⏳ **v1.1 — Cache & search fixes** (active). Phases 8–10. Addresses GitHub issues #7, #8, #12 against the v1.0.0 public release.

## Active

Standalone (no milestone — devex / release infrastructure):

- ⏳ **CI release automation** — GitHub Actions workflow that builds the extension as a `.zip` and creates a GitHub Release on PR merge into `main`. Release notes = the merged PR's body. Plan at `.planning/phase-ci-release/PLAN.md`.

---

# Roadmap — v1.1 Cache & search fixes

**Project:** Zendesk Admin Shortcuts
**Milestone:** v1.1 — Cache & search fixes
**Granularity:** Coarse
**Phases:** 3 (numbered 8–10, continuing from v3.0)
**Status:** Not started

## Overview

This is a correctness-bug milestone, not a feature build. Phases group related fixes that share code, schema, or test surface.

| # | Phase | Goal | Requirements | Success Criteria |
|---|---|---|---|---|
| 8 | Safe rate-limit default | Tier-aware pacing replaces the hardcoded 700rpm baseline; user picks tier via `rpm:N` spotlight prefix; second-429 throw suggests next-lower tier | RATE-01, RATE-02 | 3 |
| 9 | Active vs. inactive records | Search defaults to active records; user can opt in to inactive ones in-spotlight, with clear visual distinction | STATE-01, STATE-02, STATE-03, STATE-04 | 4 |
| 10 | Cache freshness signature | Cache freshness check detects renames and equal-count churn; user sees a stale-cache signal in the spotlight | DIFF-01, DIFF-02, DIFF-03 | 3 |

## Coverage

- **Total v1.1 requirements:** 9 (RATE × 2 + STATE × 4 + DIFF × 3)
- **Mapped:** 9 / 9 ✅
- **Orphans:** none

---

## Phase Details

### Phase 8: Safe rate-limit default

**Goal**: Cache builds finish without 429 errors on the lowest-tier Zendesk plan (Suite Team), not just on Enterprise tenants.
**Depends on**: Nothing (isolated to `extension/src/data/rate-limit.js` and its JSDoc).
**Requirements**: RATE-01, RATE-02
**Success Criteria** (what must be TRUE):
  1. A user on a Suite Team (or other lowest-tier) tenant can run a full cache build (any object type, any size) to completion without seeing 429 errors interrupt the build.
  2. A user on a higher-tier tenant (e.g. Enterprise) sees no regression in cache build time vs. v1.0 within the same order of magnitude.
  3. A contributor reading `rate-limit.js` sees the chosen rpm baseline and the Zendesk plan tier it derives from documented inline, with no "700 rpm" Enterprise assumption left in the file.
**Plans**: 4 plans
- [x] 08-01-PLAN.md — Tier model + per-tenant tier persistence
- [x] 08-02-PLAN.md — Control-prefix dispatch in object-search.js
- [x] 08-03-PLAN.md — rpm: handler + non-navigable info row
- [x] 08-04-PLAN.md — Wire tier into fetch loop + 429 next-lower-tier hint

### Phase 9: Active vs. inactive records

**Goal**: When a user prefix-searches a cached object type, results default to active records, with an in-spotlight way to include inactive ones and a clear visual cue when inactive results appear.
**Depends on**: Phase 8 (so cache rebuilds for the new schema run on a corrected limiter — avoids re-triggering #12 during the STATE-04 migration).
**Requirements**: STATE-01, STATE-02, STATE-03, STATE-04
**Success Criteria** (what must be TRUE):
  1. A user typing `trigger:foo` (or any supported prefix) sees only active records in the results by default — no inactive ones bleed in.
  2. A user can include inactive records in the current search via an in-spotlight affordance (modifier key, prefix variant, or visible toggle) — no settings page, no reload.
  3. When inactive records are shown, the user can tell at a glance which result rows are inactive vs. active (e.g. a tag, dimmed style, or status badge).
  4. The active/inactive filter applies instantly as the user types, without an additional API request per keystroke.
**Plans**: 5 plans
- [x] 09-01-PLAN.md — Schema bump v2→v3 + participating-route normalizers
- [x] 09-02-PLAN.md — UI-SPEC D-14 coupling note + dynamic_content disposition
- [x] 09-03-PLAN.md — partitionByActive single-pass filter helper
- [x] 09-04-PLAN.md — Inactive badge + toggle row + CSS tokens + empty-state copy
- [x] 09-05-PLAN.md — Controller wiring + Alt+I keymap + human-verify checkpoint
**UI hint**: yes

### Phase 10: Cache freshness signature

**Goal**: The spotlight's freshness check correctly flags renamed records and equal-count churn as stale, and surfaces a visible "rebuild me" signal to the user.
**Depends on**: Phase 9 (both phases bump the per-store cache schema; landing them in order avoids overlapping migrations and lets DIFF reuse the STATE schema-bump test bed).
**Requirements**: DIFF-01, DIFF-02, DIFF-03
**Success Criteria** (what must be TRUE):
  1. A user who renames a cached record in Zendesk (id stable, name changed) and re-opens the spotlight sees a stale-cache signal for that object type.
  2. A user who deletes one record and creates another between checks (so the count is unchanged) sees a stale-cache signal for that object type — the freshness check is not fooled by count parity.
  3. A user with a stale cache sees an unmistakable signal in the spotlight (badge, label, or row state) that tells them a rebuild is available, before they have to scroll the full result list.
**Plans**: 6 plans
- [ ] 10-01-PLAN.md — Signature module + DB v3→v4 destructive purge + writeCache persists signature
- [ ] 10-02-PLAN.md — stale-pref.js per-tenant TTL store + CONTROL_PREFIXES.stale dispatch
- [ ] 10-03-PLAN.md — runBuild rewrite: signature-based skip; count probe for progress only
- [ ] 10-04-PLAN.md — Spotlight stale: control prefix wiring + currentStaleDays cache
- [ ] 10-05-PLAN.md — Stale badge CSS + listbox renderObjectMeta + isStale wiring
- [ ] 10-06-PLAN.md — UAT checklist + human-verify sign-off
**UI hint**: yes

---

## Progress

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 8. Safe rate-limit default | 4/4 | Complete | 2026-05-21 |
| 9. Active vs. inactive records | 5/5 | Complete | 2026-05-22 |
| 10. Cache freshness signature | 0/6 | Planned | — |
