---
quick_id: 260522-j5x
slug: stale-discovery-row
status: complete
created: 2026-05-22
completed: 2026-05-22
---

# Quick Task Summary — stale: discovery row + settings-pattern memory

## What shipped (commit `1d0ec80`)

### Code

`extension/src/ui/spotlight.js`:

- New `staleDiscoveryRow()` helper directly below `rpmDiscoveryRow()`. Returns `{ label: "Set stale-cache threshold", url: "", section: currentStaleDays + " days", prefix: "stale" }`. JSDoc notes the parallel shape and explains that — unlike `rpmDiscoveryRow` which falls back to bare `"rpm"` on the early-load race — `currentStaleDays` is seeded with `DEFAULT_STALE_DAYS` at controller init, so the section is always a concrete value.
- `renderStatic` `filterable` chain now includes `staleDiscoveryRow()` alongside `rpmDiscoveryRow()`. Both are merged only when the query is non-empty (cold-open list stays uncluttered, unchanged behaviour from before).
- `renderStatic` JSDoc updated to record the rule: every CONTROL_PREFIXES registry entry must have a matching discovery row here (pointers to the two new memory files).

### Project memory writes

1. **`memory/feedback_settings_pattern.md`** (new) — declares the picker + header + discovery row + cogwheel pattern as the default UI for every setting. Six-point checklist covering registry entry, picker render, rationale header, discovery row, footer hint, cogwheel auto-population. Notes that the pattern is the survivor of v1.1 UAT iterations and consistency across settings keeps registry-driven affordances working without per-setting wiring.
2. **`memory/feedback_settings_discoverable.md`** (new) — declares that every CONTROL_PREFIXES entry must have a matching `<prefix>DiscoveryRow()` helper. Captures the shape (`{ label, url: "", section, prefix }`), the verb-forward label convention, and the rationale (users shouldn't need to know `<prefix>:` syntax).
3. **`memory/MEMORY.md`** index updated with both pointers.

## Files changed

| File | Change |
|------|--------|
| `extension/src/ui/spotlight.js` | `staleDiscoveryRow` helper; concat into `renderStatic` filterable list; JSDoc rule reminder |
| `memory/feedback_settings_pattern.md` | New — declares the canonical settings UI pattern |
| `memory/feedback_settings_discoverable.md` | New — declares the discovery-row contract |
| `memory/MEMORY.md` | Index updated |

## Verification

- `tsc --allowJs --checkJs --noEmit --strict` clean across the changed file plus the broader source set.

UAT in browser:
- Cold-open spotlight → static index only (no discovery rows).
- Type "stale" → "Set stale-cache threshold · 3 days" appears. Enter → input becomes `stale:`, picker renders.
- Type "cache" → row also matches (substring on label "stale-cache").
- Type "rate" → existing rpm row matches as before.
- Cogwheel popover unchanged (still shows rpm/stale auto-populated from registry).

## Notes

The two memories together set up future settings work to follow this pattern without re-asking. Deviations from the pattern should be captured as override memories that target a specific setting.
