---
phase: 10-cache-freshness-signature
status: passed
created: 2026-05-22
completed: 2026-05-22
---

# Phase 10 — User Acceptance Test

Final verification gate for DIFF-01, DIFF-02, DIFF-03 (issue #7) and the `stale:N` control prefix.
Work through every checkbox. Mark `[x]` when it passes. Record failures in Notes at the bottom.

---

## Section 1 — Setup

Prerequisites before starting any checklist item:

- A live Zendesk tenant you have admin access to. Do NOT paste a real subdomain into this doc — use the placeholder `your-tenant.zendesk.com` in any notes.
- Extension loaded unpacked in Chrome/Edge/Brave: Settings → Extensions → Developer mode → Load unpacked → point at `extension/`.
- Extension also loaded unpacked in Firefox: `about:debugging` → This Firefox → Load Temporary Add-on → select `extension/manifest.json`.
- DevTools open on the Zendesk page:
  - Chrome: Application tab → Storage → IndexedDB → `zas-cache:<host>` and `zas-prefs:<host>`.
  - Firefox: Storage Inspector → IndexedDB.
- A **v3 cache state** (pre-Phase-10 install) available for the schema-upgrade rows. Options:
  - A Chrome profile that still has the v1.0 or pre-Phase-10 v1.1 extension with at least one built cache.
  - A DevTools IDB backup/restore (advanced).
  - If no v3 state is available, mark those rows `[skip — no v3 state]` and note why.

---

## Section 2 — Schema upgrade (DB v3 → v4)

Confirm the destructive upgrade clears all 12 record stores and resets `_meta` rows.

- [ ] **v3→v4 upgrade — existing cache.** Using a profile with a v3 cache (pre-Phase-10 install with at least one prefix built), load the updated extension. Open a Zendesk page. Press `Alt+K`. Type `trigger:`. Expected: `Build Trigger cache` action row (cache is cold post-upgrade). Confirm via DevTools IDB inspector that `zas-cache:<host>` is at **version 4** and every record store and every `_meta` row is empty (no leftover records from v3). No console errors. [Chrome + Firefox]

- [ ] **v3→v4 upgrade — fresh install.** Using a fresh Chrome/Firefox profile with no prior extension install. Load the extension. Open a Zendesk page. Press `Alt+K`. Type `trigger:`. Expected: `Build Trigger cache` action row. DB version is 4 on first open. No upgrade-related console errors. [Chrome + Firefox]

---

## Section 3 — Stale badge (Component 1: `.zas-row__badge--stale`)

Verify every state from the UI-SPEC State Coverage Checklist for the stale annotation on the existing `.zas-object-meta` row.

Build a populated trigger cache before starting this section (type `trigger:`, click `Build Trigger cache`, wait for completion). Use DevTools IDB inspector to hand-edit the `builtAt` field in the trigger `_meta` row to an old ISO timestamp (e.g. `2026-04-01T00:00:00.000Z`) to simulate a stale cache without waiting.

- [ ] **Not stale — no badge.** With a populated trigger cache where `builtAt` age ≤ the current stale TTL (default 3 days — either rebuild recently or set `builtAt` to yesterday). Type `trigger:`. Expected: meta row shows `Last built: Nd ago · Rebuild`. No `[Stale]` badge. [light + dark, Chrome + Firefox]

- [ ] **Stale — badge renders.** With `builtAt` hand-edited to >3 days ago. Type `trigger:`. Expected: meta row shows `Last built: Nd ago · [Stale] Rebuild` — an amber `Stale` badge sits between the `·` separator and the `Rebuild` action span. Badge has amber background in light theme (`rgba(217, 119, 6, 0.14)` background, `#92400e` text) and bright amber in dark theme (`rgba(251, 191, 36, 0.18)` background, `#fbbf24` text). [light + dark, Chrome + Firefox]

- [ ] **Stale + keyboard focus on Rebuild span.** Same stale state as above. Tab into the `Rebuild` action span. Expected: `:focus-visible` underline applies to the Rebuild span. The `[Stale]` badge retains its amber treatment (badge is NOT a focus target and does NOT inherit the row active/selected background). [light + dark]

- [ ] **Cache being built — no badge.** Click `Rebuild` on the stale meta row to start a rebuild. While the progress UI is visible. Expected: build-progress UI renders; no `[Stale]` badge; staleness is irrelevant mid-build. [light + dark]

- [ ] **Cold cache — no badge.** Clear a prefix cache via DevTools IDB (delete all rows in the store and the `_meta` row). Type `trigger:`. Expected: `Build Trigger cache` action row (Phase 7 cold-cache branch). No `[Stale]` badge — cold ≠ stale. [light + dark]

- [ ] **Build error — no badge.** Simulate a build error (e.g. temporarily break network access to the Zendesk API, or observe a natural rate-limit retry row). Expected: retry action row renders; no `[Stale]` badge. [light + dark]

---

## Section 4 — `stale:` control prefix (Component 2)

Verify every state from the UI-SPEC State Coverage Checklist for the `stale:N` control prefix.

All rows below require the spotlight open (`Alt+K`). Use DevTools console to observe IDB writes if needed.

- [ ] **Bare `stale:` — current value is default (3).** Type `stale:` with no saved override (fresh install or after clearing `zas-prefs`). Expected: info row, title `stale: 3`, detail `default · 1..30 days`. [light + dark]

- [ ] **`stale:5` — save in flight.** Type `stale:5`. Expected: info row briefly shows title `stale: 5`, detail `saving…`. The IDB async write may complete fast enough that this state is visible only momentarily; an immediate transition to the ok row is acceptable — note the observation method used. [light + dark]

- [ ] **`stale:5` — save success.** After the async write completes. Expected: ok row, title `stale: 5 · saved`, detail empty. [light + dark]

- [ ] **Bare `stale:` — after `stale:5` save (current value = 5, not default).** Type `stale:` again after saving `stale:5`. Expected: info row, title `stale: 5`, detail `1..30 days` (no `default ·` prefix — 5 ≠ 3). [light + dark]

- [ ] **`stale:0` — below min.** Type `stale:0`. Expected: error row, title `Unsupported value: 0`, detail `Valid range: 1..30 days`. Nothing persisted. [light + dark]

- [ ] **`stale:31` — above max.** Type `stale:31`. Expected: error row, title `Unsupported value: 31`, detail `Valid range: 1..30 days`. Nothing persisted. [light + dark]

- [ ] **`stale:3.5` — non-integer.** Type `stale:3.5`. Expected: error row, title `Unsupported value: 3.5`, detail `Valid range: 1..30 days`. Nothing persisted. [light + dark]

- [ ] **`stale:abc` — non-numeric.** Type `stale:abc`. Expected: error row, title `Unsupported value: abc`, detail `Valid range: 1..30 days`. Nothing persisted. [light + dark]

- [ ] **`stale:03` — leading zero.** Type `stale:03`. Expected: error row, title `Unsupported value: 03`, detail `Valid range: 1..30 days`. Nothing persisted. (Validates the canonical-integer regex from Plan 02 Task 2 — leading zeros are rejected.) [light + dark]

- [ ] **`stale:N` save failure.** Simulate a save failure by temporarily renaming/deleting the `zas-prefs:<host>` DB in DevTools OR by adding a `console.error` breakpoint on `setStaleDays`. Type a valid `stale:N` while the DB is unavailable. Expected: error row, title `Couldn't save stale TTL`, detail shows the caught error message. (Mark `[skip — simulation too invasive]` with a note if the setup risk is too high for the test environment.)

---

## Section 5 — DIFF success criteria

Verify the three milestone outcomes from REQUIREMENTS.md (DIFF-01, DIFF-02, DIFF-03).

### DIFF-01 — Rename detection

- [ ] **DIFF-01:** Build a populated trigger cache. Confirm trigger A appears in search results. Go to Zendesk admin, rename trigger A (same id, different name). Return to the spotlight, type `trigger:`. Click `Rebuild`. Watch the SW DevTools console for `zas-cache-done` event: expected `skipped: false` (signature mismatch triggered a full `writeCache`). After rebuild completes, type `trigger:foo` (matching the new name). Expected: the renamed trigger appears with its **new name**; old name no longer appears in results. [Chrome + Firefox]

### DIFF-02 — Equal-count churn detection

- [ ] **DIFF-02:** Build a populated trigger cache; note the count shown during build (e.g. 47 triggers). In Zendesk admin, delete one trigger AND create one new trigger (count returns to 47). Return to the spotlight, type `trigger:`. Click `Rebuild`. SW DevTools console: expected `skipped: false` (signature mismatch — id set changed, even though count is equal). After rebuild, confirm the new trigger appears and the deleted trigger is gone. [Chrome + Firefox]

### DIFF-03 — Visible stale signal

- [ ] **DIFF-03:** Set `stale:1` (1-day TTL). Build a trigger cache. Hand-edit the cache's `builtAt` in DevTools IDB to a timestamp >1 day ago. Re-open spotlight (`Alt+K`). Type `trigger:`. Expected: amber `[Stale]` badge is visible on the meta row **before** the user has to scroll the result list. Badge satisfies DIFF-03's "unmistakable signal in the spotlight ... before they have to scroll the full result list." [light + dark, Chrome + Firefox]

---

## Section 6 — No-regression checks

Quick sanity that Phase 10 code did not break adjacent surfaces.

- [ ] **`rpm:` still works.** Type `rpm:`. Expected: info row shows current tier. Type `rpm:400`. Expected: ok row confirms `saved`. Type `rpm:abc`. Expected: error row `Unsupported value: abc`. [light + dark]

- [ ] **`trigger:` against fresh populated cache — Phase 9 inactive badge.** Build a fresh trigger cache (several active + at least one inactive trigger in the tenant). Type `trigger:`. Expected: result rows render; inactive triggers show the grey `Inactive` badge. Press `Alt+I` to toggle inactive visibility. Toggle works — inactive rows appear/disappear. No amber stale badge (cache is fresh). [light + dark]

- [ ] **Build-all utility row.** Open spotlight (`Alt+K`) without typing anything (or type a non-prefix query). Expected: the build-all utility row ("Build all caches" or equivalent from Phase 7) appears in the static listbox and is clickable. Click it; caches build normally. No console errors.

- [ ] **Alt+K on a non-Zendesk page.** Open any non-`*.zendesk.com` page. Press `Alt+K`. Expected: nothing happens — no overlay, no console errors in the page's DevTools.

---

## Section 7 — Sign-off

```
Verified by: ___
Date:        ___
Browser(s):  ___
Notes:       ___
```

Phase 10 complete only when every checkbox above is marked ✓ AND the three DIFF success criteria are explicitly confirmed as resolved.
