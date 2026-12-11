---
description: Verify the scoped change and report evidence
---

Read AGENTS.md and docs/DEVELOPMENT.md. Inspect the current branch and diff for
$ARGUMENTS (or the current change). Preserve unrelated work. Run the appropriate
type, unit/integrity, production build and focused browser checks. For runtime,
UI or browser-tooling changes include the managed production smoke suite. Inspect
captures for visible changes. Report exact commands, actual results, failures,
skips and limitations. Do not refresh approved hashes/fixtures to make checks pass.
Do not push, merge, deploy or promote experiments without user authorization.
