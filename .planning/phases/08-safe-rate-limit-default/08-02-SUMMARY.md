---
phase: 08-safe-rate-limit-default
plan: 02
subsystem: data/search
tags: [parser, prefix-dispatch, spotlight, control-prefix]
requires:
  - extension/src/data/object-routes.js (ROUTES registry — disjoint from CONTROL_PREFIXES)
provides:
  - parseQuery returns 3-arm discriminated union (static | object | control)
  - CONTROL_PREFIXES module-local frozen registry, validator contract {validate: (rawValue) => boolean}
  - rpm: registered as the only control prefix; validates against {200, 400, 700, 2500}
affects:
  - extension/src/ui/spotlight.js (future plan: render control results)
  - extension/src/ui/listbox.js (future plan: render bare-rpm: info row)
tech-stack:
  added: []
  patterns:
    - "Discriminated union with kind: literal; dispatch ordering as correctness invariant"
    - "Frozen registry + validator contract for extensible per-prefix policy"
key-files:
  created: []
  modified:
    - extension/src/data/object-search.js
decisions:
  - "rpm validator uses literal string-set membership, not Number() coercion — avoids Number('') === 0 and Number('700abc') === NaN traps; also keeps this module dependency-free from tier-pref.js"
  - "Empty-value handling lives in parseQuery, not in the validator — validator contract simplifies to 'non-empty trimmed string → boolean'"
  - "CONTROL_PREFIXES registry is module-local (not exported); UI consumes parseQuery result, not the registry — keeps the API surface narrow"
metrics:
  duration: ~12m
  completed: 2026-05-21
---

# Phase 08 Plan 02: Control-Prefix Dispatch in object-search.js Summary

**One-liner:** Added a third `control` arm to `parseQuery`'s discriminated union and a frozen `CONTROL_PREFIXES` registry, so `rpm:` is classified BEFORE the ROUTES lookup and never falls through to object search — pure parser change, no UI wiring.

## What Shipped

- `extension/src/data/object-search.js` — 98 insertions, 9 deletions:
  - File-level JSDoc rewritten to document the three-arm grammar (static / object / control) and the control-prefix fast-path; explicit note that control dispatch runs before ROUTES lookup.
  - New `ControlSearch` typedef `{ kind: "control", prefix: string, value: string, valid: boolean }`.
  - `ParsedQuery` union extended to `StaticSearch | ObjectSearch | ControlSearch`.
  - New `ControlPrefixEntry` typedef documenting the `{ validate: (rawValue) => boolean }` contract.
  - New module-local `RPM_VALID_VALUES` `["200", "400", "700", "2500"]` and frozen `CONTROL_PREFIXES` registry with `rpm` as the only entry.
  - `parseQuery` rewritten with explicit 4-step dispatch order: no-match → static; control prefix → control (validator-gated); routes prefix → object; else → static. Trimming pulled to a single `const trimmed` to feed both branches.

## Behavior Verification

All 12 smoke-test invariants pass (Node ESM smoke):

| Input            | Result                                                        |
| ---------------- | ------------------------------------------------------------- |
| `rpm:`           | `{ kind: "control", prefix: "rpm", value: "",    valid: true  }` |
| `rpm:200`        | `{ kind: "control", prefix: "rpm", value: "200", valid: true  }` |
| `rpm:700`        | `{ kind: "control", prefix: "rpm", value: "700", valid: true  }` |
| `rpm:2500`       | `{ kind: "control", prefix: "rpm", value: "2500", valid: true }` |
| `rpm:  400  `    | `{ kind: "control", prefix: "rpm", value: "400", valid: true  }` |
| `rpm:42`         | `{ kind: "control", prefix: "rpm", value: "42",  valid: false }` |
| `rpm:abc`        | `{ kind: "control", prefix: "rpm", value: "abc", valid: false }` |
| `trigger:foo`    | `{ kind: "object",  prefix: "trigger", query: "foo" }`           |
| `trigger: `      | `{ kind: "object",  prefix: "trigger", query: "" }`              |
| `hello`          | `{ kind: "static",  query: "hello" }`                            |
| `Trigger:foo`    | `{ kind: "static",  query: "Trigger:foo" }`                      |
| `xyz:foo`        | `{ kind: "static",  query: "xyz:foo" }`                          |

`tsc --allowJs --checkJs --noEmit --strict` reports zero diagnostics on both modified files (`object-search.js` and `object-routes.js`).

D-07 compliance — `grep -v '^[[:space:]]*\*' extension/src/data/object-routes.js | grep -c '"rpm"\|^[[:space:]]*rpm:'` returns `0`. `rpm:` is NOT in `ROUTES`.

## Deviations from Plan

**1. Acceptance-criterion grep on `ControlSearch` returned 0, not ≥2**

- **Found during:** Post-implementation grep verification
- **Issue:** The plan's acceptance criterion `grep -v '^[[:space:]]*\*' ... | grep -c 'ControlSearch'` filters out all JSDoc comment lines. In vanilla JS (no TS source), typedef declarations and union arms can ONLY live inside JSDoc blocks, so the filtered grep returns 0 by construction.
- **Resolution:** Functionally satisfied — `grep -c 'ControlSearch' extension/src/data/object-search.js` returns 2 (typedef declaration on line 65 + union arm on line 66). The pre-existing `StaticSearch`/`ObjectSearch` typedefs follow the same pattern in the same file. Confirmed via `tsc --strict` that the typedef and union are recognized.
- **Tracked as:** Plan-text miscalibration only; no code change needed.

Otherwise: plan executed exactly as written.

## Threat Flags

None — this is a pure-parser change with no new network surface, no auth path, no file access, and no schema change.

## Known Stubs

None. The control discriminant is fully wired in the parser; UI consumption is intentionally out of scope per the plan's "no UI wiring in this plan" statement. Future plans in Phase 8 will read `kind === "control"` to render the rpm-tier set/info-row.

## Self-Check: PASSED

- `extension/src/data/object-search.js` — FOUND
- Commit `9db671d` — FOUND in git log
- `tsc --strict` — zero diagnostics
- Node smoke (12/12 invariants) — PASS
- `rpm:` not in ROUTES — confirmed
