# Retained Home and first-visit welcome

Branch `codex/home-persistence-welcome`, based on `bae0cf3` (origin/main,
2026-12-11). **Review only.** Home retention is implemented for every build; the
expanded first-visit welcome runs on development Home and `/dev` only, behind
`HOME_WELCOME_PRODUCTION = false` in `lib/world/traversal-config.mjs`. Production
Home keeps the approved dock welcome until the choreography is visually approved.
Nothing is merged, pushed or deployed.

## Part A: baseline audit

Measured in fresh production Chromium sessions at 1440×900, DPR 1, against an
untouched export of `origin/main`. The tool was `scripts/world-home-retention-browser.mjs`,
which instruments only page-level APIs (`HTMLImageElement.decode`, `fetch`, Home
canvas `clearRect` and CDP network events). These are single-machine samples,
not budgets. Compact numbers are in [HOME-RETENTION.json](HOME-RETENTION.json).

Before this change, `_app` keyed every page by route, and `WorldHome` disposed its
runtime on unmount. `WorldAssets` belonged to that runtime. On every return to Home:

| Repeated on Home return (baseline) | Observation |
| --- | --- |
| Runtime, canvas, physics/planner/actors | Constructed again; Ben respawned at 425, Andy at 375 |
| Manifest requests | All 11 `fetch`ed again; `max-age=0, must-revalidate` revalidation |
| Sprite requests | ~40 per return (~9.7 KB, mostly headers: bytes are browser-cached) |
| Image decodes | All 30 sprite/scenery images decoded again (≈92 MB of RGBA) |
| Scene composition | `compose()` for all scenes, collider/ground geometry, sky/bird placement |
| Planner/activity state | Lost: living motivations, cooldowns, history and current activity |
| Scene reveal | Replayed: 2.2 s graphite reveal before a coherent frame |
| Welcome | Session-claimed already, so the dock entrance declined after ~0.7 s, then Ben appeared at spawn |

Network entries on return were mostly revalidation round trips, not artwork
transfer. The dominant costs were decoding, reconstruction and the replayed reveal.

## Part A: architecture decision

**Strategy A, a single retained Home runtime**, was chosen. The runtime already
owned a complete suspension path for hidden tabs and off-screen canvases
(scheduler stop, transient cancellation, `living.suspend`). Retaining it keeps the
planner, actors and composed geometry authoritative and avoids snapshot code. The
risks listed in the brief are handled explicitly:

- `pages/_app.tsx` renders `components/RetainedHome.tsx` (through `next/dynamic`,
  server-rendered on `/`) whenever the route is `/`. It keeps the component mounted
  after the first Home visit. `pages/index.tsx` renders nothing. Direct visits to
  Work/Craft do not load or create Home. `/dev` is unchanged and not retained.
- While another route is active, the boundary is `hidden` (display:none) and
  `inert`, so it cannot receive focus, pointer input or accessibility exposure.
  `WorldHome` renders no `SEO` metadata, ambience hook or clock `header`. The
  header matters because Work's document actor treats page headers as chrome.
- `runtime.suspend()` ends transient ownership with the same rules as a hidden tab:
  the welcome releases, traversal/behaviour/fetch/editor drag are cancelled, petting
  wakes, and reveal/scene transitions finish. It then stops the scheduler, detaches
  **every** listener and observer (input, document keydown/pointer, visibility,
  fonts, visual viewport, dock observers, DPR and reduced-motion queries,
  Resize/IntersectionObserver) and releases the canvas backing store.
- `runtime.resume()` runs in a layout effect before paint. It reattaches lifecycle
  ownership, revalidates viewport/DPR synchronously and paints one frame.
  Recomposition happens only if the layout changed, which uses the existing
  resize rules. It applies a reduced-motion change made while away. There is no
  elapsed-time catch-up.
- If a runtime finishes loading while suspended, its reveal and welcome start
  only when Home is next shown, so a visitor who never saw it keeps the welcome.
  With the production dock welcome, leaving before it claims the session (while
  it is still `waitingForDock`) re-arms a fresh dock entrance on return. Leaving
  after it began never replays it. The production retention check asserts both.
- **Bounded retention:** a Home left inactive for 10 minutes (`HOME_RETENTION_MS`)
  is disposed through the existing `WorldAssets.dispose` path. A later visit rebuilds
  it from the browser's HTTP cache. A per-document memo keeps only the scene name,
  the actors' x/facing and an "established" flag, so the rebuild neither replays
  the reveal nor respawns the actors. No runtime objects are stored in storage.
- `WorldAssets` stays per-instance (no process-global cache). It gained
  hit/miss/decode counters for diagnostics only.

### HTTP caching

Production (Netlify) serves `/sprite-world/*` as `public,max-age=0,must-revalidate`
with ETags. With the retained runtime, ordinary revisits make **no** sprite or
manifest requests, so changing headers would mainly help cold visits and evicted
rebuilds. A one-year `immutable` policy on these unversioned paths would break the
invalidation of changed artwork on deploy. Content-addressed URLs would need a
build step that rewrites manifest/atlas paths. That change is **deferred**: there
is no header change, service worker or IndexedDB store.

### Results (production build, same machine and viewport)

| Measure | Baseline | Retained |
| --- | ---: | ---: |
| Cold Home: sprite requests / transfer | 41 / 2.27 MB | 41 / 2.27 MB |
| Cold Home: decodes, reveal-complete frame | 30, 2602 ms | 30, 2586 ms |
| Home → Work → Home: new runtimes | 1 | **0** |
| … sprite decodes / manifest fetches / sprite requests | 30 / 11 / 40 | **0 / 0 / 0** |
| … first Home draw after click | 82–86 ms | **6–8 ms** |
| … coherent (non-revealing) frame after click | 2308–2312 ms | **6–8 ms** |
| Home → Craft → Home: first / coherent frame | 162–165 / 2388–2397 ms | **73–74 / 73–74 ms** |
| Home draws while Work/Craft active | 0 | 0 (scheduler stopped, verified) |
| JS heap after 6 cycles (post-GC) | 6.53 MB | 6.33 MB |
| DOM nodes / JS listeners after 6 cycles | 207 / 345 | 211 / 345 |
| Cumulative decoded pixels after 6 returns (incl. Work's) | 755 MB | 203 MB |
| First Load JS: shared / `/` / `/craft` | 136 / 147 / 143 kB | 136 / 137 + Home chunk / 143 kB |

The Craft return includes Craft's own unmount work before Home's frame. Listener
growth (+2 per cycle) is identical in both builds and is not Home's (Home's
world listeners are verifiably zero while suspended). While Home is away, it
retains its 30 decoded images (2.27 MB encoded; decoded bitmaps are
browser-managed and purgeable). It releases the canvas backing store:
5.2 MB at 1440×900 DPR 1, 20.7 MB at DPR 2.

## Part B: first-visit welcome

`lib/world/home-welcome.mjs` is one finite controller that composes the
unchanged `createDockEntrance`. It is stepped only by the existing Home scheduler
and fixed-step clock, and it has no timers or animation loops. Holds use
simulation time. Every other transition waits for an actual completion state.

| Phase | Completes when | Actors |
| --- | --- | --- |
| `revealingScene` | the existing `loadReveal` is actually finished (6 s fallback) | both hidden, unsimulated |
| `environmentHold` | 0.6 s of simulation time (configurable) | both hidden |
| `andyEntering` | Andy's native roam arrival (`!moving`, ≤3.5 px); timeout = distance / walk speed + 5 s | Andy only |
| `andySettling` | Andy idle and not moving (≥0.2 s; 2.5 s fallback) | Andy only |
| `preBenHold` | ≥0.8 s **and** the dock's own readiness (≥0.7 s, stable shell) | Andy only |
| approved dock phases | `gripReveal` … `depthWalk`, `groundApproach`/`groundSettle`/`groundedPet`, unchanged | both |
| `autonomous` | the dock entrance releases; the welcome releases exactly once | ordinary life |

- **Andy** starts with her leading edge (the widest trot frame's extent,
  computed from the approved manifest) 4 px beyond the canvas's left edge. She
  moves through the real `Companion.tick` with a per-tick scoped `roam` target:
  native trot (≈86 px/s), then native trot→walk within 78 px, then idle. Her saved
  follow/roam mode is restored after every tick, as in the dock entrance's own
  reservation. She does not follow Ben's hidden simulation position. There is no
  new renderer, art or gait.
- **Destination:** sampled every 12 px across companion-safe ground. Each candidate
  is checked with the real `planDockEntrance`, so Ben's certified corridor can land
  him beside her. The planner prefers Ben landing on the side she faces after
  running right (no forced turn), the shortest grounded approach, and a point about
  130 px left of the dock. Painted prop extents are avoided where possible,
  including driftwood art, which is wider than its collider. Narrow phones fall
  back to collider-clear ground: Andy already paints in front of props.
- **Ben:** hidden until the dock's `gripReveal`. The approved climb, greeting,
  48 px/s depth walk, petting admission and recovery are unchanged. The one
  adaptation is a `canBegin` gate on `createDockEntrance` (default `() => true`).
  The inner dock's `claim` is `() => true` because the outer welcome owns the claim.
- **Claim:** the existing `claimEntrance(sessionStorage)` is consumed when the
  welcome begins, after assets are ready and Home is visible. It is not consumed
  by reduced motion, a cancelled React mount, a failed load or a load that finished
  while suspended. Leaving after it begins consumes it; the return shows a
  coherent autonomous scene. Development replays never read or write it.
- **Interruption:** a pointer anywhere, keydown, scene/editor/theme change, layout
  resize, hidden tab, unsafe weather, reduced motion, pause or route suspension
  ends ownership. Release places a still-offscreen Andy at her planned stop and
  grounds a hidden Ben on the nearest clear ground. A dock phase delegates to the
  dock entrance's own release. Visual-viewport and dock-shell observers act only
  once Ben's certified dock presentation has started.

Measured timings (development Chromium, stock coastal): the whole sequence takes
≈24 s at 1440×900 (Andy's run is ≈7.8 s from the far left edge), ≈20 s at 720×900
and ≈18 s at 390–430 px. Andy settles ≈28 px from Ben's landing point. At
390/402/430 px and 720/1440 px Ben lands beside her and pets her with the
production frame.

## Review

```sh
npm run dev
# Home: http://localhost:3000/  (fresh tab, or /dev → Welcome & lifecycle → Reset Home welcome claim)
# /dev:  First-visit welcome · Environment reveal · Andy’s arrival · Ben’s dock entrance
```

The `/dev` panel adds environment and pre-Ben holds, pause, single step, 0.25×/0.5×
playback, skip, the claim reset and the **Welcome & lifecycle** diagnostics.

## Validation

- `node --test scripts/world-home-welcome.test.mjs`: arrival planning at five
  widths, the exact phase order with hidden actors, the reveal gate and its
  timeout, interruption in eight phases, layout vs viewport reflow, missing dock,
  blocked greeting art, stalled arrival, review modes and tuning, claim semantics,
  retention wiring, asset counters and the scheduler's running state.
- `scripts/world-home-welcome-browser.mjs` (development server): the exact
  recorded sequence and gaits; Home → Work suspension (hidden, inert, zero canvas,
  no draws, scheduler stopped); resize while away; return with identical actor
  positions and no new image/manifest admission; Craft cycle; no replay on refresh;
  leaving during Andy's run; a pointer during the reveal; Work-first then Home;
  reduced motion; `/dev` replay isolation.
- `scripts/world-home-retention-browser.mjs <base> retained --assert`
  (production) is now part of `npm run test:browser`.
- Existing production suite (Home, Work, Home traversal) passes. One assertion was
  deliberately replaced: Home's canvas is no longer destroyed on Work. The test now
  asserts that it is hidden, inert, suspended, without backing store, header or
  duplicate canonical metadata, with zero world frames/listeners.

### Results of this pass (macOS, Chromium, Node 22)

- `npm run check`: TypeScript plus 206/206 tests (195 existing + 11 new).
- `npm run build`: passes.
- `npm run test:browser -- --skip-build`: one full run passed all four checks,
  including the retention `--assert` with the unclaimed-welcome re-arm. Two runs
  failed only `world-home-browser`'s first-load reveal-ink timing assertion. The
  untouched `origin/main` build failed that same assertion in 2 of 3 runs, so it
  is pre-existing flakiness.
- Development suites that pass: `world-home-welcome-browser` (all 9 scenarios),
  `world-dock-entrance-browser` (31 cases), `world-dock-lifecycle`,
  `world-preview-controls` (30 takes, including the new ones), `world-living`,
  `world-depth`, `work-entrance` and `work-world`.
- These fail **identically on untouched `origin/main`** (pre-existing, not
  changed here): `world-dock-replay` (expects no `<details>` in the dev panel),
  `world-reliability` (`requested` is undefined in the script), `world-hover`
  (waits for the retired `perched` phase), `world-responsive`,
  `world-customization` (dev panel covers targets), `world-behavior`,
  `world-coastal-birds`, `world-dock-production` (stale chunk-name check) and
  `world-preview-production`.

### Visual evidence (ignored, `.screenshots/world-preview/home-welcome/`)

`recordings/`: `welcome-desktop-coastal.mp4` and `welcome-desktop-alpine.mp4`
(1440×900, real time), `welcome-mobile-coastal.mp4` and `welcome-mobile-alpine.mp4`
(390×844 DPR 2), `welcome-slow-quarter.mp4` (0.25× simulation), `andy-arrival.mp4`,
`dock-entrance.mp4` (the approved take on this branch) and `home-work-home.mp4`.
Also `complete.png`, `return-from-work.png` and `results.json` from the browser
suite, plus `home-retention/{baseline,retained}.json` and screenshots. The
side-by-side video against the baseline dock entrance was not produced: late in
the session, machine load (≈17, unrelated system processes) starved headless
rendering, and both builds stalled mid-greeting. The dock module's timings are
unchanged in source (only the `canBegin` gate was added, default `true`), and
its 31-case suite passes.

## Limits and deviations

- Visual approval is still required for the run's length and pace (native trot
  only), destination composition and the holds.
- Andy's fastest approved gait is the 86 px/s trot. Wide desktops therefore get
  a long run; no faster art or speed scaling was introduced.
- Safari/WebKit was not automated; physical-device memory/battery was not measured.
- Versioned sprite URLs and cache-header changes were deferred (see above).
- An evicted Home rebuild restores only scene/positions, not planner memory or
  activity.
- If Andy is interrupted while partly visible at the far left of a wide screen,
  she stays there and her own controller walks her in. With a saved `stay` mode
  she would remain at the edge.
