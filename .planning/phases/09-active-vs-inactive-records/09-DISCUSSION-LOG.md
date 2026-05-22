# Phase 9: Active vs. inactive records - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-05-22
**Phase:** 9-active-vs-inactive-records
**Areas discussed:** Active-field extraction per route, Schema migration (STATE-04), Toggle state ownership, Suppression rule + Alt+I scope, Alt+I discoverability

---

## Gray-Area Selection

User was offered four gray areas; selected all four.

| Area | Selected |
|------|----------|
| Active-field extraction per route | ✓ |
| Schema migration (STATE-04) | ✓ |
| Toggle state ownership | ✓ |
| Suppression rule + Alt+I scope | ✓ |

UI-SPEC.md was already approved; all visual/interaction/copy decisions were locked there. Discussion focused on data-layer and state-ownership mechanics only.

---

## Active-field extraction per route

| Option | Description | Selected |
|--------|-------------|----------|
| Per-route opt-in, 8 routes | 8 routes participate (triggers/automations/macros/views/ticket_forms/ticket_fields/user_fields/organization_fields). 4 routes (groups/custom_roles/sla_policies/dynamic_content) don't — filter is a no-op, toggle row never renders. dynamic_content verified during research. | ✓ |
| Uniform: all 12 routes carry active | All cache rows become {id,name,active}; routes without an API `active` field default to true. Simpler schema but stores redundant data and forces a rebuild on all 12 stores. | |

**User's choice:** Per-route opt-in (Recommended).
**Notes:** dynamic_content's `active` concept needs API confirmation during research; if items expose `active`, flip into participating set.

---

## Schema migration (STATE-04)

| Option | Description | Selected |
|--------|-------------|----------|
| A: bump + clear participating stores | DB_VERSION 2→3; onupgradeneeded deletes + recreates the 8 participating stores. Existing build-action row takes over on next prefix-search. No new UI. 4 non-participating stores untouched. | ✓ |
| C: per-store schemaVersion in _meta | Add `schemaVersion: number` to _meta row. readCache treats version mismatch as cache miss → build-action row appears. More granular but adds a code path that lives forever in cache-db.js. | |

**User's choice:** Option A (Recommended).
**Notes:** Phase 9 depends on Phase 8 per ROADMAP — the v2→v3 rebuilds ride the tier-aware rate limiter, so the migration doesn't re-trigger #12.

---

## Toggle state ownership

| Option | Description | Selected |
|--------|-------------|----------|
| spotlight.js controller, reset on open | Module-scoped boolean in spotlight.js. Reset to false in dialog open path. Matches UI-SPEC session-scoped semantics. Parser stays pure. | ✓ |
| Adjust scope | Different lifetime (persist across opens, scope to prefix, etc.). UI-SPEC says session-scoped — picking this means revisiting that contract. | |

**User's choice:** Controller-level state (Recommended).
**Notes:** None.

---

## Suppression rule + Alt+I scope

| Option | Description | Selected |
|--------|-------------|----------|
| Single-pass {active, inactiveCount}; Alt+I only for active-aware routes | Filter returns both arrays + count in one O(n) pass. Toggle row renders iff inactiveCount > 0. Alt+I intercepts only when parseQuery kind=object AND route participates; otherwise no-op. | |
| Alt+I always fires when spotlight open | Simpler keymap (no conditional). Flag flips even in static/non-participating contexts — invisible to user but state churns. | |
| Other (user-supplied) | ALT+I is OK. but UI should show that the shortcut exists. | ✓ |

**User's choice:** Other — "ALT+I is OK. but UI should show that the shortcut exists."
**Notes:** User's correction surfaced a real coupling problem: UI-SPEC's suppression rule (hide toggle row when no inactive matches) would also hide the Alt+I kbd hint, leaving the shortcut hidden but fireable. Triggered a follow-up question to resolve it.

---

## Alt+I discoverability (follow-up)

| Option | Description | Selected |
|--------|-------------|----------|
| Tie Alt+I to toggle-row visibility | Alt+I fires iff the toggle row is rendered. Suppression rule unchanged. Symmetry — shortcut and visible affordance always appear together. Minimal code. UI-SPEC needs a small update to record this coupling. | ✓ |
| Drop the suppression rule | Toggle row always renders for any prefix-search on an active-aware route, even when inactiveCount === 0. Always-visible kbd hint. UI-SPEC needs editing (suppression rule removed). | |
| Footer kbd hint (persistent) | Keep suppression. Add a 4th footer kbd hint (`Alt+I include inactive`) that shows for any prefix-search on an active-aware route. Costs one footer slot + a conditional render. | |

**User's choice:** Tie Alt+I to toggle-row visibility (Recommended).
**Notes:** D-13 in CONTEXT.md captures the coupling rule. D-14 records that UI-SPEC.md needs one note added under Interaction Contract so checker enforcement catches future decouplings.

---

## Claude's Discretion

- File location for the new active/inactive filter helper (`object-search.js` vs `filter.js`).
- Mechanism for the destructive v2→v3 upgrade branch (inlined vs sibling helper inside cache-db.js).
- Exact placement of the `includeInactive` boolean in spotlight.js controller state (top-level vs inside an existing state object).
- JSDoc wording on new helpers and the typedef extension.

---

## Deferred Ideas

- Per-tenant persistence of "default include inactive" (hard-blocked by no-settings-UI constraint).
- Filtering by other state fields (shared/personal views, locked/unlocked roles).
- Active/inactive split in the static admin-page index (the static index has no such concept).
- Active-aware ranking (push inactive to bottom when both shown) — explicitly rejected in UI-SPEC.
- Visual cues beyond the badge (opacity, strikethrough, section headers) — explicitly rejected in UI-SPEC.
