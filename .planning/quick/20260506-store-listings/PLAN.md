---
slug: store-listings
status: in-progress
created: 2026-05-06
---

# Store listing copy

Add `STORE-LISTINGS.md` at repo root with non-technical copy for the Chrome Web Store and Firefox AMO submissions.

## Approach

1. Single deliverable: `STORE-LISTINGS.md` at repo root.
2. Two top-level sections — `## Chrome Web Store` and `## Firefox Add-ons (AMO)`.
3. Each section contains:
   - **Name** (extension name, identical across stores)
   - **Summary** (Chrome: ≤132 chars, Firefox: ≤250 chars)
   - **Category** (Chrome only — Productivity)
   - **Description** (long copy; markdown ok for AMO, plain text for Chrome)
4. Where stores diverge, copy diverges:
   - Customize shortcut path: `chrome://extensions/shortcuts` vs `about:addons → ⚙ → Manage Extension Shortcuts`
   - Install location reference (Chrome Web Store vs addons.mozilla.org)
5. Audience = Zendesk admins, not devs. Skip MV3, iframe, service-worker, IndexedDB jargon. Lead with what it does and why it saves time.

## What stays out

- The `Cmd+K` iframe-focus motivation (too technical for store copy).
- API endpoint tables, repo layout, contribution rules.
- The "100% AI-written" meta-note (kept for README, not for store).
- Architecture deep-dive.

## Out of scope

- Submitting to either store.
- Generating store assets (icons, screenshots, promo tiles).
