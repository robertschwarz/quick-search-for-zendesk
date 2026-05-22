# Release process

Releases are automated. Every merge into `main` triggers `.github/workflows/release.yml`, which builds a `.zip` of `extension/` and publishes it as a GitHub Release.

## How to cut a release

1. Open a PR.
2. In that PR (or a separate one before it), bump `extension/manifest.json`'s `"version"` field to the new release version (e.g. `1.1.0` → `1.1.1`). Use semver.
3. Write the **PR body** as if it were the release notes — this exact text becomes the GitHub Release body. User-facing tone, what changed and why, no internal jargon.
4. Merge the PR into `main`.
5. The workflow:
   - Reads the new version from `manifest.json`.
   - Builds `quick-search-for-zendesk-vX.Y.Z.zip` from a clean copy of `extension/` (manifest at the zip's root, ready for Chrome Web Store / AMO upload).
   - Resolves the merged PR's title + body and uses them as the Release title + notes.
   - Creates a GitHub Release tagged `vX.Y.Z` with the zip attached.

## Idempotency

If the version in `manifest.json` matches a release that already exists, the workflow exits cleanly without re-publishing. Two consequences:

- Merging a PR that doesn't bump the version (typo fixes, doc updates) is safe — no spurious release, no error.
- To re-publish a release you have to delete the tag + release on GitHub first, then merge again.

## Direct pushes to `main`

If a commit lands on `main` without a PR (emergency hotfix, etc.), the workflow falls back to the commit's subject as the Release title and the commit body as the notes. Functional but not as polished — prefer the PR flow.

## Manual release (workflow broken / urgent)

The workflow does only what `gh` CLI can do locally. If Actions is down:

```bash
VERSION=$(jq -r .version extension/manifest.json)
TAG="v$VERSION"
ZIP="quick-search-for-zendesk-${TAG}.zip"
(cd extension && zip -r "../$ZIP" . -x "*.DS_Store")
gh release create "$TAG" "$ZIP" --title "$TAG" --notes "..."
```

## What's NOT automated

- Chrome Web Store upload: still manual at <https://chrome.google.com/webstore/devconsole>. Upload the zip from the GitHub Release.
- Mozilla AMO upload: still manual at <https://addons.mozilla.org/developers/>.
- Code signing: not applicable (browser stores handle signing on submission).
- Pre-release / beta channels: not implemented.
