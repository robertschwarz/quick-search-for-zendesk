# Phase 10: Cache freshness signature — Context

**Gathered:** 2026-05-22
**Status:** Ready for planning

<domain>
## Phase Boundary

Replace the count-only cache-freshness check (issue #7) with a per-store **signature** stored on `_meta`, plus a TTL-based pre-rebuild stale signal in the spotlight. The signature is computed at build time and compared against a freshly-fetched live signature when the user clicks rebuild — fixing the count-blindness bug for renames (DIFF-01) and equal-count churn (DIFF-02). The pre-rebuild stale signal (DIFF-03) is a heuristic based on `builtAt` age, surfaced on the existing prefix build-action row.

**In scope:** `_meta` shape bump to `{type, builtAt, count, signature?, signatureAlgo?}`; signature compute helper (FNV-1a 32-bit hex over sorted-by-id `id+name` concat) shared by builder and any future comparator; DB v3→v4 destructive upgrade clearing all 12 record stores + `_meta`; `runBuild` rewrite — drop count-probe skip, always `fetchAllPages`, compute live signature, skip `writeCache` iff `liveSig === cachedSig` (touch `builtAt` only); TTL-based stale signal on the prefix build-action header row when `now - builtAt > stalePref` (default 3 days); `stale:N` control prefix mirroring `rpm:N` for per-tenant TTL override (reuses `zas-prefs:<hostname>` IDB from Phase 8's tier-pref).

**Out of scope:** Any kind of background or on-open network probe (explicitly rejected by the user — manual refetch is the only network call). Listening for Zendesk webhook/push events. Auto-rebuild after TTL expiry. Diff display ("N renames, M churned") — out of scope; the existing `skipped: true/false` event is sufficient signal post-rebuild. New visual surfaces beyond the existing build-action row. Persistence of the stale signal across spotlight closes (it's derived live from `builtAt` + `stalePref`).

</domain>

<decisions>
## Implementation Decisions

### Signature algorithm

- **D-01: Signature payload = sorted-by-id `id+name` concatenation.** Per record, emit `<id>\x1f<name>` (unit-separator U+001F joins fields; name strings can contain anything else). Sort the per-record strings by id ascending, concatenate with `\x1e` (record separator U+001E). This catches DIFF-01 (rename: any name change flips the signature) and DIFF-02 (equal-count churn: id set changes → different sorted concat). Skip `active` from payload — Phase 9's filter handles state changes at render time; including it would re-flag stores on a single toggle and add a rebuild burden without user benefit. Skip `updated_at` — cache only stores `{id, name(, active)}`, so non-name edits don't actually stale the cache.
- **D-02: Hash function = FNV-1a 32-bit, hex-encoded.** ~10 LOC of pure JS, no deps, fast on ~1000 records (the realistic upper bound), output is an 8-char lowercase hex string. Collision risk at this dataset size is negligible (false-negative staleness would require a 1-in-4-billion hash collision on the exact payload — and the cost of a false negative is "user sees one extra stale day" since they'll click rebuild eventually anyway). Reject SubtleCrypto SHA-1: async-only, longer string, overkill for non-security hash. Reject djb2: marginally smaller but FNV-1a is the standard choice and equally short.
- **D-03: Signature shape is uniform across all 12 stores.** The 4 non-participating stores (`groups`, `sla_policies`, `custom_roles`, `dynamic_content` per Phase 9 D-01) emit the same `id+name`-only payload as the 8 participating ones. No `active` field involvement at the signature layer. Keeps the helper a single function with one signature.

### Probe strategy + UX

- **D-04: No automatic network probe of any kind.** User explicitly rejected on-open and on-prefix-search probes. The only network call is the user-initiated rebuild (existing UX). Project's "no background daemons, no automatic refetch" hard constraint stays intact. Implication: DIFF-01 / DIFF-02 success criteria are met **at the rebuild verdict** (signature compare correctly distinguishes stale from fresh) rather than via a passive pre-rebuild rename detector. The pre-rebuild signal is the TTL heuristic in D-05.
- **D-05: Stale signal = `builtAt` age > tenant TTL (default 3 days).** Cheap, zero-network, deterministic. Surfaces as a "stale" annotation on the existing prefix build-action row (D-06). It is honestly a heuristic — a cache that has been stable for 4 days but never actually changed will still show "stale," and a cache 2 days old that was renamed yesterday will not. That's an accepted tradeoff: the badge is the prompt to click rebuild, and the signature compare at rebuild time delivers the verdict.

### Stale signal UI

- **D-06: Badge lives on the existing prefix build-action / build-status row.** When the user types `trigger:foo`, the header row already shown by Phase 7 (`zas-row--action` "Rebuild trigger cache — last built Nd ago") gains a stale annotation when `builtAt` age > tenant TTL. No new UI surface, no new row, no empty-state-only display. Visible before the user scrolls the result list per DIFF-03. UI-SPEC phase will lock visual specifics (badge color, exact copy, position relative to the existing "Last built" text).
- **D-07: No global / overview surface in this phase.** The decision was for the prefix-row-only treatment, not the Alt+K empty-state per-prefix dot list. If overview discoverability matters in practice, that's a follow-up phase — `Future: cache health overview`.

### TTL config (`stale:N` control prefix)

- **D-08: `stale:N` control prefix mirrors `rpm:N`.** Same `parseQuery` dispatch slot (`CONTROL_PREFIXES`), same per-tenant persistence via the existing `zas-prefs:<hostname>` IDB (the `tier-pref.js` storage backend is already generic — single `prefs` store, `{key, value}` rows). A new sibling module (e.g. `stale-pref.js`) wraps the read/write/validate path the same way `tier-pref.js` does for rpm. No `zas-prefs` schema bump needed.
- **D-09: `N` is integer days.** Validator accepts `1`..`30` (defensive ceiling — anything beyond a month would defeat the point of a stale signal). `stale:` bare invocation echoes the current value (info row), same pattern as bare `rpm:`. Default constant `DEFAULT_STALE_DAYS = 3`.
- **D-10: TTL is per-tenant, not per-route.** A tenant's data shape is consistent enough that one threshold across all 12 stores is sufficient. Per-route TTL would multiply the config surface for marginal benefit.

### Schema migration (v3 → v4)

- **D-11: DB_VERSION bump 3 → 4. Destructive upgrade clears all 12 record stores + their `_meta` rows.** Mirrors Phase 9 D-05's `purgeParticipatingStoresV3` pattern, but extended to ALL of `RECORD_STORES` (not just the 8 participating). The reason for destructive: signature lives on `_meta`, but the only way to populate it is to refetch records and compute it from them — there is no "compute signature from cached items" path because pre-v4 caches were written without the deterministic ordering invariant. Clearing forces a clean rebuild via the existing `zas-row--action` build prompt on first post-upgrade prefix-search. The cost is real: v1.1 users just rebuilt their participating stores in Phase 9 and will lose them again here. Accepted tradeoff per the user's explicit choice; mitigated by Phase 8's tier-aware pacing.
- **D-12: No new migration UI.** Same reasoning as Phase 9 D-06: the existing `zas-row--action` ("Build {label} cache") row already handles the cache-empty case. After the v3→v4 upgrade, `readMeta` returns `{builtAt: null, count: 0}` for every cleared store, and the row fires naturally on first prefix-search. No banner, no migration notice.

### `runBuild` rewrite

- **D-13: Drop the count-probe skip branch entirely.** The current `runBuild` (`extension/background.js:286-315`) probes `route.countUrl` when `cachedMeta.count > 0`; if `liveCount === cachedMeta.count`, it calls `touchBuiltAt` and emits `skipped: true`. This is exactly the bug in issue #7. New flow: always `fetchAllPages`, always compute the live signature from the fetched items, then decide between `touchBuiltAt`-only (when `liveSig === cachedMeta.signature`) and full `writeCache` (when they differ).
- **D-14: `writeCache` writes signature alongside the existing `{type, builtAt, count}` fields.** Extend the `CacheMeta` typedef to `{type, builtAt, count, signature, signatureAlgo}`. Both fields populated on every write going forward. The `signatureAlgo` discriminator (`"fnv1a32"`) future-proofs against algorithm changes without forcing another schema bump — a future comparator that sees a row with a different algo string treats it as "signature unknown" and triggers a clean rebuild.
- **D-15: Retain `probeCount` only for `knownTotal` progress UI.** The function in `object-fetch.js` is still useful for the progress denominator (the value passed to `onProgress` as `total`). Call it before `fetchAllPages` so progress can show "120 / 487" instead of bare "120". If `route.countUrl` is null or the probe fails, fall back to the current `null` denominator behavior — progress shows the raw count.
- **D-16: New skipped-with-signature event is still `skipped: true`.** Don't change the message contract emitted to the spotlight iframe. Both the `liveSig === cachedSig` branch (touch builtAt) and the new `writeCache` branch emit `zas-cache-done` with the same shape; only the `skipped` boolean differs. The iframe's existing handling (which reads `skipped` to update the "Last built" text + dismiss the rebuild row) stays intact.

### Claude's Discretion

- Whether `fnv1a32Hex(items)` lives in a new `extension/src/data/signature.js` module or extends `cache-db.js` directly. New module is the cleaner break IMO (single-purpose helper, easy to unit-test mentally), but either is acceptable.
- Whether `stale-pref.js` is a new sibling to `tier-pref.js` or a generalized helper that both prefs share. Practical answer: copy the `tier-pref.js` shape verbatim and parameterize the row key + validator. The parallel structure keeps reviewer load low.
- Where the TTL-comparison call site lives in the render path. Likely the same spotlight controller surface that already reads `meta` to render the build-action row. Planner's call.
- Whether a `kbd` hint (e.g. `Alt+R`) is added to the build-action row to make the stale-prompt actionable from the keyboard. The hint preview in the discussion showed `Alt+R` but no decision was locked. Planner's call — if it's a one-line keymap addition, do it; otherwise defer to a follow-up.
- Exact copy for the stale annotation ("stale", "may be stale", "rebuild recommended"). UI-SPEC phase locks this.
- JSDoc wording — keep the project's voice.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Phase contract
- `.planning/phases/10-cache-freshness-signature/10-CONTEXT.md` — this file. Decisions D-01..D-16.

### Project locks
- `CLAUDE.md` — hard constraints (no third-party libs, no build step, no settings UI, no third-party network calls, stable DOM selectors, public-repo PII rules, `@ts-check` + JSDoc strict on every file).
- `.planning/PROJECT.md` — milestone v1.1 goal, hard constraints, current architecture summary.
- `.planning/REQUIREMENTS.md` §DIFF-01..03 + Out of Scope ("No background cache refresh / daemon polling. Cache rebuilds remain user-initiated. DIFF-03 surfaces a *signal* to rebuild, not an automatic background fetch.").
- `.planning/ROADMAP.md` Phase 10 row — goal, dependencies on Phase 9, success criteria. Note: D-04 + D-05 reinterpret DIFF-01 / DIFF-02's "user re-opens spotlight sees stale-cache signal" as "user re-opens spotlight, the existing builtAt-age signal prompts a rebuild, and the rebuild verdict (signature compare) correctly identifies the rename/churn." The structural fix to count-blindness lands in the rebuild path; the pre-rebuild prompt is TTL-based.

### Prior phase context
- `.planning/phases/08-safe-rate-limit-default/08-CONTEXT.md` — D-03/D-04 control-prefix dispatch shape (the `stale:N` prefix follows this pattern). Tier-aware pacing in `rate-limit.js` paces the post-upgrade rebuild traffic.
- `.planning/phases/09-active-vs-inactive-records/09-CONTEXT.md` — D-05 destructive-upgrade pattern (`purgeParticipatingStoresV3`) that the v3→v4 upgrade extends; D-06 "no new migration UI" reasoning that D-12 reuses; participating-route list (informational — does not affect signature shape per D-03).

### Files this phase touches
- `extension/src/data/cache-db.js` — `DB_VERSION 3 → 4`; new helper to clear all 12 record stores + their `_meta` rows in the v3→v4 upgrade branch; extend `CacheMeta` typedef with `signature: string` + `signatureAlgo: "fnv1a32"`; `writeCache` writes both new fields.
- `extension/src/data/signature.js` (new, or merged into `cache-db.js` per Discretion) — `fnv1a32Hex(items: ObjectRecord[]): string` deterministic hash over sorted `id+name` concat. Exported for `background.js`.
- `extension/background.js` — `runBuild` rewrite per D-13/D-14/D-15/D-16: drop count-probe skip; always `fetchAllPages`; compute live signature; choose `touchBuiltAt` (when matches) vs `writeCache` (when differs).
- `extension/src/data/object-fetch.js` — no behavioral change; `probeCount` retained for `knownTotal` progress denominator only.
- `extension/src/data/object-search.js` — add `stale` entry to `CONTROL_PREFIXES` with validator (1..30 integer). Mirrors existing `rpm` entry shape.
- `extension/src/data/stale-pref.js` (new) — per-tenant TTL persistence on the existing `zas-prefs:<hostname>` IDB. `getStaleDays(host)` / `setStaleDays(host, n)` / `DEFAULT_STALE_DAYS = 3`. Shape mirrors `tier-pref.js`.
- `extension/src/data/tier-pref.js` — referenced for shape; not modified.
- `extension/src/ui/spotlight.js` — controller wiring for `stale:` control prefix handler (info row on bare `stale:`, set-and-confirm on `stale:N`). Pull TTL value into the build-action row render context.
- `extension/src/ui/listbox.js` — extend the existing `zas-row--action` (rebuild row) render to include the stale annotation when TTL crossed. Likely a parameter into `renderActionRow` (or whatever the current call shape is).
- `extension/spotlight.css` — stale-annotation styling (color token for the "stale" label/badge; consistent with the Phase 9 inactive badge tokens but visually distinct).
- `extension/manifest.json` — no change. `zas-prefs:<hostname>` IDB already exists from Phase 8.

### External
- [Zendesk API rate limits](https://developer.zendesk.com/api-reference/introduction/rate-limits/) — context for the rebuild cost discussion in D-11 (cleared stores = full re-fetch on first search post-upgrade; Phase 8 pacing applies).
- GitHub Issue #7 — original bug report (cache freshness check compares only record count; misses renames, swaps, equal-size churn).

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- **`tier-pref.js` storage shape** is the template for `stale-pref.js`. Single IDB store `prefs` keyed by `key`, rows `{key, value}`. Already supports an arbitrary number of keys without schema bumps — so `stale:` lands on the same DB without a `zas-prefs` version bump.
- **`CONTROL_PREFIXES` dispatch in `object-search.js`** (line 126-130) is one of those rare "two-line additive change" surfaces. Adding `stale` is one entry next to `rpm`.
- **`purgeParticipatingStoresV3` in `cache-db.js`** (line 232-238) is the destructive-upgrade template. The v3→v4 version is the same shape but iterates over `RECORD_STORES` (all 12) instead of `PARTICIPATING_STORES` (8).
- **`zas-row--action` rebuild row from Phase 7** already renders "Rebuild {label} cache — last built {time}" via `listbox.js`. Stale annotation is a parameter into that render, not a new row.
- **`runBuild`'s touch-only path (line 301-313 in `background.js`)** already exists for the count-match case. The new logic keeps the same skip-emit shape; only the signal that decides "skip vs write" changes.
- **Existing `_meta` read path (`readMeta`, `readCache`)** is forward-compatible — code that reads new fields off the meta row works fine on v3 rows missing them (returns `undefined`). The destructive upgrade just means no v3 rows survive into v4 anyway.

### Established Patterns
- **`// @ts-check` + JSDoc strict.** New `signature.js` module, `stale-pref.js` module, and `CacheMeta` typedef extension all carry `@param` / `@returns` with explicit types.
- **Per-tenant scoping via IDB database name.** Both `zas-cache:<host>` and `zas-prefs:<host>` follow this. No cross-tenant leakage at the row level.
- **Validate at the write boundary.** `stale-pref.setStaleDays` rejects invalid values before opening the DB; `getStaleDays` re-validates defensively on read and falls back to `DEFAULT_STALE_DAYS = 3`. Same shape as `tier-pref.js` (08-CONTEXT.md D-03).
- **Control prefix info-row on bare invocation.** Bare `rpm:` echoes the current tier as a non-navigable info row; bare `stale:` mirrors this.
- **Single-purpose helpers with intent-revealing names.** The hash helper is its own function (`fnv1a32Hex`); the v3→v4 purge is its own helper; TTL comparison is its own predicate. No inlined logic in render paths.
- **State lives in JS modules, not in the DOM** (carried from Phase 9 D-10). TTL comparison runs at render time from live `Date.now()` + cached `builtAt`; no dataset attributes.

### Integration Points
- **Schema → fetch:** `object-fetch.js` doesn't need to know about signatures. `runBuild` collects items from `fetchAllPages` and pipes them through `fnv1a32Hex` before deciding write-vs-touch.
- **Signature → meta:** signature flows into `writeCache` via a new optional parameter or via the `CacheMeta` shape (planner's call). `_meta` is the only persistence surface for it.
- **Control prefix → preference:** `parseQuery` returns `{kind: "control", prefix: "stale", value, valid}`; controller in `spotlight.js` dispatches to `stale-pref.setStaleDays` on set, `stale-pref.getStaleDays` on read.
- **Preference → render:** spotlight build-action render reads `staleDays = getStaleDays(host)` once per render pass; compares to `(now - builtAt) / DAY_MS`; passes a boolean into `renderActionRow` (or analogue).
- **Rebuild verdict → user:** existing `zas-cache-done` event with `skipped: true | false` is sufficient. The post-rebuild builtAt update naturally clears the stale annotation on the next render.

</code_context>

<specifics>
## Specific Ideas

- **The user's framing of DIFF-01/02 is "fix the structural bug in the freshness check; the visible pre-rebuild signal is a TTL heuristic, not a literal rename detector."** This is the load-bearing reframe. The phase still solves issue #7 — the count probe was structurally wrong, and signature compare replaces it correctly in the rebuild verdict. The roadmap success-criteria wording ("user re-opens spotlight and sees a stale-cache signal for that object type") is satisfied via the TTL prompt: open spotlight → see "stale" → click rebuild → signature compare correctly identifies the change.
- **No-probe is a project-philosophy decision, not a technical one.** A first-page peek or on-open background probe is technically feasible and would catch more renames; the user explicitly rejected both because every automatic network call adds traffic, latency, and a tracking-surface concern. Consistent with the project's "no analytics, no telemetry, no background daemons" hard constraint.
- **Destructive v3→v4 on a v1.1 codebase is loud — every existing user's cache gets wiped on first spotlight open post-upgrade.** v1.1 users already paid this cost in Phase 9 for the 8 participating stores; v3→v4 pays it again for all 12. The user accepted this knowingly. Mitigation is Phase 8's tier-aware pacing: a typical 500-record store at default `200 rpm × 80%` rebuilds in ~3s; the build-all utility (Phase 7) doesn't loop them automatically, so the cost is paid lazily on each prefix's first use post-upgrade.
- **`stale:N` per-tenant config is the user's preference for power-user discoverability.** Mirroring `rpm:N`'s shape makes the spotlight feel internally consistent ("any per-tenant setting is a `prefix:value` away"). Adds ~one module + one CONTROL_PREFIXES entry + one parser-controller handler — small enough to land cleanly.
- **Skip `active` from the signature payload (D-01).** A user who toggles a trigger active↔inactive in Zendesk has not actually invalidated the cache for navigation purposes (Phase 9's filter handles the state-shape change at render time). Including `active` would force a rebuild on every state flip without giving the user anything they didn't already get from the existing fresh cache.

</specifics>

<deferred>
## Deferred Ideas

- **Pre-rebuild rename detector** (first-page peek, on-open probe, push subscription). Explicitly rejected by the user this phase — TTL is the pre-rebuild prompt. If real-world use shows the 3-day default + manual rebuild leaves users with stale data unnoticed for too long, revisit as a future v1.1.x patch with a narrower probe scope (e.g. peek only on the prefix the user is actively typing, with cancel-on-keystroke).
- **Cache health overview on Alt+K empty-state.** A per-prefix stale-dot list when the user opens the spotlight without typing was discussed but not taken. Worth a follow-up phase if discoverability becomes the limiting factor.
- **Per-route TTL.** Different object types churn at different rates (groups rarely; triggers often). Single per-tenant TTL is sufficient until proven otherwise.
- **Auto-rebuild after TTL expiry.** Conflicts with "no background daemon" project hard constraint.
- **Diff display post-rebuild** ("rebuilt — 3 renames, 1 added, 1 removed"). Out of scope — `skipped: true | false` is enough signal. Add later if users ask.
- **Signature-only freshness skip without re-fetch** (some way to ask Zendesk "what's your current signature for triggers"). No such endpoint exists; Zendesk doesn't expose a hash. Theoretical only — not a real option.
- **`Alt+R` keyboard shortcut to trigger rebuild from the highlighted build-action row.** Listed as Claude's Discretion above — if the keymap addition is a one-liner, the planner should include it; otherwise it's a follow-up.

</deferred>

---

*Phase: 10-cache-freshness-signature*
*Context gathered: 2026-05-22*
