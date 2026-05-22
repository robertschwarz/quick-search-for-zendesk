Chrome Web Store listing

Audience: Zendesk admins. Plain language, no jargon.

Name

Quick Search for Zendesk

Summary (max 132 chars)

Press Alt+K in Zendesk to jump to admin pages, triggers, macros, views and more. Free, open source, zero tracking.

Category

Productivity

Description

A small, focused shortcut for the Zendesk Admin Center.

Press Alt+K anywhere on a Zendesk page. A search box opens. Type a few letters. Hit Enter. You're on the right page.

That's the whole extension.

What you can search

- Admin Center pages — Tickets, Channels, People, Workspaces, Apps & Integrations, Account, Objects & Rules, and the rest of the settings tree.
- Your tenant's configuration objects — triggers, automations, macros, views, groups, SLA policies, ticket forms, ticket fields, user fields, organization fields, custom roles, and dynamic content.

To search a configuration object, type a prefix and a colon, then start typing:

    trigger:welcome     → triggers whose name contains "welcome"
    macro:1234567890    → the macro with that exact id
    view:               → every shared view in the tenant

The first time you use a prefix on a tenant, the extension asks you to build a small local cache by reading the matching admin API. After that, searches are instant and offline.

Cache searches default to active records only. Press Alt+I in the spotlight to include inactive ones alongside the active results.

If a cache needs rebuilding — because records were renamed, added, or removed — the spotlight shows a Stale signal next to that object type. Use the stale: prefix to set how long a cache stays fresh (stale:1, stale:3, stale:5, or stale:7 days). The default is 3 days.

How navigation works

- Enter — open in the same tab.
- Cmd+Enter / Ctrl+Enter (or middle-click) — open in a new tab.
- Esc, clicking outside the box, or pressing Alt+K again — close.

Light and dark

The search overlay automatically matches the page you're on. Zendesk's light theme, dark theme, and any future theme — it follows along.

Privacy — everything stays in your browser

- No accounts. No setup.
- No analytics, no telemetry, no error reporting.
- No third-party servers — the extension never sends data anywhere.
- The only network requests are direct calls to your own Zendesk tenant's admin API, made only when you click Build cache.
- Your local cache lives in your browser. Clearing site data wipes it.

Open source

Source is on GitHub under the MIT license. Around 1,500 lines of plain JavaScript — short enough to read in one sitting if you ever want to verify what it does.

Cache builds are paced to stay within your Zendesk plan's API rate limit. The default is 200 requests per minute (Suite Team tier). Use the rpm: prefix to pick a higher tier if your plan allows — rpm:400, rpm:700, or rpm:2500. The Options popover (cogwheel in the spotlight footer, or Ctrl+, / Cmd+,) shows your current settings at a glance.

Customize the shortcut

Don't like Alt+K? Open chrome://extensions/shortcuts and rebind it.

Not affiliated with Zendesk

This extension is not affiliated with, endorsed by, or sponsored by Zendesk, Inc. "Zendesk" is a trademark of its respective owner and is used here only to indicate the platform this extension supports.

---

## Chrome Web Store dashboard — Privacy practices answers

Copy-paste into the **Privacy practices** tab of the item edit page.

### Single purpose description

> Press Alt+K on a Zendesk tenant page to open a spotlight search overlay that navigates to Admin Center pages and (via prefixes like `trigger:`, `macro:`, `view:`) jumps to configuration objects in the user's own tenant.

### Host permission justification — `https://*.zendesk.com/*`

> The extension's sole purpose is to add an Alt+K spotlight overlay to Zendesk tenant pages. It needs host access to `*.zendesk.com` for two reasons: (1) inject a content script that captures the Alt+K hotkey and mounts the overlay iframe on the active Zendesk tab, and (2) when the user explicitly clicks "Build cache", make direct GET requests to that same tenant's `/api/v2/*` endpoints (triggers, macros, views, etc.) so the overlay can search them locally. Requests go only to the tenant the user is already logged into — never to any third-party server. No host access is used outside `*.zendesk.com`.

### Remote code justification

Select **"No, I am not using remote code."**

All JavaScript and CSS ship inside the extension package. No `eval`, no remote `<script>` injection, no CDN, no remotely-hosted modules, no WASM fetched at runtime. The admin-page index is a static JSON module bundled with the extension.

### Data usage certification

Tick all three:

- I do **not** sell or transfer user data to third parties (outside of approved use cases).
- I do **not** use or transfer user data for purposes unrelated to the item's single purpose.
- I do **not** use or transfer user data to determine creditworthiness or for lending.

**Data collected:** none. The extension stores a per-tenant IndexedDB cache of object names/IDs locally in the user's browser; nothing is transmitted off-device. No analytics, no telemetry, no error reporting, no accounts.

### Privacy policy URL

Point to the rendered `PRIVACY.md` at the repo root, e.g. `https://github.com/robertschwarz/quick-search-for-zendesk/blob/main/PRIVACY.md`.
