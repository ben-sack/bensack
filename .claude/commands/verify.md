---
description: Verify the scoped change at its validation level and report evidence
---

Follow AGENTS.md (validation levels, stopping conditions). Inspect `git status`
and the diff for $ARGUMENTS or the current change; preserve unrelated work.

1. Classify the diff L0–L3 and state the level and planned checks in one line.
2. Run only those checks: L0 diff review; L1 targeted tests plus typecheck when
   code changed; L2 `npm run check`, build and `--only` browser checks for the
   affected boundaries (look up check names in DEVELOPMENT.md); L3 broader
   suites only with stated justification. Reuse recorded passing results for
   unchanged code.
3. For visible changes, inspect one or two representative captures.

Report concisely: level, commands and pass/fail, failure excerpts (not full
logs), skips and limitations. Never refresh approved hashes/fixtures or weaken
assertions. Do not push, merge, deploy or promote experiments without authorization.
