# Phase 9: Active vs. inactive records — Context

**Gathered:** 2026-05-22
**Status:** Ready for planning

<domain>
## Phase Boundary

Add an `active` field to the per-tenant object cache for the routes that support it, default the prefix-search filter to active-only, and add an in-spotlight toggle (visible row + `Alt+I` shortcut) that flips the current session to include inactive records. Inactive rows are visually annotated with a muted "Inactive" badge.

**In scope:** schema bump that invalidates the 8 participating stores; per-route `normalize()` extension to emit `active`; single-pass active/inactive filter in the data layer; controller-level toggle state in `spotlight.js`; toggle row + badge UI per `09-UI-SPEC.md`; `Alt+I` keymap binding tied to toggle-row visibility.

**Out of scope:** persistence of the toggle across spotlight opens (project hard constraint — no settings UI); filtering on non-participating routes (`groups`, `custom_roles`, `sla_policies`, `dynamic_content` — the latter pending confirmation); visual cues beyond the badge (no opacity dimming, no section header, no struck-through text); new migration UI (the existing `zas-row--action` build prompt handles cache invalidation).

</domain>

<decisions>
## Implementation Decisions

### Active-field extraction (per-route opt-in)

- **D-01: 8 participating routes, 4 non-participating.**
  - Participating (cache rows become `{id, name, active}`): `triggers`, `automations`, `macros`, `views`, `ticket_forms`, `ticket_fields`, `user_fields`, `organization_fields`. All expose a top-level boolean `active` on their list response.
  - Non-participating (cache rows stay `{id, name}`): `groups`, `custom_roles`, `sla_policies`, `dynamic_content`. Filter is a no-op for these prefixes — badge never renders, toggle row never renders.
- **D-02: `dynamic_content` confirmation deferred to researcher.** Zendesk dynamic content items may or may not expose `active` on the items endpoint (`/api/v2/dynamic_content/items.json`). Researcher MUST confirm against the API docs before planning. If items do carry `active`, flip dynamic_content into the participating set (9 routes); otherwise keep it non-participating (default assumption).
- **D-03: Normalizer fail-closed to `active: true`.** When a participating route's response is missing the `active` field or it's not a boolean, the normalized row defaults to `active: true`. A row staying useful for navigation is more important than perfectly faithful state — and a malformed `active` shape is a Zendesk API regression, not a user-visible problem.
- **D-04: `ObjectRoute` typedef extended.** The `normalize` signature returns `ObjectRecord | null` where `ObjectRecord` becomes `{id: number, name: string, active?: boolean}`. The optional `active?` lets non-participating route normalizers stay unchanged. Cache-db typedef stays in lockstep.

### Schema migration (STATE-04)

- **D-05: DB_VERSION bump 2 → 3, clear participating stores in `onupgradeneeded`.**
  - The 8 participating stores are deleted + recreated inside `installSchema` (or a sibling helper) — same idempotent shape as today, just with a destructive branch when the upgraded version sees a participating store from v2.
  - The 4 non-participating stores are NOT touched on the v2→v3 upgrade.
  - `_meta` rows for cleared stores are also removed in the same upgrade transaction so the post-upgrade `readMeta` returns `{builtAt: null, count: 0}` and the spotlight renders the existing `zas-row--action` "Build {label} cache" row on first prefix-search.
- **D-06: No new migration UI.** The cache-invalidation behavior already has a UX (the build-action row from Phase 7); Phase 9 adds nothing. Matches `09-UI-SPEC.md` "Schema-bump cache invalidated → build-action row" / Out of Scope: "no rebuilding-for-schema-migration notice".
- **D-07: Phase 8 ordering is the safety net.** Phase 9 depends on Phase 8 (per ROADMAP.md). The rebuilds triggered by the v2→v3 invalidation run on the tier-aware rate limiter shipped in Phase 8, so a user on a low-tier plan doesn't re-trigger #12 during the migration.

### Toggle state ownership

- **D-08: Module-scoped state in `spotlight.js`, reset on dialog open.** A single boolean (e.g. `includeInactive`) lives alongside the controller's existing per-open state. Set to `false` in the open path (next to wherever the dialog clears its input + selection). Toggle row click, Enter on highlighted toggle row, and `Alt+I` all flip it.
- **D-09: Parser stays pure.** `parseQuery` in `object-search.js` does NOT take or return the include-inactive flag. The flag is read by the render/filter glue, not by the classifier.
- **D-10: No DOM-as-state.** Don't store the flag on a dataset attribute or in the listbox node. State-in-DOM would re-introduce the "did the re-render lose the flag?" class of bugs.

### Filter wiring + Alt+I scope

- **D-11: Single-pass filter returns `{active, inactiveCount}` in one O(n) walk.** New helper in the data layer (likely `data/object-search.js` or `data/filter.js` — planner's call) takes the cached items + tokenized query and produces both the active-match array AND the count of matching-but-inactive rows. One pass, no allocation of an inactive[] array (not needed — UI only needs the count).
- **D-12: Toggle row + badge render condition.** Toggle row renders iff the route is participating AND `inactiveCount > 0`. Badge renders only on rows where the row's `active === false`.
- **D-13: `Alt+I` fire scope tied to toggle-row visibility.** `Alt+I` flips the flag iff the toggle row is currently rendered. Symmetric suppression — shortcut and visible affordance always appear together, so the kbd hint on the toggle row stays the discoverability surface. When the toggle row is hidden (static search, non-participating prefix, `inactiveCount === 0`), `Alt+I` is a no-op and passes through.
- **D-14: UI-SPEC needs one note added.** `09-UI-SPEC.md` should record D-13 explicitly under "Interaction Contract" so the executor doesn't re-derive the coupling and so a checker pass treats "Alt+I fires while toggle row is hidden" as a bug, not a feature. Light edit, doesn't change any visual or copy decision.

### Claude's Discretion

- Whether the filter helper lives in `object-search.js` (close to `parseQuery`) or `filter.js` (the existing substring matcher's home). Either is acceptable; pick the one that keeps the import graph minimal.
- The exact mechanism for the v2→v3 destructive upgrade — single helper or inlined branch — as long as it's contained inside `cache-db.js`.
- Where the controller's `includeInactive` boolean sits in `spotlight.js` (top-level vs inside an existing state object). Match whatever pattern Phase 5–7 already established.
- JSDoc wording — keep the project's voice.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Phase contract
- `.planning/phases/09-active-vs-inactive-records/09-UI-SPEC.md` — **MUST READ.** Locks all visual, interaction, copy, and ARIA decisions. CONTEXT.md only covers data-layer + state-ownership mechanics; the UI shape is fixed in UI-SPEC.

### Project locks
- `CLAUDE.md` — hard constraints (no settings UI, no new deps, no build step, public-repo PII rules, stable DOM selectors).
- `.planning/PROJECT.md` — milestone goal, hard constraints, key decisions table.
- `.planning/REQUIREMENTS.md` §STATE-01..04 + Out of Scope (no settings UI, no background refresh).
- `.planning/ROADMAP.md` Phase 9 row — goal, dependencies on Phase 8, success criteria.

### Prior phase context
- `.planning/phases/08-safe-rate-limit-default/08-CONTEXT.md` — D-07 (control-prefix dispatch shape), tier-aware pacing that the v2→v3 rebuild rides on.

### Files this phase touches
- `extension/src/data/object-routes.js` — extend `ObjectRoute.normalize` signature; update participating normalizers to emit `active`. Touches the 8 participating route entries.
- `extension/src/data/cache-db.js` — `DB_VERSION 2 → 3`; destructive upgrade branch for participating stores; `_meta` cleanup for cleared stores; typedef extension on `ObjectRecord`.
- `extension/src/data/object-search.js` and/or `extension/src/data/filter.js` — new single-pass filter returning `{active, inactiveCount}`.
- `extension/src/ui/spotlight.js` — controller-level `includeInactive` state; reset on dialog open; flip handlers (click on toggle row, Enter on highlighted toggle row, `Alt+I`).
- `extension/src/ui/listbox.js` — toggle-row render (`zas-control-row zas-control-row--toggle`); inactive-badge render on rows; empty-state copy variant ("N inactive hidden").
- `extension/src/ui/keymap.js` — `Alt+I` binding, fire-scope conditional (`toggle-row-visible`).
- `extension/spotlight.css` — two new CSS custom properties per theme (`--zas-badge-inactive-bg`, `--zas-badge-inactive-fg`); `.zas-row__badge--inactive`, `.zas-control-row--toggle` (OFF/ON/active states), selected-row badge override.

### External
- [Zendesk API — Triggers](https://developer.zendesk.com/api-reference/ticketing/business-rules/triggers/) — confirms `active` field.
- [Zendesk API — Automations](https://developer.zendesk.com/api-reference/ticketing/business-rules/automations/) — confirms `active` field.
- [Zendesk API — Macros](https://developer.zendesk.com/api-reference/ticketing/business-rules/macros/) — confirms `active` field.
- [Zendesk API — Views](https://developer.zendesk.com/api-reference/ticketing/business-rules/views/) — confirms `active` field.
- [Zendesk API — Ticket forms / fields](https://developer.zendesk.com/api-reference/ticketing/tickets/ticket_forms/) — confirms `active` field on forms and fields.
- [Zendesk API — User fields / Organization fields](https://developer.zendesk.com/api-reference/ticketing/users/user_fields/) — confirms `active` field.
- [Zendesk API — Dynamic content items](https://developer.zendesk.com/api-reference/ticketing/ticket-management/dynamic_content/) — researcher MUST confirm whether items expose an `active` field (D-02).
- GitHub Issue #8 — original bug report (active/inactive mix).

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- **Existing `installSchema` in `cache-db.js`** is idempotent and only creates missing stores. The v2→v3 path needs a sibling destructive branch keyed on the version transition — `request.oldVersion < 3` style — to delete the 8 participating stores before they're recreated.
- **`normalizeTitled` / `normalizeNamed`** helpers in `object-routes.js` already validate shape and return `null` on mismatch. Extending them to optionally pick `active` is a small additive change; non-participating routes keep calling the bare helpers unchanged.
- **`zas-row--action` build-action row** rendered by `listbox.js` already covers the cache-empty case. After the v2→v3 invalidation, `readMeta` returns `{builtAt: null, count: 0}` for cleared stores and the existing row fires. No new render path needed for the migration.
- **Phase 8 control-row pattern** (`renderControlRow` / `renderControlHeader` in `listbox.js` for the `rpm:N` tier picker) is the template the toggle row follows — same role="option" + selectable behavior, same kbd-hint convention.
- **Existing `.zas-kbd` styling and footer kbd-hint convention** in `spotlight.css` is the source for the toggle-row right-side `<kbd>Alt</kbd><kbd>I</kbd>` hint.
- **`tokenize` + `entryMatchesAllTokens` in `filter.js`** are the substring-match primitives. The new single-pass filter likely composes these for the haystack-match step, then partitions on `active`.

### Established Patterns
- **`// @ts-check` + JSDoc strict on every file.** New typedef extension (`active?: boolean`), new filter helper, and the destructive-upgrade branch must all carry `@param` / `@returns` annotations with union types where applicable.
- **Single-purpose helpers, intent-revealing names.** The active/inactive partition + count should be its own named function, not inlined into the render path.
- **Per-tenant scoping via the IDB database name.** Schema bump applies uniformly per database — every tenant a v1.0.0 user has open will hit the v2→v3 upgrade on first spotlight open after install.
- **State lives in JS modules, not in the DOM.** Per-open dialog state in `spotlight.js` is the established pattern; `includeInactive` joins it.

### Integration Points
- **Schema → fetch:** `object-fetch.js` doesn't need to know about `active` — it normalizes via the route's `normalize()` and writes whatever rows that returns. The `active` field flows in transparently once normalizers are extended.
- **Filter → render:** `spotlight.js` reads cached items via existing path, calls the new partition helper with `includeInactive` + tokens, decides whether to render the toggle row (`inactiveCount > 0` && route participating), and decides whether to badge each row.
- **Keymap → controller:** `keymap.js` already routes Alt-modifier keys; `Alt+I` is added with a fire condition the controller exposes (`isToggleRowRendered()` or equivalent).

</code_context>

<specifics>
## Specific Ideas

- **Fail-closed normalization** (D-03) is the conservative default: a Zendesk shape change that drops `active` from a response leaves cached rows usable for navigation rather than hiding them. Mirrors the project's existing `null`-return-on-shape-mismatch pattern but skews the failure direction toward "user can still find the row" instead of "row vanishes silently".
- **Polite migration cost.** v1.0.0 users updating to v1.1 lose cached data on 8 of 12 stores (the most-used 8 in practice — triggers/macros/views/automations). Worst-case rebuild is bounded by Phase 8's tier-aware pacing — at the default 200 rpm × 80% share, a typical 500-record trigger cache rebuilds in ~2s. Acceptable; matches the existing first-build cost.
- **`Alt+I` ↔ toggle-row coupling** is the user-correction insight from this discussion. Keep the symmetry strict — any code change that decouples them should bounce in code review. UI-SPEC.md needs the one-line note (D-14) so the checker enforces it too.
- **Inactive count, not inactive list.** The render path needs the count for the suppression rule + empty-state copy ("N inactive hidden"), not the actual rows. Single-pass filter saves an allocation; only materialize inactive rows when `includeInactive === true`.

</specifics>

<deferred>
## Deferred Ideas

- **Per-tenant persistence of "default include inactive".** Project hard constraint (no settings UI). Toggle is session-scoped only.
- **Filtering by other state fields** (shared vs personal views, locked vs unlocked roles, etc.). Out of scope — views are already shared-only at fetch time, and other state fields don't appear in user requests.
- **Showing active/inactive split in the static admin-page index.** The static index has no notion of active/inactive — only the cached object stores do.
- **Active-aware ranking** (push inactive to bottom when both shown). UI-SPEC went with a badge + interleaved order to keep substring-match predictability. If real-world use reveals the badge isn't enough signal, revisit as a future v1.1.x patch.
- **Visual cues beyond the badge.** Opacity dimming, struck-through text, section header — explicitly rejected in UI-SPEC.md Out of Scope. Re-litigating belongs in a follow-up phase if usability testing demands it.

</deferred>

---

*Phase: 9-active-vs-inactive-records*
*Context gathered: 2026-05-22*
