# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.1.0] — 2026-05-22

### Added

- `rpm:N` rate-limit tier picker — type `rpm:200`, `rpm:400`, `rpm:700`, or `rpm:2500` in the spotlight to set a per-tenant cache-build pace; current tier and effective speed shown in the info row.
- `stale:N` freshness threshold picker — type `stale:1`, `stale:3`, `stale:5`, or `stale:7` to control how many days before a cache is flagged stale; mirrors the `rpm:` picker shape.
- In-spotlight inactive record toggle — type a supported prefix (e.g. `trigger:`) to search active records by default; press Alt+I to include inactive records; an inactive badge marks dimmed results. (#8)
- `[⌘/Ctrl][,] Options` button in the spotlight footer — opens a cogwheel popover listing available control prefixes; Ctrl/Cmd+, keyboard shortcut opens it without mouse.
- `rpmDiscoveryRow()` and `staleDiscoveryRow()` static-mode discovery rows — typing "rpm", "rate", "stale", or "cache" in bare static mode surfaces the corresponding setting without knowing the prefix syntax.
- Picker-only settings flow — `rpm:N` and `stale:N` selections now save only on explicit Enter/click (no auto-save on typed value); footer hint flips from "Open Link" to "Select" on settings rows.

### Changed

- Cache freshness now uses an id+name signature (FNV-1a 32-bit) instead of a plain record count — renames and same-count churn correctly trigger a rebuild. (#7)
- Active-only default for supported object types (`trigger`, `automation`, `macro`, `view`, `ticket_field`, `user_field`, `organization_field`, `ticket_form`) — v1.0 returned all records; v1.1 returns active records by default with inactive available via Alt+I. (#8)

### Fixed

- Suite Team (700 rpm) tenants no longer receive a 429 spam burst during cache builds; the 200 rpm safe default and per-tier share curve prevent exceeding the tenant's budget. (#12)
- Rename-blind freshness: renaming a record no longer leaves the cache falsely marked as fresh; the signature captures id+name pairs so renames flip the hash. (#7)
- Equal-count churn blindness: a delete+add of records with the same total count now correctly detects staleness via the signature rather than passing the count-equality check. (#7)
- Inactive records no longer leak into prefix-search results; the active-only partition is applied before rendering and the toggle opt-in is required to surface inactive entries. (#8)

### UI polish

- Stale badge on the static-mode "Rebuild all search caches" row — amber indicator visible in static mode when any cache is stale, matching the object-mode meta row behavior.
- Cogwheel popover entry point in the footer — lists `rpm:` and `stale:` prefixes with current values so users can discover settings without memorising syntax.
- `[⌘/Ctrl][,] Options` button hit-area enlarged to ~70×28 px; clicking a result row while the popover is open no longer closes the modal (mousedown/stopPropagation fix).
- `stale:` tier picker rows mirror the `rpm:` shape — rationale header, four discrete rows, current value preselected, footer "Select" hint.
- Picker-only settings flow removes typed auto-save for both `rpm:` and `stale:`; footer hint updates to "Select" on settings rows to signal confirm-to-apply semantics.
- Static-mode discovery rows for `rpm:` and `stale:` appear when typing related keywords in bare mode, keeping settings reachable without prefix knowledge.

## [1.0.0] — 2026-05-21

Initial public release. See https://github.com/robertschwarz/quick-search-for-zendesk/releases/tag/v1.0.0 for full notes.
