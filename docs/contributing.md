# Contributing

Issues and PRs welcome. Read this once before opening either.

## This is a public repo with public commits

Everything you write — code, comments, planning docs, commit messages, PR titles + bodies, GitHub Issue text — ships to the open internet immediately and is preserved in git history forever. Treat it that way.

**Never include in any file or commit:**

- Personal email addresses (yours or anyone else's). The author's MIT-license attribution in `LICENSE` is the only exception.
- Real Zendesk tenant subdomains (e.g. `acme.zendesk.com`, `internal-dev.zendesk.com`). Use placeholders: `your-tenant.zendesk.com`, `<tenant>.zendesk.com`, "a live tenant".
- API keys, OAuth tokens, session cookies, basic-auth strings, anything that authenticates anything.
- Real record names, IDs, group names, custom-role names, view names, ticket subjects — anything pulled from a live tenant. Use synthetic placeholders (`Trigger 123`, `<id>`, "an example trigger") or describe the shape without the value.
- Internal company links — Slack/Discord channels, Linear/Jira tickets, Notion pages, internal Confluence URLs.
- Local filesystem paths: `/home/<user>/...`, `/Users/<user>/...`, `/mnt/...`, `C:\Users\<user>\...`. Reference repo-relative paths only.
- Tenant-specific context that wouldn't make sense to anyone else: "the trigger I made yesterday for our SLA workflow", "the macro that fixes the bug in our Zendesk plan", etc. Generalize before committing.

This applies to **everyone**, including AI assistants generating code, plans, summaries, or commit messages on behalf of a contributor. If you're driving an AI session against this repo, the rule is your responsibility — the AI will follow your lead.

## If you accidentally commit something private

1. Don't push if you can avoid it. `git reset --soft HEAD~1`, fix, recommit.
2. If you've already pushed: open an issue / DM the maintainer. Force-pushing rewrites history but doesn't wipe it from forks, mirrors, or anyone's local clone. Treat any leaked secret as compromised — rotate it.

## Code rules

- **Vanilla JS + CSS only.** No npm modules, no bundler, no transpiler, no TypeScript compiler. JS files use `// @ts-check` + JSDoc as if TS strict mode were on. Sanity gate is `tsc --allowJs --checkJs --noEmit --strict` (run via `npx -p typescript`, no install required).
- **Stable DOM selectors only.** Zendesk's React + styled-components UI rotates class names every build. Use `data-test-id`, ARIA, `data-garden-id`, or attribute combinations. Never match on styled-components hashes.
- **No new dependencies.** Ever. The hard-constraints list in `CLAUDE.md` is the soul of the project.
- **Stay in scope.** A bug fix doesn't need surrounding cleanup. A doc update doesn't need a refactor.

## Planning artifacts

This repo uses GSD-style planning artifacts in `.planning/` (PROJECT.md, ROADMAP.md, phase plans, milestone summaries). Past decisions live there with their reasoning. **Planning docs are public too** — same rules above apply to anything you write into `.planning/`.

If you have GSD installed, the workflow is `/gsd-quick` for small fixes, `/gsd-plan-phase` + `/gsd-execute-phase` for larger work. If not, plain edits are fine — keep them small and aligned with `CLAUDE.md`.

## Releases

Auto-generated from PRs merged into `main`. See [`release-process.md`](release-process.md) for how to cut one. Your PR body becomes the public release notes — write it user-facing.
