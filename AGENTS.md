# Agent entry point

sack.sh is a personal portfolio with a quiet illustrated world. Make scoped,
reviewable changes; preserve its minimal UI, approved artwork, organic character
behavior, performance, and existing content. This file applies to every coding
agent, regardless of model or provider.

## Read first

- [Project state](docs/PROJECT_STATE.md): shipped behavior, experiments and limits.
- [Architecture](docs/ARCHITECTURE.md): module ownership and integration boundaries.
- [Design](docs/DESIGN.md): approved appearance, movement and asset constraints.
- [Development](docs/DEVELOPMENT.md): setup, browser checks and OpenCode operation.

These entry points describe current state; detailed `docs/world-preview/` reports
retain historical decisions and measurements. Follow code and current state over
old branch/deployment claims. Record durable decisions in the relevant entry
point, including rationale and validation, rather than relying on chat history.

## Stack and verification

Node 22, npm, Next.js 13 Pages Router, React 18, TypeScript, Stitches, Framer Motion,
Howler; native canvas and dependency-free Chromium/CDP regression tooling.

```sh
nvm use
npm ci
npm run dev                 # local development
npm run check               # TypeScript, unit and artwork/vendor integrity tests
npm run build
npm run test:browser -- --skip-build  # owns production server and Chrome lifecycle
```

`npm run test:browser` also builds first. Chrome/Chromium is required; use
`CHROME_PATH` if discovery fails. For runtime/UI/tooling changes, run the relevant
focused checks plus production smoke tests. Inspect captures for visible changes;
passing assertions do not replace human design approval. Report actual commands,
failures, skipped checks and limitations. Never change approved hashes, expected
fixtures or assertions simply to hide a failure.

## Proportionate validation and deployment

Validate the change during development; deployment is not a new validation
project. Choose checks from the actual diff and affected behavior.

- Reuse recorded passing results for unchanged code after the user approves it.
  Do not repeat builds, full-site suites or visual review merely because the next
  step is commit, merge, push or deploy. Documentation-only changes need a diff
  review, not application tests or a build.
- When integrating newer main, inspect the incoming changes and conflict
  resolutions. Recheck affected shared boundaries and rebuild if application
  code changed; unrelated upstream changes do not automatically require every
  suite to run again.
- Use focused browser checks (`--only`) for affected behavior. Full production,
  development and extended suites are escalation options for a concrete shared
  risk, unresolved regression or explicit user request, not routine release gates.
- Once the relevant checks pass and release is authorized, proceed with commit,
  merge, push and deployment. Verify the published commit and the affected live
  page(s); do not start another broad test campaign after deployment.
- Keep environment troubleshooting bounded. Prefer a known, quick workaround;
  treat unrelated browser, CI or tooling investigations as follow-up work rather
  than silently expanding the release. Explain any substantial proposed expansion
  and the specific risk it would resolve before undertaking it.
- Never ignore a relevant failure or weaken an assertion to release. Distinguish
  product regressions from pre-existing or environment failures, report concrete
  limitations, and block release only for an unresolved risk relevant to the
  approved change or a genuinely required check.

An instruction such as "looks good, push/deploy" means finish the approved
release using the evidence already collected. It does not request a fresh audit
of the entire site. CI may run its configured checks automatically; do not
duplicate them locally without a specific reason.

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
  environment owns its own suspend/resume/dispose and fences late async work.
  Never retain a route or cache without a measured, bounded lifetime
  (see `docs/ARCHITECTURE.md`, route lifecycle).
- Add a release gate only when a candidate must coexist with shipped behavior;
  follow the gate lifecycle in `docs/DEVELOPMENT.md` and keep gates, dev review
  tools, runtime policies and user preferences separate.

## Git, release and definition of done

Inspect branch/status first. Preserve unrelated edits and untracked assets;
never stash, discard, overwrite or revert them. Use an isolated `codex/` branch or
worktree when necessary. Do not add machine paths, credentials or generated output.

Human authorization is required for visual design decisions, experimental
promotion, destructive operations, remote pushes/merges and production deployment.
Main pushes can trigger Netlify deployment. Routine scoped implementation and local
verification may proceed within the user's request; request approval only for an
action that is not already authorized. OpenCode permissions are guardrails, not
an OS sandbox; never bypass an approval prompt or use auto-approve for releases.

Done means the scoped outcome is implemented, the diff is reviewed, appropriate
checks pass (or concrete blockers are reported), visual decisions are approved,
durable docs reflect reality, and validation leaves no new tracked generated files.
For handoff, record the base/branch, changed boundaries, decisions, commands/results,
remaining work and release authorization. Keep task logs separate from current
project state; do not commit one merely because a session ended.

After significant development work, finish validation, then leave a development
server running (`npm run dev`, in the background) from the working tree that
contains the change. Report its URL and the pages to review so the user can
inspect the result. Stop any server you started before building in the same
checkout (see Stack and verification); restart it once the build is done.
