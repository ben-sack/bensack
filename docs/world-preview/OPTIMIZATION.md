# Graphite runtime optimization audit

> Historical implementation/review record. Current release status is in
> [PROJECT_STATE](../PROJECT_STATE.md); portable commands are in
> [DEVELOPMENT](../DEVELOPMENT.md). Earlier branch/deployment claims describe their checkpoint.

Branch: `codex/graphite-optimization`. Local only; no deployment. December 10,
2026. The baseline includes the earlier Work/Craft integration already in the
working tree. This pass preserves those page designs and Home's composition,
behavior timing, typography, scenery, navigation, sound policy and customization.
The requested exception is removal of the active ASCII density background.

## Release scope — Work only

The approved push includes Work, shared runtime optimizations and the ASCII
archive. Craft’s page integration and dedicated browser harness remain local
and are excluded from `main`; its masonry page matches the existing `main`
source. Shared quiet-gallery support remains dormant for a future integration.
The measurements below record the reviewed optimization snapshot, which still
included that local Craft prototype. Craft character/decode/readiness results
therefore describe the deferred experiment, not functionality enabled on `main`.
Home/Work measurements remain representative of the approved changes.
The default production browser command covers Home/Work and verifies that Craft
has no character layer; `--craft-control` requires the deferred prototype.

Release verification after combining the existing `main` navigation fix
(`9ddf9ad`): a clean export of the committed tree passes TypeScript, **110/110
unit tests**, the 29-route production build, Home/Work production browser checks
and production rock-navigation/opt-in-stepping checks. The exported Craft page
is byte-identical to `main`; no gallery character layer is enabled. Browser
suites run serially to avoid software-rendering contention during finite
entrance/transition windows. No framework or dependency upgrades were made.

## Prioritized findings and changes

| Priority | Evidence and consequence | Resolution and source |
| --- | --- | --- |
| P1 — confirmed | Home decoded 90 images at startup, including both themes and inactive scenery. Its cold run made 127 requests and transferred 6.05 MB. | Scene/theme admission before commit, instance-scoped URL de-duplication and fixed light-only Home actor policy. [Asset owner](../../lib/world/assets.mjs), [Home admission](../../lib/world/runtime.mjs), `ensureSceneAssets` / `setTheme`. |
| P1 — confirmed | Unrelated project hovers immediately cleared the document canvas while a 180ms measurement timer was pending. The baseline hover sequence recorded 64 blank-clear events, including roughly 180ms visible gaps. | Preserve the last safe pose while coalescing layout updates; keep the camera current during scroll; immediately revalidate viewport/font/media changes, support and text clearance before resuming. [Document adapter](../../lib/world/document-world.mjs), `invalidate`, `draw`, `measure`. |
| P2 — confirmed | Work/Craft loaded reading/sketching and stretch atlases before those actions were needed, plus the opposite theme. | Initial character sheet only; optional packs load on intent and can fail/retry without hiding the existing pose. Theme publication waits for all currently needed sheets. [Document loading](../../lib/world/document-world.mjs), `load`, `ensureReading`, `ensureExpression`, `setTheme`. |
| P2 — confirmed | The content-page density field had a second animation loop and pulled in its large ASCII module. | `_app` no longer mounts/imports it. The exact former density settings are preserved at `/archive/density`; the component and `/archive/ascii` remain available. [App](../../pages/_app.tsx), [density archive](../../pages/archive/density.tsx), [preserved source](../../components/SignalField.tsx). |
| P2 — confirmed coupling | Documents installed navigation, nature, weather, companion, living-policy and editor modules even though they use a small character subset. | Split [core](../../lib/world/core.mjs) from [Home module composition](../../lib/world/modules.mjs). Documents opt into only ambient rendering and expression handling. |
| P2 — confirmed compatibility debt | Home and documents independently replaced `moveX`; seating temporarily changed the live platform's solidity. | One [configured physics boundary](../../lib/world/physics-adapter.mjs); cached activity-only platform views preserve real colliders throughout request/tick calls. [Seating compatibility](../../lib/world/modules.mjs). |
| P2 — confirmed waste | Ambient adaptation allocated coordinate arrays, ticked the old bounds, then overwrote positions. Behavior notification built/serialized snapshots every physics tick even when nothing changed. | A single bounded ambient update and field-based change detection; build status snapshots only for actual changes. [Ambient adapter](../../lib/world/ambient-adapter.mjs), [behavior arbiter](../../lib/world/behavior-world.mjs), `notify`. Rates and ownership are unchanged. |
| P2 — confirmed development lifecycle defect | A hot remount could reuse a canvas carrying the retired instance's ready phase before the new world existed. | Clear stale phase identity at construction. Late image publication is fenced against disposal, including the microtask between decode and renderer assignment. [Runtime](../../lib/world/runtime.mjs), [asset tests](../../scripts/world-assets.test.mjs). |
| P3 — confirmed regression gaps | One unit assertion hardcoded an obsolete file count; an editor selector chose hidden duplicate scene buttons; the behavior harness raced autonomous actions between CDP calls. | Keep all inventory hashes, remove the obsolete directory-count assumption, select visible controls, reserve ordinary ground intent, and wait for asynchronous asset admission. The selector/autonomy problems were checked against the unchanged baseline. The production smoke harness was also updated to its existing public scene-picker-only UI; advanced editing remains covered by the development editor suite. |

## Measurements

<!-- MEASUREMENTS -->

| Route | Cold requests | Transferred MB | Readiness ms | Decoded image calls | Decode task CPU ms |
| --- | --- | --- | --- | --- | --- |
| / | 126.5 → 62.5 | 6.05 → 2.27 (**62.4% less**) | 515 → 269 | 90 → 26 | 490 → 219 |
| /work | 47.0 → 38.0 | 2.49 → 1.29 (**48.3% less**) | 2997 → 2908 | 8 → 2 | 280 → 100 |
| /craft | 37.0 → 31.0 | 2.03 → 0.92 (**54.8% less**) | 1100 → 737 | 6 → 1 | 267 → 80 |

Cold values are means of two samples; request averages can contain halves.

| Workload | Main-thread CPU % before → after | RAF callback p95 ms | Frame-interval p95 ms |
| --- | --- | --- | --- |
| Home, alternating three-sample control | 34.3 → 34.8 | 6.1 → 6.2 | 16.8 → 16.7 |
| Work, two steady samples | 18.3 → 5.3 | 2.4 → 0.9 | 16.8 → 16.8 |
| Craft, two steady samples | 100.0 → 100.0 | 10.6 → 10.1 | 83.4 → 83.4 |

Home control ranges overlap: 32.9–35.2% before and 33.9–35.5% after. The earlier standalone Home samples were 28.2% and 35.2%; the alternating control is the more useful comparison.

A separate Craft control suspended only the character scheduler without changing gallery layout or art. CPU remained 99.97% active versus 99.98% suspended, while character draws dropped to zero. The remaining saturated workload is outside the character loop.

| Browser JS | Before → after |
| --- | --- |
| /, cold transferred scripts | 218.8 → 220.5 KB |
| /work, cold transferred scripts | 211.2 → 189.6 KB |
| /craft, cold transferred scripts | 187.3 → 187.3 KB |
| /, emitted route-entry gzip | 146.5 → 146.4 KB |
| /work, emitted route-entry gzip | 144.5 → 144.4 KB |
| /craft, emitted route-entry gzip | 144.2 → 144.1 KB |
| All emitted browser chunks, gzip | 298.8 → 302.8 KB |

Total emitted JS includes the new density archive and shared lifecycle code; it is not a build-wide bundle reduction. Deferred/unused code is avoided on active content routes.

Four navigation cycles end on Craft: live decoded-image objects 6, 6, 6, 6 before and **1, 1, 1, 1 after**; DOM nodes 1017, 1017, 1017, 1017 before and 1247, 1005, 1005, 1005 after.

Forced-GC JS heap at the last cycle: 11.71 → 11.14 MB. Whole-browser RSS ranges across those cycles: 1276.28–1364.16 MB before; 1168.62–1472.82 MB after. RSS varies across cycles; lower image-object/heap counts do not establish lower whole-browser RAM use.

The same hover sequence records **64 → 0 blank-clear events**. The separate scroll-during-measurement regression also passes.

A fresh four-cycle lifecycle-only run holds 1, 1, 1, 1 decoded-image objects and 336, 336, 336, 336 DOM nodes. The profiler permits initial detached-node collection and checks for growth after warmup; decreasing initial counts are not classified as a leak.

Scene switching remains about 2.27s before and 2.28s after, including the unchanged 2.2s animation. Software-rendering transition callback p95 averages 44.1 → 45.6ms; it remains a hotspot, not an optimized result. The first deferred alpine visit adds 10 requests / 667.5 KB; later scene visits use the browser/instance caches.

**Validation:** 106/106 unit tests, TypeScript, optimized build (29 routes), Home/Work/Craft browser checks, transition/mask checks, scenery editing, behavior ownership, lazy audio and explicit asset-failure/retry checks pass. All 156 sprite/manifest hashes and preserved layout/source files match the baseline. Production inspectors remain absent. Physical-device and long-duration limits are described below.

Measurements use local optimized Next.js builds, Chrome headless with GPU
disabled, a 1440×1000 CSS-pixel viewport at DPR 1, two cold-cache samples per
route, and four-second steady windows. They are a reproducible software-rendering
comparison, not a claim about a physical phone or production CDN latency.

Readiness is the first usable world pose, not the end of Ben's Home entrance.
Work intentionally still waits for existing layout/text entrances. Network totals
include normal Next/browser requests and encoded response bytes. Image decode
trace durations sum decode tasks across threads; `decode()` promise waits also
include fetch time and are recorded separately in the raw data.

CPU is task/process CPU divided by wall time, where one fully busy core is 100%.
The initial isolated Home runs drifted upward across time; an alternating
baseline/optimized control was added rather than attributing that drift to a code
change. No meaningful Home steady-CPU improvement is claimed. Craft remains
dominated by its existing generative canvases; this pass does not tune their
cadence, resolution or visual output.

RSS includes owned browser, renderer, GPU and utility processes plus browser
graphics caches. Treat its ranges as context, not precise image-memory savings.
Forced-GC heap, DOM-node and live-image checkpoints are better lifecycle evidence.
Validation caught image-node retention in an intermediate asset-owner version
that explicitly removed retired image `src` attributes. The final owner drops
references without changing decoded sources; repeated navigation verifies that
old sheets are collected and current-sheet counts do not accumulate.

Tracked summaries: [measurements](PERFORMANCE.json). Full raw request/decode
records, screenshots and intermediate diagnostics remain local under
`.screenshots/world-preview/performance/` and
`.screenshots/world-preview/optimization/`. A focused source delta against the
initial integration snapshot is saved locally as
`.screenshots/world-preview/performance/optimization-vs-baseline.patch`; it excludes
the unchanged Work/Craft page markup, making this pass reviewable independently
of the earlier uncommitted integration.

## Shared runtime boundaries

```mermaid
flowchart TD
  Home[WorldHome React shell] --> HA[Home environment adapter]
  Docs[DocumentWorld React shell] --> DA[DOM platform and gallery adapter]
  HA --> Core[Physics / Graphite / Relaxation core]
  DA --> Core
  HA --> Policy[Home behavior arbiter / seating / weather / editor]
  HA --> Assets[Instance-owned staged assets]
  DA --> Assets
  HA --> Clock[One fixed-step scheduler per mounted world]
  DA --> Clock
```

- [core.mjs](../../lib/world/core.mjs) installs only the frozen character physics,
  Graphite and relaxation modules in a private registry. Home composes its extra
  environment modules through `modules.mjs`; no mutable browser-global registry
  or new engine/framework is introduced.
- [physics-adapter.mjs](../../lib/world/physics-adapter.mjs) accepts a standing
  height and either a Home viewport corridor or certified document paths. Native
  collision, gravity, action sequences and the original 120Hz simulation remain
  authoritative. Trials use `this`-based movement and cannot move the live actor.
- [assets.mjs](../../lib/world/assets.mjs) owns manifests, image promises and
  renderer references. Frozen vendor drawing methods are reused without calling
  their eager all-theme constructors. An instance caches a URL once, retries
  failed loads, checks liveness after awaits and drops ownership on disposal.
  Caches are bounded by the approved catalog and mounted-world lifetime, not a
  permanent global image cache.
- [runtime.mjs](../../lib/world/runtime.mjs) retains Home composition, scenery
  projection, scene transitions, editing and policy orchestration. A scene/theme
  loads before publication; old scenery stays visible while loading or after a
  recoverable failure. Active-scene asset admission includes wide-screen extras
  so sparse saved scenes remain complete after resizing. Cloud/prop additions
  publish only after their image is usable.
- [document-world.mjs](../../lib/world/document-world.mjs) remains a DOM adapter,
  not another sprite engine. It owns measured platform/text/media exclusion
  policy and viewport suspension. Optional sheets do not gate its initial pose.
  No Work/Craft layout, typography, content, project image or gallery rendering
  code is redesigned in this pass.
- [behavior-world.mjs](../../lib/world/behavior-world.mjs) remains the sole Home
  action arbiter. Asset loading reserves existing ownership; viewport, weather,
  editor, reduced-motion and route interruptions retain their current priority.
  [scheduler.mjs](../../lib/world/scheduler.mjs) is unchanged: one cancellable RAF,
  fixed-step accumulation, no hidden-tab catch-up.
- Audio remains separate through [useWorldAmbience](../../lib/useWorldAmbience.ts)
  and [ambience](../../lib/world/ambience.mjs). No world ambience recording is
  requested before an intentional gesture. The existing Dock still preloads its
  small UI cue recordings (`enable-sound`, `disable-sound`, `blow`); those requests
  are included in both baselines and remain unchanged. The existing Howler import/unlock timing and scene
  crossfade are preserved; moving initialization behind an asynchronous gesture
  import could break mobile authorization and was not justified here.

## Artwork and capability inventory

All 156 baseline files under `public/sprite-world`, including manifests and
existing duplicates/experiments, retain their original byte hashes. The
[integrity inventory](ARTWORK-INTEGRITY.json) and tests cover pixel sources and
animation sequences. The 127 canonical files are mandatory in a checkout; the
29 existing untracked duplicate backups are checked when present, so the tests
do not depend on personal backup files. The frozen vendor source inventory also
still passes.

| Capability / assets | Current state |
| --- | --- |
| Ben Graphite identity and Andy refined gait | Integrated, enabled; exact source artwork unchanged. Home deliberately renders the approved light actor sheets in both scenery themes, matching its pre-pass policy. |
| Coastal and alpine composition, clouds, birds, weather | Integrated; only active/requested scenery/theme pixels are admitted. Metadata for validated saved scenes remains available. |
| Home entrance, low hops and rock seating | Enabled with unchanged timings and geometry. |
| Expressions, handling, manipulation, fetch and bow | Integrated, lazily loaded; public Home policy and existing preview/review exposure are preserved. |
| Stepping/traversal pack | Opt-in preview experiment; ordinary Home retains low hops. No traversal sheet is added to normal Home startup. |
| Work read and Craft sketch clips | Work reading is enabled and requested lazily. Gallery sketch support is dormant; the Craft page integration is deferred locally. Candidate retrieval/entry drawings are not enabled. |
| ASCII density field/playground | Density archived at `/archive/density`, playground at `/archive/ascii`, with source retained; no active content-page background mount. |
| Original physics/relaxation render atlases | Preserved for provenance/prototype compatibility; metadata can be active without requesting the old render sheets. |
| Style variants and retired meadow configuration | Preserved experimental/future-use assets and saved-data compatibility, not active default pixel loads. |
| Existing files named ` 2` | 29 exact duplicate copies, preserved rather than silently deleting untracked user files. They are not requested by the active runtime. |
| My Story | Out of scope; untouched. |

Some manifest status text reflects the original handoff rather than later runtime
integration. The table above describes current code admission, not new artwork
approval. No sheet was repacked, regenerated, downscaled, recolored or reordered.

## Regression protection and reproduction

```sh
npm run typecheck
npm test
npm run check
npm run build
WORLD_BUILD_DIR=/path/to/the/tested/.next npm run test:browser -- http://127.0.0.1:3016
node scripts/world-performance.mjs http://127.0.0.1:3015 before
node scripts/world-performance.mjs http://127.0.0.1:3016 after
node scripts/world-performance.mjs http://127.0.0.1:3016 after-lifecycle --lifecycle-only
node scripts/world-performance.mjs http://127.0.0.1:3016 home-control --home-control
node scripts/world-performance.mjs http://127.0.0.1:3016 craft-control --craft-control
```

`world-performance-report.mjs` regenerates the tracked summary and tables from
the recorded runs. `world-build-metrics.mjs` records emitted route-entry and total chunk raw/gzip
sizes. The profiler records cold requests, transfer, decode waits/trace costs,
readiness, RAF callback/interval distributions, main-thread and process CPU,
heap/RSS, hover blanking and forced-GC route/scene cycles. `--transitions-only`
isolates two route/scene cycles; `--lifecycle-only` verifies four cycles without
repeating cold-load traces. `--craft-control` alternates the
character scheduler between active and suspended without changing the art. The Home control alternates ports
3015 and 3016 to expose run-order/system-load variance.

The preserved baseline is `/private/tmp/sack-opt-lzsani5j`; the optimized local
snapshot is `/private/tmp/sack-opt-after`, served on port 3016. Development
regressions used 3017; the baseline/development servers have been stopped after
measurement. Their snapshots remain for reproduction. They have independent
dependency/build directories and do
not overwrite other running Next.js sessions. Baseline results were recorded
before application changes. The normal repository scripts remain portable;
these temporary directories and browser tests are local review tooling.

Validation results are summarized with the measurements above; remaining
limitations and follow-ups are listed below. Browser failures were diagnosed against baseline behavior;
tests now wait for actual async scene/asset readiness rather than fixed delays.

## Remaining debt and pragmatic follow-up

1. **Transition raster cost:** retain the approved 2.2s visual transition and
   current bounded scratch buffers. Mask/composite work is expensive in software
   Chromium. A later focused experiment can cache static group paints while
   retaining native endpoint/mask tests; do not add a general scene cache without
   measured gains and a DPR/theme/editor invalidation budget.
2. **Craft's existing generative workload:** it saturates the headless renderer
   in this test. Any cadence/resolution/visibility-policy tuning should be a
   separate artwork-focused change, not hidden in the character engine pass.
3. **Native memory budget:** whole-browser RSS did not fall consistently despite
   lower live-image and JS-heap counts. The four-cycle test finds no accumulating
   image objects or DOM nodes; it does not prove lower graphics-cache memory.
   Follow up with native/GPU memory traces and longer hardware runs before
   claiming an overall RAM improvement.
4. **Home-specific constants:** 490-unit ground, the legacy 900×530 domain,
   companion scale and weather limits still live in approved prototype policies.
   Documents use a local vertical origin and explicit horizontal configuration;
   they do not inherit Home scenery/navigation. Port these policies only when a
   real second environment needs them, with existing physics tests intact.
5. **Compatibility glue:** Home's nature/coastal draw routing, disabled legacy
   navigator goal selection and temporary companion exclusion in the living
   policy remain localized compatibility adapters. A versioned vendor port with
   explicit policy hooks would be cleaner, but a wholesale rewrite is not
   warranted for this portfolio.
6. **Repeated environmental queries and object recomposition:** dry-weather
   state/exposure and manipulation geometry can be cached further, but their
   current invalidation surface includes weather, clouds, props, theme and
   transitions. No unmeasured cache was introduced. Serialization for saved data
   remains on explicit edits; per-tick status serialization was removed.
7. **Coastal frame atlases:** one-theme loading already removes the unused half.
   Keep original frame files until a realistic network-latency experiment shows
   enough benefit to justify an extra generated delivery format and pixel/anchor
   validation. Duplicate on-disk files are not a startup network cost.
8. **Field validation:** physical mobile devices, Safari/Firefox, high-latency
   CDN loads and long-duration GPU/heap profiling remain follow-ups. Headless
   software-rendering percentages do not establish hardware battery usage.
