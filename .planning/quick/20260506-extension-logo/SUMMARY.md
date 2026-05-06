---
slug: extension-logo
status: complete
created: 2026-05-06
completed: 2026-05-06
---

# Extension logo — summary

Logo wired into the extension. Cross-browser-safe PNG icon set + the SVG source committed.

## What changed

- **`extension/icons/logo.svg`** — committed source (279 bytes, 128×128 viewBox, 3 rects).
- **`extension/icons/icon-{16,32,48,96,128}.png`** — generated from the SVG via `rsvg-convert`. Total 4.7 KB across all five PNGs.
- **`extension/manifest.json`** — new `icons` block mapping each size to its PNG path:

```json
"icons": {
  "16": "icons/icon-16.png",
  "32": "icons/icon-32.png",
  "48": "icons/icon-48.png",
  "96": "icons/icon-96.png",
  "128": "icons/icon-128.png"
}
```

## Cross-browser format decision

Used PNG for the manifest — the only format Chrome accepts. Mozilla Firefox accepts SVG in `manifest.icons` and renders crisper, but using SVG would mean a Firefox-specific manifest. PNG works in every browser (Chrome, Firefox, Edge, Brave, Safari Web Extension), so one manifest covers everything.

The SVG remains in the repo as the source asset — useful for re-exporting at new sizes or for AMO listing artwork.

| Browser | `manifest.icons` SVG support | What we ship |
|---|---|---|
| Chrome / Edge / Brave (Chromium) | ❌ Manifest validation fails | PNG |
| Firefox | ✅ Supported | PNG (for parity) |
| Safari (Web Extension) | ❌ | PNG |

## Sizes shipped + why

| Size | Where it shows |
|---|---|
| 16 | favicon-sized contexts; toolbar at 1× DPI |
| 32 | Windows hi-DPI; toolbar at 2× DPI |
| 48 | `chrome://extensions/` default; `about:addons` default |
| 96 | high-DPI install dialog |
| 128 | Chrome Web Store + AMO listing artwork |

## Regenerate / extend

If the SVG ever changes:

```bash
for s in 16 32 48 96 128; do
  rsvg-convert -w $s -h $s extension/icons/logo.svg -o extension/icons/icon-$s.png
done
```

(Requires `librsvg2-bin`. ImageMagick `convert` works equivalently if rsvg isn't available.)

## Verified

- 16 px PNG legible — the dark card silhouette + the violet pill underneath are both visible.
- 128 px PNG renders the full design crisply.
- Manifest JSON is valid; all 5 size keys resolve to existing files inside `extension/`.
- Release zip rebuilt at `dist/zendesk-admin-shortcuts-v0.4.0.zip` (now 65 KB; +2 KB for the icon set).

## Not done (intentional)

- No `action` entry. The extension is keyboard-only by design (Alt+K) — adding a toolbar button is out of scope and would change the UX promise.
- No promotional / store-listing artwork. Chrome Web Store wants 440×280 small tile + 1400×560 marquee + screenshots; AMO wants its own. Those happen at submission time, not in this repo.
