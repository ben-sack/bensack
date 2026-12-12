# Development and agent operation

## Clean setup

Use Node **22** from `.nvmrc`; `engines.node`, Netlify and CI agree. The readiness
pass was validated on Node 22.22.2/npm 10.9.7. No application dependency was upgraded.
Netlify's build command repeats `npm ci` before building, so the final dependency
tree follows the lockfile even if the platform first restores an installation cache.

```sh
git clone https://github.com/ben-sack/bensack.git
cd bensack
nvm install
nvm use
npm ci
cp .env.example .env.local
npm run dev
```

The site opens at `http://localhost:3000`. `NEXT_PUBLIC_SITE_URL` is the public
canonical URL; production uses `https://sack.sh`. The archived ASCII location token
is optional. `NEXT_PUBLIC_*` is public bundle data, never a secret. The example
contains no credentials. Keep private provider credentials in the agent's personal
credential store, not `.env.example`, project config or Git.

## Validation

```sh
npm run check                   # typecheck + every Node unit/integrity test
npm run build                   # standard optimized Next build
npm run test:browser            # build, own production server, serial browser checks
# After an existing build (CI uses this):
npm run test:browser -- --skip-build
```

The browser runner uses Next's production CLI on a loopback-only OS-assigned port,
waits for a successful HTTP response, runs Home/Work, live Home ground-passage and
retained-Home lifecycle checks serially, and stops its server/process group even on failure or interruption.
Each check has a three-minute deadline; build/server startup have bounded deadlines.
It requires a compatible `.next` build when `--skip-build` is passed. It does not
attach to a user's existing server. Do not start another build against that same
`.next` directory during validation; use another worktree for concurrent work.

Chrome discovery supports macOS and Linux: `CHROME_PATH` overrides discovery;
otherwise macOS application locations and common Chrome/Chromium names on `PATH`
are tried. `GRAPHITE_CHROME` is retained as a legacy alias. The shared launcher
uses `--remote-debugging-port=0`, a fresh temporary profile and a loopback endpoint;
focused scripts no longer reserve global debugging ports. Startup stderr, RPC and
wait timeouts fail with diagnostics. Profiles are removed on close and signal exit.
Windows is not currently validated.

```sh
CHROME_PATH=/path/to/chrome npm run test:browser
# Linux container only if its sandbox cannot operate; opt in deliberately:
CHROME_NO_SANDBOX=1 npm run test:browser
```

No sandbox-disable flag is added by default. CI discovers the Chrome installation
on GitHub's Ubuntu runner through `PATH`. Linux CI passed during PR #3, including
the complete unit/integrity suite, build and production browser checks. Browser
layout assertions account for the site's reserved stable scrollbar gutter.

Logs, JSON status/timings and captures are ignored outputs beneath
`.screenshots/world-preview/runs/<timestamp>/`. `WORLD_ARTIFACT_DIR` overrides the
output root and is inherited by focused scripts. CI uploads reports/captures on
success and failure. Existing tracked `.screenshots/menu-*.png` files are visual
references; do not treat them as disposable output. Generated `*.tsbuildinfo` is
ignored and untracked; `typecheck` already disables incremental metadata writing.

Focused scripts still accept the base URL of a server you manage:

```sh
node scripts/world-home-traversal-browser.mjs http://127.0.0.1:3000
node scripts/work-world-browser.mjs http://127.0.0.1:3000 --production
# With a development server and inspector routes:
node scripts/work-entrance-browser.mjs http://127.0.0.1:3000   # Work divider entrance
node scripts/work-typography-browser.mjs http://127.0.0.1:3000 # compact Work typography (dev gate)
node scripts/world-depth-browser.mjs http://127.0.0.1:3000
node scripts/world-reading-exit-browser.mjs http://127.0.0.1:3000
node scripts/world-home-welcome-browser.mjs http://127.0.0.1:3000 # first-visit welcome + retained Home
# Against a production server (also part of npm run test:browser):
node scripts/world-home-retention-browser.mjs http://127.0.0.1:3000 retained --assert
node scripts/world-stock-driftwood-browser.mjs http://127.0.0.1:3000
node scripts/world-sketch-cadence-browser.mjs http://127.0.0.1:3000 --realtime=30
```

The unified animation workspace is at `/dev` in development, without URL flags;
`/world-preview` redirects there. In development, `/work` also has a collapsed
**Work entrance · dev** panel to replay, skip, pause, step or compare the
divider climb on the real Work page. In a phone-sized window it also reviews the compact
typography terrain: forced terrain, scale, perch, contact tuning, poses, route candidates
and a diagnostics overlay. Review UI/internal APIs are absent in production. Run the relevant focused scripts
when a subsystem changes; smoke checks alone do not validate every action, edited
layout, audible transition or physical device. Preserve the expected checks rather
than weakening them for new tooling. Integrity inventories and frozen vendor hashes
are part of `npm run check`; never auto-refresh them.

## OpenCode and switching providers

No OpenCode executable was preinstalled in the readiness environment. Configuration
and command discovery are checked with **opencode-ai 1.19.6 (V1)** in a temporary
installation. To use exactly that validated CLI without a global installation:

```sh
cd /path/to/bensack
npx --yes --package opencode-ai@1.19.6 opencode
```

Or install that version yourself with `npm install -g opencode-ai@1.19.6`, then run
`opencode` in the repository. Check `opencode --version` before changing versions.
The project uses V1 `permission` rules. Current V2 documentation uses a different
`permissions` format and the `opencode2` executable; do not mix the formats or
upgrade blindly. The moving public JSON schema describes V2. This project uses a
small local schema for its V1 permission subset, not a copy of the complete upstream
schema. Validate configuration and command loading with the actual V1 CLI:

```sh
opencode debug config --pure
```

This reads resolved configuration and discovers project commands without a model
request. It can include personal global settings; do not paste its full output
into Git or a public report. The readiness check uses isolated empty XDG directories.
No model/provider, credential, custom agent, plugin or MCP server is pinned in the
project. `AGENTS.md` is the shared persistent entry point for OpenCode and Codex.

Inside OpenCode:

```text
/connect        # connect OpenAI using your own permitted authentication
/models         # select an available OpenAI model
/connect        # connect Anthropic using your own permitted authentication
/models         # switch to an available Anthropic model in the same session
/verify         # run scoped validation and report actual evidence
/review         # read-only review from a fresh reviewer's perspective
/handoff        # update durable docs and record remaining work
```

Use the provider/model IDs shown by your installed CLI; availability/authentication
depends on your account. No live model call or account login is needed for repository
configuration validation. Before changing provider, run `/handoff` and keep the same
worktree. A new session/model should read `AGENTS.md`, the current docs, the diff and
the handoff; context-window/compaction differences mean chat history is not durable
project memory.

Routine project reads/edits and known local verification commands are allowed.
Unknown shell commands, destructive Git operations, remote pushes, GitHub release
actions, deployments and external-directory access prompt for approval. These are
tool-level checks, not a security sandbox: shell execution can have broader effects,
and global/user configuration can override project defaults. Inspect resolved
permissions, do not use `--auto` for releases, and apply the human approval rules in
`AGENTS.md` with every agent/provider.

Official versioned references: [V1 configuration](https://opencode.ai/v1/docs/config/),
[permissions](https://opencode.ai/v1/docs/permissions/),
[commands](https://opencode.ai/v1/docs/commands/),
[model selection](https://opencode.ai/v1/docs/models/).

## Handoff and release

Keep architecture/design decisions in their canonical docs; retain detailed
measurement artifacts as historical evidence. Handoffs should name the base/branch,
scope, actual checks, remaining tasks and approval status. Check `git status` before
and after validation; generated files must not change the tracked tree. CI currently
runs checks/build/browser smoke with read-only repository permissions. This readiness
branch is not authorization to push, merge, deploy or promote a feature.
