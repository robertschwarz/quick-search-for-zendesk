---
slug: extension-logo
status: in-progress
created: 2026-05-06
---

# Add extension logo / icon set

## What

The user delivered an SVG logo at `extension-logo.svg` (128×128 viewBox, 3 rects: dark indigo card with two pills — stylized spotlight). Add it to the repo and wire it into `manifest.icons` so it shows up in:

- Chrome's `chrome://extensions/` management page
- Firefox's `about:addons`
- The Chrome Web Store / Firefox AMO listing
- Browser install dialog

## Cross-browser format

- **Chrome / Edge / Brave (Chromium):** `manifest.icons` does **not** accept SVG as of 2025. Manifest validation fails on submission. Must ship PNG.
- **Firefox:** accepts SVG in `manifest.icons`, but for parity with Chrome we ship PNG too. SVG can stay in repo as the source asset.
- **Safari:** PNG required.

So: ship PNGs at every standard size, keep the SVG as the source.

## Sizes

Standard set:
- 16 × 16 — favicon-sized contexts
- 32 × 32 — Windows hi-DPI
- 48 × 48 — extensions management page (default)
- 96 × 96 — high-DPI install dialog
- 128 × 128 — Chrome Web Store / AMO listing

## Steps

1. Copy `extension-logo.svg` → `extension/icons/logo.svg` (committed source).
2. Generate PNGs via `rsvg-convert` at 16/32/48/96/128.
3. Commit the PNGs (binary).
4. Add `icons` block to `manifest.json` mapping each size to its PNG path.
5. Rebuild the release zip so it includes the icons.
6. Verify the smallest size renders legibly (16px is the stress test).

## Out of scope

- `action` (toolbar button) entry — extension is keyboard-only by design; no scope creep.
- AMO / Chrome Web Store hero / promo art (different size + aspect requirements; addressed at submission time).
