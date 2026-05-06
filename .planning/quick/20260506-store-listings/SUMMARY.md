---
slug: store-listings
status: complete
created: 2026-05-06
completed: 2026-05-06
---

# Store listing copy — done

Added `STORE-LISTINGS.md` at repo root with Chrome Web Store and Firefox AMO copy.

## Outcome

- One file, two top-level sections (Chrome / Firefox).
- Each section has Name, Summary, Category (Chrome only), Description.
- Summary char counts within store limits:
  - Chrome: 114 / 132 ✓
  - Firefox: 208 / 250 ✓
- Plain language for non-developer Zendesk admins. No mention of MV3, iframes, service workers, IndexedDB internals, or the Cmd+K-iframe-focus motivation.
- Browser-specific divergence kept minimal:
  - Customize-shortcut path: `chrome://extensions/shortcuts` (Chrome) vs `about:addons → ⚙ → Manage Extension Shortcuts` (Firefox).
  - Markdown headings on AMO; flatter ASCII layout on Chrome (Chrome listing description is plain text).
- Trademark disclaimer included in both, mirroring the README.

## Files touched

- `STORE-LISTINGS.md` (new)
- `.planning/quick/20260506-store-listings/PLAN.md` (new)
- `.planning/quick/20260506-store-listings/SUMMARY.md` (this file)

## Out of scope (not done)

- Actual store submission.
- Promo tile / icon / screenshot assets.
