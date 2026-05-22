---
phase: 10-cache-freshness-signature
plan: "03"
subsystem: background-orchestrator
tags: [signature, runBuild, cache, fnv1a32, issue-7-fix, diff-01, diff-02]
dependency_graph:
  requires: [10-01]
  provides: [runBuild-signature-decision, writeCache-4-arg-call-site, DIFF-01-fix, DIFF-02-fix]
  affects: [extension/background.js]
tech_stack:
  added: []
  patterns: [local-typedef-widening-for-back-compat, signature-compare-at-rebuild-time, probe-for-denominator-only]
key_files:
  created: []
  modified:
    - extension/background.js
decisions:
  - "RebuildCacheMeta local typedef cast — readMeta exports narrow {builtAt, count} for back-compat with cold-cache fallback; widen in-place with optional signature/signatureAlgo fields rather than touching cache-db.js readMeta return type"
  - "probeCount always attempted when route.countUrl !== null — no longer gated on cachedMeta.count > 0; cold builds now get the progress denominator too"
  - "No post-fetchAllPages abort check — fnv1a32Hex is synchronous CPU work over an already-fetched array; fetchAllPages already throws on cancel"
metrics:
  duration_minutes: 12
  completed_date: "2026-05-22"
  tasks_completed: 1
  files_changed: 1
---

# Phase 10 Plan 03: runBuild signature-based rebuild decision — Summary

Replaced the count-probe skip gate in `runBuild` with a signature comparison after `fetchAllPages`, fixing issue #7 structurally for DIFF-01 (renames) and DIFF-02 (equal-count churn).

## What Was Built

### Task 1 — `extension/background.js` (modified)

Four coordinated changes inside `extension/background.js`:

**1. Import added**

`import { fnv1a32Hex, SIGNATURE_ALGO } from "./src/data/signature.js"` added alongside existing imports.

**2. File-level JSDoc updated**

Steps b/c/d in the cache-orchestration description rewritten to document:
- Probe is now denominator-only (not a skip gate), citing issue #7 and 10-CONTEXT.md D-13
- Always-fetchAllPages step
- Signature-compare step with skip/write branching

**3. `runBuild` inline JSDoc updated**

Step 3 rewritten from "probe when cached count > 0 / skip on match" to "probe for progress denominator only (D-15)". New step 5 documents the signature compare with D-13/D-14/D-16 references.

**4. `runBuild` body rewritten**

- `cachedMeta` widened via local `RebuildCacheMeta` typedef (`{builtAt, count, signature?, signatureAlgo?}`) cast from `readMeta` return. Comment explains why: `readMeta` exports the narrow shape for cold-cache fallback back-compat; the full `CacheMeta` row does carry both fields when present.
- Count probe: `if (route.countUrl !== null)` — no longer gated on `cachedMeta.count > 0`. Result stored in `knownTotal` for `fetchAllPages`. Abort guard preserved after probe.
- `fetchAllPages` call unchanged in shape; comment added noting D-13 (no skip path).
- `const liveSig = fnv1a32Hex(items)` inserted after `fetchAllPages` returns.
- Signature compare: `if (cachedMeta.signature === liveSig && cachedMeta.signatureAlgo === SIGNATURE_ALGO)` → `touchBuiltAt` + `readMeta` + emit `{skipped: true}` + return.
- Mismatch fallthrough: `writeCache(db, route.type, items, liveSig)` (4-arg) + `readMeta` + emit `{skipped: false}`.
- Inline comments document the asymmetric algo check rationale and all three edge cases (cold cache, wrong algo, count=0).

**`zas-cache-done` event shape: unchanged.** Both branches emit `{type, tenantHost, routePrefix, builtAt, count, skipped}` — same shape as v1.0.

## Deviations from Plan

**[Rule 2 - Documentation] RebuildCacheMeta cast approach chosen over readMeta return-type widening**

The plan offered two options for handling the signature field narrowing: coordinate a `readMeta` return-type change in Plan 01, or add a SW-local typedef cast. Plan 01's SUMMARY notes it took the "readMeta stays narrow" path (back-compat for cold-cache fallback). This plan implements the local typedef cast exactly as described in plan action item 4a — no deviation from the specified approach.

No other deviations. Plan executed exactly as written.

## Known Stubs

None. `fnv1a32Hex` is wired end-to-end: `fetchAllPages` → `fnv1a32Hex` → compare → `touchBuiltAt` or `writeCache(…, liveSig)`. The signature field now flows from computation through to the `_meta` IDB row on every rebuild.

## Threat Flags

None. This plan modifies only the service-worker build orchestrator. No new network endpoints, no new auth paths, no cross-origin surfaces. The only network calls remain the existing `probeCount` (count endpoint GET) and `fetchAllPages` (paginated API GETs), both gated on explicit user action (clicking Rebuild).

## Self-Check: PASSED

- `extension/background.js` exists and contains `import { fnv1a32Hex, SIGNATURE_ALGO } from "./src/data/signature.js"` (line 11).
- `liveCount` variable absent from `background.js` — grep returns no matches.
- `fnv1a32Hex(items)` called at line 343 (after `fetchAllPages`).
- `writeCache(db, route.type, items, liveSig)` called at line 389 — 4 args.
- `touchBuiltAt` called in the signature-match branch with `skipped: true`.
- `tsc --strict` over all `extension/**/*.js` — passes clean (0 errors).
- Commit: `39ef942`.
