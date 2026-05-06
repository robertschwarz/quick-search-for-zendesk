# Milestones

## v3.0 — Object Search (shipped 2026-05-06)

**Phases:** 5, 6, 7 (3 phases). Tagged `v0.4.0`.
**Verified:** Chrome + Firefox 2026-05-06.

### What shipped

- **Phase 5 — Foundation.** `cache-db.js` (per-tenant IndexedDB wrapper with lazy schema upgrade) and `rate-limit.js` (30%-of-budget pacer). Dead-code-only, no UI surface.
- **Phase 6 — Triggers MVP.** End-to-end object search wired up: `trigger:` prefix, in-spotlight build button with live progress, deep-link navigation, "Last built" indicator, count-precheck rebuild path. Validated the build UX, prefix parser, SW↔iframe message protocol, deep-link template.
- **Phase 7 — Expand object types.** Eleven additional object types via `ROUTES` registry: `automation`, `macro`, `view`, `group`, `sla_policy`, `ticket_form`, `ticket_field`, `user_field`, `organization_field`, `custom_role`, `dynamic_content`. Tab-autocomplete on prefixes. Build-all utility row that sweeps every cache in one pass with live progress + "Last built X ago" indicator.

### Key decisions

- **Storage:** IndexedDB per tenant (`zas-cache:<hostname>`), one store per object type, two-key rows (`{id, name}`).
- **Auth:** session cookies (`credentials: "include"`); no API token setup.
- **Rate limit:** hardcoded 30% of 700 rpm (~286ms pacing). Browser CORS strips `X-Rate-Limit` headers, so probe-based capping was dropped after Phase 6 verification.
- **Channel:** `runtime.connect` ports for SW→iframe build streams (Firefox MV3 doesn't reliably broadcast `runtime.sendMessage` to extension iframes); request/response stays on `sendMessage`.
- **Prefix-or-static:** never mixed. `prefix:foo` searches only that one cache; bare input only searches the bundled admin index.
- **Canonical prefix names:** `automation` not `auto`, `dynamic_content` not `dc`, etc. Tab-autocomplete makes the longer names a single keystroke.

### Deferred / out of scope

- Tier-3 object types: webhooks, brands, apps. Need per-id deep-link verification before shipping.
- Schedules: API endpoint exists but no per-id admin URL — would be useless without deep-link.

### Quick tasks during v3

| Date | Slug | What |
|---|---|---|
| 2026-05-06 | `phase7-buildall-and-tabcomplete` | Build-all row visual rework (utility row instead of action card) + prefix tab-autocomplete (ghost overlay + Tab keymap). |

---

## v2.0 — Spotlight overlay (shipped 2026-05-04)

**Phases:** 1–4. Public OSS release. MIT licensed.

### What shipped

- **Phase 1 — Spotlight (Chromium).** Alt+K opens an iframe-resilient native-`<dialog>` spotlight that filters a bundled admin-page index. Full keyboard navigation. ARIA combobox.
- **Phase 2 — Maintainability refactor.** Decomposed monolithic `content.js` into ES modules; cross-browser runtime shim.
- **Phase 3 — Cross-browser.** Firefox verified. Safari deferred (works in theory via `safari-web-extension-converter`, untested).
- **Phase 4 — OSS release.** MIT LICENSE, README, clean repo layout, public repo set up.

### Post-milestone, pre-v3

Several substantial changes landed on `main` between v2 close and v3 start under the project's "minimal ceremony" preference:

- Iframe coverage fix for srced same-origin iframes (`d128224`).
- Full rearchitecture to MV3 commands API + extension-origin iframe modal (`34f02ea`); ~250 net LOC removed.
- Background-script cross-browser compat (`64c4fe8`); empty-state UX fixes (`d1abfab`); `*.zendesk.com` matches narrowed to exclude marketing/help-center subdomains.

---

## v1.0 — Cmd+K focus (abandoned 2026-05-04)

Wrong target — Zendesk's native Cmd+K is iframe-broken, so we'd have collided with it. Pivoted to Alt+K (v2 milestone). Artifacts archived at `.planning/milestones/v1/`.
