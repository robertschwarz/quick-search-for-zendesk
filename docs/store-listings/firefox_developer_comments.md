# Firefox AMO — Developer comments / Technical details

Copy for Firefox AMO's "Developer comments" field on the listing's Technical details section. Audience: developers and reviewers reading the listing's "Read more" pane.

AMO's listing fields support a deliberately restricted markdown subset: bold, italic, links, blockquotes, fenced code blocks, ordered and unordered lists, and abbreviation footnotes. **Headings, inline code (single backticks), tables, horizontal rules, images, and strikethrough do NOT render** — they print as raw text. The body below uses only the supported subset: section labels are bolded paragraphs (not headings), identifiers like Alt+K or manifest.json appear as plain text without backticks, and there are no horizontal-rule separators or tables. See <https://extensionworkshop.com/documentation/develop/create-an-appealing-listing/#make-use-of-markdown> for the canonical list.

When pasting into AMO, copy from the next bolded line down to the end of the file.

**What this is, technically**

A Manifest V3 browser extension that adds Alt+K as a global hotkey on every zendesk.com subdomain. Pressing it opens an extension-origin iframe with a spotlight-style search modal: filter the bundled admin-page index, or use a typed prefix like trigger:, macro:, view: to search a per-tenant IndexedDB cache built on demand from your own Zendesk admin API.

About **1,500 lines of plain JavaScript and CSS**. No bundler, no transpiler, no TypeScript compiler, no minification. The submitted package is the source.

**What it does NOT do**

- **No third-party servers.** The extension has no backend. There is no analytics endpoint, no telemetry, no error reporter, no remote config. The only network requests are direct GETs to your own Zendesk tenant's /api/v2/ endpoints, gated on an explicit user click ("Build cache").
- **No data collection.** The manifest declares browser_specific_settings.gecko.data_collection_permissions.required as the value none. Cached records are id and name pairs in the user's local IndexedDB (database name: zas-cache:tenant-hostname), never transmitted, never synced.
- **No remote code.** Everything runs from the package. No eval, no Function() from strings, no remote script injection, no CDN imports, no dynamic import() from URLs.
- **No npm modules, no CDN dependencies.** Zero runtime dependencies. The whole point of the project is to stay tiny and reviewable.
- **No options page, no settings UI, no customizable keybinding.** Single hotkey, single action. Rebind Alt+K via about:addons if you want a different chord.
- **No DOM scraping** of Zendesk's nav. The admin-page index is a hardcoded JSON file shipped in the extension.

**Why these choices**

- **Built for review.** No build step means the zip you download from the AMO listing IS the source. Open it, read it; the whole thing fits in one sitting. Reviewers and security-conscious users can verify privacy claims without reverse-engineering a bundler's output.
- **Strict typing without TypeScript.** Every JS file starts with a // @ts-check pragma and uses JSDoc (@param, @returns, @typedef) as if TS strict mode were on. The sanity gate is the TypeScript compiler in checkJs strict mode, run via npx — no install required, no committed package.json.
- **Single shared manifest.** One manifest.json works on Chromium and Firefox. background.service_worker covers Chrome MV3; background.scripts covers Firefox. Firefox emits a warning that service_worker is ignored — that warning is exactly what makes the dual key work, and it is left in deliberately.
- **Iframe-resilient hotkey.** Zendesk's own Cmd/Ctrl+K listener is bound to the top frame and silently fails when focus is inside an iframe — and every Settings page in the Admin Center is an iframe. Alt+K is registered as a browser-level command via the MV3 commands API, so it fires regardless of which frame has focus.
- **Iframe-isolated UI.** The spotlight modal is an extension-origin iframe served from the chrome-extension protocol, not a DOM injection into the host page. The host page cannot read keystrokes from the modal, cannot style it, cannot interfere with its event listeners.
- **First-party-only API access.** Object search uses your existing Zendesk session cookies (the fetch credentials option set to "include"). No API tokens, no OAuth, no setup. The cookies travel only to your tenant's origin (the same place your browser already sends them when you are using Zendesk). The extension never reads or copies cookies.
- **Rate-limited builds.** Cache builds throttle to 30% of the tenant's API budget — about 286ms between requests on a 700-rpm tenant. One-time per tenant per object type; subsequent searches are local and instant.

**Permissions**

- host_permissions covers all zendesk.com subdomains over https — the minimum scope needed to inject the content script and call the user's own tenant API.
- No tabs, no storage, no cookies, no webRequest, no bookmarks. None of these are requested. The extension works without them.
- The content script's exclude_matches carves out www.zendesk.com, support.zendesk.com, community.zendesk.com, and developer.zendesk.com so the script does not run on Zendesk's marketing, docs, or community sites.

**On AI authorship**

This extension was **written by AI under human supervision**. Every line of source was generated by an AI coding assistant. The human author drove architecture, scope decisions, code review, security review, manual cross-browser verification, and every decision about what NOT to add. This is not a vibe-code dump — it is vibe-coded with adult supervision. If you find a bug or a security concern, file an issue or PR; a human reads them.

The dependency-free, single-purpose, no-network design is deliberately the smallest possible review surface for exactly this reason: you should be able to verify what the code does without trusting either the AI or the human.

**License**

MIT. Use, copy, modify, redistribute. Author takes zero responsibility and zero liability — standard MIT disclaimer applies.

**Source**

GitHub: [github.com/robertschwarz/zendesk-admin-shortcuts](https://github.com/robertschwarz/zendesk-admin-shortcuts)

The repo also contains the planning artifacts in the .planning directory — phase plans, milestone summaries, design decisions and their rationale. Useful if you want to understand why a choice was made, not just what was made.

**Not affiliated with Zendesk**

This extension is not affiliated with, endorsed by, or sponsored by Zendesk, Inc. "Zendesk" is a trademark of its respective owner and is used here only to indicate the platform this extension supports.
