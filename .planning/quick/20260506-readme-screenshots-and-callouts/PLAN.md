---
slug: readme-screenshots-and-callouts
status: in-progress
created: 2026-05-06
---

# README screenshots + privacy callout + AI-authorship callout

## What

1. Re-thread the 5 updated screenshots through README:
   - `screenshot-1.png` — light mode, cold open (utility "Build all search caches" + admin index entries on a People page).
   - `screenshot-2.png` — dark mode, cold open (Tickets / Your work).
   - `screenshot-3.png` — search anywhere: query `auth` on Analytics / Explore showing admin pages from a non-Admin-Center surface.
   - `screenshot-4.png` — prefix discovery: query `search` showing all 11 "Search <type>" prefix rows with their `prefix: <name>` chips.
   - `screenshot-5.png` — object search by id: `ticket_field:16168576045074` resolved to `[Carriers] Report Reason`, with "Last built: 3m ago · Rebuild" meta row.
2. Add a **Privacy & data** section that makes it explicit the search-cache feature is 100% client-side: no server, no telemetry; cookies, config records, and code never leave the browser.
3. Add an **AI authorship** callout: 100% AI-written, but supervised by an experienced developer — not a YOLO vibe-code dump.

## Hero placement

- Top hero: `screenshot-1` (default light, replaces the current `screenshot-3` hero which is now used elsewhere).
- Replace the existing Light/Dark table with `screenshot-1` (light) + `screenshot-2` (dark).
- New "Object search" section opening visual: a 3-up of `screenshot-3`, `screenshot-4`, `screenshot-5` showing (a) it works on any zendesk page, (b) the prefix-discovery affordance, (c) an object-mode result row + meta row.

## Out of scope

- No copy changes outside the new sections + image swaps.
- No screenshot regeneration; using user-supplied images verbatim.
