# Privacy Policy — Quick Search for Zendesk

_Last updated: 2026-05-06_

**Short version: this extension does not collect, transmit, sell, or share any data about you. Everything stays on your own device, in your own browser, talking only to your own Zendesk tenant.**

## What data the extension handles

The extension operates entirely client-side inside your browser. It handles three kinds of data, all of them local:

1. **Your keystrokes inside the Alt+K overlay.** Used only to filter the in-memory list of admin pages and cached object names. Never stored, never logged, never transmitted.
2. **A bundled, static index of Zendesk Admin Center page names and URLs.** Shipped inside the extension package. No personal data.
3. **An optional per-tenant cache of configuration object names and IDs** (triggers, macros, views, automations, groups, SLA policies, ticket forms, ticket fields, user fields, organization fields, custom roles, dynamic content). Built only when you explicitly click "Build cache" inside the overlay, by calling your own tenant's `/api/v2/*` endpoints with your existing logged-in session. Stored in your browser's IndexedDB under a per-hostname database (`zas-cache:<your-tenant>.zendesk.com`). Two columns per row: `id` and `name`.

## What the extension does **not** do

- **No analytics.** No Google Analytics, no Mixpanel, no Amplitude, no Sentry, no first-party telemetry, no error reporting.
- **No third-party network calls.** The extension never contacts any server other than your own Zendesk tenant, and only when you click "Build cache".
- **No accounts, no sign-up, no login.** The extension has no backend.
- **No tracking.** No cookies are set by the extension. No advertising identifiers. No fingerprinting.
- **No data sale or sharing.** There is no data to sell or share.
- **No remote code.** All code runs from the extension package. No `eval`, no remote scripts, no CDN, no dynamic module loading.

## Permissions, in plain language

- **Host permission `https://*.zendesk.com/*`** — needed to (a) inject the content script that listens for Alt+K and mounts the overlay on Zendesk pages, and (b) make direct GET requests to your own tenant's admin API when you build the cache.
- **Storage (IndexedDB)** — used only to persist the per-tenant cache locally so searches stay instant and offline.
- **Commands (`chrome.commands`)** — used to register the Alt+K global shortcut.

## Your data, your control

The cache lives in your browser. You can:

- Clear it via the extension itself (the overlay has a "Clear cache" action per object type).
- Clear it via your browser's "Clear site data" or "Clear browsing data" tools.
- Remove it entirely by uninstalling the extension.

Uninstalling the extension also removes its content scripts and background worker — there is nothing left running anywhere else, because there was never anything running anywhere else.

## Children

The extension is not directed at children. It is a productivity tool for Zendesk administrators.

## Changes to this policy

If this policy ever changes, the change will land as a commit in this repository's git history. The "Last updated" date at the top of this file reflects the most recent revision.

## Contact

The extension is open source under the MIT license. Source, issues, and contact: <https://github.com/robertschwarz/quick-search-for-zendesk>.
