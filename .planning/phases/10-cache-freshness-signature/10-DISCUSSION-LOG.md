# Phase 10: Cache freshness signature - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-05-22
**Phase:** 10-cache-freshness-signature
**Areas discussed:** Signature algorithm, Probe strategy, Stale signal UI, Schema migration

---

## Signature algorithm — payload

| Option | Description | Selected |
|--------|-------------|----------|
| id + name | Catches DIFF-01 (rename) + DIFF-02 (equal-count churn). Minimal. | ✓ |
| id + name + active | Also re-flags state toggles. Pro: catches state churn. Con: rebuild thrash for any toggle even when filter would hide it; participating routes only. | |
| id + name + updated_at | Picks up other Zendesk-side edits. Con: not all list endpoints expose updated_at; over-detects (cache only stores id+name). | |

**User's choice:** id + name
**Notes:** Active is handled by Phase 9's filter at render time; including it in the signature would force a rebuild on every state flip without giving the user anything they didn't already get from the existing fresh cache.

## Signature algorithm — hash function

| Option | Description | Selected |
|--------|-------------|----------|
| FNV-1a 32-bit | ~10 lines of JS, no deps, fast on ~1000 records, hex string ≈ 8 chars. Collision risk negligible. | ✓ |
| djb2 32-bit | Even shorter, slightly more collisions but still safe at this scale. | |
| SubtleCrypto SHA-1 | Native crypto API, no custom code; async-only, longer string, overkill for non-security hash. | |

**User's choice:** FNV-1a 32-bit
**Notes:** None.

---

## Probe strategy — when does the staleness probe run?

| Option | Description | Selected |
|--------|-------------|----------|
| On first prefix-search per route per spotlight session | Spotlight shows cached results immediately; background probe re-fetches and compares. Cost: 1 full re-fetch per prefix per session. | |
| On spotlight open, for all cached routes | All 12 routes probed in parallel on Alt+K. Heavy. | |
| TTL-only (no probe, builtAt age threshold) | No network probe. Stale signal = `builtAt > N days`. Cheap, zero cost. Doesn't actually detect renames/churn. | ✓ |

**User's choice:** TTL-only
**Notes:** "no probe. user has to always manually refetch cache. we only show UI indicator when TTL is >3 days." This is a project-philosophy decision — every automatic network call is rejected. DIFF-01/02 success criteria are met at the rebuild verdict (signature compare correctly identifies the rename/churn), not via a passive pre-rebuild rename detector. TTL is the pre-rebuild prompt.

## Probe strategy — probe UX while running

| Option | Description | Selected |
|--------|-------------|----------|
| Silent background, no progress UI | Probe runs invisibly; only the badge flip is visible. | |
| Subtle progress indicator on prefix header row | Tiny spinner / "checking…" label. | |
| Reuse Phase 7 rebuild progress UI | Loud, defeats "instant results." | |

**User's choice:** N/A — no probe.

---

## Stale signal UI — where the >3-day badge surfaces

| Option | Description | Selected |
|--------|-------------|----------|
| On the prefix's build-action / build-status row only | Stale badge next to "Last built: 5d ago — stale" on existing Phase 7 row. No new UI surface. | ✓ |
| On every cached prefix row in the no-input view | Per-prefix stale dot on Alt+K empty-state. Loud overview. | |
| Both (row-level dot + rebuild-row label) | Most discoverable; more UI surface. | |

**User's choice:** Prefix's build-action row only
**Notes:** UI-SPEC phase will lock visual specifics (badge color, exact copy, position).

## Stale signal UI — TTL configurability

| Option | Description | Selected |
|--------|-------------|----------|
| No — hardcoded 3 days | Single constant in code. Simpler. | |
| Yes — `stale:N` control prefix | Mirrors `rpm:N` pattern. Per-tenant override stored on existing `zas-prefs:<host>` IDB. | ✓ |

**User's choice:** `stale:N` control prefix
**Notes:** Default still 3 days when unset. Power-user knob for tenants with different churn rates.

---

## Schema migration — adding signature to _meta

| Option | Description | Selected |
|--------|-------------|----------|
| Non-destructive — add field, treat missing signature as 'unknown' | Existing meta rows survive; signature populates on next rebuild. No store clears. | |
| Destructive — clear all 12 stores + _meta on v3→v4 | Forces every tenant to rebuild on first post-upgrade spotlight open via existing zas-row--action prompt. | ✓ |

**User's choice:** Destructive v3→v4
**Notes:** Mirrors Phase 9 D-05's purge pattern but extended to ALL of RECORD_STORES (not just the 8 participating). Cost: v1.1 users just rebuilt participating stores in Phase 9 and will rebuild them again on v3→v4. Mitigated by Phase 8's tier-aware pacing.

## Schema migration — runBuild rewrite

| Option | Description | Selected |
|--------|-------------|----------|
| Replace count probe entirely with full-refetch + signature compare | Drop probeCount skip; always fetchAllPages; compute live sig; skip writeCache iff sig matches (touchBuiltAt only). | ✓ |
| Keep count probe as fast-skip when counts equal AND sig matches | Two-stage. Strictly worse than always-refetching. | |
| Two-tier: count probe skip when counts differ; sig compare on full refetch otherwise | Confusing inversion. | |

**User's choice:** Replace count probe entirely
**Notes:** probeCount function retained only for the knownTotal progress denominator. The count-blindness bug is fixed at its source — there is no path through runBuild that decides "skip" based on count alone any more.

---

## Claude's Discretion

- `signature.js` as a new module vs. extending `cache-db.js` directly.
- `stale-pref.js` as a copy of `tier-pref.js` shape vs. a generalized helper both prefs share.
- TTL-comparison call-site in the spotlight render path.
- Whether `Alt+R` keyboard shortcut on the build-action row is added now or deferred.
- Exact stale-annotation copy ("stale" / "may be stale" / "rebuild recommended") — UI-SPEC locks this.
- JSDoc wording — project voice.

## Deferred Ideas

- Pre-rebuild rename detector (first-page peek, on-open probe). Revisit as v1.1.x patch if 3-day TTL leaves users with stale data unnoticed for too long.
- Cache-health overview on Alt+K empty-state (per-prefix stale-dot list).
- Per-route TTL.
- Auto-rebuild after TTL expiry (conflicts with hard constraint).
- Post-rebuild diff display ("3 renames, 1 added, 1 removed").
- `Alt+R` keymap on build-action row — listed under Discretion; planner's call.
