# Zendesk Admin Shortcuts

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

## Requirements

### Validated

(None yet — v2 is the active milestone.)

### Active (v2 — Spotlight)

- [ ] Alt+K opens a spotlight overlay on any `*.zendesk.com` page (including inside iframes)
- [ ] Alt+K closes the overlay if already open (toggle); Esc also closes
- [ ] Overlay is a native `<dialog>` with backdrop, focus trap, ARIA combobox
- [ ] Typing filters a hardcoded admin-page index by case-insensitive substring
- [ ] ArrowUp/Down move the highlight; Enter navigates same tab; Cmd/Ctrl+Enter opens new tab
- [ ] Auto light/dark theme via `prefers-color-scheme`
- [ ] Hardcoded JSON index covers all major Admin Center sections
- [ ] MV3, content script with `all_frames: true`
- [ ] Works on Chromium, Firefox, Safari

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
- **v2 — Spotlight** (active). Alt+K spotlight overlay, hardcoded admin index, vanilla stack.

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
*Last updated: 2026-05-04 — v2-spotlight milestone start*
