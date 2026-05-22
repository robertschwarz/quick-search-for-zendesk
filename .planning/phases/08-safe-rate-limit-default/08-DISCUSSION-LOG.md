# Phase 8: Safe rate-limit default - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-05-21
**Phase:** 8-safe-rate-limit-default
**Areas discussed:** Premise check (webRequest workaround), rpm tier model, share curve, prefix syntax, `rpm:` display, 429 behavior

---

## Premise check — can we read X-Rate-Limit headers in an extension?

User pushed back on the framing of the initial gray-area menu and asked to investigate whether the current "fetch() can't read CORS-stripped headers" claim has a workaround in an MV3 extension.

Research subagent dispatched. Findings:

| Approach | Reads `X-Rate-Limit`? | Cost |
|---|---|---|
| `fetch().headers.get()` | No (CORS filtered) | none — current path |
| `chrome.webRequest.onHeadersReceived` (observational) | **Yes** — wire-level headers | `webRequest` perm → "browsing history" install/update warning |
| `webRequestBlocking` | Yes | enterprise-policy only on MV3 Chromium |
| `declarativeNetRequest` | No | dead end |
| Page-context fetch via content script | No | same CORS stack |

**Outcome:** Workaround exists and is technically clean (observational `webRequest` works in MV3 Chromium + Firefox today). The blocker is UX, not technical — adding the `webRequest` permission re-prompts existing v1.0.0 Chrome Web Store + AMO users with "Read your browsing history on listed sites". Captured in `<deferred>` for a possible future phase.

---

## rpm tier model

| Option | Description | Selected |
|--------|-------------|----------|
| 10 rpm raw lowest | Anchor to Zendesk-documented low-volume-endpoint floor | |
| Tiered model, user picks | 200 / 400 / 700 / 2500 rpm; user declares their tenant tier | ✓ |
| Single static safe baseline | One number, no picker | |

**User's choice:** Tiered model. 10 rpm dismissed as legacy / not realistic on live tenants.
**Notes:** Default = 200 rpm. Tiers are raw rpm numbers, not plan names.

---

## Share curve (polite-tenant logic)

User flagged that the natural model is inverted from what Claude first proposed: small bucket → take MOST of it (small plans rarely share with critical infra); big bucket → take LITTLE of it (Enterprise tenants likely run other integrations on the same bucket).

| Option | Curve (200/400/700/2500) | Selected |
|--------|---------------------------|----------|
| 90 / 70 / 50 / 30 | Literal "180 calls @ 200 tier" | |
| 80 / 60 / 40 / 30 | Slightly more conservative | ✓ |
| 80 / 55 / 40 / 30 | Smoother 400→700 decay | |

**User's choice:** 80 / 60 / 40 / 30.
**Notes:** Effective rpm: 160 / 240 / 280 / 750. Sleep ms/req: 375 / 250 / 215 / 80.

---

## Prefix syntax

| Option | Description | Selected |
|--------|-------------|----------|
| `rpm:N` (set) / `rpm:` (show) | Raw numbers as canonical | ✓ |
| `tier:team`/`growth`/`professional`/`enterprise` | Plan-name aliases | |
| `rpm:N` with name hint in confirmation echo | Hybrid | |

**User's choice:** `rpm:N` set, bare `rpm:` shows current + accepted values.
**Notes:** Plan-name aliases rejected because Zendesk plan names drift; raw rpm is the stable identifier.

---

## Bare `rpm:` display

| Option | Description | Selected |
|--------|-------------|----------|
| Single non-navigable info row in listbox | Reuses existing listbox pattern | ✓ |
| Inline empty-state hint under the input | More visible | |
| No display; bare `rpm:` is a no-op | Smaller surface | |

**User's choice:** Single non-navigable info row in the listbox.

---

## 429 behavior

| Option | Description | Selected |
|--------|-------------|----------|
| Unchanged — retry once, then throw | Treat picked tier as authoritative | |
| Retry once, then auto-step-down + persist | One-way auto-correction | |
| Retry once, then throw + suggest next-lower tier in error | Same runtime path, smarter error message | ✓ |

**User's choice:** Retry once, then throw with error-message hint suggesting next-lower tier (e.g., "Try `rpm:400`").
**Notes:** No auto-step-down. No auto-persist. User remains in control of the tier value.

---

## Claude's Discretion

- File layout and constant organization in `rate-limit.js`.
- Storage backend for per-tenant tier (chrome.storage.local vs IndexedDB row).
- JSDoc wording within the project's voice and length budget.
- Validation/parsing helper extraction inside the prefix classifier in `object-search.js`.

## Deferred Ideas

- Dynamic header-driven pacing via `chrome.webRequest.onHeadersReceived` (rejected for v1.1 due to install/update permission re-prompt cost).
- Auto-step-down tier on observed 429 (rejected in favor of error-message hint).
- Plan-name aliases (`tier:enterprise` etc.) — drift risk, rejected.
- First-build tier-picker modal — rejected in favor of silent default + bare `rpm:` discovery path.
