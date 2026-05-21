# Phase 8: Safe rate-limit default — Context

**Gathered:** 2026-05-21
**Status:** Ready for planning

<domain>
## Phase Boundary

Replace the wrong `DEFAULT_TOTAL_RPM = 700` (Enterprise ceiling) baseline in `extension/src/data/rate-limit.js` with a tier-aware pacing model. User declares their tenant's rpm tier via an in-spotlight prefix; the limiter paces accordingly. No per-tenant header probing, no settings page, no new browser permissions.

**In scope:** rpm tier model (constants + share table + per-tenant persistence), `rpm:` control prefix (set + show), JSDoc rewrite, 429 error-message hint.

**Out of scope:** dynamic header-driven adaptation (rejected — requires `webRequest` permission, triggers "browsing history" warning, re-prompts existing v1.0.0 users); auto-tuning / plan detection (locked out by REQUIREMENTS.md); settings UI (locked out by CLAUDE.md); changing the existing 429-retry behavior in `object-fetch.js`.

</domain>

<decisions>
## Implementation Decisions

### Tier model

- **D-01: Four supported tiers, raw rpm as canonical values.** `{200, 400, 700, 2500}`. 10 rpm tier explicitly *not* supported — treated as legacy / not realistic on live tenants. Setting anything outside this set must be rejected with a hint of valid values.
- **D-02: Share fraction per tier — polite-tenant curve.** Small bucket → take most of it (small plans rarely share the bucket with critical infra); big bucket → take little of it (Enterprise tenants likely run other integrations on the same allowance).

  | Tier (rpm) | Share | Effective rpm | Sleep ms/req |
  |---|---|---|---|
  | 200  | 80% | 160 | 375 |
  | 400  | 60% | 240 | 250 |
  | 700  | 40% | 280 | 215 |
  | 2500 | 30% | 750 | 80  |

  Sleep math = `ceil(60_000 / (tier * share))`.

- **D-03: Default = 200 rpm @ 80%** when no tier is stored for the current tenant. Silent default — no first-build prompt, no toast. Tier loaded lazily on first fetch.

### User affordance — `rpm:` control prefix

- **D-04: Spotlight prefix `rpm:` is the only picker.** No settings UI, no build-modal selector. Lives in-spotlight, reuses the existing prefix parsing path.
- **D-05: `rpm:N` sets the tier.** Accepts only `{200, 400, 700, 2500}`. Anything else → inline error row showing accepted values. On success, persists and echoes confirmation. Validation happens before persistence.
- **D-06: Bare `rpm:` (no value) renders a single non-navigable info row in the listbox** showing: current tier, effective rpm, sleep ms/req, and accepted values. Esc/Enter dismisses. Re-uses existing listbox machinery; no new UI surface.
- **D-07: `rpm:` is a CONTROL prefix, not an object-search prefix.** It does NOT live in `ROUTES` in `object-routes.js`. The classifier in `object-search.js` needs a separate fast-path for control prefixes that runs *before* the existing ROUTES lookup, so an `rpm:` typo doesn't fall through to "unknown prefix → static search". Planner: design this dispatch cleanly; the prefix-set is small for now (just `rpm:`) but the shape should accept future control prefixes without churn.
- **D-08: Tier persistence is per-tenant, hostname-keyed.** Storage location (chrome.storage.local vs a dedicated IndexedDB store vs a row in cache-db.js) is the planner's call — constraint is "survives tab/SW restart, scoped per-hostname, no cross-tenant leakage".

### 429 behavior

- **D-09: Existing single-retry-with-Retry-After path in `object-fetch.js:194` stays unchanged on the runtime side.** No auto-step-down, no auto-persist. Picked tier is treated as the user's authoritative declaration.
- **D-10: On the thrown-error path (second 429 in a row), the error message suggests the next-lower tier.** E.g., currently at 700 rpm → "Cache build hit rate limit. Try `rpm:400`." Plain string in the existing error; the spotlight already renders error rows.

### JSDoc / comment cleanup

- **D-11: Rewrite the file-level JSDoc in `rate-limit.js`.** Remove "Zendesk's smallest plan tier is ~700 rpm" (false). Remove the "we can't recover dynamically" overstatement (it's *deliberate*, not impossible — see `webRequest` workaround discussed and rejected). Document the new tier table, the polite-tenant rationale, and the `rpm:` user affordance.
- **D-12: Keep the existing opportunistic `X-Rate-Limit-Remaining` branch in `throttleBeforeNext`.** It's a no-op in current browsers (Zendesk doesn't expose the header) but harmless and documents intent. Update its JSDoc to match the new framing — no claim that it can't work, just that it currently doesn't fire.

### Claude's Discretion

- File layout: where the tier→share table lives (single module vs constants in rate-limit.js).
- Storage mechanism for the per-tenant tier (chrome.storage.local vs IndexedDB row).
- Validation/parsing helper extraction inside the prefix classifier.
- JSDoc wording — keep the project's voice and length budget.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Project locks
- `CLAUDE.md` — hard constraints (no settings UI, no new deps, no build step, stable selectors, public-repo PII rules).
- `.planning/PROJECT.md` — milestone context, key decisions table.
- `.planning/REQUIREMENTS.md` §RATE-01 / §RATE-02 + Out of Scope (no plan detection, no auto-tuning).
- `.planning/ROADMAP.md` Phase 8 row — goal + success criteria.

### Files this phase touches
- `extension/src/data/rate-limit.js` — primary edit target (constants, JSDoc, pacing math).
- `extension/src/data/object-fetch.js:184–210` — call site for `throttleBeforeNext`; existing 429 retry lives here. D-10 edits the error string.
- `extension/src/data/object-search.js` — prefix classifier. D-07 adds control-prefix dispatch *before* the existing ROUTES lookup.
- `extension/src/data/object-routes.js` — `rpm:` is NOT added here (control prefix, not object cache).
- `extension/src/ui/listbox.js` — render path for the bare-`rpm:` info row (D-06).
- `extension/src/ui/spotlight.js` — controller that owns the input → search → render loop.
- `extension/manifest.json` — verify no new permissions added; webRequest path explicitly rejected.

### External
- [Zendesk API rate limits](https://developer.zendesk.com/api-reference/introduction/rate-limits/) — source of truth for the 200/400/700/2500 tier ceilings. Linked from rate-limit.js JSDoc.
- GitHub Issue #12 — original bug report; the JSDoc rewrite resolves the misclaim called out there.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- **`throttleBeforeNext(previousHeaders)` signature** stays. Internals change (tier-driven sleep instead of constant); call site in `object-fetch.js:184` doesn't move.
- **Existing 429 retry** in `object-fetch.js:194–202` handles the outlier case. D-09 explicitly preserves it; we only edit the error string for the second-429 case (D-10).
- **Prefix classifier regex** in `object-search.js` (`^([a-z][a-z_]*):(.*)$`) already matches `rpm:`. New control-prefix dispatch slots in between match-detection and the `ROUTES` lookup.
- **Listbox non-navigable row** — `listbox.js` already renders the empty-state and "Build cache" rows. The bare-`rpm:` info row is a third instance of the same pattern.
- **Per-tenant scoping convention** — `cache-db.js` keys IndexedDB by hostname (`zas-cache:<hostname>`). The tier-persistence layer should follow the same convention regardless of which storage backend the planner picks.

### Established Patterns
- **`// @ts-check` + JSDoc on every file**; strict type narrowing. New constants and functions follow this.
- **Single-purpose helpers, intent-revealing names.** Tier validation, share lookup, persistence read/write should be small named functions, not inlined.
- **File-level JSDoc preamble explaining role, invariants, and traps.** D-11 rewrites the existing preamble in this style; the rewritten version is part of the deliverable, not optional.

### Integration Points
- Tier read: every call to `throttleBeforeNext` needs the active tenant's tier. Cleanest path = read once at fetch-loop start, pass into the pacer (avoids per-call storage hit).
- Tier write: only from the `rpm:N` prefix handler. Single writer keeps the persistence layer simple.

</code_context>

<specifics>
## Specific Ideas

- The webRequest workaround was investigated and rejected with explicit reasoning. Capture this in the file JSDoc so a future contributor doesn't re-litigate it: "not impossible — deliberately not adopted; would add `webRequest` permission and trigger the 'browsing history' install warning. Revisit only if Zendesk widens `Access-Control-Expose-Headers`."
- 200@80% = 160 rpm = ~375ms/req. A trigger-cache build of ~500 records at 100/page = 5 requests × 375ms ≈ 1.9s — slightly slower than v1.0 but still well under "noticeable" for an explicit user-initiated build. Worth confirming during execution that real-world builds stay under a few seconds for typical accounts.
- Polite-tenant assumption is explicit and should be reflected in JSDoc: "small-bucket tenants are statistically unlikely to be sharing the bucket with critical production integrations; large-bucket tenants are."

</specifics>

<deferred>
## Deferred Ideas

- **Dynamic header-driven pacing via `chrome.webRequest.onHeadersReceived`.** Workaround exists (observational mode in MV3 Chromium + Firefox reads wire-level `X-Rate-Limit-*`). Rejected for v1.1 because adding `webRequest` to manifest triggers "Read your browsing history on listed sites" warning on install AND on update — would re-prompt existing v1.0.0 Chrome Web Store + Firefox AMO users. Could be a future phase if/when the tier-picker is found insufficient. Estimated ~80–120 LOC.
- **Auto-step-down on observed 429.** Considered (would persist a downgraded tier after a second 429 mid-build) and rejected for v1.1 in favor of the simpler error-message hint (D-10). Revisit if telemetry-free user reports show repeated 429s after the tier picker ships.
- **Plan-name aliases (`tier:enterprise` etc.).** Considered alongside `rpm:N`; rejected because Zendesk plan names drift and the alias map becomes a maintenance trap. Raw rpm numbers chosen as canonical.
- **First-build tier-picker modal.** Considered; rejected — silent default to 200 rpm is sufficient, and the bare-`rpm:` info row is the discovery path.

</deferred>

---

*Phase: 8-safe-rate-limit-default*
*Context gathered: 2026-05-21*
