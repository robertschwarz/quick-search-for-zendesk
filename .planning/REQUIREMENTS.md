# Requirements — v1.1 Cache & search fixes

**Milestone:** v1.1
**Source:** GitHub issues #7, #8, #12 against the v1.0.0 public release.
**Out of scope:** #9 (single manifest for Chrome + Firefox).

## v1.1 Requirements

### Rate Limiting (RATE) — resolves #12

- [x] **RATE-01** — Cache build on a Suite Team / lowest-tier tenant completes without tripping 429 rate-limit errors.
- [x] **RATE-02** — Rate limiter's default pacing is documented against an accurate Zendesk plan baseline (not the Enterprise 700 rpm assumption).

### Active vs. Inactive (STATE) — resolves #8

- [ ] **STATE-01** — When a user searches a cached object type (e.g. `trigger:foo`), only **active** records appear by default.
- [ ] **STATE-02** — A user can opt into including inactive records in their current search without leaving the spotlight or visiting an options page.
- [ ] **STATE-03** — When inactive records are shown, the user can visually tell which results are inactive vs. active at a glance.
- [ ] **STATE-04** — The cache stores each record's active state, so the active/inactive filter runs locally without an extra API call.

### Cache Freshness (DIFF) — resolves #7

- [x] **DIFF-01** — Cache freshness check correctly detects a renamed record (id stable, name changed) and signals a rebuild.
- [x] **DIFF-02** — Cache freshness check correctly detects equal-count churn (e.g. one record deleted and one created between checks) and signals a rebuild.
- [x] **DIFF-03** — A user has a visible signal in the spotlight when their cache is stale, prompting a rebuild.

## Future Requirements

- Single manifest for Chrome + Firefox (#9). Deferred — non-trivial dev-mode warning interactions on both stores; revisit after v1.1 ships.

## Out of Scope

- **Settings UI / options page.** Project hard constraint (CLAUDE.md). The active-vs-inactive toggle (STATE-02) must work via modifier, prefix, or in-spotlight affordance — not a configuration screen.
- **Per-tenant plan detection or auto-tuning of the rate limiter.** Browser CORS strips `X-Rate-Limit-*` from fetch responses, so dynamic detection isn't reliable. RATE-01 must be solved by a safe static default.
- **Background cache refresh / daemon polling.** Cache rebuilds remain user-initiated (explicit click). DIFF-03 surfaces a *signal* to rebuild, not an automatic background fetch.
- **Adding new object types.** v1.1 is correctness-only on the existing 12 types.

## Traceability

| Requirement | Phase | Status |
|---|---|---|
| RATE-01 | Phase 8 — Safe rate-limit default | Complete |
| RATE-02 | Phase 8 — Safe rate-limit default | Complete |
| STATE-01 | Phase 9 — Active vs. inactive records | Pending |
| STATE-02 | Phase 9 — Active vs. inactive records | Pending |
| STATE-03 | Phase 9 — Active vs. inactive records | Pending |
| STATE-04 | Phase 9 — Active vs. inactive records | Pending |
| DIFF-01 | Phase 10 — Cache freshness signature | Complete |
| DIFF-02 | Phase 10 — Cache freshness signature | Complete |
| DIFF-03 | Phase 10 — Cache freshness signature | Complete |

**Coverage:** 9 / 9 requirements mapped (RATE × 2 + STATE × 4 + DIFF × 3). No orphans.

---

*Created: 2026-05-21 — v1.1 cache & search fixes milestone*
*Traceability filled: 2026-05-21 — Phases 8–10*
