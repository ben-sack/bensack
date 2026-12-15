---
description: Record only what another agent needs to resume
---

For $ARGUMENTS or the active task, inspect branch, `git status` and the diff.
Write a short `docs/handoffs/<task>.md` (create or update) containing only:

- base commit and branch/worktree;
- objective and current status (implemented / verified / approved / deployed);
- decisions not evident from the diff, with one-line rationale;
- validation level, checks run and results, known failures or skips;
- remaining tasks and pending approvals.

Do not restate the diff, paste logs or copy policy from AGENTS.md. Update
canonical docs (PROJECT_STATE, ARCHITECTURE, DESIGN) only for durable decisions.
No credentials or machine paths. Do not commit or publish unless requested.
