# Graphite Phase II.5 — creative experience refinement

Base and inspected origin/main: `3a5a453` (2026-12-15). Implementation branch:
`codex/creative-experience-refinement`. The initial tree was clean and detached;
the branch preserves the earlier interrupted gallery extraction and game-pause
work. **Local candidate only: no commit, merge, push or deployment authorized or
performed. Material presentation and choreography still require human review.**

## Implemented

### Craft V3

- Landing: the approved featured Strange Attractor II plus Flow Field II,
  Charge Field III and Curl Flow I. One representative of every published
  generative family, not the first four entries. Numbers remain `01 / 02 / 03 /
  05`, with unchanged canonical seeds, identifiers and individual routes.
- `/craft/studies`: all 18 in the existing approved feature/pair/asymmetric/sheet
  composition. One extracted `CraftGallery` implementation serves both routes:
  captions, reseed links, lazy tiers, 0.62 resolution and `craft:<slug>` pool keys.
  The collection uses the same 720 px column, not a full-width fallback.
- Existing world/motion/experiments shelves now arrive after four studies.
  Contents and `all 18 studies →` distinguish curation, collection and playground.
  No new Dock destination, hero banner, carousel or animated directory previews.
- The original featured composition was retained rather than promoting a new
  world-led hero: it preserves the approved introduction/support geometry and
  sculptural entry while the following shelves communicate breadth sooner.
- Ben stays on the landing's original hairline, with the approved once-per-tab
  climb/walk/sit/sketch and safe fallback. No second actor on `/craft/studies`,
  cross-collection traversal, Andy document actor or drawn-in entrance promotion.
- Revisit continuity (review feedback): Ben flashed back in ~100–250 ms after
  the gallery on every client-side return. Two causes, both fixed:
  1. After this tab's arrival is claimed, the remounted runtime measures as soon
     as its assets are ready instead of after the 180 ms convergence debounce.
     Later layout changes still re-validate the seat.
  2. Live hosting serves sprite manifests `max-age=0, must-revalidate`, so each
     remount waited on two sequential revalidation rounds (~90 ms each; measured
     live after release `6a1f240`). Atlases already came from the memory image
     cache. Document runtimes now use a page-lifetime parsed-manifest memo
     (`memoizedFetchJSON`, `lib/world/assets.mjs`): bounded by the fixed manifest
     URLs (~100 KB JSON, never images), structured-cloned per caller, failures
     and disposed owners' late results never stored.
  Measured return (production build, 90 ms emulated latency, studies / Work /
  Home → Craft): 0 / 10–25 / 0 ms after the gallery's first paint; live `6a1f240`
  was 168 / 183 / 96 ms. Asserted `< 120 ms` in `creative-studio-browser`. No
  image cache or route retention was added.

### Motion Studio V2

- `characters · interactions · sequences`; movement, gestures and activities
  group the unchanged 12 Ben / 8 Andy actions. Facing appears only for individual
  character studies. Touch rows have non-overlapping 44 px targets, including
  landscape touch viewports wider than the phone breakpoint.
- **Ben & Andy:** ordinary physics approach to the established 28-unit contact,
  native Relaxation `pet` / `petDog`, Companion pet/wag, then coherent standing.
  Andy starts available in this explicit fixture; no living-world dog is woken.
- **Across a low rock:** the certified 10-unit small-step fixture from existing
  traversal tests, native `createTraversal` step-up, supported crossing and
  step-down. Geometry is translated to the stage ground; painting uses the native
  Nature boulder and its original proportions. This is **not** a taller mantle
  demonstration or a claim that arbitrary obstacle heights are supported.
- **An afternoon sketching / a moment reading:** walk along the existing ledge,
  native sit, seeded irregular cadence for 22 simulation seconds, native put-away,
  complete stand and a short walk along the same support. No unsupported drop or
  invented book-retrieval frames. The short sequence does not force an outward
  glance whose native cadence has a longer minimum interval.
- Same one canvas, instance-owned assets and fixed-step scheduler for every
  take. Dog/reading/terrain packs load only when needed; no full world fixture,
  preview recipe, raw inspector, second persistent loop or global image cache.
  Replay resets clock, initial state and seed; pause stops the clock; speed
  scales the complete update; switching retires previous activity and async work.
- Hidden documents stop without catching up. Reduced motion starts with still
  poses and permits intentional playback; live preference reduction stops on the
  current pose. Resizing remeasures and resets the same stage, not a second world.

### World Sandbox V2

- `arrange the world`, scoped `reset sandbox`, clear contextual add/selection
  help, and a first-visit hint dismissed when arranging is first opened.
- Two deliberately restrained variants: **open coast** removes solid coastal
  props; **driftwood coast** retains the original 39-unit log at its original
  location. Ground artwork, clouds and other-scene edits are preserved. No new
  scenery, extra obstacle combinations or preset-management infrastructure.
- Applying a composition disposes/reconstructs the sandbox runtime; validated
  `arrangement` data is applied before actors start. It never moves a live actor
  into a new collider. The existing v1 adapter, session namespace and bounded
  keys remain authoritative.
- `sack.playground.world.v1:` still owns scene persistence; the separate bounded
  `sack.playground.world.hint.v1` key remembers the hint. Reset restores both
  original sandbox scenes, not Home, and does not repeat the introductory hint.
- Keyboard editing and native browser pan/pinch outside arrange mode remain.
  Short-screen panel spacing and touch-landscape targets are scoped to the
  sandbox, not Home. A 320 px added-cloud spawn uses the existing clear side
  corridor instead of landing behind editor copy.
- Short touch-landscape arranging uses two compact control rows, hides redundant
  visual help and temporarily moves the Dock out of the illustration. Done or
  exit restores it. Toolbars avoid actual copy/control rectangles rather than an
  oversized empty panel. Hidden Dock navigation is inert and absent from
  assistive navigation, without changing its existing visual transition.

### Playground hardening

- Buddy Run has real, accessible pause/resume buttons. Keyboard P and existing
  background Space/Enter controls remain; focused buttons receive native
  Space/Enter without also becoming a jump/start. Resume receives focus.
- Hiding a running game enters paused state, clears held/duck/gesture input,
  suspends its synth and cancels rAF. Return does not resume automatically.
  Explicit visitor resume restores audio through the existing gesture boundary.
  Visibility resets the loop clock; score/spawning/time remain behind the
  existing paused-update guard. Exit closes audio and removes listeners/rAF.
- Craft previews, complete collection, individual study views and the lab honor
  reduced motion with developed seeded stills. Native runners advance one frame
  per shared scheduler turn, behind a withheld canvas, then reveal once and stop.
  Normal-motion algorithms and timestamps are unchanged.
- Budgets: flow/charge 120 frames, curl 180, attractor 90; reaction diffusion 180
  and Truchet 1 (unpublished families have unit/budget coverage, not visual
  approval). This remains bounded **main-thread** computation, not off-thread
  rendering or an algorithmic efficiency claim. See the
  [candidate rationale](../proposals/craft-reduced-motion.md).
- Static/animated retention keys differ. Live reduction preserves current ink
  immediately but does not cache that nondeterministic frame as a cold seeded
  still. Reseeding after explicit play returns to a new still. Study HUD and lab
  offer deliberate playback; gallery cards add no new controls.
- Existing native breadcrumbs, historical ASCII/game identity, static playground
  directory and ASCII's explicit reduced-motion start are preserved.

## Boundaries and release reconciliation

- Shared integration is owned centrally: `_app.tsx` changes only the collection
  route's column constraint; `runtime.mjs` adds construction-time arrangement
  admission/save and narrow cloud placement. Route retention, shared scheduler,
  Home startup/reveal/welcome, autonomous policy and saved-scene schema are not
  redefined. No release gate or dependency was added.
- No approved sprite/manifest bytes, frozen vendor code, hashes or canonical
  study data were modified. Home and sandbox persistence/claim isolation remain
  covered. Home keeps its prior startup strategy and route isolation policy.
- The previous initiative's handoff was stale: `7abe52d` was merged as
  `3a5a453`. Live Craft/directory/world/motion returned 200 and Craft contained
  the playground links; `/craft/studies` returned 404 before this work. Main's
  GitHub build check was successful. Exact production deployment SHA was **not**
  independently identified; neither a merge nor a successful CI build is treated
  as proof of a particular deployment.

## Validation checkpoints

- Node 22.22.2 active; `npm ci --no-audit --no-fund` passed. No dependency changes.
- `npm run check`: **279/279**, including TypeScript, artwork/vendor integrity,
  canonical selection, mode-separated stills and complete-clock speed behavior.
- `npm run build`: passed; `/` remains 138 kB rounded first-load JS. Builds were
  made with the development server stopped.
- Initial complete production smoke: **9/10**. The sole failing check assumed
  shelf previews were still far beyond Chromium's lazy-load distance. The
  shortened landing intentionally changes that distance; the check now verifies
  lazy markup, only the four static captures and no exhibit-engine assets.
- Production Craft lifecycle and sketchbook checks passed, including all 18
  accessible links, seed URLs/export/history, compact suppression, actor contact,
  expiry/disposal, hidden/inactive work and retained artwork continuation.
- Focused collection/lifecycle/sketchbook checks subsequently passed; final
  creative-studio/refinement checks passed **2/2** after the landscape correction.
- `--suite=production --only=runtime-retention-matrix,performance-lifecycle-browser,craft-lifecycle-browser`:
  **3/3 passed**, including 30 mixed-route cycles, mobile collection lifecycle,
  resize/history/visibility and zero inactive draws. Steady callbacks were 60–61/s
  (the ~120/s Dock-interaction transient is separate, not a second steady loop).
- `creative-mobile-browser`: **390×844, 844×390 and 320×568 passed**, with trusted
  touch drag in both axes, actual 44 px/non-overlapping motion controls, sandbox
  touch targets, restored native pan/pinch and clear landscape editing.
- Controlled-clock artwork comparison: **7 comparable hashes identical**, no
  differences, including full-view attractor, curl, charge and flow at 1440×900.
  Bottom-of-page gallery samples have different visibility because the original
  page ended with exhibit shelves; no claim of comparing every gallery hash.
- Final follow-up after the DOM-only hidden-Dock inert guard: Home and the two
  creative checks plus managed mobile coverage are running in the background.
  No further audit or benchmark is planned.

Passing reports: `runs/2026-12-15T22-50-35-152Z/report.json` (creative checks) and
`runs/2026-12-15T22-40-00-322Z/report.json` (integrated lifecycle). All checks in
those reports have `watchdogActivated:false`. Earlier failed reports are retained.

### Defects and probe corrections encountered

- Corrected the collection's missing 720 px route constraint.
- Corrected an existing motion-viewer `world.tick(0)` at walk endpoints (native
  physics rejects zero dt), including new contextual settling paths.
- Fixed concurrent base-pack admission and stale asynchronous cadence resets;
  reset/replay now retires the old clock.
- Fixed game global keys swallowing native pause/resume-button activation.
  The CDP keyboard probe also needed Enter's `text: '\r'` to deliver the native
  character event; a focused trusted-key control confirmed the fix.
- Sequence sampling changed from 1 s to 100 ms so the genuine short departure
  phase could not be missed. Assertions still require every transition.
- Touch-drag probe initially dragged a cloud downward from its existing maximum
  y=245. It now drags upward within the real validated range, not a weakened
  assertion. Subsequent 320 px inspection exposed the actual spawn/copy issue.
- Live frozen ink was prevented from entering the deterministic cold-still cache.

## Performance methodology

Untouched `3a5a453` production build in a separate worktree, compared to this
candidate on the same Apple M2 / 16 GB Mac, macOS 27.0.1, Node 22.22.2. Repository
headless Chromium/CDP launcher, GPU disabled. Desktop 1440×900 DPR 1; mobile
**emulated** 390×844 DPR 3. Three samples, fresh document with HTTP cache disabled;
the browser process is reused, so this is not a cold OS/JS-process measurement.
Runs are serial, without simultaneous builds/browser checks. Paired journey and
throttled probes identify **Chrome 159.0.8154.59**. Scroll is one controlled
30-increment traversal per route/profile, an exploratory sample rather than a
three-sample timing median.

Cold readiness is a DOM/canvas milestone polled every 25 ms, not compositor
presentation. Journey Home readiness additionally requires meaningful sampled
lower-canvas ink. Transfer is Resource Timing; backing bytes are width×height×4
estimates, not native image memory. Image.decode admissions do not prove whether
Chromium reuses native decoded surfaces. Scroll uses an independent, test-only
frame monitor so offscreen suspension is not mistaken for slow frame intervals.
Steady pending-rAF counts are observations, not additional shipped schedulers.

### Results

Cold timings are three-sample medians. Collection baseline is the old full Craft
gallery; candidate collection is `/craft/studies`. Millisecond differences at
this scale are not production-user speed claims.

| Desktop 1440×900 | Baseline | Candidate |
|---|---:|---:|
| Craft visual-readiness proxy | 103 ms | 105 ms |
| Craft initial transfer | 1,149 KiB | 1,167 KiB |
| Landing study figures | 18 | 4 |
| Animating artworks at landing viewport | 1 | 1 |
| Craft scroll frame interval p95 | 50 ms | 16.8 ms |
| Landing canvas backing estimate | 1.65 MiB | 1.26 MiB |
| Full collection cold readiness | 103 ms | 93 ms |
| Full collection scroll p95 | 50 ms | 50 ms |
| Playground directory readiness | 55 ms | 52 ms |
| Motion studio initial interactive readiness | 160 ms | 149 ms |
| Ben & Andy admission after selection | Not offered | 78 ms |
| Motion steady scheduler / pending rAF | 1 / 1 | 1 / 1 |
| Motion canvas backing estimate | 0.72 MiB | 0.72 MiB |
| Sandbox interactive readiness | 240 ms | 237 ms |
| Return Home after world (sampled ink) | 52 ms | 53 ms |
| Return Home after motion (sampled ink) | 62 ms | 59 ms |
| Maximum inactive canvas clears across journeys | 0 | 0 |

| Emulated mobile 390×844, DPR 3 | Baseline | Candidate |
|---|---:|---:|
| Craft visual-readiness proxy | 94 ms | 90 ms |
| Craft initial transfer | 468 KiB | 482 KiB |
| Animating artworks at landing viewport | 3 | 2 |
| Craft scroll p95 / maximum interval | 16.8 / 33.4 ms | 16.8 / 16.8 ms |
| Landing canvas backing estimate | 0.46 MiB | 0.40 MiB |
| Full collection readiness / scroll p95 | 94 ms / 33.3 ms | 91 ms / 33.3 ms |
| Playground directory readiness | 36 ms | 25 ms |
| Motion studio interactive readiness | 155 ms | 148 ms |
| Ben & Andy admission after selection | Not offered | 80 ms |
| Motion steady scheduler / pending rAF | 1 / 1 | 1 / 1 |
| Motion canvas backing estimate | 1.25 MiB | 1.25 MiB |
| Sandbox interactive readiness | 229 ms | 243 ms |
| Return Home after world (sampled ink) | 52 ms | 24 ms |
| Return Home after motion (sampled ink) | 59 ms | 66 ms |
| Maximum inactive canvas clears | 0 | 0 |

Return ranges overlap: world desktop 51–55 → 51–53 ms, world mobile 30–53 →
22–57 ms; motion desktop 58–155 → 34–66 ms, mobile 33–67 → 63–68 ms.
No reliable reconstruction speedup is claimed. Returning Home re-admits **29
Image.decode calls on desktop / 27 on mobile in both builds**. This is expected
after isolation, not proof of native decoded-surface duplication. One active
canvas remains, about 4.94 / 5.02 MiB backing. Isolation stays unchanged.

| Desktop throttled: 4× CPU, 80 ms, 200,000 B/s down | Baseline | Candidate |
|---|---:|---:|
| Craft visual-readiness proxy | 1,865 ms | 1,975 ms |
| Motion studio interactive readiness | 5,403 ms | 5,430 ms |
| Sandbox first scenery / interactive readiness | 6,621 / 14,745 ms | 6,572 / 14,751 ms |
| Craft initial featured workload callbacks/s | 27.5 | 27.5 |

Interpretation:

- The shorter landing reduces the combined work encountered while scrolling;
  it does **not** accelerate attractor computation or the initial featured
  workload. The full collection remains CPU-bound at its original workload.
- Earlier discoverability costs about **18 KiB desktop / 14 KiB mobile** in
  initial transfer because static shelf images now fall within native lazy-load
  distance. The throttled Craft readiness is ~110 ms later, not faster.
- Directory remains inert: zero canvases, sprite requests or animation callbacks,
  ~603 KiB total cold transfer in both builds. Motion adds ~6 KiB total transfer;
  Ben & Andy uses two atlas decode admissions and the same one stage/scheduler.
- The standalone full collection transfers ~456 KiB and has no document actor;
  its lower desktop transfer is the deliberate absence of actor assets, not an
  algorithmic rendering improvement.
- The 30-cycle Home/Work/Craft check settles at ~7.6–7.9 MiB JS heap after warmup,
  481 nodes, one document and 353 native listener entries at the final sample
  (354 transiently). Image reference counts/estimated dimensions plateau after
  warmup. RSS and raw journey heap samples are not attributed native-memory
  evidence; no claim of eliminating all native memory growth is made.

Raw evidence: `phase25-baseline/creative-studio-metrics/`, current
`creative-studio-metrics/`, `creative-journeys/`, and
`phase25-equivalence/craft-equivalence/` beneath the ignored screenshot root.
Profiles preceded the final DOM-only hidden-Dock inert guard; byte figures
describe that measured candidate. The guard changes no artwork, simulation,
preload or resource-ownership path. No broad timing rerun was warranted.

## Deferred work and limitations

- **Full Home welcome replay:** it depends on the real Dock plane, full world
  choreography and route/session-claim ownership. A narrowly scoped public world
  fixture would be needed. No approximate replay or claim bypass was exposed.
- **Fetch:** native behavior assumes ground y=490, Navigator/handling/prop ownership
  and protected companion arbitration. The minimal stage's translated ground
  cannot safely host it by merely playing sprite frames. No duplicate fetch
  controller or altered shared behavior contract was introduced.
- **Tall supported mantle / driftwood traversal:** the stripped stage does not
  own the full runtime's alpha-silhouette/contact certification for the 21–21.5
  band. Only the existing certified low step is admitted. No arbitrary height UI.
- Optional shareable motion URLs and additional document resting places were not
  added. No `/craft/graphite`, vehicles, garage, day/night, My Story or global
  cross-page simulation work.
- WebKit/Safari, physical touch devices, audible-device review, real OS background
  suspension and long native-memory attribution remain unmeasured. Synthetic
  `document.hidden` plus visibilitychange tests validate the owned code path, not
  an OS suspension. No new long-duration expiry/extended soak was warranted by a
  retention-budget change (none was made).
- Native scene route admission can still decline crowded customized scenery as
  before. Complete attractor collection remains CPU-bound. Stills have bounded
  startup cost and unpublished families need visual review.

## Human review

Approve/revise: the four-study selection and collection destination (without a
second Ben); motion hierarchy, scale, pet contact and both seated sequences;
low-rock support/contact; sandbox hint/copy and the two coastal variants; native
game pause placement; all 18 reduced-motion still compositions and their wait
before presentation. Passing assertions do not grant those approvals.

Review scenarios:

1. `/craft` fresh tab: original arrival, then all 18 studies link; compare desktop
   and phone, follow shelves to playground and browser Back.
2. `/craft/playground/motion`: characters → grouped actions; interactions → Ben &
   Andy / low rock; sequences → sketching / reading. Pause mid-contact, replay,
   try ½×/¼×, switch categories during load, resize and hide/return.
3. `/craft/playground/world`: arrange, add/select/drag, keyboard Enter/arrows/
   Delete/Escape, contextual toolbar, both starting arrangements and reset.
   Compare Home before/after; try phone portrait and landscape.
4. `/play`: launch Buddy Run, pause by touch or focused keyboard button, hide/
   return (must remain paused), explicitly resume, then return to playground.
5. Enable reduced motion: landing/collection/study/lab develop stills and stop;
   reseed, intentionally play/pause, change preferences live, navigate away.

Actual captures live under the ignored `.screenshots/world-preview/`:
`creative-studio/`, `craft-sketchbook/`, `creative-refinement/` and
`creative-mobile/`. `creative-refinement/{stills,sequence,terrain}-review.html`
and corresponding contact sheets use real implementation captures, not artwork
mockups. Per-run JSON and failures remain in `runs/`.
