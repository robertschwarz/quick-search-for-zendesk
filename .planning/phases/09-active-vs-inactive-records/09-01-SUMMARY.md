---
phase: 09-active-vs-inactive-records
plan: 01
subsystem: data-layer
tags: [indexeddb, schema-upgrade, normalizer, active-state]
requires: []
provides:
  - ObjectRecord.active optional boolean
  - DB_VERSION = 3 schema
  - participating-store v2->v3 destructive upgrade
  - per-route normalizer opt-in for active
affects:
  - extension/src/data/cache-db.js
  - extension/src/data/object-routes.js
tech-stack:
  added: []
  patterns: [fail-closed normalization, destructive schema upgrade, per-route opt-in]
key-files:
  created: []
  modified:
    - extension/src/data/cache-db.js
    - extension/src/data/object-routes.js
decisions:
  - Honored D-03 fail-closed by treating any non-strict-boolean active as true.
  - Honored D-04 with optional active?: boolean on ObjectRecord so 8 participating and 4 non-participating shapes stay type-compatible.
  - Honored D-05 by deleting both the store rows and the _meta row for each participating store on v2->v3.
  - Honored D-06 by not adding any migration UI; the existing zas-row--action build prompt handles the rebuild.
  - Guarded the purge branch on oldVersion >= 1 so fresh installs (v0->v3) don't enter the destructive path.
metrics:
  duration: "~5 minutes"
  completed: 2026-05-22
  tasks: 2
  files_modified: 2
---

# Phase 09 Plan 01: Active-Aware Cache Foundation Summary

Bumps the per-tenant IndexedDB schema to v3, extends 8 participating route normalizers to emit `{id, name, active: boolean}` with fail-closed semantics, and destructively clears those stores on the v2->v3 upgrade so the existing build-action row triggers a clean rebuild.

## One-liner

DB v3 + per-route `active` normalization land as the data-layer foundation for Phase 9, with destructive v2->v3 upgrade and no new migration UI.

## What Shipped

### `extension/src/data/object-routes.js`

- `ObjectRecord` typedef extended: `@property {boolean} [active]` (optional).
- New module-local helper `pickActive(o)` — returns `true` for any non-strict-boolean (fail-closed per D-03).
- New normalizer `normalizeTitledActive(v)` — mirrors `normalizeTitled` and appends `active: pickActive(o)`.
- New normalizer `normalizeNamedActive(v)` — mirrors `normalizeNamed` and appends `active: pickActive(o)`.
- Swapped 8 participating route entries to the new normalizers:
  - `normalizeTitledActive`: `trigger`, `automation`, `macro`, `view`, `ticket_field`, `user_field`, `organization_field`
  - `normalizeNamedActive`: `ticket_form`
- Left 4 non-participating route entries untouched: `group`, `sla_policy`, `custom_role`, `dynamic_content` (still `normalizeNamed` or `normalizeTitled`).
- File-level JSDoc and the `ObjectRoute.normalize` typedef both updated to document the per-route opt-in.

### `extension/src/data/cache-db.js`

- `DB_VERSION` bumped from `2` to `3`.
- New constant `PARTICIPATING_STORES` (frozen): `["triggers", "automations", "macros", "views", "ticket_forms", "ticket_fields", "user_fields", "organization_fields"]`.
- New helper `purgeParticipatingStoresV3(db, tx)`:
  - For each participating store present in `db.objectStoreNames`, calls `tx.objectStore(name).clear()` and `tx.objectStore(META_STORE).delete(name)`.
  - Runs inside the version-change transaction supplied by IDB.
- `openCacheDb` `onupgradeneeded` listener now reads `event.oldVersion`, calls `installSchema(request.result)` as before, then conditionally invokes `purgeParticipatingStoresV3` when `oldVersion >= 1 && oldVersion < 3 && request.transaction !== null`.
- `ObjectRecord` typedef extended with `active?: boolean` to stay in lockstep with `object-routes.js`.
- File-level JSDoc reframed: upgrade strategy is "mostly lazy" with v2->v3 as the first destructive step (D-05 / D-06).
- Untouched: `RECORD_STORES` (still 12), `META_STORE`, `installSchema` create-if-missing logic, `readCache`, `readMeta`, `writeCache`, `touchBuiltAt`.

## Participating vs. Non-Participating

| Disposition | Stores |
|---|---|
| Participating (8, emit `active`) | `triggers`, `automations`, `macros`, `views`, `ticket_forms`, `ticket_fields`, `user_fields`, `organization_fields` |
| Non-participating (4, unchanged) | `groups`, `sla_policies`, `custom_roles`, `dynamic_content` |

## Behavior Verified (node sanity check)

- `ROUTES.trigger.normalize({id:1,title:"X",active:false})` -> `{id:1,name:"X",active:false}` ✓
- `ROUTES.trigger.normalize({id:1,title:"X"})` -> `{id:1,name:"X",active:true}` ✓ (fail-closed)
- `ROUTES.trigger.normalize({id:1,title:"X",active:"yes"})` -> `{id:1,name:"X",active:true}` ✓ (fail-closed for non-bool)
- `ROUTES.trigger.normalize({title:"X"})` -> `null` ✓ (shape mismatch unchanged)
- `ROUTES.group.normalize({id:1,name:"X",active:false})` -> `{id:1,name:"X"}` ✓ (no `active` key)
- `ROUTES.ticket_form.normalize({id:1,name:"X",active:false})` -> `{id:1,name:"X",active:false}` ✓

## Type Check

`npx -p typescript tsc --allowJs --checkJs --noEmit --strict` clean on:
- `extension/src/data/object-routes.js`
- `extension/src/data/cache-db.js`
- `extension/src/data/object-fetch.js`
- And the broader file set (`background.js`, `content.js`, all `extension/src/data/*.js`, all `extension/src/ui/*.js`).

## Decisions Made

- D-03 honored: `pickActive` returns `true` for any non-strict-boolean.
- D-04 honored: `active?:` on `ObjectRecord` in both modules; non-participating normalizers stay shape-compatible.
- D-05 honored: purge clears stores AND deletes their `_meta` rows; only the 8 participating stores are touched.
- D-06 honored: no new migration UI; relies on the existing `zas-row--action` build prompt after `readMeta` returns `{builtAt: null, count: 0}` for purged stores.
- Defensive guard: purge runs only for `oldVersion >= 1 && oldVersion < 3`, so fresh installs (`oldVersion === 0`) skip the destructive path entirely.

## Deviations from Plan

None. Plan executed exactly as written; all D-01..D-07 decisions honored.

## Commits

| Task | Description | Commit |
|---|---|---|
| 1 | Extend ObjectRecord typedef + participating-route normalizers | `ad091f4` |
| 2 | Bump DB_VERSION 2->3 with destructive upgrade for participating stores | `65d9984` |

## Self-Check: PASSED

- FOUND: `extension/src/data/object-routes.js` (modified)
- FOUND: `extension/src/data/cache-db.js` (modified)
- FOUND: commit `ad091f4` (Task 1)
- FOUND: commit `65d9984` (Task 2)
- FOUND: `const DB_VERSION = 3` in cache-db.js
- FOUND: `PARTICIPATING_STORES` in cache-db.js
- FOUND: `purgeParticipatingStoresV3` in cache-db.js
- FOUND: `pickActive`, `normalizeTitledActive`, `normalizeNamedActive` in object-routes.js
- tsc strict: PASS
