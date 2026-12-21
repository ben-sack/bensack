# Architecture

This is the current map. Read [PROJECT_STATE.md](PROJECT_STATE.md) for release
status and [DESIGN.md](DESIGN.md) before changing visible behavior.

## Application

Next.js Pages Router in `pages/` owns routes; `components/` owns the React shells,
navigation, portfolio UI and generative canvases. `lib/data.ts` supplies content.
Stitches defines shared tokens/styles; Framer Motion handles React entrances.
`pages/_app.tsx` renders `components/RetainedHome.tsx` for `/` and keeps it mounted
(hidden, inert, its runtime suspended) while other routes are active, with bounded
eviction; `pages/index.tsx` renders nothing. `pages/dev.tsx` mounts the same
`WorldHome` directly and is not retained.
Root scrolling follows the **active route**: `_app` sets
`main[data-scroll-policy]` (`contained` only for `/`), and `globalStyles` makes a
contained root `overflow: hidden` (≥ 400 px tall; shorter viewports keep a
scrolling fallback) with `overscroll-behavior: none`. It is declarative: no
wheel/touch interception, and an inactive retained Home can never lock another
route. `/dev` is not contained.
Do not fork the world for Home and preview. `lib/useWorldAmbience.ts` connects the
existing sound preference/user gesture boundary to `lib/world/ambience.mjs`.

### Home startup

The Home shell server-renders its scene trigger and a fixed-footprint clock
fallback. A client layout effect fills the Los Angeles clock before hydration's
next paint; the existing single interval is removed while Home is inactive.
The picker can expand immediately after hydration. Scene actions stay disabled,
with no selected-state claim, until the runtime resolves saved preferences and
reports readiness. There is no second scene queue or storage writer.

`WorldHome` discovers the runtime chunk when its own client module is admitted,
not from the global application shell. Runtime construction still waits for an
active Home with real layout. Welcome chunks load alongside manifests; initial
scenery and movement requests overlap, prioritized by discovering scenery first.
`sceneryReady` means the selected scene's complete artwork, fonts and geometry
exist. That allows the existing draw/update/scheduler to reveal scenery with
actors hidden, while actor and movement dependencies finish. `ready` admits the
ordinary interactive runtime and welcome. No actor tick or paint runs before it.
The welcome still waits for actual reveal completion, then its approved holds.
First arrival/replay uses `INITIAL_REVEAL_DURATION` (0.5 s); intentional scene
changes keep `SCENE_TRANSITION_DURATION` (2.2 s). Native layers and rendering are
unchanged. The startup presentation was approved on 2026-12-15.

The same suspension/disposal fences apply before either milestone. A hidden or
inactive initialization defers the welcome claim until visible activation;
resume rechecks reduced motion even before full readiness. There is one scheduler,
one world, no global decoded cache and no unconditional Home preloads on Work or
Craft. Details and measurements: [startup handoff](handoffs/home-startup.md).

### Explore on Home (gated)

Explore is part of Home, not a route or retained environment. `WorldHome` owns
the hand-over: `runtime.exploreBegin()` quiets autonomy and walks Ben to a
ground spot through the ordinary ground-tap path (Home's approved transitions);
`exploreState()` reports a settled snapshot (Ben, Andy, composed scenery,
clouds, wind, weather). Meanwhile the lazily imported `ExploreStage` loads the
coast and city (`lib/anime-city`) and continues from that snapshot; once it
paints, Home `suspend()`s, so only one loop runs. Leaving (home control, Back
via a same-URL history entry, Esc) disposes three.js, audio, workers and
canvases and `resume()`s Home. The city is never retained. Card cues share the
city's one AudioContext; a card closed by leaving is silent by design (leaving is
its own transition). The gate is a
build-time literal (`EXPLORE_BUILD`, from `lib/explore/gate.mjs`) so a gate-off
build contains no Explore chunk or adapter.
Until the swap nothing may restyle the whole page: the stage's Stitches rules
(`ExploreStage.style`) are generated with Home, and the city controls and their
CSS modules load only once the city covers the page. Inserting an `@media` rule or
activating a stylesheet makes Chrome reload fonts and re-raster the document,
which macOS showed on Home as a one-frame shift of the paper. The coast also
leaves Home's intro and chrome alone until the view is handed over.

`WorldHome` mounts `WorkChooser` only on active Home while Explore is enabled
and the hand-over has not begun. Its city action shares the nav control's
intent warm-up and `startExplore`. Opening the dialog adds one same-URL
history entry. The Work link replaces it, while the city action consumes it
before Explore creates its own entry. One Back returns to Home from either path.
The chooser releases the Work button and Moonrise on departure so other routes
keep direct Work navigation.

Opening the dialog loads `WorkClimb`. It copies the approved poses from
Home’s graphite atlas into a small strip and a separately clipped grip,
then steps through Work’s timing with finite Web Animations. Closing the
dialog releases both canvas stores. Moonrise uses a portal into the existing
button, reversible transform and opacity tracks, and one timeout for the
next reveal or return. Both skylines use inline art, so no city packs load.

`CoastStory` belongs to those lazy city controls. More Info pauses the view
and expands the mounted card into a modal, full screen on phones or beside
the scene on larger screens. A same-URL history entry preserves the live
Explore ticket. Close, Back and Esc return focus to the paused card. Links
open in new tabs so the tour survives a visit to Work or the exhibit.
Expansion keeps the same `anime-city:card` open edge and plays no second chime.
The work highlights are phrases from the existing résumé descriptions.

## Route lifecycle and resource ownership

Only the active route advances ordinary simulation. The shared contract is small
and deliberately not a framework:

- `lib/useRouteRetention.ts` + `lib/route-retention.mjs` own one residency slot per
  explicitly admitted environment: `{resident, generation}` from wall-clock
  deadlines (a late or throttled timer can never resume an expired runtime; route
  render checks the deadline first). Focus/visibility sweeps evict idempotently.
  No runtime objects live in the hook. `generation` keys the subtree, so an expired
  return reconstructs rather than resumes.
- `components/RetainedEnvironment.tsx` owns DOM isolation only (`hidden` + `inert`,
  `display: contents` while active). Each environment owns its own
  `suspend()/resume()/dispose()` in a client layout effect / mount cleanup, and
  fences late module arrival and asset completion against current activation.
- `lib/route-retention.mjs` is the single cross-route budget. Eviction order is
  Craft artwork, then Work, then Home.

| Route | Retained form | Inactive state | Lifetime | Return |
|---|---|---|---|---|
| Home (`RetainedHome`) | Runtime, actors, scene, planner, decoded assets | No scheduler/listeners/observers, 0×0 canvas, alpha scratch released | 10 min (`HOME_RETENTION_MS`) | Synchronous coherent frame; no reveal/welcome replay |
| Work (`RetainedEnvironment name="work"`, `WorkActive`) | Latest Work page props, completed document, one document runtime and decoded assets | Intent cancelled, subscriptions disconnected, scheduler stopped, 0×0 canvas, scratch released | 2 min (`WORK_RETENTION_MS`) | Revalidates DOM/viewport/motion/terrain, then a certified safe seat (never cached raw y); completed entrance not replayed |
| Craft (remounted page) | Bounded pool of suspended artwork runners + their canvases (`lib/genart/retention.mjs`) | Gallery unmounted; no scheduler job, observer or listener remains | 2 min (`CRAFT_ARTWORK_RETENTION_MS`); ≤12 entries; ≤16 MB wide / ≤8 MB ≤480 px | Retained artwork continues; evicted artwork regrows from its seed |

Craft is not a hidden retained page: that would keep 18 studies and a second
`<SEO>` head mounted, while the pool already supplies continuity at bounded cost.
Its actor is not retained either: every visit places Ben quietly again.
`pages/craft/index.tsx` still accepts `active` if a future retained Craft is
measured and justified. Routes in `ISOLATED_ROUTES` (`lib/route-retention.mjs`:
`/dev`, the playground's world, ASCII and motion exhibits) and `/archive/*` pass
`retainInactive=false`, which disposes both slots immediately and releases the
Craft pool; review worlds and exhibit engines never coexist with hidden
production environments. Exhibits are not retained: each disposes on exit.

Resource ownership: asset owners are per instance (`WorldAssets.resources()`
reports referenced images and *estimated* RGBA bytes separately from cumulative
decode counters). There is no global decoded-image cache, no shared mutable
manifest and no shared image pool; identical URLs may or may not share a native
decoded surface, so do not add pooling without native-memory evidence.
Exception, parsed JSON only: document runtimes (Work/Craft actors) fetch sprite
manifests through `memoizedFetchJSON`, a page-lifetime memo bounded by the fixed
manifest URLs (~100 KB). Each caller receives a structured clone (no shared
mutable manifest); failures and disposed owners' late results are never stored.
It exists because hosting revalidates manifests on every remount, which delayed
Ben's revisit pose by sequential round trips.
Alpha-hit/extent owners expose `releaseBackingStore()` (drop scratch canvases,
keep numeric masks). Craft artwork shares one frame scheduler (`lib/genart/scheduler.mjs`;
jobs exist only while animating, none while hidden), two IntersectionObservers
(`viewport.mjs`: visible/near tiers; distant artwork is never initialized), one
ResizeObserver (`resize.mjs`) and a reference-counted render scratch per grid
size (`scratch.mjs`). Runners never request frames themselves. Retention keys
include `GENART_VERSION`, type, seed, size and theme, so a changed algorithm or
deployment never adopts incompatible artwork. Pool claims, presence/stat reads,
release and budget operations synchronously sweep wall-clock expiry; browser timer
delivery is only a disposal wakeup. Mounted cards allow an expired claim to clear
their parked handle before resuming or returning it to the pool. A failed final
GenArt frame uses the same stop path as ordinary suspension, including visibility
listener removal. Long-lived module singletons must
not capture component scope (a minifier-inlined closure once retained a whole
detached gallery; the Craft lifecycle check asserts zero detached cards).

Craft's strange attractors still use a 700-pixel simulation grid and 80,000
iterations per animation frame, including thumbnails. Shared scheduling and
offscreen suspension bound lifecycle work but do not bound the combined CPU cost
of visible artworks. A local investigation reproduced UI-thread saturation on
the landing gallery; route arrival itself was fast. The renderer now memoizes
exact density shades within a frame in a bounded 256 KiB table (included in each
runner's retention estimate), writes packed RGBA pixels with native byte order,
and selects scalar iteration formulas once per runner. These preserve output;
they do not resolve the remaining main-thread saturation. Moving computation off
the UI thread remains follow-up work; changing resolution, iteration counts or
animation cadence would need visual review.

## Illustrated world

| Boundary | Owns | Extend here for |
|---|---|---|
| `components/WorldHome.tsx`, `RetainedHome.tsx` | DOM shell, status, scene/settings controls; active/suspended boundary | UI and mount options; no frame-by-frame React state |
| `lib/world/traversal-config.mjs` | Home defaults and preview feature/seed routing | Feature admission, preserving production/debug separation |
| `lib/world/runtime.mjs` | Assets, scene composition, input/lifecycle, update arbitration, painting | Integration and priority ordering; no competing policy loop |
| `lib/world/living-planner.mjs` | Utility intentions, motivations, bounded history/cooldowns | Ordinary autonomous decisions, persistence and contextual eligibility |
| `lib/world/ground-navigation.mjs`, `depth-route.mjs` | Destination routing and incidental ground passages | Route feasibility; driftwood stays behind the actor's paint layer |
| `lib/world/physics-adapter.mjs`, `traversal-world.mjs`, `supported-traversal.mjs` | Original physics boundary, traversal ownership and calibrated contacts | Movement/admission; never move roots in a policy or renderer |
| `lib/world/seating.mjs`, `quiet-activities.mjs`, `reading-cadence.mjs`, `sketch-cadence.mjs` | Seat lifecycle and approved quiet activities | Coherent entry/exit and variable seated reading/sketching, using the same clock |
| `lib/world/behavior-world.mjs`, `behavior/` | Exclusive action ownership, expression, handling, manipulation, fetch, dog bow policy | Short/special actions and their existing cancellation rules |
| `lib/world/scheduler.mjs`, `assets.mjs` | One scheduler boundary, per-instance resources and lazy decode | Lifecycle/performance work without extra loops or global caches |
| `scene-config.mjs`, `scene-objects.mjs`, `projection.mjs`, `coastal.mjs` | Persistent scene compatibility, presets, geometry and coastal rendering | Environment edits preserving art/contact registration |

Explicit interaction, weather/shelter, transitions, protected companion actions
and lifecycle suspension retain priority over ordinary intentions. A frame has one
human movement owner. Seating/traversal may adapt physics, but canonical colliders
are restored before other subsystems inspect them. The depth route does not write
actor positions or saved layouts. Rendering reads simulation state; it does not
advance decisions, consume cadence randomness or schedule animation.

`createQuietActivities` holds at most one seated cadence (read or sketch). It is
created when admission succeeds and is kept for an in-place change to the same study.
Put-away, cancellation or another activity discards it. Only the world step's `tick`
advances it, and only while its own activity owns playback. The quiet renderer's own
`selection` override paints its frame. `snapshot()` remains reading-only for
existing consumers. `sketchSnapshot()`/`inspect()` feed development inspection
(`inspectAutonomy().sketching`). `document-world.mjs` uses `readingRenderer` directly
and keeps its looping clips.

Ben uses persistent, irregular quiet intentions. Andy retains independent behavior;
shared pet/fetch opportunities must respect both characters' protected activity.
Scene choices/customization retain their existing storage schema and migrations.

`core.mjs` installs the smaller frozen physics/Graphite/relaxation registry;
`modules.mjs` composes Home's additional frozen modules and adapters. Frozen vendor
code is a compatibility boundary, not the place to add new policy.

## Document surfaces and validation

`components/DocumentWorld.tsx` and `lib/world/document-world.mjs` adapt the same
core to settled Work content. `work-entrance.mjs` owns the Work divider climb,
including its phases, clipped-envelope admission and production switch. It is a
transient presentation over the canonical document actor, stepped by Work's one
scheduler, and releases once to Work's own `choose()` loop rather than Home's
planner. `WorkEntranceControls` is its development-only review panel. `typography-terrain.mjs` owns
the review-gated compact Work policy: geometry-driven terrain choice (dividers vs
settled title lines), title/ink measurement, exact sprite-alpha profiles, support contact and
title-step certification. `document-world.mjs` applies it through the same runtime, entrance
controller, scheduler and Relaxation/Graphite rendering. Scale changes only while unplaced.
`document-geometry.mjs` certifies DOM surfaces and
routes; document actors must not overlap text or block interaction.
Coordinate spaces: support/blocker geometry and the actor root are
container-relative document coordinates; physics uses a local vertical domain
(`originY`). Ben paints on a **document-anchored layer** (`position: absolute` in
the content container, `transform` in container px), sized by
`anchoredLayer()` to the container width × the union of every paintable pose
envelope, so native/compositor scrolling carries him with his support. A pure
scroll never repaints, remeasures or moves him; scroll only updates
offscreen/chrome/sky state. Birds use a separate fixed strip allocated only while
a flock is visible, drawn by the same scheduler. Never size a document actor
canvas to the viewport or document. See
[scroll handoff](handoffs/scroll-viewport-policy.md).

## Craft sketchbook

Phase II.5 candidate: `components/CraftGallery.tsx` now owns the existing shared
Study/Caption/rows/sheet, tracker and activity boundary. `/craft` renders
`composeCraftSelection()` (the featured strange attractor alone, retaining
full-collection numbering); `/craft/studies` renders the unchanged `composeCraft()`
composition. Both use the same `craft:<slug>` pool keys, lazy tiers and resolution.
The 720 px route constraint includes both routes. Ben remains on the landing's
original support only; collection hairlines are decorative. `studies` is reserved
against dynamic study slugs. The following paragraphs describe the shared
composition and the previously shipped full-gallery landing.

`pages/craft/index.tsx` composes collections from `lib/data.ts` and exhibit
shelves from `lib/exhibits.ts`:
`craftItems` stays the only source of studies, titles, canonical seeds and
routes; `craftCollections` (typed rows: `feature`, `pair`, `lead`) and
`composeCraft()` decide presentation and numbering. Studies a collection does
not place in a row fall into its sheet, so curation cannot drop a study, and a
collection without studies is not rendered (no placeholders). Interactive work
is not a study: `lib/exhibits.ts` (`exhibits`, `craftShelves`, `composeShelves`)
lists the playground's exhibits once, with a static preview capture each, and
Craft shows the `world-building` (graphite) and `experiments` shelves after the
featured study. Shelves never renumber studies (pinned by `creative-studio.test.mjs`);
their hairlines are decorative, so the studies hairline stays Ben's only
support. A contents line under the introduction links the sections and the
playground. Exhibit copy lives outside `lib/data.ts` so Work and the study view
do not ship it.
Each study is a `figure[data-craft-study]` with a square `[data-frame]` (the
artwork keeps its intrinsic composition) and a caption whose title is the one
link to `/craft/<slug>?seed=<hex>`. The canvas keeps its in-place click reseed;
`GenArt`'s optional `onSeedChange` keeps caption, link and the study HUD in
sync. Gallery lifecycle (shared tracker/scheduler, lazy tiers, retention keys
`craft:<slug>`, `resolutionScale` 0.62) is unchanged.

Ben on Craft is `DocumentWorld variant="craft"` (`quiet` in the adapter):
- Terrain: only `[data-platform="craft"]` collection hairlines, measured like
  Work dividers (contact on the line's bottom edge, settled flag, semantic id).
  Every `[data-craft-study] [data-frame]` is a full exclusion zone even before
  its lazy canvas mounts; text and media are blockers as on Work.
- Poses: the approved ledge seat (`ledgeDangle`, `ledgeSit` under reduced
  motion), native `ledgeSitDown`/`ledgeStandUp`, the shared `SketchCadence`
  and put-away before standing. No ground seat, drops, hangs, crossings or birds.
- Arrival (approved 2026-12-15, `craft-entrance.mjs`, gate
  `CRAFT_ENTRANCE_PRODUCTION`): once per tab session (`sack.craft.entrance.v1`
  plus a module guard) Ben climbs onto the hairline's far end with the Work
  climb (`planWorkEntrance` with `surface:'craft'`, clipped at the line's bottom
  edge), walks the certified lane to his seat, sits natively and starts
  sketching. Revisits, reduced motion and refused admission use the instant
  placement already sketching (the reading pack is preloaded before admission).
- Policy (`chooseCraft`): long irregular sketching, seated rests and rare short
  walks along the same hairline.
- Loop: the adapter's fixed-step scheduler requests frames through
  `sharedFrameRequests(genArtScheduler())`, so the actor and every artwork share
  one animation frame. Compact widths (<640 px) and short viewports keep the
  shipped suppression; the actor shell is lazily loaded.
- Lifecycle: mount/dispose with the page; `active` is passed explicitly, so a
  future retained Craft would suspend it like Work.
- Review: production always resolves the shipped entrance (`arrive`, or
  `instant` when the gate is off). The development Craft entrance panel replays
  `arrive`, `instant` or the unchosen `drawn` reveal (dev-only
  `craft-reveal.mjs`, never in production chunks). All run on Craft's one
  scheduler and fall back to the seat.

## Creative playground

`/craft/playground` is a static directory (`pages/craft/playground/index.tsx`)
of the exhibits in `lib/exhibits.ts`: numbered rows, one static WebP capture
each (`public/craft/previews/`, regenerated by `scripts/capture-craft-previews.mjs`
from the real engines), no canvas and no engine module. Each exhibit owns its
engine and lifecycle; there is no shared exhibit runtime or registry beyond the
metadata. The Dock keeps three destinations (Craft stays highlighted).

| Exhibit | Route | Engine / boundary | Lifecycle |
|---|---|---|---|
| Graphite world | `/craft/playground/world` | `WorldSandbox.tsx` → the shared `createWorld` with `sandboxFeatures()` (Home's living policy and traversal; no welcome, autoplay, claim or review APIs) and `sceneStorage` from `lib/world/sandbox-storage.mjs` | Isolated route; disposed on exit |
| Motion studio | `/craft/playground/motion` | `MotionStudio.tsx` → `lib/world/motion-studio.mjs` over the vendor physics, Relaxation, Graphite, Expression, Companion/DogRenderer, Bow and quiet-activity controllers; catalog in `motion-catalog.mjs` | Isolated route; packs per action; disposed on exit |
| Graphite Control (candidate) | `/craft/playground/control` | `GraphiteControl.tsx` → `lib/world/graphite-control.mjs`; fixtures, key map and the manual policy (`manualInput`/`manualStep`) in `control-presets.mjs`; vendor physics + `createTraversal` step and supported clips, Relaxation, quiet activities, Companion/DogRenderer | Isolated route; packs per preset; disposed on exit |
| Graphite Garage (candidate) | `/craft/playground/garage` | `GraphiteGarage.tsx` → `lib/garage/garage.mjs` over `vehicle-dynamics` (verbatim package dynamics), `vehicle-mechanics`, `vehicle-compose` (exact RGBA patches) and `vehicle-orientation`; assets in `public/garage/` | Isolated route; one vehicle admitted at a time; disposed on exit |
| Between Worlds (Playground exhibit) | `/craft/playground/between-worlds` | `BetweenWorldsLab.tsx` → `lib/between-worlds/lab.mjs` (Canvas 2D; deterministic `director.mjs` timeline) over the approved departure v0.6 and the 993 Turbo packs via `lib/graphite-3d/pack.mjs`; review controls and the inspect API are development only | `ISOLATED_ROUTES`; no autoplay under reduced motion, pauses when hidden; disposed on exit |
| Graphite City (dev only) | `/craft/playground/city` | `GraphiteCity.tsx` → `lib/graphite-city/game.mjs` (three.js in a lazy chunk, this page only; seeded district, 120 Hz vehicle model); keys on the focused canvas | Isolated route; production 404, unlinked; aborts loads, releases the WebGL context on exit |
| Graphite 3D lab (dev only) | `/dev/graphite-3d` | `Graphite3DLab.tsx` → `lib/graphite-3d/lab.mjs` over `pack.mjs` (loading, wheel phase, compositing steps) and `compose.mjs` (pure pixel ops); packs in `public/graphite-3d/` | Dev route; production 404, unlinked; disposed on exit |
| ASCII worlds | `/craft/playground/ascii` | `SignalField` and `AsciiControls` (shared with `/archive/ascii`) | Isolated route; reduced motion waits for an explicit start |
| Generative lab | `/craft/playground/generative` | One `GenArt` (published families and canonical seeds only); full view, sharing and PNG export stay in `/craft/[slug]` | Ordinary document route |
| Buddy Run | `/play` (unchanged route) | `AsciiGame` plus a return link hidden during a run | Ordinary document route |

Sandbox persistence: `createWorld({sceneStorage})` routes the layout read, save,
coastal migration check and migration flag through one injected Storage-shaped
store (Home omits it and keeps `localStorage`). The sandbox store is the
`sack.playground.world.v1:` namespace in sessionStorage (memory fallback), so an
arrangement survives leaving and returning in the tab but never reads or writes
Home's layout, flag or welcome claim; reset clears only that namespace. There is
no export/apply-to-Home.

Short touch-landscape arranging uses the existing `uiChrome` boundary to move the
Dock aside and restores it on Done/exit. The Dock's hidden state is inert and
removed from assistive navigation while preserving its visual transition.
Sandbox toolbar avoidance measures actual visible copy/controls, not empty panel
space; compact rows and precise measurements keep the illustration usable.

The motion studio is not `/dev`: it exposes no review API, imports no preview
recipe and offers only actions whose context it can present (ground clips, a
hairline ledge, placed actors for native petting and a conservative low-rock
fixture; no tall mantle, lean or fetch). One fixed-step
scheduler (rate 1/½/¼ is its `timeScale`), seeded cadences for deterministic
replay, a canvas bounded to its stage (≤ 2× DPR), a hidden-tab stop and full
disposal.

Graphite Control and Garage share `lib/playground/held-input.mjs`: held intents
by key `code` and per-pointer id, edges only on not-held → held (auto-repeat
ignored), and release on blur, focus leaving the exhibit, hidden tab, browser
shortcut modifiers, pause, reset and dispose. Clearing also drops buffered edges,
even after the key or pointer has been released. Keys
are ignored in editable fields, on links and on focus outside the exhibit
region; Space/Enter on a focused button stay native. Touch pads
(`PlaygroundControls.tsx`) use pointer capture and release on up, cancel and
lost capture. Both shells keep the latest choice while their runtime imports.
A failed asset admission can retry that choice in place. Revisions fence late
completion after a switch or route exit.

Control has exactly one movement owner per tick: an active traversal clip, else
an activity (pet approach, sit/read/sketch/stand), else `manualStep`, which maps
held intent to native `World.tick` input (no auto-grab; a jump grabs only while
held; running yields to certified step clips). The Traversal preset also admits
the Alpine boulder's supported ascent and descent using the same alpha fit and
clearance check as Home. Up at the ascent entry requests the clip. Walking
toward the top edge requests descent. During either clip, new action edges
expire and held movement resumes at the exit. The camera clamps to the stage,
holds a horizontal dead zone and skips easing under reduced motion. Andy rests
and wags only while his preset participates. Switching presets retires the
current activity and fences pending pack admission. A pause or focus loss also
retires a pending seated study. Admitted activities resume from the same pose. See the
[traversal inventory](handoffs/graphite-phase-iii-refinement.md).

The Garage renders the Garage v1.0 package exactly: rectangular RGBA replacement
patches and source-over light/brake/tailgate layers, verified against the
manifest `rgbaSha256` in Node. Dynamics are the package's own (993 and Tacoma),
pinned by golden traces. `vehicle-orientation` admits only approved views: the
canonical side view and its mirror today, future `manifest.views[]` when drawn;
there is no rotation or warping. The scheduler runs only while something moves
and stops when parked, paused or hidden; a vehicle switch aborts and fences the
previous load. A vehicle switch resets pause along with the mechanical state.
Changing inspection/driving mode while paused retains pause and starts any
queued door or tailgate closure on resume. Both modes expose pause and reset.

### Phase II.5 candidate boundaries

Motion adds plain-data `MOTION_GROUPS` and `MOTION_STUDIES` beside the unchanged
12 Ben / 8 Andy catalog. The same `motion-studio.mjs` scheduler owns every take,
including two-character petting, low-rock traversal and seated sequences. It
reuses Relaxation, Companion, `createTraversal`, and `createQuietActivities`;
terrain renderer/geometry modules and artwork load on demand. No second world,
world-preview recipe, canvas inspector, scheduler or global decoded cache is
admitted. Reset retires the old clock and increments the async revision.

Sandbox's `arrangement` construction option validates one scene's rocks/ground
with the existing v1 scene adapter. The shell applies a small plain-data preset
by disposing/reconstructing its runtime, never by relocating a live actor.
Other-scene edits survive; Home omits the option. The bounded scene namespace is
unchanged. One separate session key, `sack.playground.world.hint.v1`, remembers
that the arrange hint has been seen and is intentionally not reset with scenery.

GenArt stills use existing runners, one frame per shared scheduler turn, at
deterministic virtual 60 Hz. `lib/genart/still.mjs` supplies per-family budgets.
The developing canvas is withheld, then shown without a transition and its job
removed. Keys distinguish `still1` from `motion`; normal runners/timestamps are
unchanged. Live motion reduction stops on current ink; explicit playback is
available in the study HUD and lab. This is bounded main-thread development, not
an off-thread efficiency improvement. Distant artwork remains uninitialized.
Frozen live ink is not retained as a deterministic cold still across mounts.

Buddy Run uses one shared pause/resume path for keyboard, touch and visibility.
Hiding pauses the run, clears held inputs, suspends its synth and cancels rAF;
showing resets its clock but leaves the run paused until a visitor gesture.

`scripts/*.test.mjs` contains Node tests, including source/art integrity.
`scripts/world-browser-session.mjs` owns CDP RPC; `scripts/browser/chrome.mjs` owns
portable executable discovery, isolated profiles and process cleanup.
`scripts/browser/production.mjs` owns build/server/test orchestration. Keep focused
browser assertions in their existing subsystem scripts. None of this tooling is
imported by the shipped application.

Detailed rationale: [optimization](world-preview/OPTIMIZATION.md),
[living policy](world-preview/LIVING-ENGINE-V2.md),
[contacts](world-preview/SUPPORTED-DESCENT.md),
[document geometry](world-preview/WORK.md), and
[audio](world-ambience.md). Historical reports are not current release manifests.

`dock-entrance.mjs` owns the transient foreground presentation on Home, with the
existing session claim and safe geometry fallback. `home-welcome.mjs` (production switch `HOME_WELCOME_PRODUCTION`)
sequences the first visit around it: actual reveal completion, a hold, Andy's
native arrival from beyond the left edge, then the unchanged dock entrance via its
`canBegin` gate. It owns the session claim and releases exactly once.
`runtime.suspend()/resume()` own the retained-Home lifecycle: every listener and
observer is registered in `attachLifecycle()` and removed by `detachLifecycle()`.
Scene/customization completions and quiet-activity admission that finish while
suspended are deferred or fenced by a suspension revision; disposal is idempotent.
`document-world.mjs` follows the same suspend/resume/dispose pattern for Work. `WorldPreviewControls` and
`preview-config.mjs` supply development-only playback recipes at `/dev`, delegating
to the existing controllers and scheduler. They never save staged actor positions.
