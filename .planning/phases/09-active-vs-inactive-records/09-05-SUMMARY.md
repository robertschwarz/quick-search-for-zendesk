---
phase: 09-active-vs-inactive-records
plan: 05
subsystem: ui
tags: [ui, controller, keymap, state, accessibility, phase-09]
requires:
  - extension/src/ui/listbox.js (Plan 04 — renderToggleRow + buildRow inactive flag + renderListbox inactiveFlags/inactiveCount params)
  - extension/src/data/object-search.js (Plan 03 — partitionByActive helper)
  - extension/src/data/object-routes.js (Plan 01 — ObjectRecord carries active?: boolean)
  - extension/src/data/cache-db.js (Plan 01 — DB_VERSION 2→3 destructive upgrade for participating stores)
provides:
  - spotlight.js module-scoped includeInactive boolean + open() reset
  - spotlight.js toggleRowVisible flag exposed via wireCombobox
  - spotlight.js PARTICIPATING_TYPES frozen registry (mirrors cache-db PARTICIPATING_STORES)
  - spotlight.js collectAllMatching helper for the includeInactive=true render path
  - combobox.js WireOpts + buildKeyContext plumbing for isToggleRowVisible + toggleIncludeInactive
  - keymap.js Alt+I handler with strict modifier guards + symmetric-suppression gate
affects:
  - .planning/phases/09-active-vs-inactive-records/09-UI-SPEC.md (Interaction Contract row replaced for option-a)
tech_stack:
  added: []
  patterns:
    - module-scoped state + open-reset (default-secure per dialog open)
    - render-derived visibility flag (toggleRowVisible) exposed via callback through wireCombobox into KeyContext
    - bare-letter dispatch + altKey guard for chord keymaps (prevents the typo-trap where typing `i` flips the toggle)
key_files:
  created:
    - .planning/phases/09-active-vs-inactive-records/09-05-SUMMARY.md
  modified:
    - extension/src/ui/spotlight.js
    - extension/src/ui/combobox.js
    - extension/src/ui/keymap.js
    - .planning/phases/09-active-vs-inactive-records/09-UI-SPEC.md
decisions:
  - Task 2 gate auto-selected option-a (Alt+I-only keyboard activation) per auto-mode workflow rule + plan-author recommendation. Task 1 had already shipped option-a code as the "until-decision-lands" default; reversing to option-b would have rewritten Task 1 and pulled in moveHighlight/collectRows/paintRow edits. Tradeoff: strict UI-SPEC reading of "Enter when keyboard-highlighted" replaced with Alt+I as the documented keyboard path; UI-SPEC updated to match.
  - Toggle row is rendered AFTER renderListbox and AFTER renderObjectMeta, then re-promoted to listbox.firstChild via insertBefore so the final top-to-bottom order is toggle → meta → result rows (UI-SPEC placement requirement).
  - collectAllMatching is a separate helper rather than a partitionByActive flag — keeps partitionByActive single-purpose and single-pass (D-11 invariant for the default-secure path).
  - Non-participating routes bypass partitionByActive entirely and stay on filterObjectItems — no `active` field to split on, and skipping the partition keeps the cost identical to v1.0.0 for groups/sla_policies/custom_roles/dynamic_content.
metrics:
  duration_minutes: 18
  completed: 2026-05-22
  tasks_completed: 3
  files_modified: 4
---

# Phase 09 Plan 05: Wire includeInactive + Alt+I in controller Summary

Wire all data + UI work from Plans 01, 03, and 04 into the live controller. Module-scoped `includeInactive` state in spotlight.js with open-reset (default-secure per D-08); toggle row rendered above the meta row when the route is participating and inactiveCount > 0; Alt+I bound in keymap.js with strict modifier guards + the D-13 symmetric-suppression gate. The decision checkpoint (Task 2) auto-selected option-a (Alt+I-only keyboard activation) so the listbox.js arrow-nav primitives stayed untouched; UI-SPEC updated to match. Human-verify checkpoint pending — see "Pending Verification" below.

## What Shipped

### extension/src/ui/spotlight.js

```javascript
// Top-of-createSpotlight: new registry + module-scoped state
const PARTICIPATING_TYPES = Object.freeze([
  "triggers", "automations", "macros", "views",
  "ticket_forms", "ticket_fields", "user_fields", "organization_fields",
]);
let includeInactive = false;
let toggleRowVisible = false;

// open(): reset on every dialog open (D-08)
includeInactive = false;
// (toggleRowVisible is render-derived; the immediate refilter("") into
//  renderStatic resets it to false naturally)

// New helper for the includeInactive=true render path
const collectAllMatching = (items, query) => { ... };

// renderStatic / renderControl / renderObject entry: defensive reset
toggleRowVisible = false;

// renderObject populated-cache branch (new shape):
const isParticipating = PARTICIPATING_TYPES.includes(route.type);
let rows, inactiveFlags, inactiveCount, showToggleRow;
if (isParticipating) {
  const partition = partitionByActive(cache.items, query, route);
  inactiveCount = partition.inactiveCount;
  showToggleRow = inactiveCount > 0;
  if (includeInactive) {
    const allMatching = collectAllMatching(cache.items, query);
    inactiveFlags = allMatching.map((it) => it.active === false);
    rows = allMatching.map((it) => wrapObjectItem(it, route));
  } else {
    inactiveFlags = undefined;
    rows = partition.active.map((it) => wrapObjectItem(it, route));
  }
} else {
  // Non-participating: bypass partition, stay on filterObjectItems
  inactiveCount = 0;
  showToggleRow = false;
  inactiveFlags = undefined;
  rows = filterObjectItems(cache.items, query, route);
}
filtered = rows;
toggleRowVisible = showToggleRow;
const emptyInactiveCount = includeInactive ? 0 : inactiveCount;
renderListbox(listbox, input, filtered, highlight, selectAt,
  "No matching " + route.label + "s", inactiveFlags, emptyInactiveCount);
let toggleLi = null;
if (showToggleRow) {
  toggleLi = renderToggleRow(listbox, {
    on: includeInactive,
    isHighlighted: false,                    // option-a: never highlighted
    onToggle: () => {
      includeInactive = !includeInactive;
      if (input !== null) refilter(input.value);
    },
  });
}
renderObjectMeta(listbox, { ... });
// Promote toggle row above meta row per UI-SPEC placement
if (toggleLi !== null) listbox.insertBefore(toggleLi, listbox.firstChild);

// wireCombobox plumbing: new isToggleRowVisible + toggleIncludeInactive
```

### extension/src/ui/combobox.js

WireOpts gains two new callbacks (`isToggleRowVisible`, `toggleIncludeInactive`); `buildKeyContext` forwards both onto the dispatched KeyContext.

### extension/src/ui/keymap.js

```javascript
// New handler in keyHandlers — bare-letter dispatch + altKey guard
i: (ctx) => {
  if (!ctx.event.altKey) return;
  if (ctx.event.ctrlKey || ctx.event.metaKey || ctx.event.shiftKey) return;
  if (!ctx.isToggleRowVisible()) return;
  ctx.event.preventDefault();
  ctx.toggleIncludeInactive();
},
```

KeyContext typedef extended with `isToggleRowVisible: () => boolean` and `toggleIncludeInactive: () => void`. File-level JSDoc updated to document the Phase 9 addition and the altKey-guard requirement.

### .planning/phases/09-active-vs-inactive-records/09-UI-SPEC.md

Interaction Contract row "Toggle row | Enter (when keyboard-highlighted) | Same as click" replaced with "Toggle row | Keyboard activation | Alt+I is the keyboard activation path (toggle row intentionally NOT in arrow-nav cycle — kbd hint signals shortcut, aria-pressed surfaces state to screen readers; Plan 05 scope reduction)". Component Inventory toggle-row "Interaction" bullet for Enter stripped to match.

## Task 2 Decision

**Auto-selected: option-a (Alt+I only for keyboard).**

Rationale:
- Auto mode active (`workflow.auto_advance = true`), per checkpoint protocol decisions auto-select the first/recommended option.
- Plan author's documented recommendation is option-a (smaller diff, lower regression risk on Phase 8 control-row + arrow-nav primitives, WCAG keyboard coverage met via Alt+I + aria-pressed).
- Task 1 had already shipped option-a code as the "until-decision-lands" default.

UI-SPEC follow-up edit committed in `c434ae8` per the resume-signal requirement.

## Commits

| Task | Hash    | Description |
| ---- | ------- | ----------- |
| 1    | 59e6f0f | feat(09-05): wire includeInactive state + toggle row in spotlight controller |
| 2    | c434ae8 | docs(09-05): UI-SPEC reflects option-a (Alt+I-only keyboard) for toggle row |
| 3    | bd76b6a | feat(09-05): bind Alt+I in keymap with symmetric-suppression gate |

## Verification

- `npx -p typescript tsc --allowJs --checkJs --noEmit --strict extension/src/ui/spotlight.js extension/src/ui/listbox.js extension/src/ui/combobox.js extension/src/ui/keymap.js extension/src/data/object-search.js extension/src/data/object-routes.js extension/src/data/cache-db.js extension/src/data/filter.js` → exit 0
- `npx -p typescript tsc --allowJs --checkJs --noEmit --strict extension/src/ui/keymap.js extension/src/ui/combobox.js extension/src/ui/spotlight.js` → exit 0
- `grep -c "if (!ctx.event.altKey) return;" extension/src/ui/keymap.js` → 1 (the guard line, no JSDoc duplicate)
- `grep "includeInactive" extension/src/ui/spotlight.js` → 6 hits (declaration, JSDoc, open-reset, render branches, toggle handler, wireCombobox plumbing)
- `grep "isToggleRowVisible" extension/src/ui/keymap.js extension/src/ui/combobox.js extension/src/ui/spotlight.js` → hits in all three files
- `grep "renderToggleRow" extension/src/ui/spotlight.js` → 2 hits (import + call site)
- `grep "PARTICIPATING_TYPES" extension/src/ui/spotlight.js` → 3 hits (JSDoc, declaration, usage in renderObject)
- `ObjectRecord` typedef in spotlight.js now imports from object-routes.js so `it.active === false` narrows cleanly under strict checks

## Deviations from Plan

**None for the implementation itself** — plan executed as written. One small adjustment to the local `/** @typedef {{ id: number, name: string }} ObjectRecord */` line at the top of spotlight.js: re-imported the `active`-bearing typedef from `object-routes.js` (Plan 01 output) instead of keeping the local two-key shape. The plan implicitly required this (the `it.active === false` narrow in `inactiveFlags` would otherwise fail strict checks) — treating as a Rule 3 blocking-fix rather than a deviation since the plan's `read_first` section pointed at the post-Plan-01 ObjectRecord shape as the source of truth.

## Pending Verification

Task 4 is a `checkpoint:human-verify` gate. The acceptance matrix exercises the full state machine on a live Zendesk page — schema migration, active-only default, toggle row visibility under all D-12 conditions, click + Alt+I activation paths, default-secure on reopen + backdrop dismiss, both themes, no extra API call. The orchestrator routes this to the user; awaiting "approved" signal.

## Worktree Note

Reset the worktree to the phase tip (`gsd/v1.1-cache-search-fixes`) at start so per-task commits land atop Plan 03's merge commit (`cdfc2d9`). Worktree branch `worktree-agent-aa982def` carries the three new commits — clean linear history off the phase tip.

## Self-Check: PASSED

- extension/src/ui/spotlight.js: FOUND
- extension/src/ui/combobox.js: FOUND
- extension/src/ui/keymap.js: FOUND
- .planning/phases/09-active-vs-inactive-records/09-UI-SPEC.md: FOUND (modified)
- Commit 59e6f0f: FOUND
- Commit c434ae8: FOUND
- Commit bd76b6a: FOUND
- tsc strict on touched files + transitive imports: exit 0
- altKey guard grep count: 1
