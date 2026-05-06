---
slug: post-review-backlog
status: captured
created: 2026-05-06
---

# Post-review backlog — three deferred ideas

Captured during v1 store-review window. **No code changes.** Each item is filed
as a GitHub issue. Implementation deferred until Chrome Web Store and Firefox
AMO finish reviewing v1, so we don't churn the under-review build.

## Why deferred

The same artifact (extension/) is the one Chrome + Firefox are reviewing right
now. Touching cache logic, schema, or manifest mid-review either invalidates the
review or forces a resubmit. We capture intent here and resume after approval.

## Items

### 1. Cache diff strategy is count-only — misses renames/swaps

- **Issue:** [#7](https://github.com/robertschwarz/zendesk-admin-shortcuts/issues/7)
- **Symptom:** rename, or delete-then-create, leaves cache stale because
  `length(local) === length(remote)`.
- **Direction:** identity/signature-aware diff (hash over `(id, name, updated_at)`),
  or watermark + id-set parity, or TTL-based forced rebuild. Decision open.
- **Touches:** `extension/src/data/cache-db.js`, the cache build orchestration in
  `extension/background.js`, and whatever computes the "is fresh?" check today.

### 2. Search mixes active + inactive records, no signal which is which

- **Issue:** [#8](https://github.com/robertschwarz/zendesk-admin-shortcuts/issues/8)
- **Symptom:** results list active and inactive triggers/macros/views together
  with no badge or grouping. Most users want active.
- **Direction:** default search to active-only; opt-in include-inactive (UI
  affordance TBD). Cache rows gain a boolean `active` column. UI design pass
  comes later.
- **Touches:** cache schema (`cache-db.js`), object fetcher (`object-fetch.js`)
  to capture state, search filter (`object-search.js` / `filter.js`), UI
  controller (`spotlight.js`).

### 3. Single manifest for both browsers triggers dev-mode warnings

- **Issue:** [#9](https://github.com/robertschwarz/zendesk-admin-shortcuts/issues/9)
- **Symptom:** Chrome warns service worker is the MV3 form (we ship the Firefox
  shape too); Firefox warns about Chrome-only API surfaces. Functional, noisy.
- **Direction:** unclear. Options are (a) split manifest at package time via a
  zip script — no runtime bundler — or (b) try a union manifest with
  `browser_specific_settings`. Owner-led investigation when work resumes.
- **Constraint:** project bans bundlers/transpilers. Any fix is packaging-time,
  not runtime build.
- **Touches:** `extension/manifest.json`, possibly a new packaging script in the
  CI release flow.

## Out of scope here

- No code changes. No manifest edits. No cache schema migration.
- No design lock-in for any of the three.
- No prioritization across the three — all three are post-review backlog.

## Resume cue

When v1 is approved by both stores: revisit issues #7, #8, #9 in priority order
and route each through `/gsd-discuss-phase` or `/gsd-quick` depending on size.
