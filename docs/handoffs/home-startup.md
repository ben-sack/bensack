# Home startup and first paint

2026-12-15. Base `9f577ba` (clean detached checkout at task entry). Branch `codex/home-startup-first-paint`. The user approved the presentation and authorized latest-main integration,
validation, commit, main merge, push and deployment on 2026-12-15. The original
implementation/measurement record follows; release progress is recorded below.
The original implementation used `9f577ba`. Latest main `3d02389` (the approved
Craft living-sketchbook release) was integrated through `ce28343` for the
user-authorized release. The Craft product source matches that main exactly.
The combined release validation and deployment record follows at the end.

## Outcome and confirmed causes

The scene trigger previously mounted only at runtime readiness. The clock began
empty and filled in a passive effect. Runtime discovery waited for that effect;
movement artwork and two welcome imports extended the serial readiness chain.
Finally, the first reveal used the deliberate scene-change duration of 2.2 s.

The shell now includes the scene trigger in static HTML and a stable clock
fallback. Hydration fills the clock in a client layout effect using the unchanged
Los Angeles formatting and single, cleaned-up interval. The existing failure notice follows the trigger so a load error cannot shift it.
The picker opens after hydration; its actions stay disabled without a selected indicator until the
runtime resolves saved preferences. This deliberately chooses the brief's simpler
robust interaction option, avoiding a second preference writer or scene queue.

Runtime code discovery begins at the Home client-module boundary. Welcome module
imports overlap manifest loading. Complete selected-scene artwork, fonts and
geometry admit scenery drawing; actor/movement dependencies admit interaction
and the welcome separately. Both use the existing world, scheduler and fixed-step
clock. The early update path advances only environmental animation and reveal,
and the early paint path draws no actors. Optional movement art does not change
the scenery when it finishes. All movement admission remains behind full runtime
readiness, preserving the existing physics/traversal contract.

Initial arrival and development reveal replays use 0.5 s. Intentional changes
still use 2.2 s with the same layer masks and erase/draw treatment. All load-reveal
progress, completion and inspection calculations use the new duration. Native
final rendering, the welcome's 0.6/0.8 s holds, Andy's native gait, dock climb,
wave, walk, petting and handoff are unchanged.

Scenery can complete while actors are still loading, including on slow links.
There is no minimum presentation time or artificial wait. Hidden/inactive startup
does not claim an unseen welcome. Suspension stops the same scheduler, releases
the same backing stores and fences late work. Resume rechecks reduced motion
before full readiness as well as afterwards. Retention budgets are unchanged.

## Measured comparison

Node 22.22.2, macOS, repository Chromium/CDP launcher (headless, GPU disabled),
optimized Next builds on the same loopback host/port, serial sessions. Each cold
profile uses three samples; numbers below are medians, not budgets. Desktop is
1440×900 DPR 1; mobile is emulated 390×844 DPR 2. Throttling is 80 ms latency,
200,000 B/s down, 100,000 B/s up and 4× CPU slowdown. No physical-device inference.

The complete comparison uses the optimization candidate before the final
hidden/motion guards and failure-notice ordering. Those changes were checked
against the final production build. A final timing repeat completed two desktop
samples (778/833 ms complete scenery), then the installed Chrome could no longer
launch. The table's transferred-byte counts describe the measured candidate,
not the few later guard/layout bytes. Raw partial final samples are preserved in
`candidate-final/results.json`; they are not substituted for a three-sample median.

The page-level probe records frame-boundary DOM observations, canvas ink, actual
decode promises, resource timings, paint/LCP/CLS entries and long tasks. A
meaningful scenery sample contains >50 nontransparent sampled pixels in the lower
45% of the canvas. Complete scenery requires a nonempty canvas and the runtime's
finished-reveal marker at a frame boundary. These are observable browser-frame
proxies, not GPU presentation timestamps. Timestamped screencast frames corroborate
the visible result. Shell observations can precede actual FCP; FCP is separate.

### Cold desktop, normal network

| Metric | Before | After | Improvement |
|---|---:|---:|---:|
| Shell layout observed | 34 ms | 56 ms | 22 ms later; no shell speed claim |
| Clock ready | 152 ms | 59 ms | 61% earlier |
| Scene control visible | 268 ms | 56 ms | 79% earlier; now static HTML |
| Scene trigger interactive | 268 ms | 59 ms | 78% earlier |
| First meaningful scenery | 781 ms | 403 ms | 48% earlier |
| Complete scenery | 2,515 ms | 796 ms | 68% earlier |
| Runtime ready | 268 ms | 244 ms | 9% earlier |
| Critical transferred bytes before complete scenery | 2,783,057 B | 2,783,579 B | +522 B JS; no total-byte saving |
| Resource requests started before complete scenery | 70 | 70 | unchanged |
| Cumulative Layout Shift | 0 | 0 | no introduced Home shift |
| Retained revisit (Work → Home, next sampled frame) | 30 ms | 27 ms | preserved |

TTFB 2.3 → 3.4 ms; FCP/LCP 64 → 68 ms; long-task duration through the sampled
startup window 71 → 72 ms. These do not demonstrate a paint/main-thread speedup.
The copy remains LCP, so that metric misses the canvas improvement. Artwork
transfer stays 2,269,629 B; JS transfer 258,568 → 259,090 B. Runtime chunk discovery
starts 73 → 35 ms; first manifest starts 157 → 75 ms. Last scenery decode is
237 → 231 ms: most normal-network improvement is intentional reveal timing,
with a smaller benefit from earlier discovery and concurrent initialization.

### Other profiles

| Profile | First scenery before → after | Complete scenery before → after | Runtime before → after |
|---|---:|---:|---:|
| Desktop throttled | 15,056 → 6,417 ms | 17,869 → 7,089 ms | 14,529 → 14,107 ms |
| Mobile normal | 778 → 404 ms | 2,511 → 789 ms | 244 → 256 ms |
| Mobile throttled | 14,249 → 6,462 ms | 16,215 → 6,928 ms | 13,716 → 13,318 ms |
| Saved alpine | 767 → 347 ms | 2,401 → 680 ms | 144 → 147 ms |
| Reduced motion | 315 → 303 ms | 315 → 303 ms | 315 → 303 ms |
| Warm desktop refresh | 162 → 144 ms | 2,429 → 677 ms | 162 → 144 ms |
| Work-first → Home (document-relative) | 818 → 403 ms | 2,551 → 782 ms | 284 → 251 ms |

On throttled desktop, only 897,805 B have completed transfer when scenery is
complete (vs 2,783,057 B before), including 383,855 B of artwork. This is removal
of actor/movement transfer from the *visual* critical path, not a reduction in
eventual bytes. Requests started before completion are 70 → 68; in-flight requests
are included in the count but not completed-transfer bytes. Throttled mobile:
2,625,347 → 896,277 B, requests 66 → 64. The normal mobile runtime is 12 ms later;
there is no claim of a mobile runtime-speed improvement. Its FCP is 28 → 60 ms,
still fast but not improved; all normal mobile Home CLS samples are zero.
Throttled CLS is small and unchanged: desktop 0.00024238 and mobile 0.00022696.
It is not rounded to an asserted zero.

Saved alpine uses a real saved configuration seeded through the selector, followed
by HTTP-cache clearing and reload. The browser process/code is warmed by that seed;
this is not a fully cold JS process. Warm refresh reuses the session claim and
HTTP cache; its first ink can include already-admitted actors, unlike the cold
welcome case. Work-first values include Work's initial presentation and shared
resources; the probe also records `homeClick` to derive navigation-relative values.
Navigation-relative complete scenery (median per-sample subtraction) is
2,417 → 650 ms. Its document-wide CLS is 0.25 in both builds (Work/route presentation), distinct
from the direct Home profiles.

### Evidence and visual inspection

Ignored artifacts under `.screenshots/world-preview/home-startup/`:

- `baseline/results.json`: desktop/mobile normal and throttled (3 each).
- `baseline-extra/results.json`: saved alpine and reduced motion (3 each).
- `baseline-navigation/results.json`: Work-first (3).
- `candidate/results.json`: all seven profiles (3 each), plus desktop warm/revisit.
- `comparison.json`: derived medians, bytes, request counts and vitals.
- Each `<label>/<profile>-0/`: timestamped `frames.json`, original JPEG screencast
  frames and full-resolution `established.png`. Frames are event-driven; gaps are
  not invented samples. Comparison labels use elapsed time from the first captured
  frame, not an exact navigation origin. The last candidate normal frame is ~1.5 s
  because that sample already reached Andy's arrival; later comparison columns
  repeat that last available frame and show its actual timestamp.
- `desktop-comparison.png`, `mobile-comparison.png`,
  `desktop-throttled-comparison.png`: labeled before/after filmstrips.
- `.screenshots/world-preview/home-startup-regression/`: held-asset early scenery
  captures and focused initial regression results. Final managed runs keep their
  own per-check artifacts under `.screenshots/world-preview/runs/`.

Inspected normal desktop/mobile and throttled filmstrips, full coastal mobile,
full alpine desktop and the complete scenery while movement artwork was held.
The composition, prop geometry, layer ordering and native sharpness remain
consistent; the drawing treatment establishes the environment much earlier.
Human pacing/design approval was granted on 2026-12-15.

## Changed boundaries

| File | Change |
|---|---|
| `components/WorldHome.tsx` | Home-owned early runtime discovery; static scene trigger; disabled unresolved choices; clock fallback/layout effect |
| `lib/world/runtime.mjs` | Concurrent startup; incremental scenery readiness in existing update/draw; visibility/motion/suspension fences |
| `lib/world/environment-transition.mjs` | Separate 0.5 s initial reveal duration |
| `scripts/home-startup-browser.mjs` | Repeatable baseline/candidate metrics and raw filmstrips |
| `scripts/home-startup-regression-browser.mjs` | SSR shell, held assets, pre/post-scenery navigation, hidden initialization, motion change, critical/optional failure |
| `scripts/browser/suites.mjs` | Startup regression included in required smoke |
| Current entry-point docs | Architecture, measurement workflow and explicit unshipped status |

No CSS, copy, artwork, manifests, hashes, frozen vendor modules, storage keys,
autonomous policy, audio contract, retention budget or dependency changed.

## Validation and remaining work

No existing
assertion or approved fixture was weakened. The critical-fetch failure regression
expects exactly its deliberate fetch error; optional failure expects no errors.

| Command | Result |
|---|---|
| `nvm use`, `npm ci` | Node 22.22.2; clean install passed |
| `npm run check` | TypeScript and 251/251 unit/artwork/vendor integrity tests passed |
| `npm run build` | Final optimized build passed; shared first-load JS remains 137 kB, `/` 138 kB, Work 152 kB, Craft 145 kB (rounded build output) |
| `npm run test:browser -- --skip-build` | 7/7 passed: Home, startup regression, Work, Home traversal, Home retention, feature isolation, Craft lifecycle |
| `npm run test:browser -- --skip-build --suite=production --only=runtime-retention-matrix,performance-lifecycle-browser` | 2/2 passed; matrix includes widths 320–1440/DPR 1–3, history, scene interruptions, late decode and review isolation; 30-cycle mixed-route check keeps one Home/Work runtime and zero inactive draws |
| `node scripts/home-startup-regression-browser.mjs <production-url>` | Final build: 7/7 passed, including exact failure-notice position, expected-error accounting, hidden claim deferral and motion changes during initialization |
| `node scripts/home-startup-browser.mjs <production-url> <label>` | Complete before/after profile sets recorded; final repeat stopped after two desktop samples because the next Chrome launch failed in dyld |
| `git diff --check` | Passed; no new tracked generated files |

Managed reports: `.screenshots/world-preview/runs/2026-12-15T17-07-15-410Z/report.json`
(smoke) and `2026-12-15T17-11-21-646Z/report.json` (focused production). Every check
reported `watchdogActivated:false`. Final focused startup evidence is under
`.screenshots/world-preview/home-startup-final-check/`. The production retention
probe on the guarded build measured a 750 ms coherent cold frame; Work returns
10–12 ms, Craft returns 61–63 ms, with zero new Home canvases, sprite requests,
decodes or manifest fetches. The mixed-route soak's maximum inactive draw count
is zero. Process RSS is not an attributed asset-memory measurement.

The final browser blocker is environmental: the installed Chrome reports
159.0.8154.59 and a launch aborted in dyld with an invalid framework signature; read-only `codesign --verify --deep --strict` independently
reported an invalid app signature on arm64. The time/cause of the installation
change was not established. No signatures/security settings were modified. This prevented completing the final measurement repeat and running
`world-home-welcome-browser.mjs` against development. The full production welcome
smoke and controller tests already passed. Re-run the development welcome check
after Chrome is repaired. Full production/extended tiers, real ten-minute expiry,
Linux CI and verification on the newly advanced main were not run.

Initial tooling incidents: sandboxed build and fake-Chrome test could not open
local sockets (`EPERM`); both passed with socket access. Early measurement probes
incorrectly clicked anchor navigation (the Dock uses buttons), seeded a welcome
claim before measuring saved alpine, and clicked Work-first Home before hydration.
Those probe errors were corrected; completed baseline samples are retained in the
three labeled result sets above. An interrupted screencast's late acknowledgement
also rejected after session close; acknowledgements now handle closed sessions.
Failed experiment artifacts remain under `baseline-probe/` and the incomplete
extra samples, and are excluded from the reported medians.

The main remaining slow-link bottleneck is the approved character atlases, not
movement completion: in the measured throttled desktop, movement finishes by
~10.7 s, Graphite by ~11.5 s and Andy by ~14.1 s. Welcome begins only with real
actor readiness. Versioned asset URLs/caching could help future visits, but the
existing unversioned artwork must not receive immutable headers. No speculative
global preload/cache, new renderer or movement-policy change was added.

No WebKit, physical iOS, real OS-background throttling or audible-device check.
The hidden-initialization regression deterministically drives the visibility
code path; it does not emulate an OS process suspension. Full real ten-minute
retention expiry and extended soak are separate release-candidate checks.

Visual approval and scoped release authorization were granted on 2026-12-15. Review `/` in a fresh tab session for the full welcome,
the scene picker before readiness on a slow link, saved alpine, reduced motion,
and Home → Work/Craft → Home. `/dev` provides the existing replay controls.
The production server is stopped; a development server is left running from this
branch at `http://127.0.0.1:3107/` (Home) and `http://127.0.0.1:3107/dev` (replay).


## Approved release integration (2026-12-15)

- Presentation approved; user explicitly authorized integration, validation,
  commit, merge to main, push and production deployment.
- `d9b9ea4` checkpoints the reviewed Home work; `ce28343` integrates main
  `3d02389`. The sole textual conflict was the development-guide smoke-suite
  description; both Home startup and Craft sketchbook coverage were retained.
- Craft gallery/study components, rendering, collection data, document actor,
  shared Craft scheduler and package/lockfile remain byte-identical to that main.
- Release validation uses a separate official Chrome for Testing 159.0.8154.59
  download in temporary storage. It changes neither the user Chrome installation
  nor repository dependencies and resolves the earlier launch blocker for tests.
- Existing main Linux CI run `49595660757` failed Craft's overflow measurement:
  `scrollWidth - clientWidth` was -15 because the stable scrollbar gutter reserved
  layout space. The Craft browser check now uses the same root CSS content width
  as Home's existing checks, retains exact zero-overflow assertions and includes
  a deliberately oversized element to prove actual overflow is still detected.
  No Craft presentation change or reduced assertion tolerance was introduced.
- Combined-tree clean install, TypeScript, all **258 unit/integrity tests**, and
  optimized build passed. Browser-suite results and release identifiers are
  recorded after validation below.


### Integrated browser validation

- Full smoke: **8/8 passed**, including both startup and Craft sketchbook checks;
  report `runs/2026-12-15T17-24-39-222Z/report.json` under the ignored screenshot root.
- The first production-tier run passed **5/6** checks. Scroll capture failed because
  this Chrome for Testing build's default field-trial configuration reported zero
  compositor scroll offsets even on a plain page (DOM/layout offset 160 px).
- A plain-page control with `--disable-field-trial-config` reported the real 160 px
  frame offset. Its legacy capture surface was then found to be 756×413 while the
  emulated viewport was 1440×900, causing the second failed pixel comparison.
  Matching the native capture window to the emulated viewport fixed that mismatch.
- The **unchanged** `scroll-policy-browser.mjs` then passed completely. Rapid,
  slow, loaded-main-thread and trackpad runs measured 0 px maximum separation;
  programmatic scroll measured 1 px; no frames exceeded the existing 1 px budget.
  Pure scrolling repainted the actor zero times, and Home containment/welcome,
  mobile touch, route return and short-viewport checks passed. Evidence:
  `home-release-calibrated-scroll/scroll-policy/current/results.json` beneath the
  ignored screenshot root. No scroll assertion or tolerance was changed.
- The failed production reports remain preserved at
  `runs/2026-12-15T17-28-54-575Z/report.json` and
  `runs/2026-12-15T17-36-32-073Z/report.json`; this is a diagnosed browser-capture
  configuration change, not an assertion retry with the same unexplained failure.


### Release handoff

Combined-tree build, all 258 unit/integrity tests, all eight smoke checks, and
production coverage (five suite checks plus the calibrated, unchanged scroll
check) passed. Development checks passed: world-reliability-browser, world-hover-browser, world-dock-replay-browser, world-customization-browser, world-responsive-browser, world-behavior-browser, world-coastal-birds-browser, feature-isolation-browser, runtime-retention-packs-browser, work-entrance-browser.
The remaining development run was stopped at the user’s request to proceed with
the approved release. No additional validation expansion is required for this
release. Main integration preserves the Craft product source from `3d02389`;
the only Craft-specific follow-up changes its browser-test width measurement.

User reconfirmed the instruction to proceed with commit, main merge, push and
Netlify deployment. Previous production commit `3d02389` remains the rollback
reference. Deployment is verified against the published commit after pushing main.
