# Phase 11: v1.1 release packaging — Context

**Gathered:** 2026-05-22
**Status:** Ready for planning

<domain>
## Phase Boundary

Prepare every on-disk release artifact for v1.1.0: version bump, root `CHANGELOG.md`, refreshed Chrome Web Store + Firefox AMO listings, new marketplace changelog snippet, and a sweep of adjacent docs (README, contributing, release-process). Text-only — no image refresh, no PR push, no store upload.

</domain>

<spec_lock>
## Requirements (locked via SPEC.md)

**4 requirements are locked** (REL-01, REL-02, REL-03, REL-04). See `11-SPEC.md` for full requirements, boundaries, and acceptance criteria.

Downstream agents MUST read `11-SPEC.md` before planning or implementing. Requirements are not duplicated here.

**In scope (from SPEC.md):**
- Version bump 1.0.0 → 1.1.0 in every on-disk mention (sweep at execution time).
- Root `CHANGELOG.md` in Keep-a-Changelog format with a `[1.1.0]` entry and a single backfilled `[1.0.0] — 2026-05-21` line.
- `docs/store-listings/chrome.md` rewritten as plain text (no markdown markup).
- `docs/store-listings/firefox.md` refreshed for v1.1 (markdown stays).
- New `docs/store-listings/changelog.md` with marketplace-formatted release notes (AMO + Chrome blocks).
- Adjacent docs sweep — README, `docs/contributing.md`, `docs/release-process.md`.

**Out of scope (from SPEC.md):**
- Pushing the branch / opening the PR / publishing to stores.
- Image asset refreshes (screenshots, icons).
- Backfilling CHANGELOG entries for v2.0 / v3.0 milestones.

</spec_lock>

<decisions>
## Implementation Decisions

### CHANGELOG.md structure
- **D-01:** Group the `[1.1.0]` entry by Keep-a-Changelog categories — `### Added`, `### Changed`, `### Fixed`. Cogwheel, Options button, rate-limit tier picker, stale: picker, active/inactive toggle → Added. Stale-signature semantics → Changed. Suite Team 429 spam, rename-blind freshness, equal-count churn blindness → Fixed.
- **D-02:** One-line bullets. Append `(#<issue>)` when a bullet maps to a GitHub issue (#7, #8, #12); UAT-only polish items get the bullet without a reference.
- **D-03:** `[1.0.0]` backfill is a single line: `[1.0.0] — 2026-05-21 — Initial public release. See <repo GitHub release URL> for full notes.` Construct the URL from the repo's GitHub remote at execution time (placeholder during planning).
- **D-04:** v1.1 UAT polish items (cogwheel popover, Options button + Ctrl/Cmd+, shortcut, picker-only flow, discovery rows, stale tier picker) live in a dedicated `### UI polish` subsection under `[1.1.0]`, **not** folded into Added/Changed. Keeps the customer-facing cache/search-fix story visually separate from the UX entry-point work while preserving the audit trail.

### Section order inside `[1.1.0]` (derived from D-01 + D-04)
- `### Added` → `### Changed` → `### Fixed` → `### UI polish`. Plan the writer step to emit them in this fixed order so future versions can mirror it.

### chrome.md plain-text style
- **D-05:** Section labels are plain Title Case on their own line, followed by a blank line, then body (e.g. `What you can search\n\n- ...`). No ALL CAPS, no dividers.
- **D-06:** Bullet character is the ASCII hyphen `-`. Most portable across the CWS description field renderer.
- **D-07:** `trigger:welcome` / `macro:1234567890` / `view:` examples render as a 4-space indented block (same shape as the existing chrome.md) — CWS preserves whitespace, so this reads visually as a code block without markdown.
- **D-08:** Keep current chrome.md length (~550 words). Strip markdown markup, refresh content with the v1.1 wins inline (rate-limit picker, active/inactive default, stale signal, cogwheel/Options affordances). Do not add a separate "What's new" block — that belongs in `store-listings/changelog.md`.
- **D-09:** The "Chrome Web Store dashboard — Privacy practices answers" section at the bottom of chrome.md may keep markdown — it's an internal contributor reference, not pasted into the CWS description field. Plan should note this distinction in the rewrite step.

### store-listings/changelog.md shape
- **D-10:** Per-version sections. `## 1.1.0 — <date>` at top; future versions append above older ones. Each version section contains an `### AMO` sub-block and a `### Chrome` sub-block (plain markdown headings, **not** HTML comments).
- **D-11:** v1.1 customer-facing notes are terse: a one-line headline ("v1.1 — cache & search fixes") followed by 3–5 bullets highlighting user-visible wins (rate-limit tier picker, active-only default + opt-in inactive, stale signal, cogwheel/Options entry points).
- **D-12:** AMO and Chrome blocks carry the **same copy**, formatted differently. AMO uses markdown (`**bold**`, `### headings`, dash bullets); Chrome uses the same plain-text conventions as chrome.md (Title Case labels, hyphen bullets, no markup). One source of truth per version.

### Adjacent docs sweep
- **D-13:** README — full v1.1 refresh of feature list + intro + architecture sections. Refresh the Alt+K narrative, list the v1.1 wins (rate-limit picker, active-only default, stale signal, cogwheel/Options), update architecture prose to reflect current state (tier-aware limiter, schema v4, control-prefix dispatch). Keep install + privacy + license sections that already work.
- **D-14:** `docs/release-process.md` — bump the illustrative example `1.0.0 → 1.0.1` to `1.1.0 → 1.1.1` on line 8. Rest of the file is process-bound, not version-bound.
- **D-15:** `docs/contributing.md` — version-string sweep only. Bump any `1.0.0` literals if present; no content additions.
- **D-16:** `docs/store-listings/firefox.md` — mirror the v1.1 content of chrome.md but keep AMO markdown formatting (`### headings`, `**bold**`, dash bullets, fenced code blocks). Summary stays ≤250 chars.

### Version sweep scope
- **D-17:** The sweep targets shipping/current-version mentions: `extension/manifest.json` (`"version": "1.0.0"` → `"1.1.0"`) and any docs that name the current shipping version. Historical mentions in JSDoc (e.g. `rate-limit.js:52` "v1.0.0 user", `background.js:32` "v1.0 used", `object-fetch.js:174` "v1.0 path") are documentary references to past releases and **stay**. Plan must distinguish these explicitly so executor doesn't sweep history.
- **D-18:** Sweep command at execution time: `grep -rn "1\.0\.0" --include="*.md" --include="*.json" .` outside `.planning/`. Acceptance check matches SPEC success criterion 1 — only historical references remain.

### Claude's Discretion
- Exact wording of CHANGELOG bullets — planner/executor compose from Phase 8/9/10 SUMMARY artifacts and quick-task SUMMARY/STATE entries.
- Exact wording of `chrome.md` v1.1 inline refreshes, README v1.1 refresh, and store-listings/changelog.md customer-facing bullets — bounded by the style decisions above.
- Order of sub-bullets within each `### Added` / `### Fixed` group.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Phase spec
- `.planning/phases/11-v1-1-release-packaging-version-bump-changelog-store-listings/11-SPEC.md` — Locked requirements REL-01..04 — MUST read before planning.

### Source of truth for v1.1 user-facing changes (CHANGELOG + changelog.md content)
- `.planning/phases/08-safe-rate-limit-default-tier-aware-rpm-prefix-throw-on-second-429/08-SUMMARY.md` — Phase 8 wins (tier picker, second-429 hint).
- `.planning/phases/09-active-vs-inactive-records-default-active-opt-in-inactive-clear-cue/09-SUMMARY.md` — Phase 9 wins (active-only default, inactive toggle, badge).
- `.planning/phases/10-cache-freshness-signature-rename-aware-stale-badge/10-SUMMARY.md` — Phase 10 wins (signature-based freshness, stale badge).
- `.planning/STATE.md` §Quick Tasks Completed — UAT polish list (cogwheel, Options button + Ctrl/Cmd+, , stale tier picker, picker-only flow, discovery rows). Each quick-task row links to its `quick/<id>/` directory with full SUMMARY.

### Format / style references
- `https://keepachangelog.com/` — Keep-a-Changelog spec the root `CHANGELOG.md` follows (named by SPEC.md).
- `docs/store-listings/chrome.md` — Current v1.0 chrome.md; structure and "Privacy practices answers" block to preserve.
- `docs/store-listings/firefox.md` — Current v1.0 firefox.md; markdown structure to mirror.
- `docs/store-listings/firefox_developer_comments.md` — Adjacent AMO doc; check for v1.0 references during sweep.

### Project-level
- `.planning/PROJECT.md` — Project description (open-source, MIT, zero-tracking) — feeds the privacy copy in store listings.
- `.planning/ROADMAP.md` §Phase 11 — Phase scope and dependency on Phase 10.
- `CLAUDE.md` §Hard constraints — Public-repo PII/secret rules apply to every artifact in this phase.

### Adjacent sweep targets
- `README.md` — Full v1.1 refresh per D-13.
- `docs/release-process.md` — Line 8 example bump per D-14.
- `docs/contributing.md` — Version-string sweep per D-15.
- `extension/manifest.json:4` — The version bump anchor.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- Existing `docs/store-listings/chrome.md` structure (Name / Summary / Category / Description / What you can search / Navigation / Light and dark / Privacy / Open source / Customize / Not affiliated / Privacy-practices block) — the v1.1 rewrite keeps this skeleton and strips markdown.
- Existing `docs/store-listings/firefox.md` structure mirrors chrome.md with markdown headings — same skeleton, refresh content.
- Phase 8/9/10 SUMMARY.md files and quick-task SUMMARY artifacts already aggregate the user-visible changes — CHANGELOG bullets compose from these, no archaeology of git log needed.

### Established Patterns
- `// @ts-check` + JSDoc strict on every file. **Does not apply** — Phase 11 touches docs + manifest.json only, no JS.
- Vanilla JS, no build step. **Does not apply** for the same reason.
- Public-repo PII rule (CLAUDE.md hard constraints) — every artifact must use placeholders (`your-tenant.zendesk.com`, `<TOKEN>`, etc.), never real tenant names or local paths.
- Quick-task SUMMARY/STATE pattern shows the convention for terse user-visible change descriptions — useful tone reference for CHANGELOG bullets.

### Integration Points
- `extension/manifest.json:4` — Single anchor for the on-disk version. The CI release automation phase (separate workstream) keys off this field.
- Root `CHANGELOG.md` does not yet exist — this phase creates it.
- `docs/store-listings/changelog.md` does not yet exist — this phase creates it.
- README §Releases links to `docs/release-process.md` — that link must keep working after the line 8 bump.

</code_context>

<specifics>
## Specific Ideas

- D-09 (chrome.md privacy-practices block keeps markdown) was raised by reading the current file: the bottom half is a contributor-only reference, not the CWS description. Plan should split chrome.md mentally into "description copy" (plain text) and "internal answers" (markdown OK).
- README full rewrite scope was explicitly bounded to "feature list + intro + architecture refreshed for v1.1" — not a top-to-bottom rewrite. Install, privacy, license stay.
- CHANGELOG `### UI polish` subsection is a non-standard Keep-a-Changelog extension chosen deliberately (D-04) — keep the section name consistent for future versions.

</specifics>

<deferred>
## Deferred Ideas

- LICENSE / MIT year bump — not raised, not in scope. If a year bump is needed it should be its own quick task.
- Screenshot / icon refresh — explicitly out of scope per SPEC.md.
- CI release automation phase polish — standalone workstream (`.planning/phase-ci-release/PLAN.md`), not Phase 11's concern.
- Backfilling CHANGELOG entries for v2.0 / v3.0 milestones — explicitly out of scope per SPEC.md.

</deferred>

---

*Phase: 11-v1-1-release-packaging*
*Context gathered: 2026-05-22*
