---
slug: firefox-amo-policy-review
status: complete
created: 2026-05-06
completed: 2026-05-06
verdict: PASS — eligible for AMO submission with minor manifest hygiene fixes (applied) + a few AMO-listing steps the human owns
---

# Firefox AMO policy audit — Zendesk Admin Shortcuts v0.4.0

Audit against Mozilla's [Add-on Policies](https://extensionworkshop.com/documentation/publish/add-on-policies/) and the [Firefox Add-on Distribution Agreement](https://extensionworkshop.com/documentation/publish/firefox-add-on-distribution-agreement/).

**Verdict:** the extension passes every substantive policy area. Three small manifest hygiene fixes were applied in this quick task; the remaining items are AMO-listing steps that happen at submission time.

---

## Policy area review

### 1. Add-on Policies — "No Surprises"

| Check | Status | Notes |
|---|---|---|
| Function matches description | ✅ Pass | Manifest description, README, AMO listing all describe the same feature: Alt+K spotlight + object search. |
| Single purpose | ✅ Pass | One hotkey, one action, no settings page. |

### 2. Content (Mozilla trademark + acceptable use)

| Check | Status | Notes |
|---|---|---|
| No false implication of Mozilla sponsorship | ✅ Pass | No Mozilla branding used. |
| Third-party trademark use | ⚠ Mitigated | "Zendesk" is a registered trademark of Zendesk, Inc. We use it descriptively (permitted nominative use). README now carries a "Trademark notice" section explicitly disclaiming affiliation. |
| Forked-add-on distinction | ✅ N/A | Original work, not a fork. |

### 3. Submission Guidelines (reviewable code)

| Check | Status | Notes |
|---|---|---|
| Source is reviewable | ✅ Pass | ~1,500 LOC of vanilla JS + CSS. Every file starts with `// @ts-check` and has JSDoc on every function. Zero minification, zero transpilation. |
| No build step → submitted ZIP IS the source | ✅ Pass | The release zip in `dist/` contains the same files Mozilla's reviewer would `Load Temporary Add-on…` directly. |
| Build dependencies documented | ✅ N/A | No build dependencies (vanilla JS, no npm). |

### 4. Development Practices

| Check | Status | Notes |
|---|---|---|
| No remote code | ✅ Pass | All code shipped in the extension package. No `eval`, no `Function()` from strings, no remote `<script>` injection, no CDN imports. |
| No obfuscation | ✅ Pass | All identifiers human-readable; no name-mangling. |
| Performance | ✅ Pass | Content script is `run_at: "document_idle"`; iframe is lazily injected only on first Alt+K press. Background SW is hotkey-driven, idle otherwise. |
| Doesn't relax web security | ✅ Pass | We don't modify CSP, don't strip `Sec-*` headers, don't tamper with response headers. |
| Release versions of third-party libs only | ✅ Pass | Zero third-party libraries (project hard constraint). |

### 5. User Scripts API

| Check | Status | Notes |
|---|---|---|
| `userScripts` API usage | ✅ N/A | Not used. |

### 6. Data Collection and Transmission

| Check | Status | Notes |
|---|---|---|
| Search-term transmission to third parties | ✅ Pass | Never. The query string is filtered locally against the bundled `assets/index.json` or the per-tenant IDB cache. |
| Browsing-activity transmission | ✅ Pass | None collected, none transmitted. |
| Personal-data opt-in before transmission | ✅ Pass | The "Build cache" button click IS the explicit user gesture. No autofetch; nothing fires without a user click. |
| Encryption for remote transport | ✅ Pass | All API requests are HTTPS to `https://<tenant>.zendesk.com/api/v2/*`. Manifest restricts to `https://` only. |
| First-party only | ✅ Pass | API requests go to the user's own Zendesk tenant origin (same origin as the cookies they're sent with). No third-party endpoints. No analytics provider. No telemetry. |

### 7. Monetization

| Check | Status | Notes |
|---|---|---|
| Advertising / affiliate / paywall / crypto | ✅ Pass | None of the above. MIT-licensed free add-on. |

### 8. Security, Compliance and Blocking

| Check | Status | Notes |
|---|---|---|
| Permission scope justification | ✅ Pass | `host_permissions: ["https://*.zendesk.com/*"]` is the minimum needed to inject the content script + make tenant API calls. No `tabs` permission requested (works without it because we have host coverage and only read `tab.id`). No `storage`, `cookies`, `webRequest`, `bookmarks`, etc. |
| Excessive permissions | ✅ Pass | Single permission scope; documented in code comments and README. |

---

## Distribution Agreement obligations

| Section | Obligation | Status |
|---|---|---|
| §2 Account | Maintain a Mozilla account; disclose accounts on request | 🧑 Human owns at submission |
| §5(a) Accuracy | Truthful descriptions; no false Mozilla endorsement | ✅ Manifest description is accurate |
| §5(b) Support | Provide reasonable user support | ✅ GitHub issues channel (linked from `homepage_url` in manifest) |
| §5(c) IP rights | Hold copyright/trademark/patent rights to distribute | ✅ Original work, MIT-licensed; trademark disclaimer added |
| §5(d) Export compliance | Comply with applicable export laws | ✅ Pure UI tool, no controlled tech |
| §6 License grant | Grant Mozilla rights to host/sign/promote | 🧑 Implicit on submission |
| §7(b) Removal grounds | Subject to removal for policy/agreement breach | ✅ N/A — currently compliant |

---

## Manifest hygiene fixes applied in this task

```diff
@@ extension/manifest.json
   "description": "Alt+K spotlight search for Zendesk Admin Center …",
+  "author": "Robert Schwarz",
+  "homepage_url": "https://github.com/robertschwarz/browser-extension-zendesk-admin-shortcuts",
+  "browser_specific_settings": {
+    "gecko": {
+      "id": "zendesk-admin-shortcuts@robertschwarz.io",
+      "strict_min_version": "121.0"
+    }
+  },
   "host_permissions": ["https://*.zendesk.com/*"],
```

Rationale:

- **`author`** — Mozilla expects developer attribution; lets the AMO listing pre-populate.
- **`homepage_url`** — Mozilla's §5(b) support obligation needs a discoverable channel; the GitHub repo (issues + PRs) is the support route.
- **`browser_specific_settings.gecko.id`** — fixed extension identity across releases. Format follows Mozilla's recommendation (`name@domain`). Without this, Firefox auto-generates a UUID per install, complicating the AMO listing/update flow.
- **`browser_specific_settings.gecko.strict_min_version: "121.0"`** — Firefox 121 is the floor for `background.service_worker` + `background.type: "module"` to work natively. We declare `scripts: ["background.js"]` for legacy compat too, but the ES-module imports inside `background.js` need 121+ either way (the SUMMARY for phase 6 documented this). Firefox <121 would fail at runtime; the strict_min_version makes that an install-time refusal instead.

Also added in this task:

- **README "Trademark notice" section** — explicit disclaimer of Zendesk affiliation, mitigating the §2 Content concern around third-party trademarks.

---

## Steps the human owns at AMO submission

These can't be done from the code/manifest — they happen on `addons.mozilla.org`:

1. **Listing description** — Mozilla allows up to 250 chars. Recommended copy:
   > Alt+K opens a spotlight overlay on any Zendesk page. Filter the bundled admin-page index, or type a prefix like `trigger:` / `macro:` / `view:` to search your tenant's configuration objects. 100% client-side, no server, no telemetry. Not affiliated with Zendesk, Inc.

2. **Privacy practices declaration** — at submission, AMO asks what data the extension collects. For us:
   - **Personal data:** none.
   - **Technical data:** none.
   - **User-interaction data:** none.
   - Tick "This add-on does not collect any of these types of data."

3. **Listing name convention** — Mozilla recommends `<Add-on name> for Firefox` for the AMO listing title (not the manifest `name`). Suggested AMO title: **"Zendesk Admin Shortcuts for Firefox"**. The manifest `name` stays as-is.

4. **Source code** — for MV3, AMO automatic review reads the submitted XPI. We have no minified or transpiled code, so no separate source-code archive upload is required. The submitted ZIP is the source.

5. **Screenshots** — the 5 README screenshots can be reused on the AMO listing.

6. **Categories / tags** — suggest `Productivity`, `Search Tools`, `Web Development`. Tag with `zendesk`, `productivity`, `keyboard-shortcuts`, `admin`.

---

## Risk register (low-priority follow-ups)

| Risk | Likelihood | Mitigation |
|---|---|---|
| Mozilla reviewer pushes back on the "Zendesk" name | Low | Trademark disclaimer in README + AMO listing description should suffice. Fallback: rename to "Admin Spotlight for Zendesk" if challenged. |
| `host_permissions: https://*.zendesk.com/*` triggers a manual review tier | Medium | Justification is plain in the manifest description and README — necessary for content-script injection + tenant API calls. Be ready to explain in the AMO submission "notes for reviewers" field. |
| Future Mozilla policy changes (e.g. new data classification taxonomy) | Low | Re-run this audit at each major release. |

---

## Files touched

```
M extension/manifest.json   (+8 lines: author, homepage_url, browser_specific_settings)
M README.md                 (+5 lines: trademark notice section)
A .planning/quick/20260506-firefox-amo-policy-review/{PLAN,SUMMARY}.md
```
