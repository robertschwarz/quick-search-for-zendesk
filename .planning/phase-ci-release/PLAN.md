---
slug: ci-release-automation
status: implemented
created: 2026-05-06
branch: phase-ci-release-automation
---

# Phase — CI release automation

## Goal

When a PR is merged into `main`, GitHub Actions builds a `.zip` of `extension/` and publishes a GitHub Release tagged with the manifest version. Release notes are the merged PR's body. No npm, no build step, no manual ceremony.

## Why

Today every release is hand-rolled: bump `manifest.json`, repackage `extension/` into a zip, attach to a GitHub Release, paste notes. Error-prone, easy to forget, easy to ship the wrong files. Automating it is one ~50-line workflow file and removes a whole class of mistakes.

## Constraints

- Zero npm dependencies. Built-in `actions/checkout`, `gh` CLI, `zip` from `ubuntu-latest`.
- Workflow ≤ ~80 lines, readable in one sitting.
- Permissions: `contents: write` only. Standard `GITHUB_TOKEN`. No PATs, no secrets to provision.
- The zip's root must contain `manifest.json` directly (Chrome Web Store + AMO requirement). Achieve by `cd extension && zip -r ../out.zip .`.

## Tasks

- [x] **1.** Create `.github/workflows/release.yml`.
  - Trigger: `push` on `main`.
  - Single job, `runs-on: ubuntu-latest`, `permissions: { contents: write }`.
  - Step 1 — `actions/checkout@v4` with `fetch-depth: 0` (needed so `gh release` can resolve the merge commit's PR and so we can read git tags for idempotency).
  - Step 2 — Read version: `VERSION=$(jq -r .version extension/manifest.json)`. Fail loudly if empty / non-semver. Export as `TAG=v${VERSION}`.
  - Step 3 — Idempotency check: `if gh release view "$TAG" >/dev/null 2>&1; then echo "release $TAG exists, skipping"; exit 0; fi`. Use `GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}` env.
  - Step 4 — Build zip: `(cd extension && zip -r "../zendesk-admin-shortcuts-${TAG}.zip" . -x "*.DS_Store")`. Verify it contains `manifest.json` at root: `unzip -l <zip> | grep -E "^.* manifest.json$"`.
  - Step 5 — Resolve PR body + title for the merge commit: `PR_NUMBER=$(gh pr list --search "${{ github.sha }}" --state merged --json number -q '.[0].number')`. If found, fetch title + body via `gh pr view "$PR_NUMBER" --json title,body`. If not (direct push to main, no PR), fall back to commit subject for title and commit body for notes.
  - Step 6 — Create release: `gh release create "$TAG" "<zip>" --title "$TITLE" --notes "$BODY" --target "${{ github.sha }}"`.

- [x] **2.** Update `README.md` "Install" or add a small "Releases" section explaining: a PR merge to `main` whose `manifest.json` version is new auto-publishes a tagged GitHub Release with the PR body as release notes; existing versions are skipped (idempotent).

- [x] **3.** Add a short note in `docs/` (new `docs/release-process.md`) covering:
  - How to cut a release: bump `extension/manifest.json` version in a PR; merge that PR; the workflow does the rest.
  - What goes in the PR body — that's the release notes; write them user-facing.
  - How the idempotency check protects against re-runs.
  - How to manually publish if the workflow ever fails (the `gh` CLI commands the workflow runs are reproducible locally).

- [ ] **4.** Manual verification (one round-trip — happens after this PR merges):
  - Open a PR that bumps `extension/manifest.json` to `1.0.1` with a meaningful PR body. Merge it. Confirm:
    - Workflow run succeeds on Actions tab.
    - GitHub Releases shows `v1.0.1` with the PR title + body.
    - Asset on the release is `zendesk-admin-shortcuts-v1.0.1.zip`.
    - Unzipping the asset gives `manifest.json` at the root (not nested in `extension/`).
  - Open a no-op PR (e.g. README typo, no manifest version change) and merge. Confirm the workflow runs, finds the existing `v1.0.1` release, and exits cleanly without error.

## Acceptance criteria

1. `.github/workflows/release.yml` exists and is ≤ ~80 lines.
2. Merging a PR that bumps `manifest.json` version creates a GitHub Release with the correct tag, title, body, and zip asset.
3. The zip's root entry is `manifest.json` (verifiable with `unzip -l`).
4. Re-running the workflow on the same merge commit (or merging an unrelated PR with no version bump) does not error and does not duplicate the release.
5. `README.md` mentions the auto-release behavior; `docs/release-process.md` explains the contributor flow.
6. Zero new dependencies (no `package.json`, no npm install in the workflow).

## Out of scope

- Auto-publishing to Chrome Web Store / Mozilla AMO. Separate credentials, separate review processes, separate phase if/when needed.
- Code signing.
- Pre-release / beta channels.
- CI checks (tsc, lint) — separate workflow if added later.

## Risks / pitfalls

- **`gh pr list --search` flakiness.** The search index can lag a few seconds behind a merge. Mitigation: fall back to commit subject/body if no PR is found rather than failing.
- **Pushes that bypass PRs.** A direct push to `main` (e.g. emergency hotfix) won't have a PR body. Workflow falls back to commit message — acceptable.
- **Manifest version not bumped.** The idempotency check is the safety net: workflow runs, sees the release already exists, exits 0. No spurious failures.
- **Release notes containing GitHub-flavored markdown referencing private context.** Author's responsibility; documented in the contributor guide.
