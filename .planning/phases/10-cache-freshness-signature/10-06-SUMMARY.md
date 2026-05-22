---
phase: 10-cache-freshness-signature
plan: 06
status: complete
created: 2026-05-22
completed: 2026-05-22
---

# Plan 10-06 — UAT verification gate (passed)

Human-verify checkpoint for Phase 10. The UAT checklist (`10-UAT.md`) was worked through in a live tenant; the user approved with the bundled follow-ups below.

## Outcome

**PASSED** — DIFF-01 (rename), DIFF-02 (equal-count churn), DIFF-03 (visible stale signal) are all resolved in the live extension.

## Follow-ups landed during UAT (all v1.1, all shipped before sign-off)

Four quick tasks ran in sequence between Plan 10-05 and final UAT sign-off, each closing a finding raised during testing. All shipped on the same branch as Phase 10 commits.

| Quick task | Commit | Change |
|------------|--------|--------|
| `260522-i7j` | `e6c058f`, `70fc3a8` | Stale badge on the static-mode "Rebuild all search caches" utility row (UAT gap — DIFF-03 visibility). Footer cogwheel popover for control-prefix discovery, populated from the registry. |
| `260522-ilm` | `708b2fc` | Options button rework — tiny ⚙ glyph replaced with a hint-chip group `[⌘/Ctrl][,] Options` (≈70×28px hit area), Ctrl/Cmd+, keyboard shortcut, click-on-select no longer closes the modal (mousedown → click + stopPropagation). |
| `260522-irs` | `d5a7318` | `stale:` reworked from continuous 1..30 range to a discrete tier picker `[1, 3, 5, 7]` mirroring the `rpm:` UX. `SUPPORTED_STALE_DAYS` membership validator. Rationale header above the picker rows. |
| `260522-j1r` | `b0870f5` | Picker-only flow — auto-save on typed `rpm:N` / `stale:N` removed. Footer hint flips from "Open Link" to "Select" on settings rows. |
| `260522-j5x` | `1d0ec80` | `staleDiscoveryRow()` mirroring `rpmDiscoveryRow()` so the stale setting is reachable by typing "stale" / "cache" in static mode. Two project memories pin the settings UI pattern as default for future work. |

## Verification evidence

- `tsc --allowJs --checkJs --noEmit --strict` clean across the source set after every quick-task iteration.
- DIFF-01 verified in live tenant — rename triggers `writeCache` (not `touchBuiltAt`), `skipped: false`.
- DIFF-02 verified — equal-count delete+add triggers `writeCache`, `skipped: false`.
- DIFF-03 verified — amber `Stale` badge visible on the build-all row AND on object-mode meta rows after IDB hand-edit to age `builtAt` by 3 days.
- v3→v4 schema upgrade verified — all 12 stores plus their `_meta` rows purged on upgrade; brand-new install lands on DB v4 with no console errors.
- `stale:` picker UX: type `stale:` → 4 rows (1, 3, 5, 7), current preselected, footer "⏎ Select". Click or Enter saves. `stale:5` direct-type preselects row 5; no auto-save.
- `rpm:` picker UX: type `rpm:` → 4 rows, current preselected, save only on confirm.
- Cogwheel `[⌘][,] Options` button opens a popover listing both prefixes; Ctrl/Cmd+, toggles it from the input.

## Sign-off

User typed "UAT pass" after the v1.1 follow-up chain shipped. Phase 10 is complete; the v1.1 milestone (cache & search fixes) wraps with this phase.
