---
status: passed
phase: 7
milestone: v3
completed: 2026-05-06
verified: 2026-05-06
---

# Phase 7 Summary — Expand Object Types

Eleven new object types now searchable end-to-end via canonical Zendesk prefix names. Tab-autocompletes from the first letter; build-all utility row populates every cache in one pass. Reuses every piece of phase 5/6 infrastructure — no new infra, no new UX surface.

## What landed

| File | Δ | Role |
|---|---|---|
| `extension/src/data/object-routes.js` | mod | `ROUTES` grew from 1 → 12 entries: trigger + automation, macro, view, group, sla_policy, ticket_form, ticket_field, user_field, organization_field, custom_role, dynamic_content. Two normalizers (`normalizeTitled`, `normalizeNamed`) cover all twelve. |
| `extension/src/data/cache-db.js` | mod | `RECORD_STORES` lists all 12 stores; `DB_VERSION` bumped to 2 (lazy upgrade — existing v1 trigger caches survive). |
| `extension/src/data/object-search.js` | mod | `PREFIX_RE` widened to `[a-z][a-z_]*` to admit canonical multi-word names (`ticket_form`, `dynamic_content`, etc.). |
| `extension/src/spotlight-app.js` | mod | + `prefixEntries` (synthesized from `ROUTES` so adding a route auto-grows discovery). + `buildAllEntry` action row that posts `zas-cache-build-all` through the SW port. + `getAllCacheMeta` RPC. |
| `extension/src/ui/spotlight.js` | mod | + prefix-discovery row autofill path in `selectAt`. + `kind: "utility"` build-all row with dynamic label ("Build" / "Rebuild") and "Last built X ago" subtitle. + ghost prefix-autocomplete (`computeSuggestion`/`paintGhost`/`acceptSuggestion`). + build-all progress / done event handlers. |
| `extension/src/ui/listbox.js` | mod | `buildRow` recognises `kind: "utility"` and applies `.zas-row--utility` class. |
| `extension/src/ui/keymap.js` | mod | + `Tab` handler → `acceptSuggestion()`. |
| `extension/src/ui/combobox.js` | mod | Threads `acceptSuggestion` through `WireOpts` → `KeyContext`. |
| `extension/src/ui/dialog-dom.js` | mod | + `.zas-input-wrap` containing input + `.zas-input-ghost` overlay (filler + suffix spans). Footer prefix-hint removed (discovery rows + tab-complete made it redundant). |
| `extension/background.js` | mod | + per-prefix build orchestration loop (build-all sweeps `Object.keys(ROUTES)` sequentially). + `zas-cache-all-meta` handler returning `_meta` for every store on a tenant. |
| `extension/spotlight.css` | mod | + `.zas-row--utility`, `.zas-input-wrap`, `.zas-input-ghost*` rules. Footer hint rules dropped. |

## Acceptance criteria

| # | Criterion | Status |
|---|---|---|
| 1 | All 11 new prefixes resolve and search their respective caches end-to-end | ✓ verified Chrome + Firefox 2026-05-06 |
| 2 | Build-all utility row sweeps every route sequentially with live progress | ✓ verified |
| 3 | Tab-autocomplete suggests + commits matching prefix | ✓ verified |
| 4 | Prefix-discovery rows surface only on non-empty static query | ✓ verified |
| 5 | Build-all label flips to "Rebuild..." + "Last built X ago" when any cache exists | ✓ verified |
| 6 | Existing v1 cache (triggers) survives `DB_VERSION` bump | ✓ verified (lazy `installSchema` only adds new stores) |
| 7 | `node --check` passes on every source file under `// @ts-check` | ✓ verified per commit |
| 8 | No new manifest permissions | ✓ |

## Notes / decisions made along the way

- **Schedules dropped.** Zendesk's `/api/v2/business_hours/schedules.json` returns records but no per-schedule admin URL exists for deep-linking. Without a `deepLink` template the prefix would be useless. Removed from the planned set; Tier 3 (webhooks/brands/apps) remains parked for the same reason — needs route verification before shipping.
- **Canonical prefix rename happened post-MVP.** The phase shipped with abbreviated prefixes (`auto`, `dc`, `tfield`, …) per the original PLAN. Once the tab-autocomplete UX landed they were renamed to Zendesk's singular type names (`automation`, `dynamic_content`, `ticket_field`, …) — typing them is now one keystroke + Tab and the canonical names give better discovery in `prefix:` autosuggest. IDB store names stayed unchanged so no cache invalidation.
- **Footer prefix-hint removed.** Twelve prefixes wouldn't fit on one line, and the discovery rows + tab-autocomplete cover the same UX surface better. The right-side kbd hints (Navigate / Open / New Tab) stay.
- **Build-all row is `kind: "utility"`, not `--action` card.** Pinning a card-styled action button at the top of every static result list felt loud. The utility variant uses default font sizes with tighter padding + a bottom separator only — visually de-emphasised but still keyboard-navigable.
- **`zas-cache-all-meta` is a parallel `_meta` read across all stores.** Single round-trip to the SW; `Promise.all` over twelve readMeta calls inside one IDB transaction-per-call. Cheap enough to run on every dialog open without measurable lag.

## Hand-off

This phase closes milestone v3. Tier 3 object types (webhooks, brands, apps) and any future objects requiring per-id deep-link verification remain candidates for a future milestone if/when the underlying routes stabilise.
