---
slug: readme-install-top
quick_id: 260521-ukl
status: implemented
created: 2026-05-21
branch: docs/install-top-readme
---

# Quick Task — README: Install at top, Firefox listed

## Goal

Public release shipped on both stores. Promote the Install section to the very top of README.md (right after the intro paragraph, before the first screenshot) and flip Firefox status to "Listed — auto-updates" with the real AMO addon URL.

## Why

- Firefox AMO approval landed: https://addons.mozilla.org/en-US/firefox/addon/zendesk-admin-shortcuts/
- Chrome Web Store listing live: https://chromewebstore.google.com/detail/zendesk-admin-shortcuts/lamldmgmhblppcmfdocolflkljheplea
- v1.0.0 is the first public release — first thing a visitor should see is "how do I install this", not the architecture story.

## Tasks

- [x] Move `## Install` block (including the browser table + post-install rebind note) above the `assets/screenshot-1.png` line.
- [x] Update Firefox row: status `Listed — auto-updates`; URL → real AMO addon page.
- [x] Remove the now-duplicated Install section from its previous position above `## How it works`.
- [x] New branch `docs/install-top-readme` off `origin/main`; open PR.
