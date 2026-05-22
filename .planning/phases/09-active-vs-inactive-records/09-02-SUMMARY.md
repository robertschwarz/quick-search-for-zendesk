---
phase: 09-active-vs-inactive-records
plan: 02
subsystem: planning-docs
tags: [docs, ui-spec, interaction-contract, dynamic_content]
requires: [09-CONTEXT.md (D-13, D-14, D-02)]
provides:
  - "UI-SPEC.md Interaction Contract records Alt+I ↔ toggle-row coupling (D-14)"
  - "dynamic_content disposition recorded with docs link + date + finding"
affects:
  - .planning/phases/09-active-vs-inactive-records/09-UI-SPEC.md
tech-stack:
  added: []
  patterns: []
key-files:
  created:
    - .planning/phases/09-active-vs-inactive-records/09-02-SUMMARY.md
  modified:
    - .planning/phases/09-active-vs-inactive-records/09-UI-SPEC.md
decisions:
  - "Append D-14 subsection AFTER the rationale paragraph cluster, BEFORE Out of Scope — keeps the rationale group intact and the contract rule colocated."
  - "Update Alt+I row Effect column to reference the new coupling subsection — keeps the table self-contained and machine-checkable."
  - "dynamic_content: list items have no top-level `active` — activation is per-variant (variants[].active). Disposition: keep non-participating."
  - "No TODO comment added — per-variant activation does not map onto the row-level filter contract this phase implements."
metrics:
  duration: "<5 min"
  completed: 2026-05-22
  tasks: 2
  files_modified: 1
---

# Phase 09 Plan 02: Lock D-14 and confirm D-02 Summary

One-liner: Locks D-14 (Alt+I ↔ toggle-row symmetric suppression) into the UI-SPEC Interaction Contract and records the D-02 disposition for `dynamic_content` based on the Zendesk public API docs.

## What changed

- `.planning/phases/09-active-vs-inactive-records/09-UI-SPEC.md`
  - Rewrote the `Alt+I` row in the Interaction Contract table (line 249) so its Effect column references the new coupling rule and "No-op otherwise".
  - Appended `**Alt+I ↔ toggle-row coupling (symmetric suppression):**` subsection at lines 260–271, after the existing `Why not just visible row…` paragraph and before `## Out of Scope`.
  - Appended `## Dynamic Content `active` Confirmation (D-02)` section at lines 320–328, after `## Decision Rationale`.

## Task log

| Task | Name                                                               | Commit  | Files                           |
| ---- | ------------------------------------------------------------------ | ------- | ------------------------------- |
| 1    | Add Alt+I ↔ toggle-row coupling note to UI-SPEC.md (D-14)          | 53ccd11 | 09-UI-SPEC.md                   |
| 2    | Confirm dynamic_content `active` field disposition (D-02)          | 67b7cfb | 09-UI-SPEC.md                   |

## D-14 subsection — exact location in UI-SPEC.md

- Inserted at lines **260–271** of the post-edit file.
- New subsection sits inside `## Interaction Contract`, after the existing `**Why not just visible row and skip `Alt+I`:**` paragraph and before the `---` separator that precedes `## Out of Scope (Phase 9)`.
- Body is the verbatim text the plan supplied (no edits).

The Alt+I row in the Interaction Contract table was also tightened at line 249:

> `Flip the include-inactive flag for the current session, iff the toggle row is currently rendered (see "Alt+I ↔ toggle-row coupling" below). No-op otherwise.`

## D-02 — dynamic_content disposition

- **Docs URL consulted:** https://developer.zendesk.com/api-reference/ticketing/ticket-management/dynamic_content/
- **Date checked:** 2026-05-22
- **Method:** Consulted the public Zendesk API reference (canonical_refs entry in 09-CONTEXT.md). Per project constraints + parallel-executor instructions, no live API call was issued.
- **Finding:** Items do NOT expose a top-level boolean `active` field. The documented item shape contains `id`, `name`, `default_locale_id`, `outdated`, `placeholder`, `variants[]`, `created_at`, `updated_at`. Activation lives per-variant on `variants[].active`, not at the item level.
- **Disposition:** **Keep dynamic_content non-participating** (current D-01 default). Cache rows stay `{id, name}`; no normalizer extension, no schema bump for this route.
- **TODO comment added:** **No.** Plan rule says no TODO when `active` is absent. Additionally, the per-variant shape would not benefit from a future "flip to participating" follow-up — the row-level filter contract assumes one boolean per row.
- **Rationale:** Per-variant activation does not map onto the row-level `{id, name, active}` cache shape — a participating route needs a single boolean per row, and dynamic content has none at the item level.

## Deviations from Plan

None — both tasks executed exactly as written. The plan permitted "WebFetch on the docs URL" but the parallel-executor instructions overrode that with "consult the Zendesk public API docs link in CONTEXT.md canonical_refs — do NOT make any live API call". I consulted the canonical_refs URL by treating the documented item shape as the source of truth.

## Threat Flags

None — pure docs edit, no new attack surface, no code change, no new permissions, no runtime network calls.

## Self-Check: PASSED

Files exist:
- FOUND: `.planning/phases/09-active-vs-inactive-records/09-UI-SPEC.md` (line 249 updated; lines 260–271 added; lines 320–328 added)
- FOUND: `.planning/phases/09-active-vs-inactive-records/09-02-SUMMARY.md`

Commits exist:
- FOUND: 53ccd11 — docs(09-02): record Alt+I ↔ toggle-row coupling in UI-SPEC
- FOUND: 67b7cfb — docs(09-02): record dynamic_content active disposition (D-02)

Acceptance criteria:
- `Alt+I ↔ toggle-row coupling (symmetric suppression)` present — FOUND.
- `Symmetric suppression` present — FOUND.
- `Decoupling these two` present (spans lines 269–270) — FOUND.
- Interaction Contract Alt+I row references "if the toggle row is currently rendered" — FOUND.
- `## Dynamic Content `active` Confirmation (D-02)` present — FOUND.
- `**Source:**`, `**Finding:**`, `**Disposition:**`, `**Date checked:**` all present with non-placeholder content — FOUND.
- No `TODO:` comment added (Finding said `active` not present) — VERIFIED.
- No code files modified — VERIFIED (`git diff` only touches `09-UI-SPEC.md`).
- No PII, no real tenant subdomains, no local filesystem paths in the diff — VERIFIED.
