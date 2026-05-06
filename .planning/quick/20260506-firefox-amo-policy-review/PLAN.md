---
slug: firefox-amo-policy-review
status: in-progress
created: 2026-05-06
---

# Firefox AMO policy review

Audit `extension/manifest.json` + source against Mozilla's AMO add-on policies and the Firefox Add-on Distribution Agreement before submission.

## Approach

1. Fetch the two policy URLs (already done).
2. Walk each policy area against our extension's actual surface (manifest, network calls, data handling, source layout).
3. Distinguish:
   - **Pass** — already compliant.
   - **Apply now** — trivial fix landed in this quick task.
   - **AMO submission step** — paperwork the human owns at submission time.
4. Apply manifest hygiene fixes that Mozilla expects (author, homepage_url, gecko id, strict_min_version) + add a trademark disclaimer to the README.
5. Produce SUMMARY.md with the full audit table.

## Out of scope

- Actually submitting to AMO.
- Renaming the extension (using "Zendesk" descriptively is permitted; disclaimer covers the trademark concern).
- Any architectural change.
