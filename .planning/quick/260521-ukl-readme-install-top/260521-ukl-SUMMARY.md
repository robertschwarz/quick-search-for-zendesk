---
slug: readme-install-top
quick_id: 260521-ukl
status: complete
date: 2026-05-21
branch: docs/install-top-readme
---

# Summary — README: Install at top, Firefox listed

## What changed

- `README.md`: lifted the entire `## Install` block (browser table + post-install hotkey-rebind note) above the first screenshot, so the first actionable thing a visitor sees is how to install.
- Firefox row: status `Submitted — awaiting Mozilla review` → `Listed — auto-updates`; URL `https://addons.mozilla.org/` → `https://addons.mozilla.org/en-US/firefox/addon/zendesk-admin-shortcuts/`.
- Removed the old Install section from its prior position above `## How it works` to avoid duplication.

## Verification

- Read README diff. Single `## Install` heading present, sits between the intro paragraph and the screenshot.
- Firefox row points at the real AMO listing.
- No other section ordering changed.
