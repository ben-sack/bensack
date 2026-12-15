---
description: Read-only review of the diff and its affected boundaries
agent: plan
---

Review $ARGUMENTS or the current diff from a fresh reviewer's perspective. Read
AGENTS.md, the changed hunks and only the surrounding code and reference docs
the diff actually touches (e.g. ARCHITECTURE for lifecycle/routing, DESIGN for
visible changes). Do not review unchanged areas.

Check what applies: correctness, regressions, ownership/lifecycle and async
cancellation, saved-scene compatibility, performance, reduced motion,
responsiveness, approved art/contact continuity, and whether validation matches
the change's level (missing meaningful tests, or unnecessary broad ones).

Report actionable findings first with severity and file:line, then brief open
questions. If there are no findings, say so in one line. Read-only: do not edit,
approve visual decisions, alter fixtures or perform remote/release actions.
