---
phase: 10-cache-freshness-signature
plan: "01"
subsystem: data-layer
tags: [signature, cache, idb, schema-migration, fnv1a32]
dependency_graph:
  requires: []
  provides: [signature-primitive, db-v4-schema, writeCache-signature-param]
  affects: [extension/src/data/signature.js, extension/src/data/cache-db.js]
tech_stack:
  added: [FNV-1a 32-bit hash (pure JS, no deps)]
  patterns: [module-level pure helper, destructive IDB version upgrade, JSDoc strict typedef extension]
key_files:
  created:
    - extension/src/data/signature.js
  modified:
    - extension/src/data/cache-db.js
decisions:
  - "New module signature.js — avoids back-import cycle; cache-db.js imports signature.js but not vice versa"
  - "purgeAllStoresV4 supersedes purgeParticipatingStoresV3 — v4 purge covers all 12 stores; old v3 helper retained as dead code (harmless, matches plan spec)"
  - "writeCache now requires 4 args — call site in background.js will break tsc until Plan 03 wires the signature parameter"
metrics:
  duration_minutes: 5
  completed_date: "2026-05-22"
  tasks_completed: 2
  files_changed: 2
---

# Phase 10 Plan 01: Signature primitive and DB v4 schema upgrade — Summary

FNV-1a 32-bit hex hash module + IndexedDB schema bump to v4 with destructive purge of all 12 record stores.

## What Was Built

### Task 1 — `extension/src/data/signature.js` (new)

Pure module exporting two symbols:

- `SIGNATURE_ALGO = "fnv1a32"` — literal-typed string constant persisted on every meta row as a discriminator (D-14).
- `fnv1a32Hex(items)` — deterministic 8-char lowercase hex signature over `ReadonlyArray<{id, name}>`. Internal helpers `buildPayload` (sort-by-id, U+001F/U+001E delimiters) and `hashString` (FNV-1a 32-bit via `Math.imul`, `>>> 0`, `.padStart(8, "0")`). Caller order-independent. `active` excluded per D-01. Fixes DIFF-01 (renames flip hash) and DIFF-02 (equal-count id swap changes sorted payload).

### Task 2 — `extension/src/data/cache-db.js` (modified)

Five coordinated changes:

1. `import { SIGNATURE_ALGO } from "./signature.js"` added at top of file.
2. `DB_VERSION` bumped from `3` to `4`.
3. `CacheMeta` typedef extended with `signature: string` and `signatureAlgo: "fnv1a32"` properties.
4. `purgeAllStoresV4(db, tx)` helper added — iterates all 12 `RECORD_STORES`, clears each + deletes its `_meta` row on the version-change transaction (D-11).
5. `openCacheDb` upgradeneeded branch: calls `purgeAllStoresV4` when `oldVersion >= 1 && oldVersion < 4` (supersedes the v2→v3 branch).
6. `writeCache(db, type, items, signature)` extended to accept and persist `signature` + `signatureAlgo: SIGNATURE_ALGO` on the meta row.
7. `touchBuiltAt`: comment added confirming `signature`/`signatureAlgo` flow through the `...existing` spread unchanged.
8. Cold-cache fallback comments in `readCache` and `readMeta` explain that absent `signature` means `background.js#runBuild` must always run `writeCache` (not `touchBuiltAt`).

## Breaking Change — writeCache Call Site

`writeCache` now requires a 4th `signature: string` parameter. The existing call site in `extension/background.js#runBuild` (3-arg call) will fail `tsc --strict`. This is **expected and intentional** — Plan 03 adds the signature-compute + updated `runBuild` logic that wires this parameter. Wave 1 scoped verify commands cover only `signature.js` + `cache-db.js`; `background.js` is out of scope for this plan's type check.

## Deviations from Plan

None — plan executed exactly as written.

## Known Stubs

None. The new code is inert until Plan 03 calls `fnv1a32Hex` and passes the result into `writeCache`. No stub values flow to UI rendering.

## Threat Flags

None. This plan touches only the local IndexedDB data layer. No new network endpoints, no auth paths, no cross-origin surfaces.

## Self-Check: PASSED

- `extension/src/data/signature.js` exists and exports `fnv1a32Hex` and `SIGNATURE_ALGO`.
- `extension/src/data/cache-db.js` has `DB_VERSION = 4`, `CacheMeta` typedef includes `signature` + `signatureAlgo`, `purgeAllStoresV4` exists and iterates `RECORD_STORES`, `openCacheDb` calls `purgeAllStoresV4` for `oldVersion >= 1 && oldVersion < 4`, `writeCache` accepts 4th `signature` param and persists it.
- `tsc --strict` clean over both files together.
- Commits: Task 1 = `b37948f`, Task 2 = `392a55e`.
