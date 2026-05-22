Marketplace-facing release notes. Distinct from the root `CHANGELOG.md` (which is contributor-facing Keep-a-Changelog).
Paste targets: AMO "What's New" field; Chrome Web Store "Single purpose" / change description field.
Convention: each version section gets a `### AMO` block (markdown) and a `### Chrome` block (plain text). Same copy, different formatting. Newest version on top.

## 1.1.0 — 2026-05-22

### AMO

Paste into: AMO "What's New" field.

**v1.1 — cache & search fixes**

- **Rate-limit tier picker** (`rpm:N`) — type `rpm:200`, `rpm:400`, `rpm:700`, or `rpm:2500` to match your Zendesk plan; prevents 429 errors during cache builds on Suite Team and lower tiers.
- **Active-only search by default** — prefix searches (`trigger:`, `macro:`, `view:`, …) now return active records only; press **Alt+I** to include inactive ones alongside.
- **Smarter stale detection** — the cache now tracks id+name signatures (not just record count), so renames and equal-count churn correctly trigger a rebuild. Tune the freshness window with `stale:N` days.
- **Settings entry point** — a cogwheel in the spotlight footer (or **Ctrl/Cmd+,**) opens a Settings popover listing current `rpm:` and `stale:` tiers without memorising prefix syntax.

### Chrome

Paste into: Chrome Web Store "Single purpose" / change description field.

v1.1 - cache & search fixes

- Rate-limit tier picker (rpm:N) - type rpm:200, rpm:400, rpm:700, or rpm:2500 to match your Zendesk plan; prevents 429 errors during cache builds on Suite Team and lower tiers.
- Active-only search by default - prefix searches (trigger:, macro:, view:, ...) now return active records only; press Alt+I to include inactive ones alongside.
- Smarter stale detection - the cache now tracks id+name signatures (not just record count), so renames and equal-count churn correctly trigger a rebuild. Tune the freshness window with stale:N days.
- Settings entry point - a cogwheel in the spotlight footer (or Ctrl/Cmd+,) opens a Settings popover listing current rpm: and stale: tiers without memorising prefix syntax.
