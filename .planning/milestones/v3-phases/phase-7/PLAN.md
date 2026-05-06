# Phase 7 — Expand Object Types

**Goal:** Reuse the phase 5/6 infrastructure (cache-db, rate-limit, fetch loop, prefix parser, build UX) to add more searchable object types. Each type is one row in `ROUTES`, one entry in `RECORD_STORES`, and a `DB_VERSION` bump. No new infra, no new UX.

**Picked:** 12 types across Tier 1 + Tier 2. Tier 3 (webhooks, brands, apps) deferred — see "Deferred" section at the bottom.

---

## Picked types

| Tier | Type | Prefix | Notes |
|---|---|---|---|
| 1 | Automations | `auto` | clone of trigger |
| 1 | Macros | `macro` | typically the largest list |
| 1 | Views | `view` | shared views only |
| 1 | Groups | `group` | name field already `name` |
| 1 | SLA policies | `sla` | unpaginated |
| 1 | Ticket forms | `form` | unpaginated |
| 2 | Ticket fields | `tfield` | `title → name` |
| 2 | User fields | `ufield` | `title → name` |
| 2 | Org fields | `ofield` | `title → name` |
| 2 | Schedules (business hours) | `sched` | nested URL `/api/v2/business_hours/schedules.json` |
| 2 | Custom roles | `role` | small list (≤ ~20); skipping precheck saves nothing |
| 2 | Dynamic content | `dc` | placeholder names like `dc.greeting` |

---

## Per-type details

For each row below: list endpoint, count endpoint (precheck), name field, deep-link template, normalize notes. Verify each URL against your dev tenant before committing — Zendesk renames admin paths occasionally.

### Tier 1 — drop-in, same shape as triggers

#### Automations — `auto:`
- list: `/api/v2/automations.json?page[size]=100[&page[after]=…]`
- count: `/api/v2/automations.json?per_page=1` (top-level `count`)
- name: `title`
- deep-link: `/admin/objects-rules/rules/automations/{id}`
- normalize: identical to `normalizeTrigger` — copy with `title → name` mapping.

#### Macros — `macro:`
- list: `/api/v2/macros.json?page[size]=100[&page[after]=…]`
- count: `/api/v2/macros.json?per_page=1`
- name: `title`
- deep-link: `/admin/workspaces/agent-workspace/macros/{id}` *(verify — older tenants may use `/agent/admin/macros/{id}`; pick whichever the tenant currently 200s)*
- normalize: same as automations.
- **Note:** macro list is typically the largest by far (hundreds–thousands). Worth confirming the throttle at 30% finishes in a tolerable wall-clock time on a big-tenant build.

#### Views — `view:`
- list: `/api/v2/views.json?page[size]=100[&page[after]=…]&access=shared` *(filter to shared; personal views aren't reachable by other admins anyway)*
- count: `/api/v2/views.json?per_page=1&access=shared`
- name: `title`
- deep-link: `/admin/workspaces/agent-workspace/views/{id}` *(verify)*
- normalize: same as automations.

#### Groups — `group:`
- list: `/api/v2/groups.json?page[size]=100[&page[after]=…]`
- count: `/api/v2/groups.json?per_page=1`
- name: `name`
- deep-link: `/admin/people/team/groups/{id}`
- normalize: `name` is already named correctly — straight pass-through.

#### SLA policies — `sla:`
- list: `/api/v2/slas/policies.json` *(unpaginated for most tenants — the response always returns the full list. Still safe to call through `fetchAllPages`; it'll see no `meta.has_more` and stop after page 1.)*
- count: `/api/v2/slas/policies.json` returns a `count` field at the top level — reuse it as the precheck.
- name: `title`
- deep-link: `/admin/objects-rules/rules/slas/{id}`
- normalize: same as automations.

#### Ticket forms — `form:`
- list: `/api/v2/ticket_forms.json` *(unpaginated, same as SLA)*
- count: same response.
- name: `name`
- deep-link: `/admin/objects-rules/tickets/ticket-forms/edit/{id}`
- normalize: pass-through `name`.

### Tier 2 — useful, minor caveats

#### Ticket fields — `tfield:`
- list: `/api/v2/ticket_fields.json` *(unpaginated)*
- count: same response top-level `count`.
- name: `title` (the admin-facing label) — there's also `raw_title` and the system `type` (e.g. `subject`, `description`) which are useful disambiguators but we keep the cache to `{id, name}`.
- deep-link: `/admin/objects-rules/tickets/ticket-fields/{id}`
- normalize: `title → name`. Drop records where `removable === false` *only if* the user complained about clutter — by default include everything; the deep-link still works for system fields.

#### User fields — `ufield:`
- list: `/api/v2/user_fields.json` *(unpaginated)*
- name: `title`
- deep-link: `/admin/people/configuration/end-users/user-fields/{id}` *(verify)*
- normalize: `title → name`.

#### Organization fields — `ofield:`
- list: `/api/v2/organization_fields.json` *(unpaginated)*
- name: `title`
- deep-link: `/admin/people/configuration/end-users/organization-fields/{id}` *(verify)*
- normalize: `title → name`.

#### Schedules (business hours) — `sched:`
- list: `/api/v2/business_hours/schedules.json` *(unpaginated)*
- name: `name`
- deep-link: `/admin/objects-rules/rules/schedules/{id}`
- normalize: pass-through.

#### Custom roles — `role:`
- list: `/api/v2/custom_roles.json` *(unpaginated; ≤ ~20 entries)*
- name: `name`
- deep-link: `/admin/people/team/roles/{id}`
- normalize: pass-through.
- **Note:** so few records that the precheck saves nothing. Still cheap to include.

#### Dynamic content items — `dc:`
- list: `/api/v2/dynamic_content/items.json?page[size]=100[&page[after]=…]`
- count: `/api/v2/dynamic_content/items.json?per_page=1`
- name: `name` (the placeholder, e.g. `dc.greeting`).
- deep-link: `/admin/workspaces/agent-workspace/dynamic-content/{id}` *(verify)*
- normalize: pass-through.

### Deferred (Tier 3) — not shipping in phase 7

- **Webhooks** — IDs are strings (e.g. `"01HZ8R…"`), not numbers. Would require widening `ObjectRecord.id` to `number | string` across `cache-db.js` and `object-routes.js`. Defer until there's a concrete user ask.
- **Brands** — most tenants have 1–3; prefix slot wasted.
- **Apps** — no per-installation deep-link URL exists; cache adds nothing over Zendesk's apps panel.

---

## Task Breakdown

### T1. Extend `src/data/object-routes.js`

Add one entry per picked type (12 total) to the `ROUTES` map. Each is a copy-paste of the trigger entry with five swaps:
- `prefix`, `type`, `label` strings,
- `fetchUrl` builder (path swap),
- `countUrl` (path swap, or `null` for unpaginated/no-count endpoints),
- `deepLink` builder (path swap),
- per-type `normalize` — pass-through for `name`-named fields, `title → name` for the others.

Group routes that share a normalizer (the `title → name` ones) under a single `normalizeTitled` helper to avoid 7× the same body. The pass-through ones can share a `normalizeNamed` helper.

### T2. Extend `src/data/cache-db.js`

- Append the new store names to `RECORD_STORES`: `automations`, `macros`, `views`, `groups`, `sla_policies`, `ticket_forms`, `ticket_fields`, `user_fields`, `organization_fields`, `schedules`, `custom_roles`, `dynamic_content`.
- Bump `DB_VERSION` from `1` to `2`. `installSchema` already loops `RECORD_STORES` and only creates missing stores, so v1 → v2 leaves existing trigger caches untouched.

### T3. Footer prefix hint

Currently shows `prefix: trigger`. Change `src/ui/spotlight.js`'s footer-hint builder to enumerate `Object.keys(ROUTES)`. With 13 prefixes the full list won't fit on one footer line — truncate at ~5 (`trigger, auto, macro, view, group, …`) and accept that the rest are discoverable by typing.

### T4. Manual verification per type

For each new type, on a dev Zendesk tenant where you are admin:
1. Cold cache: `<prefix>:` shows the build empty state with `Last built: never`.
2. Build runs to completion; progress numbers advance.
3. Listbox populates after build; substring filter works on name.
4. Enter on a row navigates to the right admin page (200, not 404).
5. Cmd/Ctrl+Enter opens new tab to same page.
6. Rebuild precheck: clicking Rebuild on an unchanged cache returns `skipped: true` (DevTools network panel: only the count probe fires, no list pages).

A 404 on step 4 means the deep-link template needs a tweak; verify against the live admin URL before committing.

---

## Acceptance Criteria

1. Cold-cache build succeeds for all 12 picked types on a live tenant: `auto`, `macro`, `view`, `group`, `sla`, `form`, `tfield`, `ufield`, `ofield`, `sched`, `role`, `dc`.
2. Substring filter returns expected matches for each type.
3. Enter on a result navigates to a 200 admin page for each type (no 404s on deep-link templates).
4. Rebuild precheck: every type whose `countUrl` is non-null returns `skipped: true` on a clean rebuild — verified by network panel showing only the count probe.
5. Per-tenant isolation still holds: switching between two tenants gives independent caches per type.
6. Footer hint shows the first ~5 prefixes followed by `…`; full list discoverable by typing.
7. tsc strict exits `0`.
8. No new permissions in manifest.
9. Existing trigger cache survives the `DB_VERSION` 1→2 bump: open the dev tenant with a populated v1 cache, install the upgraded extension, confirm trigger cache is intact and new stores are created lazily.
10. Firefox parity: every type works under `web-ext run`.

---

## Out of scope (defer to phase 8 if ever)

- **Custom objects** — per-tenant schema; would need a meta-route that reads the tenant's `/api/v2/custom_objects` and dynamically registers prefixes. Big architectural change; revisit only on user demand.
- **Search across all caches simultaneously** — the "no mixing modes" rule from v3 still holds; a bare query stays bound to the static admin index.
- **Cache eviction / max-age** — currently caches live forever until explicit Rebuild. Phase 7 doesn't change that.
- **Per-type "include inactives" toggle** — same reason it was cut from phase 6: the cache shape is `{id, name}`, no `active` flag.
