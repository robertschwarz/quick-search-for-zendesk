# Phase 11: v1.1 release packaging - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-05-22
**Phase:** 11-v1-1-release-packaging
**Areas discussed:** CHANGELOG.md structure, chrome.md plain-text style, store-listings/changelog.md shape, Adjacent docs sweep depth

---

## CHANGELOG.md structure

### Q1 — How should the [1.1.0] entry group its bullets?

| Option | Description | Selected |
|--------|-------------|----------|
| Keep-a-Changelog cats | Standard Added / Changed / Fixed sections. | ✓ |
| By v1.1 phase theme | Subsections per Phase 8/9/10 + UX polish bucket. | |
| Flat list, no subsections | Pure bullets under [1.1.0]. | |

**User's choice:** Keep-a-Changelog cats (Recommended)

### Q2 — Per-bullet depth & issue references?

| Option | Description | Selected |
|--------|-------------|----------|
| One line + (#issue) when relevant | E.g. `Fixed cache builds hitting 429 on Suite Team tenants (#12)`. | ✓ |
| One line, no issue refs | Pure prose. | |
| Two-line entries (what + why) | First line change, second short "why this mattered". | |

**User's choice:** One line + (#issue) when relevant (Recommended)

### Q3 — How to handle the [1.0.0] backfill entry?

| Option | Description | Selected |
|--------|-------------|----------|
| One line + GitHub release link | Single backfilled line linking the v1.0.0 release. | ✓ |
| One line, no link | Date + "Initial public release." only. | |
| Brief feature list | 3–4 bullets summarizing v1.0. | |

**User's choice:** One line + GitHub release link (Recommended)

### Q4 — Should v1.1 UAT polish items be called out separately, or folded in?

| Option | Description | Selected |
|--------|-------------|----------|
| Folded into Added/Changed bullets | One coherent release; polish + features mixed. | |
| Separate "UI polish" subsection under [1.1.0] | Splits cache/search-fix story from UX entry points. | ✓ |
| Skip in CHANGELOG; keep only in store-listings | Too minor for root file. | |

**User's choice:** Separate "UI polish" subsection under [1.1.0]
**Notes:** Diverged from the recommended option — user wants the audit trail visible while keeping the customer-facing fix story uncluttered.

---

## chrome.md plain-text style

### Q1 — Section-header convention?

| Option | Description | Selected |
|--------|-------------|----------|
| ALL CAPS label + blank line | `WHAT YOU CAN SEARCH` then blank line. | |
| Plain Title Case label + blank line | `What you can search` then blank line. | ✓ |
| Label followed by colon-and-em-dash divider | `What you can search — — —` style. | |
| No headers, prose only | Paragraph breaks only. | |

**User's choice:** Plain Title Case label + blank line
**Notes:** Diverged from recommended ALL CAPS — user prefers a quieter, less shouty look in the CWS description field.

### Q2 — Bullet character?

| Option | Description | Selected |
|--------|-------------|----------|
| Unicode bullet • | Real bullet glyph; SPEC-named. | |
| Hyphen `-` | ASCII-safe, portable. | ✓ |
| En dash `–` followed by space | Distinct from em dashes used elsewhere. | |

**User's choice:** Hyphen `-`
**Notes:** Diverged from SPEC's unicode-bullet suggestion. User prefers ASCII portability over visual bullet feel.

### Q3 — How to render the `trigger:`/`macro:` examples without code blocks?

| Option | Description | Selected |
|--------|-------------|----------|
| Indented block, 4 spaces | Same as current chrome.md. | ✓ |
| Inline prose, quoted | `Type "trigger:welcome" to find…` | |
| Each example on its own line, no indent | Plain unformatted lines. | |

**User's choice:** Indented block, 4 spaces (Recommended)

### Q4 — Length target?

| Option | Description | Selected |
|--------|-------------|----------|
| Keep current length (~550 words), refresh content | Strip markdown, refresh v1.1 wins inline. | ✓ |
| Trim aggressively to ~250 words | Tighter copy; drops prefix examples and navigation section. | |
| Expand to highlight v1.1 features | Add a "What's new in 1.1" block above privacy. | |

**User's choice:** Keep current length (~550 words), refresh content (Recommended)

---

## store-listings/changelog.md shape

### Q1 — Top-level layout?

| Option | Description | Selected |
|--------|-------------|----------|
| Per-version sections, each with AMO + Chrome blocks | `## 1.1.0` then `### AMO` + `### Chrome`. | ✓ |
| Two top-level sections, version subsections under each | `# AMO` (versions inside) then `# Chrome`. | |
| Single block per version, store-specific deltas inline | One copy with `<!-- chrome: strip markdown -->` notes. | |

**User's choice:** Per-version sections, each with AMO + Chrome blocks (Recommended)

### Q2 — How to label which block goes where?

| Option | Description | Selected |
|--------|-------------|----------|
| HTML comments | `<!-- Paste into AMO "What's New" -->` above each block. | |
| Plain markdown headings | `### AMO` / `### Chrome`. Visible in rendered file. | ✓ |
| Bold inline labels | `**AMO:**` before each block. | |

**User's choice:** Plain markdown headings
**Notes:** Diverged from recommended HTML comments — user prefers visible labels that survive rendering.

### Q3 — Tone and length of v1.1 customer-facing notes?

| Option | Description | Selected |
|--------|-------------|----------|
| Terse, 3–5 bullets, headline at top | Matches marketplace "What's new" UI. | ✓ |
| Single paragraph, no bullets | Dense prose. | |
| Long-form release notes (mirror root CHANGELOG) | Copy of root CHANGELOG bullets. | |

**User's choice:** Terse, 3–5 bullets, headline at top (Recommended)

### Q4 — Should AMO ever differ in content from Chrome?

| Option | Description | Selected |
|--------|-------------|----------|
| Same copy, different formatting | Same headline + bullets; AMO markdown, Chrome plain text. | ✓ |
| AMO can be richer (links, headings) | Use markdown affordances on AMO; Chrome trimmed plain-text. | |
| Decide per-release | No rule — author judges. | |

**User's choice:** Same copy, different formatting (Recommended)

---

## Adjacent docs sweep depth

### Q1 — README.md scope?

| Option | Description | Selected |
|--------|-------------|----------|
| Add v1.1 feature highlights + leave v1.0 background prose | Insert highlights block, keep narrative + architecture. | |
| Version-string sweep only | No-op effectively (no `1.0.0` literal in README). | |
| Full rewrite to v1.1 voice | Restructure feature list, intro, architecture. | ✓ |

**User's choice:** Full rewrite to v1.1 voice
**Notes:** Diverged from recommended. Follow-up scoping question clarified that "full rewrite" means feature list + intro + architecture sections refreshed for v1.1; install + privacy + license stay.

### Q1b (follow-up) — README full rewrite scope?

| Option | Description | Selected |
|--------|-------------|----------|
| Feature list + intro + architecture all refreshed for v1.1 | Refresh Alt+K narrative, v1.1 wins, current architecture. Keep install + privacy + license. | ✓ |
| Everything — top to bottom rewrite | Reconsider every section. | |
| Feature list only, leave intro + architecture | Rewrite just feature highlights. | |

**User's choice:** Feature list + intro + architecture all refreshed for v1.1

### Q2 — docs/release-process.md update?

| Option | Description | Selected |
|--------|-------------|----------|
| Bump the example `1.0.0 → 1.0.1` to `1.1.0 → 1.1.1` | Tiny accurate update. | ✓ |
| Leave as-is | Illustrative example, not a state claim. | |
| Rewrite around CI release automation phase | Out of scope. | |

**User's choice:** Bump the example `1.0.0 → 1.0.1` to `1.1.0 → 1.1.1` (Recommended)

### Q3 — docs/contributing.md update?

| Option | Description | Selected |
|--------|-------------|----------|
| Version-string sweep only | Bump `1.0.0` literals if present. | ✓ |
| Add a "v1.1 caches & schemas" aside | Note schema bumps and control-prefix pattern. | |
| Skip | No edit. | |

**User's choice:** Version-string sweep only (Recommended)

### Q4 — docs/store-listings/firefox.md refresh?

| Option | Description | Selected |
|--------|-------------|----------|
| Mirror chrome.md content, keep AMO markdown formatting | Same v1.1 copy with markdown headings/bold/bullets. | ✓ |
| Leave firefox.md unchanged unless it mentions 1.0 | Strict minimal change. | |
| Replace with a "see chrome.md" pointer | Single source of truth. | |

**User's choice:** Mirror chrome.md content, keep AMO markdown formatting (Recommended)

---

## Claude's Discretion

- Exact wording of CHANGELOG bullets — compose from Phase 8/9/10 SUMMARY artifacts and quick-task SUMMARY/STATE entries.
- Exact wording of chrome.md v1.1 inline refreshes, README v1.1 refresh, and store-listings/changelog.md customer-facing bullets — bounded by the style decisions captured.
- Order of sub-bullets within each `### Added` / `### Fixed` group inside `[1.1.0]`.
- The construction of the v1.0.0 GitHub release URL in the backfill line (derived from the repo's remote at execution time; placeholder during planning).

## Deferred Ideas

- LICENSE / MIT year bump — if needed, its own quick task.
- Screenshot / icon refresh — explicitly out of scope per SPEC.md.
- CI release automation phase polish — standalone workstream.
- Backfilling CHANGELOG entries for v2.0 / v3.0 milestones — explicitly out of scope per SPEC.md.
