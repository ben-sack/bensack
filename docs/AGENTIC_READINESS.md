# Agentic development readiness assessment

Scope: infrastructure, validation and provider-neutral context; no product redesign,
animation change, asset regeneration or experiment promotion. Base: main `99c02e4`.
Work is isolated on `codex/agentic-readiness`; the original dirty worktree, including
its local Craft prototype and duplicate/untracked assets, is preserved.

## Initial findings and baseline

| Area | Before | Resolution |
|---|---|---|
| Persistent context | No canonical agent entry point; release claims scattered across historical reports | Root AGENTS and linked architecture/design/state/development docs |
| Actual release state | Living Engine v2 already live, older reports still say preview-only | Current state documented; detailed reports clearly labeled historical |
| Runtime/setup | Node 20 in `.nvmrc`, Netlify and README; local working Node 22; missing referenced environment example | Node 22 everywhere, lockfile install instructions, public-only `.env.example` |
| CI | `npm install`, TypeScript and build; unit/integrity checks omitted | `npm ci`, complete `npm run check`, build, managed browser smoke and artifact upload; `contents: read` |
| Browser tooling | 19 duplicated macOS-only CDP bootstraps, another audio bootstrap, fixed debugging ports; old runner assumes an existing server | Shared CDP/session/portable launcher, dynamic ports, owned production server, serial deadlines, logs/captures and cleanup |
| Generated files | Tracked `tsconfig.tsbuildinfo`; three tracked menu screenshots | Metadata untracked/ignored; approved menu references retained; generated world captures remain ignored |
| Agent integration | No installed OpenCode/config/commands | Temporary pinned CLI compatibility validation, no global install or app dependency; provider-neutral permission config and three commands |

The unchanged clean lockfile install succeeded with Node 22.22.2/npm 10.9.7 on macOS.
Baseline: TypeScript, **153/153** unit/integrity tests, production build and existing
Home/Work production browser checks passed. The existing app/runtime/asset sources
are unchanged by this readiness pass. No framework/dependency version was changed;
the lockfile diff only adds the root Node engine declaration.

## Decisions

- AGENTS and current entry points hold durable knowledge; detailed reports and
  measurement JSON stay intact as history, with status annotations. No provider-
  specific copy of project architecture or design memory is introduced.
- Keep CDP and native Node facilities. A shared launcher discovers Chrome, owns an
  isolated profile and lets Chrome choose a debug port. Existing focused assertions
  are retained; the production runner manages the Next CLI and test process groups.
- Keep Node 22 a supported major across environments; dependency versions remain
  locked by `npm ci`. No browser automation dependency, custom agent, plugin or MCP
  service is introduced.
- Validate OpenCode with the actual published CLI, not the moving docs/schema.
  Version 1.19.6 rejects V2 `permissions`; the final V1 `permission` config is parsed
  successfully by that CLI. A small local schema covers the project's V1 permission
  subset, avoiding the incompatible moving V2 schema and CLI schema auto-insertion.
- No default model/provider or credentials are committed. Unknown shell actions,
  destructive Git, releases and external-directory access prompt; these are agent
  guardrails, not a sandbox or a substitute for human approval.

## Verification record

Final verification used a fresh standalone Git snapshot with no reused
`node_modules` or `.next`. `npm ci` installed the unchanged lockfile, followed by
`npm run check` and `npm run test:browser` (including its own production build).
The fresh snapshot's Git tree stayed clean. The managed server's reported address
no longer responded after the suite finished, confirming shutdown.

| Check | Actual result |
|---|---|
| Fresh dependency installation | Pass, Node 22.22.2/npm 10.9.7, unchanged package versions |
| TypeScript + unit/regression/integrity | Pass, 156/156 |
| Standard production build | Pass without a worker-count override |
| Managed production browser suite | Pass twice: Home, Work, live Home ground passages; fresh run also rebuilt |
| Focused coastal/alpine checks | Pass: depth/order, seated reading entry/cadence/stretch, autonomous and manual put-away/stand/native descent |
| Audio CDP event/lifecycle checks | Desktop and Chrome touch-emulation pass: lazy authorization, scene reversal, mute, visibility, navigation and missing-asset recovery |
| OpenCode config/command discovery | Pass with temporary pinned 1.19.6; no login, model call, default model or provider settings |
| Script syntax + current documentation links | Pass |
| Application/runtime/artwork diff | None; all original artwork/vendor integrity tests pass |
| Validation-generated tracked files | None; fresh verification Git status clean |
| Real Linux/Actions execution | Passed on Ubuntu/Node 22.23.5 in PR #3 after the approved release follow-up; see below |
| Physical-device/audio quality and authenticated provider switching | Not certified; manual/account-specific follow-up |

- Portable production smoke: Home, Work, live Home ground passages passed with
  no browser/runtime/asset failures; the owned loopback server and profiles closed.
- Full typecheck/unit suite: **156/156** pass, including all original integrity
  tests and new launcher discovery/isolation/startup-failure/timeout/cleanup tests.
- OpenCode 1.19.6 `debug config --pure`: all three commands discovered; no project
  model/provider configured; remote push and external access resolve to `ask`.
- Intermediate failures resolved: V2 config rejected by V1 as expected; the launcher
  timeout fixture initially depended on child startup speed and now verifies cleanup
  through the actual error's owned-profile evidence. No approved fixture/hash changed.

## Remaining limits and release boundary

This local host is macOS. Linux executable discovery is unit-tested, and the real
Ubuntu workflow subsequently passed during the approved merge follow-up.
OpenAI/Anthropic login and paid model requests were not made. The documented switch
procedure uses the installed CLI's provider catalog; account availability and context
limits vary. Windows is not a validated platform. Forced OS kills/power loss cannot
guarantee profile cleanup; ordinary close, startup failure, timeout and handled
interruptions are covered.

Focused subsystem scripts are preserved, not all exhaustively rerun. The final
record identifies the relevant subset exercised by this tooling pass. Headless
captures establish UI continuity but do not certify audible quality or physical
devices. Existing framework/dependency maintenance remains separate work; no upgrade
was bundled into this pass.

No remote push, merge, deployment, feature promotion or visual design approval is
authorized by this request. Review the local branch and approve publishing separately.

## Approved merge follow-up

The user subsequently authorized merging this pass. [PR #3](https://github.com/ben-sack/bensack/pull/3)
merged as `15e6d1d` after [Linux CI run 39](https://github.com/ben-sack/bensack/actions/runs/48743862286)
passed all 156 tests, the optimized build and all three production browser suites.
Initial Linux runs exposed classic/stable scrollbar-gutter assumptions in the old
macOS layout checks and a Chromium profile shutdown race. The harness now measures
the root CSS content box, keeps strict layout/overflow checks, requests graceful
browser shutdown before profile removal, and captures the original assertion on
failure. No application, artwork, vendor hash or approved fixture changed.
The same fixes also pass the macOS production browser suite. The branch cleanup
and preserved parallel work are recorded in [BRANCH_AUDIT.md](BRANCH_AUDIT.md).
