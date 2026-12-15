# Agent entry point

sack.sh is a personal portfolio with a quiet illustrated world. Make scoped,
reviewable changes; preserve its minimal UI, approved artwork, organic character
behavior, performance and existing content. This file applies to every coding
agent, regardless of model or provider, and is the only required reading.

## Context: load what the task needs

Read code and docs on demand with targeted search and line ranges, not whole
trees. Consult a reference only when the task touches its area:

| Reference | Read when |
|---|---|
| [PROJECT_STATE](docs/PROJECT_STATE.md) | Changing shipped/experimental status, gates or approvals |
| [ARCHITECTURE](docs/ARCHITECTURE.md) | Shared runtime, routing, lifecycle, retention or module boundaries |
| [DESIGN](docs/DESIGN.md) | Visible appearance, movement, sprites or contact geometry |
| [DEVELOPMENT](docs/DEVELOPMENT.md) | Setup, browser suites/scripts, OpenCode config, release gates |

`docs/world-preview/` and `docs/handoffs/` are historical; open them only for a
specific question. Code and current docs win over old branch/deployment claims.

Stack: Node 22, npm, Next.js 13 Pages Router, React 18, TypeScript, Stitches,
Framer Motion, Howler; native canvas and dependency-free Chromium/CDP tooling.

```sh
npm ci && npm run dev
npm run check            # typecheck + unit + artwork/vendor integrity (fast)
node --test scripts/<name>.test.mjs            # one unit/integrity test
npm run build
npm run test:browser -- --skip-build --only=<check>[,<check>]  # focused; owns server + Chrome
```

## Validation levels

Pick the lowest applicable level. Levels are guides, not cumulative checklists.
For nontrivial work, state the level and planned checks in one line.

- **L0 Trivial** — copy, docs, labels, links, minor cosmetic tweaks. Diff review;
  a quick visual look if visible. No suites, builds or baselines.
- **L1 Scoped (default)** — an isolated component, animation, sprite, creative
  refinement or localized feature. Relevant targeted tests, `npm run typecheck`
  (or `check`) when code changed, representative visual check (one or two
  viewports). No broad suites, unrelated subsystems or profiling.
- **L2 Integration** — shared runtime, routing, physics, lifecycle, retention or
  cross-component behavior. `npm run check`, a production build, and `--only`
  browser checks for the affected boundaries. Expand only into touched boundaries.
- **L3 Critical** — architectural or dependency migrations, scheduler/memory
  redesign, reproducible widespread regressions. Full/extended suites and
  baseline comparisons as warranted. Justify the escalation before starting.

Tests are available capabilities, not obligations. Suite contents and focused
scripts are listed in DEVELOPMENT.md; look up only the ones you need.

## Stopping conditions

When the change is implemented and its relevant checks pass, stop. Do not:

- rerun checks after approval, or because a commit/merge/push/deploy was asked for;
- rebuild an unchanged tree or run unrelated suites for reassurance;
- create baseline builds without a concrete comparison to make;
- capture exhaustive screenshots or viewport permutations;
- chase incidental non-blocking findings or unreproducible one-offs (report them);
- start audits after a successful deployment.

Escalate only for a concrete failure, a material risk or an explicit request, and
explain the risk and proposed expansion before broadening scope. Keep environment
troubleshooting bounded; unrelated tooling issues are follow-up work.

Never weaken assertions, skip a genuinely required check silently, delete useful
coverage or change approved hashes/fixtures to make something pass. Separate
product regressions from pre-existing or environment failures.

## Token hygiene

- Summarize successful command output in a line; keep verbose logs in files
  (browser runs already write `.screenshots/world-preview/runs/`) and read only
  failure excerpts.
- Avoid repeated polling, redundant reads of unchanged code, large screenshot
  batches and subagents for work you can do directly.
- Completion summary: what changed, checks run and results, limitations,
  release status. No long reports.
- Update canonical docs only for durable architectural, behavioral or design
  decisions (with brief rationale). Task logs are not project state.

## Release

An authorized push/deploy is a release operation, not a new development phase.

- Reuse passing evidence for unchanged code. After merging newer `main`, inspect
  the incoming delta and conflict resolutions; recheck only affected boundaries
  (rebuild only if application code changed).
- CI (`.github/workflows/ci.yml`) runs check, build and the smoke suite on pushes
  and PRs; don't duplicate it locally without a reason. Netlify builds `main`
  independently (`netlify.toml`); a red CI run does not by itself block deploy,
  so check the Netlify deploy status rather than assuming.
- After deploy, confirm the published commit and the affected live page(s), then stop.
- Before building in a checkout where you started a dev server, stop it. After
  significant visible work, leave `npm run dev` running and report the URL/pages.

## Runtime and design invariants

- Home and preview share `WorldHome` and `runtime.mjs`; the living engine is live
  on Home. Keep inspectors/review APIs development-only and new experiments gated.
- Policy chooses intentions; navigation routes; physics/traversal own movement;
  activities and renderers choose approved poses. Preserve one update owner and
  scheduler, bounded memory, lifecycle cleanup and lazy asset admission.
- Preserve irregular quiet behavior, coherent sit/read/put-away/stand transitions,
  approved contact geometry, sprite proportions, pixel identity and shading.
- Do not rewrite frozen `lib/world/vendor/` modules or regenerate/edit approved
  sprite/manifest bytes without explicit artwork approval. Use adapter boundaries.
- Keep saved-scene formats/keys and backward compatibility, reduced motion,
  responsiveness, visibility/pause semantics and existing visual performance.
- Autonomous behavior must not persistently manipulate customized scenery.
- Only the active route advances simulation. Retained routes use the shared
  residency slot and the single budget in `lib/route-retention.mjs`; each
  environment owns its suspend/resume/dispose and fences late async work. Never
  retain a route or cache without a measured, bounded lifetime.
- Add a release gate only when a candidate must coexist with shipped behavior
  (gate lifecycle in DEVELOPMENT.md).

## Git and approvals

Inspect branch/status first. Preserve unrelated edits and untracked assets; never
stash, discard, overwrite or revert them. Use an isolated `codex/` branch or
worktree when needed. No machine paths, credentials or generated output in Git;
validation must leave no new tracked files.

Human authorization is required for visual design decisions, experimental
promotion, destructive operations, remote pushes/merges and production deploys
(main pushes trigger Netlify). Routine scoped implementation and local checks need
no extra approval. OpenCode permissions are guardrails, not a sandbox; never
bypass a prompt or auto-approve releases.

Done = scoped outcome implemented, diff reviewed, level-appropriate checks pass
(or blockers reported), visual decisions approved, durable docs current.
