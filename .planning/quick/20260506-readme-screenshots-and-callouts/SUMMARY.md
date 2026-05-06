---
slug: readme-screenshots-and-callouts
status: complete
created: 2026-05-06
completed: 2026-05-06
---

# README screenshots + privacy callout + AI-authorship callout — summary

## What changed

- **Hero swap.** README hero image is now `screenshot-1` (light mode, cold-open with the new "Build all search caches" utility row visible). Was `screenshot-3` previously.
- **Light/dark grid.** Re-wired to `screenshot-1` (light) / `screenshot-2` (dark) so both screenshots show the v0.4.0 cold-open state.
- **"Search anywhere" callout.** Added `screenshot-3` (Analytics/Explore page with the spotlight open over `auth` query) directly under the light/dark grid, with copy that hammers the "works on any `*.zendesk.com` page" point.
- **Object-search illustrations.** Two new images inside the existing "Object search" section:
  - `screenshot-4` — prefix-discovery row enumeration (query `search` surfaces all 11 "Search &lt;type&gt;" rows).
  - `screenshot-5` — object-mode result row with prefix + id query (`ticket_field:16168576045074` → `[Carriers] Report Reason`) and the "Last built · Rebuild" meta row.
- **New "Privacy & data — 100% client-side" section** between Object search and Install. Four bullets: no server, cookies stay scoped, cache stays local, code stays local. Closes with an invitation to read the source.
- **AI-authorship callout.** Top-of-file blockquote: "100% AI-written, supervised by an experienced developer. ... Not a YOLO vibe-code dump — vibe-coded with adult supervision."

## Files touched

```
M README.md   (~50 net-added lines: AI callout + 3 new image references + privacy section + minor tweaks)
```

No code changes, no JS/CSS edits, no behavior change.

## Verification

- `rtk grep "screenshot-" README.md` confirms all 5 screenshots are referenced exactly once each.
- README renders cleanly in the GitHub markdown preview locally (no orphan refs, no broken alt text).

## Out of scope (intentionally)

- No new screenshots generated.
- No copy changes to install instructions, repo layout, or contributing rules.
- No version bump (still v0.4.0).
