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

The site opens at `http://localhost:3000`. Use the exact host/port printed by
the server when reviewing an isolated worktree. In particular, a server bound to
`127.0.0.1` can coexist with another listener reached through `localhost`; verify
the served checkout before interpreting a regression. `NEXT_PUBLIC_SITE_URL` is the public
canonical URL; production uses `https://sack.sh`. The archived ASCII location token
is optional. `NEXT_PUBLIC_*` is public bundle data, never a secret. The example
contains no credentials. Keep private provider credentials in the agent's personal
credential store, not `.env.example`, project config or Git.

## Validation

Choose checks with [AGENTS.md's validation levels](../AGENTS.md#validation-levels)
(L0 docs/copy → L3 critical). Everything below is a reference catalogue of
available coverage, not a checklist: look up the checks the diff needs, prefer
`--only`, and reuse passing results for unchanged code.

```sh
npm run check                   # typecheck + every Node unit/integrity test
npm run build                   # standard optimized Next build
npm run test:browser            # build, own production server, serial browser checks
# After an existing build (CI uses this):
npm run test:browser -- --skip-build
```

The browser runner uses Next's production CLI on a loopback-only OS-assigned port,
waits for a successful HTTP response, runs the selected suite serially, and stops
its server/process group even on failure or interruption. Each check runs once
(no automatic retries); a failure does not hide later checks, and `report.json`
is checkpointed after every check. The default deadline is three minutes; long
checks declare their own bounded deadline in `scripts/browser/suites.mjs`.
A per-checkout lock rejects overlapping managed runs (never stolen automatically).
It requires a compatible `.next` build when `--skip-build` is passed. It does not
attach to a user's existing server. Do not start another build against that same
`.next` directory during validation; use another worktree for concurrent work.
Development and production runs cannot share one `.next`: run production first
or rebuild afterwards.

| Suite (`--suite=`) | Server | Contents / when |
|---|---|---|
| `smoke` (default, CI) | production | Home, startup readiness/failure races, Work, Home traversal, retained Home, feature isolation, Craft lifecycle (desktop), Craft sketchbook (links/keyboard, seed URLs, export, history, responsive layout, actor contact/suppression), creative studio (Craft contents/shelves, lazy playground directory, exhibit deep links/returns, sandbox persistence and route isolation, motion playback and pack admission, ASCII/arcade cleanup, reduced motion, 320/390 px), Between Worlds v0.1 frozen frames (five beats at 1280×800 and 390×844, run twice, against the per-platform recordings in `scripts/fixtures/between-worlds-v01-frames.json`: `darwin-arm64` local, `linux-x64` taken from CI's uploaded `observed.json`, since the swap beat's partial-alpha hand-over rasterizes up to 15 levels apart between them; `--update` re-records the current platform only, for an approved visual change). CI/PR default; reuse passing results for unchanged approved code |
| `production` | production | Dock/preview production, Craft lifecycle (mobile), retention matrix (widths/DPR/resize/reduced motion/history), combined route lifecycle (30 cycles), scroll policy. Select affected checks for lifecycle, route, scroll or Craft changes; full suite only for an identified broad risk or explicit request |
| `development` | `next dev` | Reliability, hover, dock replay, customization, responsive, behavior, coastal birds, dev isolation, late-pack suspension, Work entrance/typography. Select affected subsystems; not an automatic deployment step |
| `extended` | production | 50-cycle Home/Work retention, real 10-minute expiry, combined soak with real 125 s idle expiry (~30–40 min). Use when changed retention/memory behavior or unresolved growth warrants a soak, or when explicitly requested |

`--only=<name>[,<name>]` selects checks within the chosen suite (strict names).

Phase II.5 adds `creative-refinement-browser` to smoke: native petting, certified
small-step traversal, seated sequences, real playback pause/replay, touch/game
visibility semantics, sandbox composition isolation and all 18 reduced-motion
stills. `craft-lifecycle-browser` now exercises the complete `/craft/studies`
gallery; `craft-sketchbook-browser` checks that gallery's links plus the landing's
unchanged actor support. The shorter landing puts some static shelf captures
within the browser's native lazy-load distance; zero preview requests is no
longer a page-length invariant. Lazy markup and zero exhibit-engine admission
remain asserted.
The production tier also includes `creative-mobile-browser` for trusted scenery
drag, non-overlapping touch targets and short-landscape editing/Dock clearance.

Lifecycle hard budgets (asserted, not timing-based): zero draws from inactive
routes; one steady animation loop per active route (≤75 requests/s at 60 Hz, after
the pre-existing ~1 s Dock press transient); zero Craft callbacks while hidden,
inactive or offscreen; one Home and one Work runtime per residency generation; no
completed welcome or Work climb replay on ordinary return; hidden retained subtrees
inert; one canonical link; non-zero canvas backing stores only for the active
route plus the bounded Craft pool; Work and Craft artwork released after expiry;
no detached Craft gallery after leaving. Latency/memory figures are reported as
measured ranges, never asserted as machine-specific milliseconds. When a change
needs a performance comparison (L3, or a concrete regression question), compare
against an untouched baseline build in a separate worktree with the same
browser/viewport; otherwise no baseline is needed.

Chrome discovery supports macOS and Linux: `CHROME_PATH` overrides discovery;
otherwise macOS application locations and common Chrome/Chromium names on `PATH`
are tried. `GRAPHITE_CHROME` is retained as a legacy alias. The shared launcher
uses `--remote-debugging-port=0`, a fresh temporary profile and a loopback endpoint;
focused scripts no longer reserve global debugging ports. Startup stderr, RPC and
wait timeouts fail with diagnostics. Profiles are removed on close and signal exit.
Windows is not currently validated.

The Chrome launcher explicitly destroys its owned stderr pipe after termination:
a descendant can inherit that pipe and keep Node alive after the launcher exits.
The post-close 10 s watchdog remains as a fallback, preserving the script exit
code. Each focused session writes `teardown.json`; managed `report.json` embeds
`teardown.watchdogActivated` for each check (`null` if diagnostics were not
produced). Watchdog-assisted passes remain visibly distinguishable from normal
exits; assertion failures and runner deadlines still fail the check.

For listener attribution, add `--diagnostics` to the focused combined lifecycle
script, or set `LIFECYCLE_DIAGNOSTICS=1` in the managed production suite. This
records weak registration references and native CDP listener inventories by stack,
plus all live EventTarget listeners including property handlers. The combined soak
uses trusted CDP pointer input by default (after the cold Dock settles). Use
`--synthetic-input` only to reproduce historical DOM-click measurements: synthetic
clicks repeatedly attempt Howler unlock without granting browser audio activation,
accumulating suspended silent-source `ended` handlers.
The probe retains bookkeeping/stacks, so its heap/latency measurements are not
uninstrumented performance baselines. Image samples include duplicate URL counts
and per-image dimension estimates; those are not proof of duplicate native decode
surfaces.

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
# Lifecycle/performance (production server; page-level probes, also run on a baseline build):
node scripts/craft-lifecycle-browser.mjs http://127.0.0.1:3000 label --assert [--mobile]
node scripts/craft-equivalence-browser.mjs http://127.0.0.1:3000 label [--mobile]   # deterministic artwork hashes
node scripts/craft-sketchbook-browser.mjs http://127.0.0.1:3000 [--captures]       # Craft layout, study view, actor
node scripts/creative-studio-browser.mjs http://127.0.0.1:3000 [--captures]        # Craft shelves, playground and exhibits
node scripts/creative-refinement-browser.mjs http://127.0.0.1:3000              # native contextual takes, game pause, seeded stills
node scripts/creative-mobile-browser.mjs http://127.0.0.1:3000                  # trusted scenery drag and real touch targets, portrait/landscape
node scripts/graphite-exhibits-browser.mjs http://127.0.0.1:3000 [--captures]   # Garage & Control: trusted keys/touch, lifecycle, isolation
# Regenerate the exhibit previews from the real engines (review before committing):
node scripts/capture-craft-previews.mjs http://127.0.0.1:3000 [--only=control,garage]
node scripts/performance-lifecycle-browser.mjs http://127.0.0.1:3000 label [--baseline] [--mobile] [--idle]
node scripts/runtime-cold-browser.mjs <baseline-url> <candidate-url>               # alternating cold Home controls
# Repeated startup profiles + page-level metrics + timestamped Chromium frames:
node scripts/home-startup-browser.mjs <production-url> baseline
node scripts/home-startup-browser.mjs <production-url> candidate
# SSR shell, held movement/critical assets, failure, hidden/route/motion races:
node scripts/home-startup-regression-browser.mjs <production-url>
```

For a measured Phase II.5 comparison against an untouched production build:

```sh
node scripts/creative-studio-metrics.mjs <url> <label> [--mobile] [--runs=3]
node scripts/creative-studio-metrics.mjs <baseline-url> baseline --baseline --throttled --routes=/craft,/craft/playground/motion,/craft/playground/world
node scripts/creative-journey-metrics.mjs <url> <label> [--baseline] [--mobile]
node scripts/creative-review-sheet.mjs   # actual screenshot contact sheets; no new artwork
```

Run comparable measurements serially, without other browser checks/builds.
The throttled profile is 4× CPU, 80 ms latency, 200,000 B/s down and 100,000 B/s up.
Journeys record one-shot readiness, pending rAF requests, inactive canvas clears,
backing-store estimates and Image.decode admissions. They do not attribute native
decoded surfaces or prove long-term native-memory stability. Timing proxies and
short repeated journeys supplement, not replace, the existing lifecycle tests.

The startup regression is included in smoke. The startup measurement script uses
three fresh Chromium profiles per scenario (desktop, emulated mobile, throttled,
saved alpine, reduced motion, Work-first); desktop also measures warm refresh and
retained return. `STARTUP_SCENARIOS=desktop,alpine` narrows measurement profiles.
Throttled profiles use 80 ms latency, 200,000 B/s download, 100,000 B/s upload and
4× CPU slowdown. For startup-performance work, compare the same
viewport/cache/profile on an untouched build. Measurements report ranges/medians, never timing gates.
Frame-boundary DOM/canvas observations are not compositor presentation timestamps;
inspect the timestamped screencast frames alongside paint entries. All probes and
filmstrips remain in ignored `.screenshots/world-preview/home-startup/` (or the
provided `WORLD_ARTIFACT_DIR`); none are imported by the site.

The unified animation workspace is at `/dev` in development, without URL flags;
`/world-preview` redirects there. In development, `/work` also has a collapsed
**Work entrance · dev** panel to replay, skip, pause, step or compare the
divider climb on the real Work page. In a phone-sized window it also reviews the compact
typography terrain: forced terrain, scale, perch, contact tuning, poses, route candidates
and a diagnostics overlay. `/craft` has a collapsed **Craft entrance · dev** panel
(desktop widths) to replay the approved arrival A (*arriving at the studio*),
the instant seated fallback or the unchosen B (*drawn into existence*):
replay (bypassing the proposed once-per-session claim), pause, step, 1/½/¼ speed,
inspection and claim reset. The choice persists for the tab. `/dev/graphite-3d` (development only; production builds return 404) reviews
Blender-rendered Graphite vehicle packs from `public/graphite-3d/<vehicle>/` (a car picker switches between the 930 Turbo,
993 Carrera S and 993 Turbo packs, plus the 993 Turbo re-rendered at 0° camera elevation (`993-turbo-el0`, eye level for the Between Worlds 2D-to-3D transition; no contact shadow); `VEHICLES` in `lib/graphite-3d/lab.mjs` must name exactly the served packs) on the Garage's stage geometry: rendered
headings; wheel patches that roll and steer at every heading (6 phases over the 72° Fuchs period × 5 steer angles);
lamp (head, tail, brake) patches; a Blender body map (sprung weight and car-space position per pixel) that moves the
body on its suspension while the wheels stay planted (`lib/graphite-3d/compose.mjs`); an approved-993 overlay at
the same scale; and a drive mode (ground-plane bicycle steering; speed, pitch and engine shake from the 993's
`DYNAMICS.advance`, unchanged; body roll from lateral acceleration in the lab). Packs are built outside this
repo by the graphite-3d pipeline; `scripts/graphite-3d-pack.test.mjs` verifies them. `/craft/playground/between-worlds` is the Between Worlds
exhibit (public; its review controls and inspect API are development only; the preview is captured from `npm run dev` with `scripts/capture-craft-previews.mjs --only=between-worlds`): the approved departure v0.6 (`public/graphite-between-worlds/`) bridged into that pack
and a greybox street (`lib/between-worlds/`); `scripts/between-worlds.test.mjs` pins its assets and continuity. `/craft/playground/city` (development only) is Graphite City: three.js is imported only by `lib/graphite-city/game.mjs` after that page mounts; `scripts/graphite-city.test.mjs` pins the exported 993 GLB (`scripts/graphite-city/export_993_glb.py`) and the handling. Review UI/internal APIs are absent in production. Run the relevant focused scripts
when a subsystem changes; smoke checks alone do not validate every action, edited
layout, audible transition or physical device. Preserve the expected checks rather
than weakening them for new tooling. Integrity inventories and frozen vendor hashes
are part of `npm run check`; never auto-refresh them.

## Release gates

Add a temporary `*_PRODUCTION` gate only when an unapproved candidate must coexist
with shipped behavior; technical changes with no alternate product behavior need
none, and a flag never substitutes for resolving an unclear requirement.

1. Name the candidate, owner, shipped fallback, default and retirement condition;
   add it to `scripts/feature-governance.mjs` (the test checks exported
   `*_PRODUCTION` declarations against it).
2. Review through existing `/dev` or Work development tools, not new public URLs.
3. Pass deterministic, production, targeted lifecycle and accessibility checks.
4. Obtain human visual approval where applicable; record it in PROJECT_STATE.
5. Enable production only with scoped release authorization; verify the deployment.
6. Stabilize for roughly 7–14 days, adjusted for risk and actual usage; calendar
   time alone is not evidence.
7. Graduate only with production verification (including route return and reduced
   motion), relevant checks green, no unresolved material defect, no continuing
   need for the alternate behavior, and a known rollback deployment/commit.
8. Remove the gate, obsolete branch, governance row and obsolete release tests
   together. Keep safety fallbacks (e.g. Work's instant safe seat), development
   replay and saved-preference compatibility.

Gates are build-time: rollback means flipping the constant and redeploying, or
redeploying the previous commit.

World play (`WORLD_PLAY_PRODUCTION`, `lib/world/play-gate.mjs`) is on: Home's
scenery moves directly and the header keeps only "explore" plus the reserved
"edit scene" mark (scene switch, add and reset live in its panel). Rollback is
`false` + redeploy, which restores the header scene picker; development then
previews play with `?play=1` and a local production build with
`WORLD_PLAY_REVIEW=1 npm run build` (ignored on Netlify). Home checks select a
scene through `scripts/browser/home-scene.mjs`, which uses the header picker
when present and otherwise Tab-reveals the mark and uses its panel, so the same
checks run in either state. `world-play-browser` (production suite) checks desktop drag,
phone direct touch drag (touch events; a touch on scenery takes no default
action, so iOS never selects, shows a callout or pans from it), taps, no text
selection, and that Home scrolls only in short landscape and only from empty areas.

Explore (`EXPLORE_PRODUCTION`) is reviewed from a local production build with
`EXPLORE_REVIEW=1 npm run build` (ignored when `NETLIFY`/`CONTEXT` are set). Its
checks: `explore-browser` (production suite; gate-off isolation or, on a review
build, admission, exit/Back/Esc disposal, reduced motion, 390/320 px),
`explore-states-browser` (development suite; wind-down from each activity, both
scenes) and `node scripts/explore-parity-browser.mjs <main-url> <candidate-url>`
for gate-off parity against a main build. `node scripts/explore-handover-browser.mjs <url>
[--headed]` checks every frame from the press to the swap (intro shown, no
stylesheet or font reload, header unchanged, no whole-frame luma step) and, on a
dev server, the swap's continuity; `--headed` uses a real window and GPU.
Press-to-car timing: `node scripts/explore-start-browser.mjs <url> [--label=…]
[--profiles=fast4g,slow4g] [--widths=390,1440]` (cold cache, DevTools network
presets, 4× CPU; writes the requests before the hand-over, when the turn's
packs were in and any launch hold). Load order: the car's arrival needs only
the coast and city art; the turn reads the coast subsets of the SACK packs
(`public/graphite-coast/<scene>/`, ~5 MB per scene instead of ~44 MB;
pixel-identical slices built by `node scripts/build-coast-packs.mjs`, pinned by
`coast-packs.test.mjs`; rebuild them if a full SACK pack changes), which start
once the coast's art is in. A missing or incomplete subset falls back to the
full pack. The billboard's side render (el0 180°) loads after the view is ready
from a 71 KB sheet in the full sheet's geometry (same GPU sampling), full sheet as
fallback, and the
opening still holds at the launch, engine running, if the packs are not in. Rejected candidates are removed or archived with
rationale; deferred is not rejected.

City edges (`CITY_EDGES_PRODUCTION`, `lib/anime-city/edges-gate.mjs`) is on (Ben
approved it for everyone on 2026-12-21). Rollback: `false` + redeploy, which
leaves the home key as the only way out (the city's bounds are solid either way); development
then previews it with `?edges=1` (Home or the coast lab) and a local production
build with `CITY_EDGES_REVIEW=1 npm run build` (ignored on Netlify). Unit checks:
`node --test scripts/city-edges.test.mjs` (gate, solid bounds driven head-on and glancing,
no fade anywhere, offer dwell/hysteresis and "keep exploring", the way
out's timeline) and `node --test scripts/exit-stop.test.mjs` (the exit's soft
stop: no contact or rebound, stop distance, frame-rate independence, the pause
holding the car, "keep exploring" in place, no instant re-offer, other bounds
solid). The hand-back to Home:
`node scripts/explore-exit-browser.mjs <url> [--headed]` at 1440, 390 and pressed
during the first-visit welcome. On a development server it sweeps the entrance road
for white (paper share), places the car through the review APIs and compares the
coast's last frame with Home's first at the opening swap's bars. On a production
build (`--headed`: the car runs in real time) it drives to the door as a visitor
does (take the wheel, reset, trusted keys, full throttle into the exit,
retrying if traffic blocks a run), checks the card and that the car holds still
under it for 5.5 s with keys held (road band of the frame), "keep exploring" (car
in place, pressing on neither moves it nor re-offers, reversing away drives, the
city still coloured), re-offers after leaving and returning, takes the whole way
home in real time and checks the header unchanged, Home live with one canvas and
Andy settled.

`coast-story-browser` (production suite) exercises More Info through the tour
controls, checks the highlights, focus, pause, history, link targets and card
events, and captures the three stops. Run it directly with
`node scripts/coast-story-browser.mjs <url> [--headed]` for a local review.

## Handoff and release

Keep architecture/design decisions in their canonical docs; retain detailed
measurement artifacts as historical evidence. `/handoff` defines the handoff
contents. Check `git status` before and after validation; generated files must not
change the tracked tree.

CI runs `check`, build and the smoke suite on pushes to `main` and on PRs, with
read-only repository permissions, and uploads reports. Netlify builds and deploys
`main` itself (`netlify.toml`); nothing in the repository gates that deploy on CI,
so confirm the Netlify deploy status and published commit rather than inferring it
from CI. Release steps and stopping rules are in AGENTS.md.
