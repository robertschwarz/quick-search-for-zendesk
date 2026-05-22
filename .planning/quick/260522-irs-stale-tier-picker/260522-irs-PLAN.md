---
quick_id: 260522-irs
slug: stale-tier-picker
status: complete
created: 2026-05-22
follow_up_to: 260522-i7j
---

# Quick Task — stale: tier picker mirroring rpm:

## Context

Phase 10 v1.1 UAT finding: bare `stale:` rendered as a single info row with `default · 1..30 days` detail. No picker, no explanation of what stale TTL controls, and the 1..30 range was too wide — users could pick wildly bad values like 28 with no friction.

Mirror the `rpm:` tier picker pattern: discrete supported values, "current"/"default" markers, rationale header. Constrain to four practical values.

## Tasks

### Task 1 — Discrete supported set in stale-pref.js

- Replace `MIN_STALE_DAYS = 1` + `MAX_STALE_DAYS = 30` exports with `SUPPORTED_STALE_DAYS = Object.freeze([1, 3, 5, 7])`.
- Rewrite `isValidStaleDays` as a membership check on `SUPPORTED_STALE_DAYS` (keeping the `typeof === "number"` first-line guard).
- Update `setStaleDays` throw message to list the supported set.

### Task 2 — Tier-picker render in spotlight.js

- Drop `MIN_STALE_DAYS` / `MAX_STALE_DAYS` imports; import `SUPPORTED_STALE_DAYS`.
- Add `SUPPORTED_STALE_DAYS_DISPLAY = "1, 3, 5, 7"` literal near the rpm one.
- Rewrite `renderStaleControl` bare branch to render one `kind: "plain"` row per supported day count (visually identical to rpm tier rows), with `current` / `default` section markers. Preselect the current value's index.
- Add `renderControlHeader` with a short rationale: what stale TTL controls + tradeoff framing.
- Update invalid-value row: `Valid options: 1, 3, 5, 7 days` (was `Valid range: 1..30 days`).
- Keep the async-write protection pattern from rpm — re-parse `input.value` after `setStaleDays` resolves; only re-render if still on the bare `stale:` view.

## Verify

- `tsc --strict` clean.
- Open `stale:` → 4 rows visible (1, 3, 5, 7), rationale header above, current value preselected with `current` marker; default value marked `default` too.
- Click `stale:5` row → input becomes `stale:5`, save runs, popover re-renders bare with `current` mark moved to 5.
- Type `stale:2` → error row "Unsupported value: 2 / Valid options: 1, 3, 5, 7 days".
- Type `stale:5` directly → save runs, ok row appears.
- Both themes.

## Notes

`MIN_STALE_DAYS` / `MAX_STALE_DAYS` are no longer exported. No external consumer used them outside spotlight.js (which is updated). The 10-UI-SPEC docs still reference the old continuous range — left as historical context, not updated by this quick task (UI-SPEC is a frozen design contract).
