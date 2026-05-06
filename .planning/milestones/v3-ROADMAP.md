# Roadmap — v3 Object Search

**Milestone:** v3 — Object Search
**Granularity:** Coarse
**Phases:** 3
**Started:** 2026-05-05

## Overview

Extend the spotlight from a static admin-page index into a prefix-driven cache search across the user's Zendesk configuration objects (triggers, automations, macros, fields, etc.). Caches are opt-in per object type, per tenant, built on user click, persisted in IndexedDB, rate-limited to 30% of the tenant's API budget.

| # | Phase | Goal | Success Criteria |
|---|---|---|---|
| 5 | Foundation | IndexedDB cache layer (per tenant, per object type) + rate-limit budget tracker. Dead-code-only — no UI surface. | 8 — see `.planning/phase-5/PLAN.md` |
| 6 | Triggers MVP | End-to-end: `trigger:` prefix, in-spotlight build button with live progress, deep-link navigation, "include inactives" toggle, "last built" indicator. | 10 — see `.planning/phase-6/PLAN.md` |
| 7 | Expand object types | Reuse phase 5/6 infra to add automations, macros, ticket/user/org fields, SLA, schedules, brands, webhooks, apps. Each new type = new prefix + URL template + IDB store. | TBD when phase 6 lands |

## Phase Details

### Phase 5: Object Search Foundation

**Goal:** Stand up `src/data/cache-db.js` (IndexedDB wrapper, per-tenant DB) and `src/data/rate-limit.js` (probe-and-throttle) without touching the spotlight UI. Smoke-tested via SW console.

**Out of scope:** any user-facing UI; any non-trigger object stores in the IDB upgrade path.

### Phase 6: Triggers Object Search (MVP)

**Goal:** First object type wired end-to-end. Validates the cache-build UX, prefix parser, SW↔iframe message protocol, deep-link template, staleness indicator, and "include inactives" toggle. ~150 LOC delta.

**Key UX rule:** prefix-or-static, never mixed. `trigger:foo` searches only the trigger cache. Bare input searches only the static admin index.

### Phase 7: Expand Object Types

**Goal:** Add the remaining object types that ship with every Zendesk Admin Center. Each is a row in `src/data/object-routes.js` plus an IDB store registration — the cache build, rate limiter, prefix parser, and UI all stay unchanged. Plan written after Phase 6 lands and we know what teaches us to revise.

---

## Architectural decisions (v3)

- **Storage:** IndexedDB, opened from the SW; one DB per tenant (`zas-cache:<hostname>`); one object store per object type. Lazy upgrade — stores added as phases ship.
- **Auth:** session cookies (`credentials: "include"`). No API tokens, no setup. Only works while the user is logged into the Zendesk tenant.
- **Rate limit:** probe `/api/v2/users/me.json` once per build session, read `X-Rate-Limit` header, cap our usage at 30% of total. After every response, throttle if `X-Rate-Limit-Remaining / X-Rate-Limit < 0.7`. On 429, honor `Retry-After` once; second 429 propagates.
- **Cache scope:** per tenant (IDs are tenant-scoped, can't share). Switching `<tenant>.zendesk.com` URLs gives independent caches.
- **No mixing modes:** prefix → object cache only. No prefix → static admin index only. The static `index.json` stays bundled, not in IDB.
- **CLAUDE.md still says "single purpose":** the project remains a single-purpose tool from the user's POV. Cache-build is one button, no settings page. The "no black magic" principle holds: every action the extension takes is initiated by an explicit user click.
