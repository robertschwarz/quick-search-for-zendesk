# Quick Search for Zendesk

## What This Is

A tiny, single-purpose browser extension that opens a **spotlight-style search overlay** on `*.zendesk.com` pages when the user presses **Alt+K**. The overlay lets a Zendesk admin jump to any Admin Center page with the keyboard, without ever touching the mouse.

Open source. MIT-licensed. Zero analytics, zero tracking, zero network calls, zero runtime dependencies.

## Core Value

**One thing that must work:** Alt+K on any `*.zendesk.com` page (including inside iframes) opens an overlay; typing a few letters surfaces the matching admin page; Enter navigates there.

If that doesn't work, the extension has failed.

## Context

Zendesk's new UI ships its own Cmd/Ctrl+K shortcut, but the listener is bound on the top frame and **does not fire while the user has focus inside an iframe** — and every Settings page in the Admin Center is an iframe. So the native shortcut is broken for the most common admin workflow. We provide **Alt+K** as the parallel shortcut that actually works (content script can be injected into all frames).

## Constraints (Hard)

- **Public repo, public commits.** This repo is open source. Code, comments, planning docs, commit messages, and PR descriptions all ship publicly. **Never** include personal email addresses, real tenant subdomains, API keys/tokens, real record names or IDs, internal links, or local filesystem paths in anything you write here. Use placeholders (`your-tenant.zendesk.com`, `<TOKEN>`, `<id>`, "a live tenant"). Applies to humans and AI assistants alike.
- **Vanilla JS + CSS only.** No TypeScript, no Preact, no Tailwind, no npm modules, no CDNs, no build step.
- **No tracking, no analytics, no telemetry, no network calls** at runtime.
- **Tiny.** Target under ~400 LOC of source across all files.
- **Single purpose.** Single hotkey, single action (search → navigate). No settings UI, no options page, no customizable keybinding.
- **Manifest V3.** Content script runs in **all frames** so it works inside Admin Center settings iframes.
- **Strict-quality JS.** `// @ts-check` + JSDoc on every file as if TS strict mode were on.

## Browser Targets

- Chrome / Edge / any Chromium-based browser (primary)
- Firefox (MV3 compatible)
- Safari (Web Extension, requires Xcode wrapper for distribution)

## License & Liability

- MIT License — anyone can use, fork, modify, redistribute for any purpose.
- Author takes **zero responsibility and zero liability** for any use, damage, data loss, or other consequence. Standard MIT disclaimer applies.

## Current Milestone: v1.1 — Cache & search fixes

**Goal:** Address the three open GitHub issues filed against v1.0 cache/search (excluding #9).

**Issues in scope:**
- **#12** — Rate limiter default of 700 rpm is wrong for non-Enterprise plans (lowest tier is 10 rpm).
- **#8** — Search mixes active and inactive records with no distinction; inactive items add noise.
- **#7** — Cache freshness check compares only record count; misses renames, swaps, equal-size churn.

**Out of scope:** #9 (single manifest for Chrome + Firefox).

## Requirements

### Validated (v2.0 — Spotlight, shipped 2026-05-04)

- [x] Alt+K opens a spotlight overlay on any `*.zendesk.com` page (including inside iframes)
- [x] Alt+K closes the overlay if already open (toggle); Esc also closes
- [x] Overlay is a native `<dialog>` with backdrop, focus trap, ARIA combobox
- [x] Typing filters a hardcoded admin-page index by case-insensitive substring
- [x] ArrowUp/Down move the highlight; Enter navigates same tab; Cmd/Ctrl+Enter opens new tab
- [x] Auto light/dark theme via `prefers-color-scheme`
- [x] Hardcoded JSON index covers all major Admin Center sections
- [x] MV3, content script with `all_frames: true`
- [x] Works on Chromium and Firefox (Safari untested)

### Validated (v3.0 — Object Search, shipped 2026-05-06)

- [x] Per-tenant IndexedDB cache (`zas-cache:<hostname>`) with one store per object type
- [x] Prefix-driven search (`trigger:`, `macro:`, `view:`, …) over cached records
- [x] 12 object types supported via `ROUTES` registry (triggers, automations, macros, views, groups, SLA policies, ticket forms, ticket fields, user fields, organization fields, custom roles, dynamic content)
- [x] In-spotlight cache build with live progress, "Last built" indicator, count-based rebuild
- [x] Tab-autocomplete on prefixes; build-all utility row
- [x] Rate-limit pacing at 30% of 700 rpm (~286ms between requests)

### Active (v1.1 — REQ-IDs filled by REQUIREMENTS.md)

To be defined during requirements step.

### Out of Scope

- **(invalidated v1)** Cmd/Ctrl+K focus-search behavior — Zendesk ships their own Cmd+K; ours conflicted and was iframe-broken anyway.
- Live API search (tickets, users, orgs, Help Center) — defer until v3 if ever; needs auth and adds dep surface.
- Live nav DOM scraping — chose hardcoded index for simplicity and reproducibility.
- Settings UI / options page — single hotkey only, no configuration.
- Customizable keybinding — Alt+K hardcoded.
- Telemetry, analytics, network calls — privacy by absence.
- TypeScript / build step / npm modules — vanilla only.

## Key Decisions

| Decision | Rationale | Outcome |
|---|---|---|
| Alt+K, not Cmd/Ctrl+K | Zendesk's native Cmd+K doesn't fire in iframes; Alt+K is unclaimed | Locked v2 |
| Content script `all_frames: true` | Settings pages are iframes; must inject everywhere | Locked v2 |
| Native `<dialog>` over cmdk/Radix | cmdk has 4 Radix runtime deps; native dialog gives backdrop+trap+ESC free | Locked v2 |
| Hardcoded admin index | No API, no auth, no scrape risk; ~50–100 entries by hand | Locked v2 |
| Toggle on Alt+K | Spotlight convention; single key open/close | Locked v2 |
| Same-tab Enter, new-tab Cmd/Ctrl+Enter | Standard browser convention | Locked v2 |
| Auto theme via `prefers-color-scheme` | CSS-only, no JS state | Locked v2 |
| Vanilla JS + CSS, no TS / Preact / TW | Considered TS+Preact+TW; rejected build step | Locked v2 |
| MIT license | Permissive + built-in liability disclaimer | Locked v1 |

## Milestones

- **v1 — Cmd+K focus** (abandoned, archived in `.planning/milestones/v1/`). Wrong target — Zendesk's native Cmd+K is iframe-broken; we'd have collided with it.
- **v2.0 — Spotlight** (shipped 2026-05-04). Alt+K spotlight overlay, hardcoded admin index, vanilla stack.
- **v3.0 — Object Search** (shipped 2026-05-06). Per-tenant IndexedDB cache, prefix search across 12 object types. Manifest 1.0.0 live on Chrome Web Store + Firefox AMO (2026-05-21).
- **v1.1 — Cache & search fixes** (active). Address #7, #8, #12.

## Evolution

This document evolves at phase transitions and milestone boundaries.

**After each phase transition:**
1. Requirements invalidated? → move to Out of Scope with reason
2. Requirements validated? → move to Validated with phase reference
3. New requirements emerged? → add to Active
4. Decisions to log? → add to Key Decisions

**After each milestone:**
1. Full review of all sections
2. Core Value check — still the right priority?
3. Audit Out of Scope — reasons still valid?

---
*Last updated: 2026-05-21 — v1.1 cache & search fixes milestone start*
