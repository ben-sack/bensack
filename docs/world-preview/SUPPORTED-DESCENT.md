# Supported traversal — v0.28.1 homepage integration

> Historical implementation/review record. Current release status is in
> [PROJECT_STATE](../PROJECT_STATE.md); portable commands are in
> [DEVELOPMENT](../DEVELOPMENT.md). Earlier branch/deployment claims describe their checkpoint.

Supported ascent and descent are enabled on Home after user approval of the
normal Alpine scenery. Release branch: `codex/homepage-traversal-release`, based
on current `origin/main`, including its coastal-bird correction. Craft, the pending
autonomy planner and duplicate backup assets are excluded and preserved locally.

## Release validation and architecture review

Read `README.md`, `CODEX-HANDOFF.md`, `release.json`, `QA-REPORT.json`, both source
manifests and the integrity verifier from `/Users/ben/Downloads/sack-descent-v0.28.1`.
`python3 verify.py` there passes: **53 files match SHA-256 and size**. These handoff
materials describe asset contracts and acceptance criteria; the current repository
controls the implementation. Historical lab code is reference material only.

The recovered Ben and Andy manifests and both atlas variants match the current
`graphite/` and `dog/` production files byte-for-byte. This checkout had v0.25
small stepping, not an integrated v0.27.1 supported ascent. The exact frozen ascent
was therefore added alongside descent. Only the two PNGs and manifest per clip
were copied into `public/sprite-world/mantle-up/` and `mantle-down/`. No baseline,
comparison artwork, per-frame crops, standalone inspectors, historical engines or
embedded base64 were added to public assets. Source manifests remain unchanged,
including their old candidate labels; approval provenance and hashes are recorded
in [SUPPORTED-ASSETS.json](SUPPORTED-ASSETS.json).

Current boundaries reviewed: `WorldHome`, `runtime`, `traversal-world`, the pure
`Traversal` sampler, `seating`, `ground-navigation`, `behavior-world`, `WorldAssets`,
`SpriteHitMaps`, the configured physics adapter, scheduler, coastal geometry and
review controls. Frozen vendor code, Ben, Andy and existing small-step assets
remain unchanged.

## Shared implementation

- [supported-traversal.mjs](../../lib/world/supported-traversal.mjs) creates native
  surface-contact plans from the frozen manifests. Ascent is seven frames / 1.50s;
  descent is its own seven frames / 1.55s, never reversed ascent. No sprite slices,
  body stretching, interpolation between images or artificial jump impulses.
- [traversal-world.mjs](../../lib/world/traversal-world.mjs) uses the **same**
  `Traversal` instance and seating/physics step boundary for small steps and both
  supported clips. Physics and ordinary gait do not advance the human while it
  owns the action. Andy still receives his normal update. Surface ownership goes
  ground → action → top or top → action → ground exactly once.
- The fixed render origin uses `(144,160)` from the manifests. The collision proxy
  follows separately registered pose roots. Descent standing roots are exactly
  `(163,160)` and `(195,202)` in cell space: offsets `(19,0)` and `(51,42)` from
  the surface origin. This matches the frozen base standing pixels; it does not
  mistake a contact anchor for locomotion's `(144,210)` feet anchor. A six-pixel
  collision margin keeps the landing root outside the outgoing collider.
- Only proxy roots are eased by the existing sampler. The sprite's surface origin,
  uniform actor scale and facing transform remain fixed for the whole clip. Source
  frames stay discrete; the original durations remain in the manifests. The
  approved playback adjustment is described below. Approach navigation
  uses the registered entry root, with at most 0.9px admission error. Sitting uses
  the same entry query; ordinary hopping remains the fallback.
- [runtime.mjs](../../lib/world/runtime.mjs) retains behavior arbitration, scene
  geometry, weather priority and lifecycle. New optional sheets use the existing
  instance-owned `WorldAssets`: current theme first, other theme on explicit review
  request, retryable failures, atomic pair admission and disposal fences. No extra
  scheduler, independent animation controller, physics library or renderer exists.

## Seating and pacing follow-up

The user reported that **sit on object** still hopped while **cross object** used
the supported ascent. A targeted test reproduced this on driftwood: automatic
entry had already acquired the traversal owner when the seating prepare phase
called `begin` again. That false return selected a jump and interrupted the clip.
Seating now queries the existing owner's target/kind and adopts that ascent;
it does not issue another start or fallback jump while traversal owns movement.

The user also requested a slightly faster ascent. The supported traversal now runs ascent at **1.265×**, about **1.186s** instead of 1.50s.
This combines the initial 10% speed increase with the requested additional 15%
(`1.1 × 1.15`). Source PNGs,
manifest durations, frame order, contact origin and proportions remain frozen.
Descent stays at **1.55s**; small steps, physics/world time and Andy
remain at their existing rates. The controller defaults to 1×; the 1.265× value is
an explicit traversal configuration, not a new engine or a changed source manifest.

Follow-up regression coverage checks the full supported ascent → sit → stand →
supported descent cycle for both props, directions and mirrors at 1×, 1.1× and 1.265×,
plus exact timing and a single simulation clock. The production browser passes
8 crossing and 8 sitting cases across both props, directions and themes, requiring
all seven ascent frames and rejecting any rendered jump/fall pose before sitting.
The follow-up passes all 122 unit tests, TypeScript and the optimized build.

## Conservative geometry and hierarchy

On Home and in the opted-in preview, at the current 0.5 actor scale (56px nominal standing height):

| Geometry | Behavior |
| --- | --- |
| Existing small eligible surfaces, >6px through 12px | Existing small step-up/down, unchanged |
| Supported surface 21px–21.5px, width ≥30px, clear corridor and passing contact tests | Native supported ascent/descent |
| All other sizes/shapes, insufficient head/body clearance, neighbors or bounds | Existing hop/collision/fall behavior |

The supported band is 42–43 atlas units, not the historical 34–50-unit ascent lab's
broad, vertically adapted band. The lower 20.5px candidate was tested and rejected
as a shared band: mirrored driftwood could admit ascent but not descent within the
hand-clearance tolerance. No anatomy distortion was introduced to force it to fit.
The upper band edge allows at most a 0.5px vertical standing seam; this still needs
further visual approval before broadening the band.

Review fixture profiles use the native rock body and main log shaft. Rock visual
height is support height / 0.875; a sixth of that visual height is excluded from
each collider side to avoid treating grass fringe as the solid rock body. Log
visual height is support height / 0.52; its high branch does not become a flat
walking ledge. These profiles calibrate support colliders separately from artwork. On
Home, the same calibration applies only to natural props whose existing art
size passes the narrow supported band. Saved scenery, image pixels, visual sizes
and positions are unchanged; source visual bounds remain separate from the collider.

Admission queries the decoded native prop silhouette through the existing cached
48×48 `SpriteHitMaps`. Approximate anatomical markers are manually registered from
the approved cells; alpha bounds are used only for occupied-body corridor bounds,
not as anatomical contacts. At scale 0.5, standing-foot height error must be ≤3.25px;
hand height may be 4px into the front face through 1.75px above the local silhouette.
These are conservative raster/face-contact tolerances, **not pixel-perfect contact
claims**. In the 16 accepted world cases, measured foot gaps range from −2.55 to
1.50px and hand gaps from −3.06 to 1.65px. Neighbor and viewport exclusion covers
the entire visible sprite corridor, not just the proxy root.

Pose roots, facing, scale, object kind/dimensions/mirroring, ground and support are
validated while active. Reverse/run/jump input, edited/removed objects, reset,
pause, weather, scene change, viewport, reduced motion and suspension release the
same owner. If an interrupted proxy lies below a solid top, it is projected to the
nearest legal collider edge before ordinary falling resumes; no jump impulse is
introduced. This safety correction can make abrupt interruptions visibly snap.
Pending fixture loads yield to newer intent, reset, pause or lifecycle changes.

## Homepage release and preview

Home now passes `traversal`, `supportedTraversal` and `homeTraversal` directly to
the existing runtime; no build flag, URL query or hostname restriction is required.
There are no new homepage controls. Preview fixture controls remain isolated to
`/world-preview?behaviors=1&supported=1`; the older small-step review is available
at `/world-preview?traversal=1`. Production exposes no runtime inspector.

Use the existing scene menu to choose **Alpine**, then click beyond the rock to
walk over it in either direction. Its unchanged 24px artwork yields a calibrated
21px support. Stock coastal rocks and driftwood fall outside the approved band
and retain existing fallback movement. Scenery is never resized to admit a clip.
Supported sheets load only for eligible scenes on desktop (at least 640×520),
with reduced motion off. Existing lifecycle, contact and collision gates still
apply. Ascent uses the approved 1.265× pacing; descent remains 1×.

The production homepage browser test covers both natural-Alpine crossing
directions and all seven source cells, unchanged saved layouts, scene reload,
no review controls and no coastal supported-sheet requests. Other production
suites cover Home/Work, legacy traversal and the supported fixture matrix.

Optional review fixture controls include rock/log, height, direction, mirror,
cross/climb/descend, sitting, contact markers and dark artwork. Dark artwork affects
only the fixture canvas; the site's temporary light-only setting is preserved.

Contact colors: orange fixed surface origin, blue collision proxy, pink registered
hand, green registered foot. Marker positions are inspection aids and remain
approximate where the source clip provides no independently verified contact data.

## Validation

```sh
python3 /Users/ben/Downloads/sack-descent-v0.28.1/verify.py
npm run check
node scripts/world-supported-browser.mjs http://127.0.0.1:3021
node scripts/world-supported-browser.mjs http://127.0.0.1:3021 --reliability-only
node scripts/world-behavior-browser.mjs http://127.0.0.1:3021
GRAPHITE_BASE_URL=http://127.0.0.1:3022 node scripts/world-ambience.browser.mjs
npm run build
npm run test:browser -- http://127.0.0.1:3022
node scripts/world-supported-production-browser.mjs http://127.0.0.1:3022
node scripts/world-traversal-production-browser.mjs http://127.0.0.1:3022
```

Pre-release integration baseline (before the homepage rollout):

| Check | Result |
| --- | --- |
| Release-pack verifier, run from the extracted directory | PASS, 53 exact files |
| `npm run check` | PASS, TypeScript and 122/122 unit tests |
| Optimized build in clean snapshot | PASS, 29 routes |
| Supported world browser matrix | PASS, 16 crossings / 32 clips / 224 captured source frames |
| Supported reliability browser | PASS, 13 checks: pause, reset, viewport, visibility, reduced motion, Andy ownership, both fallback sizes, newer intent during load, partial-pair retry, theme retry, scene change, Home gate |
| Existing behavior browser, baseline and candidate | PASS, gestures, push/pull, carry/place/throw, fetch/cancel, mobile tap, resize and route cleanup |
| Production Home/Work browser command | PASS, entrances, scenes, archives, light override, mobile/reduced motion and disposal |
| Supported production preview | PASS, 8 crossing and 8 seating combinations across objects/directions/themes; seven frames per clip, no jump/fall before sitting, fixed origins, no inspector, Home gate |
| Existing production traversal browser | PASS, ordinary Home rock crossing, opt-in small steps, sitting/standing, fallback and pause |
| Production ambience browser | PASS, no eager ambience, passive gestures do not authorize sound, scene/dock lifecycle |
| `git diff --check` | PASS |

Browser checks report zero unexpected runtime exceptions or HTTP failures.
Explicit optional-image failures are injected only in the reliability scenario.
The old behavior harness's dark-fetch ground tap hit Andy on the unchanged
baseline; the harness now taps below the paws. It also waits for a new document
and ground/idle readiness after reload/resize rather than testing transitional
frames. The supported preview respects reduced motion; existing explicit manual
behavior-review playback semantics remain unchanged outside the supported gate.
No physics, ordinary Home behavior tuning, dependencies, audio sources or frozen
vendor modules were changed to make those legacy tests pass.

New unit coverage includes band/width rejection, native and 0.35-scale mirrored
registration, fixed/varied dt, terminal transition once, complete walk-over routes,
no gravity/double time advance, full sprite corridor rejection, interruption at
all seven phases, moved/removed/mirrored supports, recovery without stale ownership,
source-asset hashes and lazy image failure/retry/disposal. Existing suites cover
small steps, climb/jump/fall, seating, prop manipulation, carrying, fetch, Andy,
audio policy and saved scene data.

World captures are under `.screenshots/world-preview/supported/` (ignored), with
a local `review.html` gallery of all 224 accepted frames: each
accepted crossing includes per-frame ascent/descent PNGs with the actual prop,
body, Andy and scenery. Both directions, both themes and both objects are covered
at 21px, with mirrored objects at 21px and 21.5px. `results.json` records the 16
crossings/contact measurements; `reliability-results.json` records interruption,
Andy ownership, fallback, retry and Home-gate checks. Production evidence lives
under `.screenshots/world-preview/supported-production/`; raw check logs are in
`.screenshots/world-preview/supported/validation/`. Exploratory rejected-band
captures are archived separately under `supported-exploration/`.

## Homepage release validation

The release was rebuilt from current main with only traversal changes. The coastal
bird fix remains included; Craft, document-world, original Ben/Andy artwork, vendor
modules and the pending autonomy planner are unchanged from main.

- `npm run check`: TypeScript and **126/126** unit tests pass, including frozen
  sprite hashes, timing, contact geometry, collision ownership and interruptions.
- `npm run build`: optimized **29-route** build passes without a local feature flag.
- `npm run test:browser -- http://127.0.0.1:3024`: Home and Work pass, including
  entrance, saved scenes, navigation cleanup, mobile and reduced motion.
- `world-home-traversal-browser.mjs`: normal Alpine passes in both directions;
  all seven ascent/descent cells render, saved layouts remain identical and
  the default coastal scene does not load supported sheets.
- `world-supported-production-browser.mjs`: **8 crossing and 8 sitting** cases
  pass across both props, directions and artwork themes, with fixed origins,
  seven frames per clip and no pre-sitting jump/fall.

- `world-traversal-production-browser.mjs`: legacy small-step crossings, oversized
  fallback, pause and mobile/reduced-motion checks pass.

Release browser checks report zero unexpected runtime exceptions or HTTP failures.
Local evidence is retained in the release worktree's ignored `.screenshots/` tree.

## Remaining visual and runtime limits

The user approved the preview and normal-homepage motion for release. The 0.5px
upper-edge seam and abrupt cancellation corrections remain known calibration
limits when testing unusual geometry. The accepted reference shapes
are approximate; unusual natural props intentionally retain fallback behavior.
Source ascent is preserved without the old lab's below-hand pixel deformation.
The 0.35-scale planner/renderer transform is covered by tests; the site's actor
size remains unchanged, and reduced-size physical-world visual approval is not
claimed. Native mobile/Safari and long-duration review remain follow-ups. Site
light-only mode, audio, navigation, approved sprite pixels and saved scenery are
preserved. The original integration was local-only; the user subsequently authorized the homepage release to main.
