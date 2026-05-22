// @ts-check
"use strict";

/**
 * Single-source-of-truth registry of Zendesk object types the spotlight
 * knows how to search.
 *
 * Each entry binds together everything that varies per type:
 *
 *   - **Prefix** the user types in the input (`trigger:foo` →
 *     `ROUTES.trigger`).
 *   - **Store name** for IndexedDB (`triggers`).
 *   - **Display label** for UI rows ("Trigger").
 *   - **List endpoint** for the build path (cursor-paginated).
 *   - **Count endpoint** for the rebuild precheck (cheap; lets the SW
 *     short-circuit when nothing has changed since last build).
 *   - **List response key** so the fetcher knows which top-level field
 *     to read records from (`triggers` array on a trigger response).
 *   - **Deep-link template** for navigation.
 *   - **Normalizer** that turns one Zendesk JSON record into the
 *     minimal `{id, name}` shape we cache. Returns `null` for any
 *     record whose shape doesn't match (corrupt, deprecated field
 *     names, etc.); the fetcher drops nulls silently rather than
 *     crashing the whole build.
 *
 * Adding a new object type = appending one entry to this map and
 * adding the matching store to `cache-db.js`'s `RECORD_STORES` +
 * bumping `DB_VERSION`. Nothing else in the codebase needs to know.
 *
 * URL templates use tenant-relative paths — the SW prepends
 * `https://<tenantHost>` at fetch time, the iframe prepends
 * `<protocol>://<host>` at navigation time. No protocol/host hardcoded
 * here; same-shape templates work for any tenant.
 *
 * Phase 9 (v1.1) introduced per-route opt-in for the `active` field:
 * participating routes (D-01) emit `{id, name, active}` so the spotlight
 * can render the inactive treatment locally; non-participating routes
 * (groups, sla_policies, custom_roles, dynamic_content) emit the bare
 * `{id, name}` shape unchanged. The `active?:` optionality on
 * `ObjectRecord` keeps the two row shapes type-compatible.
 */

/**
 * Minimal cached shape. Two-or-three keys, by design — `cache-db.js`
 * enforces the same shape via its `ObjectRecord` typedef. The optional
 * `active` field (Phase 9, D-04) is only emitted by participating route
 * normalizers (D-01); non-participating routes return `{id, name}` with
 * no `active` key.
 *
 * @typedef {Object} ObjectRecord
 * @property {number} id
 * @property {string} name
 * @property {boolean} [active]
 */

/**
 * Per-route binding. The fields are independent — each can change
 * without affecting the others — but they all live in one entry so
 * adding a new type is a single object literal.
 *
 * @typedef {Object} ObjectRoute
 * @property {string} prefix
 *   What the user types before the colon. Lowercase, alphanumeric.
 *   Must be unique across the map.
 * @property {string} type
 *   IDB store name. Matches `cache-db.js`'s `RECORD_STORES`. Must be
 *   unique across the map.
 * @property {string} label
 *   Singular human-readable name. Used in the build button ("Build
 *   trigger cache") and progress row ("Building trigger cache…").
 * @property {string} listKey
 *   Top-level JSON key the list endpoint puts records under. Triggers
 *   responses look like `{ triggers: [...], meta: {...} }`, so
 *   `listKey: "triggers"` for that route.
 * @property {(cursor: string | null) => string} fetchUrl
 *   Builds the tenant-relative list URL. Cursor pagination: pass `null`
 *   for the first page, the previous response's `meta.after_cursor` for
 *   subsequent pages. Caller stops walking when `meta.has_more === false`.
 * @property {string | null} countUrl
 *   Tenant-relative URL whose response includes a top-level `count`
 *   field. Used for the rebuild precheck. Set to `null` for any future
 *   route that doesn't expose a cheap count — the SW falls back to
 *   "always rebuild" for those.
 * @property {(id: number) => string} deepLink
 *   Builds the tenant-relative admin path for a record. Caller
 *   (page-side `content.js`) prepends protocol + host.
 * @property {(raw: unknown) => ObjectRecord | null} normalize
 *   Validates one raw record from the list response and returns the
 *   minimal `{id, name}` row (participating routes also append
 *   `active: boolean`, fail-closed per D-03). Returns `null` if the
 *   shape is wrong; the fetcher silently drops those.
 */

/**
 * Normalize a record whose human-facing name lives in the `title`
 * field. Most Zendesk "rule" endpoints (triggers, automations, macros,
 * views, SLA policies, ticket/user/org fields) follow this shape.
 *
 * Validates `id` is a number and `title` is a string; returns `null`
 * for any other shape so the fetcher silently drops malformed rows.
 *
 * @param {unknown} v
 * @returns {ObjectRecord | null}
 */
const normalizeTitled = (v) => {
  if (v === null || typeof v !== "object") return null;
  const o = /** @type {{ id?: unknown, title?: unknown }} */ (v);
  if (typeof o.id !== "number") return null;
  if (typeof o.title !== "string") return null;
  return { id: o.id, name: o.title };
};

/**
 * Normalize a record whose name is already in the `name` field —
 * groups, ticket forms, schedules, custom roles, dynamic content
 * items.
 *
 * @param {unknown} v
 * @returns {ObjectRecord | null}
 */
const normalizeNamed = (v) => {
  if (v === null || typeof v !== "object") return null;
  const o = /** @type {{ id?: unknown, name?: unknown }} */ (v);
  if (typeof o.id !== "number") return null;
  if (typeof o.name !== "string") return null;
  return { id: o.id, name: o.name };
};

/**
 * Extract the boolean `active` flag from a raw record, fail-closed per
 * D-03. Returns `true` for any non-strict-boolean — including missing,
 * `null`, `undefined`, stringy `"true"` / `"false"`, or numeric `0` / `1`.
 *
 * Rationale: a Zendesk API shape regression that drops `active` (or
 * starts emitting a stringly-typed value) should leave the row usable
 * for navigation instead of silently hiding it behind the inactive
 * treatment. The user can still jump to the record from the spotlight
 * even if the cached state is mildly stale.
 *
 * Only meaningful for routes that opt into the participating set (D-01);
 * non-participating normalizers don't call this helper.
 *
 * @param {{ active?: unknown }} o
 * @returns {boolean}
 */
const pickActive = (o) => {
  if (o.active === true) return true;
  if (o.active === false) return false;
  return true;
};

/**
 * Same shape rules as `normalizeTitled`, plus an `active: boolean` field
 * extracted via `pickActive`. Used by participating routes whose
 * human-facing name lives in `title` (triggers, automations, macros,
 * views, ticket/user/org fields).
 *
 * @param {unknown} v
 * @returns {ObjectRecord | null}
 */
const normalizeTitledActive = (v) => {
  if (v === null || typeof v !== "object") return null;
  const o = /** @type {{ id?: unknown, title?: unknown, active?: unknown }} */ (v);
  if (typeof o.id !== "number") return null;
  if (typeof o.title !== "string") return null;
  return { id: o.id, name: o.title, active: pickActive(o) };
};

/**
 * Same shape rules as `normalizeNamed`, plus an `active: boolean` field
 * extracted via `pickActive`. Used by participating routes whose name
 * already lives in `name` (ticket forms).
 *
 * @param {unknown} v
 * @returns {ObjectRecord | null}
 */
const normalizeNamedActive = (v) => {
  if (v === null || typeof v !== "object") return null;
  const o = /** @type {{ id?: unknown, name?: unknown, active?: unknown }} */ (v);
  if (typeof o.id !== "number") return null;
  if (typeof o.name !== "string") return null;
  return { id: o.id, name: o.name, active: pickActive(o) };
};

/**
 * Cursor-paginated fetchUrl builder. Zendesk's cursor-pagination
 * scheme: first page passes `page[size]=N`; subsequent pages add
 * `page[after]=<cursor>` from the previous response's
 * `meta.after_cursor`. The `[]` brackets must be percent-encoded
 * since they're reserved characters in URL query strings.
 *
 * @param {string} basePath
 *   Tenant-relative path including `.json` and any extra params
 *   already URL-encoded (e.g. `?access=shared`).
 * @returns {(cursor: string | null) => string}
 */
const cursorPaginated = (basePath) => {
  const sep = basePath.includes("?") ? "&" : "?";
  return (cursor) =>
    cursor === null
      ? basePath + sep + "page%5Bsize%5D=100"
      : basePath +
        sep +
        "page%5Bsize%5D=100&page%5Bafter%5D=" +
        encodeURIComponent(cursor);
};

/**
 * Unpaginated fetchUrl builder. The endpoint returns the full list in
 * a single response with no `meta.has_more`, so the caller's loop
 * stops after page 1 regardless of what we pass for `cursor`.
 *
 * @param {string} basePath
 * @returns {(cursor: string | null) => string}
 */
const unpaginated = (basePath) => () => basePath;

/**
 * The full route registry.
 *
 * Deep-link templates below are written from current Admin Center URL
 * conventions. Any 404 surfaced during phase-7 manual verification is a
 * signal that Zendesk has renamed a route — update the template here
 * and only here; nothing else in the codebase hardcodes admin paths.
 *
 * @type {Readonly<Record<string, ObjectRoute>>}
 */
export const ROUTES = Object.freeze({
  trigger: {
    prefix: "trigger",
    type: "triggers",
    label: "trigger",
    listKey: "triggers",
    fetchUrl: cursorPaginated("/api/v2/triggers.json"),
    countUrl: "/api/v2/triggers.json?per_page=1",
    deepLink: (id) => "/admin/objects-rules/rules/triggers/" + String(id),
    normalize: normalizeTitledActive,
  },
  automation: {
    prefix: "automation",
    type: "automations",
    label: "automation",
    listKey: "automations",
    fetchUrl: cursorPaginated("/api/v2/automations.json"),
    countUrl: "/api/v2/automations.json?per_page=1",
    deepLink: (id) => "/admin/objects-rules/rules/automations/" + String(id),
    normalize: normalizeTitledActive,
  },
  macro: {
    prefix: "macro",
    type: "macros",
    label: "macro",
    listKey: "macros",
    fetchUrl: cursorPaginated("/api/v2/macros.json"),
    countUrl: "/api/v2/macros.json?per_page=1",
    deepLink: (id) =>
      "/admin/workspaces/agent-workspace/macros/" + String(id),
    normalize: normalizeTitledActive,
  },
  view: {
    // Filter to shared views — personal views aren't reachable by
    // other admins, so caching them would just bloat results with
    // no-op rows.
    prefix: "view",
    type: "views",
    label: "view",
    listKey: "views",
    fetchUrl: cursorPaginated("/api/v2/views.json?access=shared"),
    countUrl: "/api/v2/views.json?access=shared&per_page=1",
    deepLink: (id) =>
      "/admin/workspaces/agent-workspace/views/" + String(id),
    normalize: normalizeTitledActive,
  },
  group: {
    prefix: "group",
    type: "groups",
    label: "group",
    listKey: "groups",
    fetchUrl: cursorPaginated("/api/v2/groups.json"),
    countUrl: "/api/v2/groups.json?per_page=1",
    deepLink: (id) => "/admin/people/team/groups/" + String(id),
    normalize: normalizeNamed,
  },
  sla_policy: {
    // SLA policies endpoint is unpaginated — full list returns in one
    // response. No `countUrl` => always full rebuild, but the list is
    // tiny (typically <10 policies) so the cost is negligible.
    //
    // Deep-link path uses Zendesk's `/edit-policy/sla/<id>` structure,
    // not the `/slas/<id>` shape other rule types use. Verified against
    // a live tenant 2026-05-05.
    prefix: "sla_policy",
    type: "sla_policies",
    label: "SLA policy",
    listKey: "sla_policies",
    fetchUrl: unpaginated("/api/v2/slas/policies.json"),
    countUrl: null,
    deepLink: (id) =>
      "/admin/objects-rules/rules/slas/edit-policy/sla/" + String(id),
    normalize: normalizeTitled,
  },
  ticket_form: {
    prefix: "ticket_form",
    type: "ticket_forms",
    label: "ticket form",
    listKey: "ticket_forms",
    fetchUrl: unpaginated("/api/v2/ticket_forms.json"),
    countUrl: null,
    deepLink: (id) =>
      "/admin/objects-rules/tickets/ticket-forms/edit/" + String(id),
    normalize: normalizeNamedActive,
  },
  ticket_field: {
    prefix: "ticket_field",
    type: "ticket_fields",
    label: "ticket field",
    listKey: "ticket_fields",
    fetchUrl: unpaginated("/api/v2/ticket_fields.json"),
    countUrl: null,
    deepLink: (id) =>
      "/admin/objects-rules/tickets/ticket-fields/" + String(id),
    normalize: normalizeTitledActive,
  },
  user_field: {
    prefix: "user_field",
    type: "user_fields",
    label: "user field",
    listKey: "user_fields",
    fetchUrl: unpaginated("/api/v2/user_fields.json"),
    countUrl: null,
    deepLink: (id) =>
      "/admin/people/configuration/user_fields/" + String(id),
    normalize: normalizeTitledActive,
  },
  organization_field: {
    prefix: "organization_field",
    type: "organization_fields",
    label: "organization field",
    listKey: "organization_fields",
    fetchUrl: unpaginated("/api/v2/organization_fields.json"),
    countUrl: null,
    deepLink: (id) =>
      "/admin/people/configuration/organization_fields/" + String(id),
    normalize: normalizeTitledActive,
  },
  custom_role: {
    prefix: "custom_role",
    type: "custom_roles",
    label: "custom role",
    listKey: "custom_roles",
    fetchUrl: unpaginated("/api/v2/custom_roles.json"),
    countUrl: null,
    deepLink: (id) => "/admin/people/team/roles/" + String(id),
    normalize: normalizeNamed,
  },
  dynamic_content: {
    // Dynamic content lives outside the `/admin` tree — its editor
    // path is the bare `/dynamic_content/items/<id>`, no `/admin`
    // prefix.
    prefix: "dynamic_content",
    type: "dynamic_content",
    label: "dynamic content item",
    listKey: "items",
    fetchUrl: cursorPaginated("/api/v2/dynamic_content/items.json"),
    countUrl: "/api/v2/dynamic_content/items.json?per_page=1",
    deepLink: (id) => "/dynamic_content/items/" + String(id),
    normalize: normalizeNamed,
  },
});

/**
 * Look up a route by user-typed prefix. Returns `undefined` for any
 * unknown prefix — caller falls through to the static admin index
 * search for those.
 *
 * @param {string} prefix
 * @returns {ObjectRoute | undefined}
 */
export const findRoute = (prefix) => ROUTES[prefix];
