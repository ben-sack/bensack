# Dock foreground welcome — iteration 04 integration

Review-only implementation. Nothing has been deployed or enabled on the homepage.
The packet verifier passed (`OK: 5 files verified`). Its README and handoff were
read in full; the approved standalone reference was opened in Chromium. The lab
is choreography evidence, not a production asset source.

## Preview

Run `npm run dev -- -p 3041`, then open
`http://localhost:3041/world-preview?entrance=1&seed=7`.
`entrance=1` automatically selects Living Engine v2. Add `autonomy=1` for its
separate existing inspector. The dedicated development `/world-preview` page now has a unified
[animation control panel](CONTROLS.md). Choose **Dock welcome** and press Play or
Replay; no URL flags are needed. Pause, single-frame stepping, slow playback,
direction/posture staging and readable diagnostics live in that panel. The old
floating debug box and temporary standalone Replay button have been superseded.

An explicit `entrance=1` preview always runs when opened or reloaded, even if Home
has already consumed its session entrance. It never reads or writes Home's session
claim. The actual homepage retains `claimEntrance`/`INTRO_KEY` and its once-per-session
semantics. Explicit replay uses Andy's actual live position; it does not require
her to remain near the dock. Tests also retain a separate, development-only mirrored
fixture for art review.

Both the flag and its controls are disabled in production builds; adding
`entrance=1` to `/` never enables it. The existing default text perch remains.

## Playback repair after integrated review

The first pass declined the user's real 981×1098 preview with `no clear
dock-to-ground corridor`, then showed the grounded actor. It incorrectly treated
background driftwood as a foreground wall and considered only a narrow landing
range. Replay also failed after ordinary life moved Andy away, or after a previous
Home session consumed the shared claim.

The repaired route searches both facings, three safe dock anchors and several
measured diagonal reaches. Driftwood stays behind the foreground human, as in the
existing approved ground-passage renderer. Landing support still uses the complete
physical collider list, with the actual engine's 6px radius plus 2px clearance.

After the diagonal, an entrance-owned `groundApproach` phase uses the existing
navigator, depth-route membership, seating step and single real physics tick to
approach Andy. A scoped `atWalkSpeed` execution parameter keeps this owned walk at
48px/s and restores ordinary native walking immediately afterward (including on
exceptions). It does not change manifests or global physics tuning. Existing
companion walking supplies a small natural turn when Andy is facing away; its
native five-pixel follow deadband is respected. Her original mode/gait is restored
in `finally`, and her wake/wag still run through the original controller.

`world-dock-replay-browser.mjs` covers the exact reported viewport, a previously
visited Home session, reload, and a genuinely distant Andy moved through actual
pointer navigation and native companion follow. It captures grip, peek, greeting,
diagonal walking, petting and the distant grounded approach without resetting Andy
to a nearby review fixture. Ground approach samples measure exactly 48px/s.

## Architecture and ownership

- `lib/world/dock-entrance.mjs` contains the finite presentation phase machine,
  pure screen-space path certification and analytic distance/scale sampler.
- `components/Dock.tsx` adds a read-only `data-world-dock` marker to the actual
  footer shell. No layout, controls, physics platform or magnification changes.
- `lib/world/runtime.mjs` dynamically loads the new controller only in flagged
  development preview, shares the behavior asset loader/cache, routes human
  rendering and one companion tick through entrance ownership, and provides
  lifecycle cancellation and opt-in review methods.
- `lib/world/traversal-config.mjs` gates the experiment and selects the existing
  v2 policy. `WorldHome.tsx` loads `WorldEntranceReview.tsx` only for that preview.

The canonical human is parked at the certified ground endpoint while a single
canvas presentation draws the climb/greeting/walk. Normal human rendering and
hover hit queries are suppressed during this ownership. There is no second actor,
DOM overlay, rAF, physics model, platform, general perspective navigator or world
scale mutation. Existing scenery is painted in its ordinary order, including
approved foreground-human/background-driftwood layering. Collision/visual trunk
bounds still constrain admission. Arrival commits normal support, zero velocity,
normal distance/elapsed/state, and removes the transient pose. Ground approach,
settle and pet each call the existing seating/physics execution once per simulation tick.

The ordinary arbiter remains protected throughout. The entrance uses a separate
instance of the existing expression controller with the same cached pack; it does
not request a competing ordinary greeting. Petting goes through `activity.request
('pet', world, dog)` and `activity.tick`, with normal Graphite selection. The
companion keeps its real controller and original saved follow/roam mode and gait.
A scoped temporary `stay` mode during each reserved tick prevents contact drift;
its original mode is restored in `finally`. Sit/lie/sleep recovery uses native
`standUp`/`wake` before contact, never a pose teleport. Sheltering, hopping or unrecovered companions remain protected. A facing-away
companion can turn through her ordinary short walking approach; an existing wag
finishes naturally during the climb/greeting before another pet can start.

After Ben's full recovery the entrance releases once. Its callback never calls
`dog.call()`. LivingPlanner continues its normal observation of the actual
`petTime` change and records the social cooldown. Andy finishes her remaining wag
in the normal controller. There is no scripted next destination or final hold.

## Actual unchanged artwork and controllers

| Use | Production sources |
| --- | --- |
| Climb and walking | `public/sprite-world/graphite/manifest.json`, `graphite/atlas.webp`; native manifest frame anchors |
| Turn and wave | `public/sprite-world/expression/manifest.json`, `expression/atlas.webp`; `lib/world/behavior/expression.mjs` `ExpressionController` and `ExpressionRenderer.drawFrame` |
| Human pet timing/admission/reward | `public/sprite-world/relaxation/manifest.json`; `lib/world/vendor/relaxation.mjs` through `seatableRelaxation` in `lib/world/modules.mjs` |
| Human pet rendering | `lib/world/vendor/graphite.mjs` `GraphiteRenderer.selection`; Graphite's `stand,squat1,petCrouch,petReach,petReach,petCrouch,squat1,stand` mapped from relaxation's nine-beat, 7fps execution |
| Andy wake, stand and wag | `public/sprite-world/dog/manifest.json`, `dog/atlas.webp`; `lib/world/vendor/companion.mjs` and `lib/world/companion-adapter.mjs` |

No lab HTML, embedded artwork, sprite pixels, approved manifest or frozen vendor
body was copied or changed. The runtime's existing light actor theme policy is
preserved. The relaxation atlas is not an extra entrance decode: approved
Graphite rendering maps the relaxation controller's timing as in production.

## Geometry and tuning

The bounded readiness loop samples only the footer shell every 100ms, after at
least 700ms, requiring 250ms of stable geometry and opacity > .99. It times out at
four seconds of simulation time. After admission, shell ResizeObserver/style
MutationObserver and viewport lifecycle events invalidate ownership. Shell
observers re-measure first (`reflow('dock')`): desktop hover magnification only
widens the centred shell and grows icons above it, so the presentation continues
while the shell is visible, its top edge is within .5 CSS px of admission and the
start point is still on the shell. Any other shell change, and every layout or
viewport change, ends it. Once Ben has left the dock (ground approach, settle,
pet) shell changes are ignored. Before this (2026-12-14) hovering the dock
mid-climb skipped Ben to the end of the welcome. There are
no continuous DOM reads in the active animation. Admission and abort recovery use
the complete scene geometry, including colliders temporarily deferred by editing
for the ordinary actor escape path. Copy/control avoid rectangles
are measured once per admission; the actual footer is excluded as the intended
foreground contact plane.

Both directions are evaluated. Dock root offsets of 35, 0 and 55px are tested
inside the straight span with 20px clearance from the rounded caps.
Candidates prefer a feasible endpoint 28px from Andy, or a short landing followed
by an ordinary grounded approach to her actual position. The fallback reach is
max(48px, 1.7 × actual gap), sampled at .6/.8/1/1.2 multiples. Signed reach must be
28px through max(180px, 2.2 × gap). The actual gap must be 6–90px; the 6px minimum is an explicit
integration departure from the illustrative lab's 24px slider floor, accommodating
the live desktop dock without moving either real plane. Paths check visible
bounds, 8px physical ground clearance, protected copy/control rectangles, scenery collider
visual bounds with margins, and weather at samples no more than 4px apart.

The straight diagonal is always 48 CSS px/s. Scale resolves linearly from 1.15 ×
world scale to exactly 1.0, while gait uses integrated inverse scale and the native
67.84px stride and `walk0,walk1,walk2,walk4,walk3,walk5` order. It never applies scale
twice. Invalid/zero paths are rejected. Climb durations are .25/.22/.55/.24/.26/
.32/.28/.45 seconds (2.57s total), followed by all twenty approved greeting beats
(4.36s). Ground settle is .22s; the pet finishes from real controller completion.

Production sprite contact is calibrated at 28px root separation, using the real
`petReach` hand against Andy's front chest. The lab's 36px spacing leaves a visible
hand gap with these assets and is intentionally not reused. The existing art can
read as a close nuzzle; it supplies no anatomical hand-lock or head-pet frame.

At 1250×900 the live gap is 41px; actual measured path values are in the browser
report. At 1250×630 the gap is 8.6px. There is no easing,
ballistic hop, endpoint snap upward or cadence after stopping.

## Lifecycle

Pointer or keyboard intent, editing, pause, reduced motion (including mid-entry),
unsafe weather, theme/scene changes, resize, visual viewport changes, hidden tab,
page departure and disposal release the entrance. Hidden tabs abort rather than
catch up. Skip revalidates current ground clearance and selects the nearest clear
support point if the reserved endpoint changed. A completely filled edited ground
uses ordinary fall/collision recovery instead of inventing support. Pending asset
promises carry a revision ticket and cannot reacquire ownership. During a pet,
cancellation delegates to relaxation's existing wake/cancel path. Foreign manual
goals created after interruption remain with ordinary navigation.

No entrance audio is added. Audio unlock, reduced-motion static/pause semantics,
keyboard navigation, dock controls and ordinary links remain available.

## Validation and evidence

The final integrated checks pass; results and performance comparison are below.
`DOCK-WELCOME-RESULTS.json` retains a compact checked-in summary. Screenshots and machine-readable traces
are under `.screenshots/world-preview/dock-welcome/` (ignored review artifacts).
Reproduce with:

```sh
python3 /Users/ben/Downloads/graphite-dock-welcome-04-handoff/verify.py
npm run check
node scripts/world-dock-replay-browser.mjs http://127.0.0.1:3041
node scripts/world-dock-entrance-browser.mjs http://127.0.0.1:3041
node scripts/world-dock-lifecycle-browser.mjs http://127.0.0.1:3041
node scripts/world-dock-evidence-browser.mjs http://127.0.0.1:3041
# Build with the development server stopped, or in an isolated copy:
npm run build
node scripts/world-dock-production-browser.mjs http://127.0.0.1:3040
```

Run the packet verifier with its own directory as cwd, as originally verified.
The production build was run in an isolated source/dependency copy at
`/private/tmp/dock-welcome-build` to preserve the review server. Stop the development
server before building in the same checkout, or use an isolated copy.

### Results

- Packet integrity: all five files pass, before implementation and again after it.
- Baseline: 153/153 deterministic tests and existing production Home/Work browser
  checks passed before changes.
- Final `npm run check`: TypeScript and 162/162 tests pass, including all existing
  asset/source integrity tests and nine deterministic entrance groups. These
  exercise mirrored geometry, variable dt/final partial steps, gait, real pet
  reward/controller timing, planner memory, all phase interruptions, readiness,
  stale decode, and production/default flag admission.
- Final isolated `npm run build`: passes, all 29 static pages generated.
- `world-dock-entrance-browser.mjs`: 31 real-time cases pass. Coastal/alpine × both
  facings show the actual production pet frame; the presentation/settle/pet phases yield
  to real pointer navigation. Pause, edit, hide, weather, theme, skip, hover, resize
  and mid-entry reduced motion release ownership without errors or asset failures.
- `world-dock-lifecycle-browser.mjs`: session/replay isolation, native keyboard Work
  navigation/disposal, moving/hidden and missing dock, blocked/late decode, blocked
  storage, and a persisted edited obstruction all pass. Complete geometry declines
  the obstruction even while ordinary physics temporarily defers that collider.
- Existing browser regressions pass: Living Engine v2, depth/reading activities,
  behavior/greeting/fetch, responsive layout, reliability, combined living/supported
  traversal, production Home/Work, production Home traversal, and ambience. Audio
  checks confirm no initial request/autoplay and no unlock from passive movement.
- The combined traversal browser test had a pre-existing assumption that every
  explicit read needs a fresh ascent. It failed identically on untouched HEAD.
  The test now also verifies a valid in-place read on the already occupied seat:
  unchanged root and unchanged traversal count. No traversal execution was changed;
  the corrected suite passes ascent/study/descent in both scenes/directions.
- Production query checks confirm no new entrance, review controls, inspector or
  expression atlas request on either Home or the preview route.

Browser-measured diagonal speeds span 47.999999999994–48.000000000004 CSS px/s.
Completed entrances restore scale exactly .5 (the unchanged normal world
scale), releases once, and leaves approximately 1.46–1.52 seconds of Andy's actual
wag. Ordinary planner snapshots contain one observed pet and social cooldown. The focused distant replay also verifies
ordinary grounded approach samples at exactly 48px/s.
At 1250×900 the coastal path is 91.678787px / 1.909975s. Andy's live position can
shorten another scene's route. At 1250×630 it is 82.449742px / 1.717703s.

| Stock coastal viewport | Result |
| --- | --- |
| 1250×630 | Complete entrance, greeting and production pet |
| 1250×900 | Complete in both facings; additional animated DPR 2 check |
| 981×1098, DPR 1.8 | Reported in-app viewport: complete, including visited-session reload and distant-Andy replay |
| 390×700, DPR 2 | Complete climb/greeting/walk; pet omitted when Andy has no physically clear 28px contact point beside the log |
| 320×700, 374×700, 667×700 | Complete welcome and production pet |
| 1400×520, 800×360 | Decline: dock/world gap outside the positive safe band |

These are deliberate, diagnosed fallbacks, not certification of every edited
layout. The 800×360 viewport retains the existing 400px minimum canvas height.

### First-pass startup comparison

Preserved first-pass fresh Chromium production samples at 1250×630; timing/heap are noisy and
are not a statistical performance claim. The invariant resource inventory is the
stronger check. No new scheduler, foreground DOM layer or sprite decode ships.

| Measure | Baseline | Integrated production |
| --- | ---: | ---: |
| Resource requests | 66 | 66 |
| Sprite/manifest requests | 39 | 39 |
| Sprite transfer bytes | 2,178,868 | 2,178,868 |
| Total transfer bytes | 2,667,589 | 2,667,247 |
| JavaScript transfer bytes | 233,869 | 233,527 |
| Navigation load sample | 50.0ms | 63.7ms |

### Evidence inventory

`.screenshots/world-preview/dock-welcome/results.json` contains phase histories,
plans, speed ranges, actual selected frames, world/companion state and planner
memory for all thirty-one cases. `replay-fix/results.json` covers the reported viewport/reload/distant-Andy repair.
`lifecycle.json`, `production.json`, and
`accessibility-dpr.json` cover faults, production gating/performance, initial
reduced motion and animated DPR 2. PNGs include grip, peek, greet, depth midpoint,
pet contact and handoff for every scene/facing, plus declined responsive layouts.
`*-detail.png` files are enlarged native Chromium captures (not edited artwork).
The approved low hand reach reads as chest contact/nuzzling; it is not a new
head-patting sprite. Human visual approval of this calibration is still required.

## Review limits

- The fixed live dock can lie above the projected world ground in short windows.
  Those layouts decline; no layout, physics or ground plane is changed to force it.
- Truly obstructed edited scenes can still block both corridors. Those layouts
  decline with a diagnostic reason. Stock compact coastal welcome paths are now admitted
  through the existing foreground/background layering instead of being blanket-skipped.
- The 28px root spacing is calibrated to existing production artwork, whose manifest
  describes approximate hand contact. It does not introduce anatomical hand locks.
- Protected companion availability changes can omit the pet after a safe arrival.
  The grounded approach is bounded at 18 simulation seconds; no forced teleport or
  stationary facing snap is added.
- Mirrored review fixtures reposition only the development companion before replay,
  never saved scenery. Ordinary automatic runs use Andy's actual live location.
- Visual preference, foreground depth at the shallow desktop gap, and conservative
  mobile fallbacks still require user review. No production enablement, merge or
  deployment is authorized by these checks.
