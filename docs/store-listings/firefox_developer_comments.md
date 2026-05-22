# Firefox AMO — Developer comments / Technical details

Copy for Firefox AMO's "Developer comments" field. Audience: devs and reviewers skimming the listing's "Read more" pane. This is a short FYI — not a duplicate of the README. Anyone who wants the full picture is one link away.

AMO's listing fields support a deliberately restricted markdown subset: bold, italic, links, blockquotes, fenced code blocks, ordered and unordered lists, abbreviation footnotes. **Headings, inline code (single backticks), tables, horizontal rules, images, and strikethrough do NOT render** — they print as raw text. The body below uses only the supported subset. See [extensionworkshop.com → Make use of markdown](https://extensionworkshop.com/documentation/develop/create-an-appealing-listing/#make-use-of-markdown).

When pasting into AMO, copy from the next bolded line down to the end of the file.

**Stack**

Manifest V3. About 1,500 lines of vanilla JavaScript and CSS. No bundler, no transpiler, no minification, no npm modules, no CDN imports — the submitted package IS the source. JSDoc with the // @ts-check pragma stands in for TypeScript; the sanity gate is the TypeScript compiler in checkJs strict mode.

**Privacy**

No backend, no analytics, no telemetry, no remote config, no third-party endpoints. The only network requests are direct GETs to the user's own Zendesk tenant, gated on an explicit click. The manifest declares data_collection_permissions as none. Cached records (id and name only) live in the user's local IndexedDB.

**Authorship**

Written by AI under human supervision. Architecture, code review, and verification were human-driven.

**Read the source**

Full design notes, architecture, and the planning archive (.planning directory) are in the GitHub repo: [github.com/robertschwarz/quick-search-for-zendesk](https://github.com/robertschwarz/quick-search-for-zendesk). MIT-licensed.

**Not affiliated with Zendesk**

"Zendesk" is a trademark of its respective owner, used here only to indicate the platform this extension supports.
