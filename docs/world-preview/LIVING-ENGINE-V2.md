# Living Engine v2 — assessment, implementation and review

> Historical implementation/review record. Current release status is in
> [PROJECT_STATE](../PROJECT_STATE.md); portable commands are in
> [DEVELOPMENT](../DEVELOPMENT.md). Earlier branch/deployment claims describe their checkpoint.

Release status: enabled on the live homepage by default after the coastal/alpine
review and reading entry/exit fixes. Homepage sessions use normal randomness;
seeded controls and the inspector remain limited to preview review. The preview
gating described below records the earlier review stage.

Status: implemented behind `/world-preview?autonomy=1&seed=7`. The homepage keeps its existing policy. No deployment or default-policy rollout is authorized by this work. Human visual approval remains required before rollout.

## Assessment and integration boundary

The original `SignalField.tsx` varies animation cadence, pause duration, sleep duration and local social reactions independently. Its useful reference is irregular pacing and reactions to nearby inhabitants, rather than its much shorter ASCII activity timings.

The frozen `vendor/living.mjs` mixes semantic perception, weighted choice, navigation ownership and activity timing. Quiet-mode ground sit/rest/sleep durations are 14/17/23 seconds, respectively. At expiry it requests wake, finishes the intention, briefly pauses, then calls `nav.setGoal` for another destination. Even `view` is represented as a destination visit. Its memory is the previous point/kind, per-kind cooldowns and a small log.

`seating.mjs` independently checks an eight-second initial cooldown, selects a rock when living is between plans, sits for twelve seconds in autonomous mode, and leaves. This makes the living pause an invitation to another controller. `runtime.mjs` gives seating input precedence and skips living while seating owns the actor. The two policies therefore encourage alternating ground activities and rock visits.

`behavior-world.mjs` already provides the correct lazy asset loading, explicit action admission, cancellation revisions and human/dog ownership. `document-world.mjs` already supplies approved seated reading and sketching via the traversal atlas. `bow-settings.mjs` separately governs optional dog-only gestures; its defaults do not autonomously recruit Ben. Andy's base `Companion` naturally follows, rests nearby and eventually sleeps.

The integration replaces the living **policy instance**, rather than changing a frozen vendor body. `LivingPlanner` supplies one intention authority, while the existing navigator, traversal owner, seating approach/exit choreography, relaxation controller, behavior arbiter, physics and renderer execute it. In v2, seating's independent chooser is disabled. Its managed visits end only when the planner releases them. Existing explicit seating retains its original behavior.

The existing runtime priority order remains: entrance/transition, manual interaction and shelter, acquired behavior ownership, seating/traversal execution, ordinary intentions, then ordinary navigation. The planner has no scheduler, physics integration, position writes, persistence or scenery mutation. Explicit actions, fetch and asynchronous decodes keep their existing arbiter semantics.

## Baseline and after measurements

`scripts/living-simulation.mjs` uses the actual approved physics, navigator, relaxation and companion controllers, ground-navigation adapter, coastal/alpine geometry and seating executor. The v2 runs additionally exercise the actual expression/fetch arbiter with immediately available manifests; image decode itself is tested separately. Both policies use quiet pace and seeds 1–12 in each of coastal and alpine, with 10, 20 and 30 minute sessions repeated four times. This is 24 sessions / eight simulated hours per policy, stepped at 1/30 second. Baseline measurements were captured before modifying the policy or seating execution.

| Measure | Baseline | v2 |
|---|---:|---:|
| Mean stationary time, equally weighted sessions | 66.23% | 83.50% |
| Mean actual activity intentions per session | 56.38 | 12.08 |
| Mean timeline transitions, including choose/pause | 111.88 | 19.75 |
| Mean distance per session, logical pixels | 20,634 | 9,466 |

Stationary means displacement below 0.01 logical pixels in a simulation step. This includes quiet standing, transitions and longer activities, rather than counting only a `sit` label. Distance includes horizontal and vertical motion. Intentions are changes into named activities; timeline transitions also count housekeeping phases. Means across sessions of different lengths are tuning summaries, not rates per minute.

Variation is intentional: individual v2 runs range from roughly 76% to 99.6% stationary. The latter is a long nap, not a stalled route. Longest quiet dwells in these runs range from 158 to 758 seconds. There is no stationary quota, forced movement timer or duty-cycle controller.

Baseline coastal seed 7 begins:

```text
  0.0 sit → travel
 22.7 pause → rock visit
 51.3 choose
 52.0 rest → travel
 74.7 pause → rock visit
 93.0 choose
 93.7 sit → travel
113.7 pause → rock visit
```

V2 coastal seed 7 begins:

```text
  0.0 choose
  1.0 sit (travel to a place, then stay seated through reconsideration)
196.5 finish standing up
197.6 exploratory walk with several destinations
271.8 sit at the arrived location
366.4 finish standing up
367.5 rock outlook
404.9 sketch on the same rock, without relocation
```

The full reports, durations and timelines are in `LIVING-BASELINE.json` and `LIVING-V2.json`. Reproduce v2 with:

```sh
node scripts/living-simulation.mjs --v2 docs/world-preview/LIVING-V2.json
```

The baseline JSON is a preserved before-change artifact. Running the harness without `--v2` now uses the retained legacy policy with the current seating adapter; it is useful for comparison but should not overwrite the captured baseline without explaining the adapter version.

## Policy, memory and tuning

`lib/world/living-planner.mjs` separates semantic perception, motivations, utility selection and execution delegation. Energy, curiosity, comfort and social motivation stay in [0,1] and change with elapsed simulation time, actual movement, quiet activity and proximity to Andy. The initial temperament is calm and curious. Utility considers these values, distance and relocation cost, landscape/shelter affordances, recent families and visits, and a seeded per-action perturbation. The perturbation is shared across that action's destinations, avoiding a lottery-ticket advantage from adding more scenery objects.

Decisions and affordance revalidation run at approximately one-second intervals. A selected activity persists until its sampled reconsideration time. Continuing it is explicitly scored with a persistence bonus and an age-dependent switching cost. Expiry alone never requests wake. In-place rock sit/read/sketch changes preserve support and position. Exploratory walks satisfy curiosity through several feasible destinations before a brief observation; they do not force a new trip after every quiet activity.

`LIVING_TUNING` exposes duration ranges, the one-second perception interval, the 45-second per-route timeout and family cooldowns. Initial ranges are:

| Activity | Typical sampled interval before reconsideration |
|---|---:|
| Sitting on ground or rock | 30–120 s |
| Rest | 45–150 s |
| Reading | 120–300 s |
| Sketching | 100–260 s |
| Sleep | 150–420 s |
| Exploratory walk | 35–75 s, finishing its current segment |
| Observation | 18–55 s |
| Gestures | Existing short clips, generally 2–7 s |

Ten percent of quiet activity duration samples add a longer tail. Continuation can extend a session further. The policy uses family cooldowns of 25 s for recovery, 180 s for sleep, 90 s for study, 100 s for gestures, 120 s for social actions, 360 s for play and 35 s for exploration. Quiet posture itself has no cooldown.

Session memory is bounded: 40 decision events, 12 recent destinations, 12 inaccessible destinations with 90-second recovery windows, eight companion interactions, per-action timestamps and a fixed set of family cooldowns. It tracks dwell, traveled distance/time and continuation/switch counts. Explicit petting also enters social memory. Failed or changed affordances release only owned goals and recover through the existing physics/navigation path. A foreign navigation goal is preserved.

## Approved asset use and transitions

`LIVING-ASSETS.json` inventories all nine existing actor/action packs' manifest clips and frame counts, including clips deliberately left out of ordinary autonomy. Existing asset/source integrity inventories remain authoritative; no artwork or frozen vendor body was edited.

| Pack / supported behavior | v2 use and transition requirements |
|---|---|
| Graphite and relaxation: idle, walking/running, jumps, land, sit, lie, sleep, wake, ledge/dangle, pet | Existing physics and relaxation execution. Ground rest uses its approved sit/lie/wake sequence; ledge visits use the existing approach, ascent, settle, sit, stand and descent. |
| Traversal: read/sketch | Shared `readingRenderer` and `readingAnimations` extracted from document-world; v2 uses irregular reading cadence and 1.5 fps sketch. Only elevated seatable geometry with at least 18.5 px of ground clearance supports the dangling legs. Sit-down must finish before study; switches remain in place. |
| Traversal: look | Brief standing observation on clear ground; existing approved look clip. |
| Traversal: lean | Candidate rejected unless a certified `lean-contact` affordance exists. Current scenery supplies none; canopy art does not establish a solid leaning surface. |
| Traversal: step up/down | Existing traversal adapter retains ownership. The planner never samples physical traversal frames itself. |
| Traversal: bookRetrieve/bookPutAway | Standing pocket clips and unavailable candidate entry artwork remain unused. Preview study exits lower the book with read5/sketch5, show the approved empty-handed seat0 pose, complete ledgeStandUp, then allow movement. |
| Expression: think/stretch | Brief, family-cooled actions through the existing behavior arbiter. Other waves/front-facing expression clips remain explicit review/user actions. |
| Fetch, handling and dog | Occasional fetch uses the existing pickup, carry, throw, dog retrieve/return and pet reward sequence. Admission needs dry clear ground, an available awake Andy, a feasible corridor and compatible prop state. Ten fetch intentions occur across the v2 corpus. |
| Bow | Existing independent dog-only policy/settings retained, defaults unchanged. V2 does not force invitations or wake Andy to manufacture social activity. |
| Manipulation | Remains explicit only. No autonomous push/pull or customized scenery writes. |
| Other graphite traversal / inspector clips | Existing manual/navigation support is retained; sprite presence does not make unreviewed grips, drops or transitions autonomous affordances. |

Andy retains his ordinary independent controller. Sleeping, sitting down, waking, sheltering, hopping or acquired dog actions are protected from new planner pet/fetch recruitment. Resting nearby emerges from the existing follow/rest policy. A dog-only acquired action removes social eligibility without freezing Ben.

## Review controls

Start the local development server and open:

```text
/world-preview?autonomy=1&seed=7
```

The optional inspector has explicit snapshot, +1 minute and +10 minute controls, and seed restart. It exposes intention, activity/posture, motivations, candidate utilities/rejection reasons, destination/affordances, dwell, cooldowns, bounded history, visits and failures. It does not poll React or install an animation scheduler. Accelerated review stops the existing rAF and calls the same world update at 1/30 second; it yields between batches for asynchronous decode and obeys pause, visibility, editing, reduced motion and disposal. Its diagnostics and APIs are excluded from production by `NODE_ENV` checks.

The development canvas API also exposes context-checked `reviewIntention('read' | 'sketch' | ...)` for focused geometry review. Full deterministic comparison requires the simulation harness: a browser seed reproduces policy randomness, but live mount times, weather, asset decode timing and user input remain external inputs.

## Checks

### Behavioral simulations

24 seeded sessions per policy, 10–30 minutes each. The new corpus includes read, sketch, look, think, stretch, sleep, pet and fetch, as well as quiet sitting and exploration. The dedicated tests assert reproducibility, motivation/history bounds, long dwells, aggregate pacing, managed seating persistence, compatible changes, priority interruption, protected Andy, route failure recovery and geometry invalidation.

### Cancellation and lifecycle

Unit tests invalidate a late atlas completion before it can start reading. Real physics tests assert one update per simulation step. The browser suite checks pause retains the intention and freezes time, simulated document visibility freezes time, manual pointer navigation owns its goal, editing releases autonomy, resize stays finite, reduced motion prevents accelerated simulation, and autonomous activity does not rewrite saved layouts.

### Browser visual review

`node scripts/world-living-browser.mjs http://127.0.0.1:3020` exercises coastal and alpine, long accelerated sequences, focused elevated read/sketch and mobile viewports. Screenshots and runtime reports are written beneath `.screenshots/world-preview/living-v2/`. Both environments were inspected visually. Ground-level read/sketch was rejected during this review and corrected to elevated seats; existing artwork remains untouched. Agent visual review is complete; user visual approval is still pending.

### Integrity and build

`npm run check`: TypeScript and all 153 tests pass on the main-based integration branch, including existing approved asset and frozen vendor source hashes and main's coastal bird tests. The optimized production build passes in a temporary copy with two build workers, keeping the repository's active development output untouched. The planner remains preview-only after merge.

## Reconciliation with main's supported traversal

Reconciled against `df3ad38` (enable approved supported traversal on the homepage). The default supported-contact geometry, approved playback constant and native frame sampling match main; the stock-driftwood preview extension is described below. `worldFeatures` preserves main's always-enabled Home traversal and keeps `LivingPlanner` limited to `world-preview?autonomy=1`. Adding `autonomy=1` to the homepage cannot enable the new planner. The obsolete local hostname/build-flag gate is removed.

The autonomy preview now automatically enables traversal and uses the same natural-scene calibration and lazy supported-sheet loading as Home. It retains viewport, reduced-motion, exposure, asset-failure and action-ownership gates. Explicit traversal-only previews keep their existing fixture behavior.

The original 24-session measurements above remain the pre-reconciliation policy corpus. The combined browser checks are a separate integration review, not a replacement statistical study. They use ten simulated minutes of ordinary autonomy in each stock scene, then isolated supported fixtures in both directions, mirrored for leftward approaches. All seven native ascent and descent frames were captured for every fixture. Each sequence exercises planner-owned ascent, reading, sketching without relocation, ordinary utility-driven departure and supported descent. Saved layouts remain unchanged and browser/runtime errors are absent.

### Coastal combined visual check

The stock scene retains its original artwork sizes and saved placements. The stock-log preview profile below supplies a measured trunk collider without resizing the sprite. The latest ten-minute seed-7 review measured approximately 89.7% stationary behavior and twelve completed traversal clips. Temporary 21 px driftwood fixtures also pass the complete ascent → read → sketch → descent sequence in both directions, with all 14 distinct traversal frames captured per direction. Fixtures are never saved.

### Alpine combined visual check

The stock 24 px boulder uses main's calibrated 21 px contact surface without resizing its artwork or saved placement. A context-checked reading request on that stock boulder passes supported ascent and seated study. The latest ten-minute seed-7 ordinary session measured approximately 80.1% stationary time; it did not happen to visit the boulder, which is valid autonomous behavior. Temporary boulder fixtures additionally pass the complete study and descent sequence in both directions, with all 14 distinct frames captured per direction. Live browser mount/decode timing remains an external input, so these samples vary across runs.

### Combined regression and review artifacts

`scripts/world-living-traversal.test.mjs` covers eight real-physics cases: boulder/driftwood × both directions × both mirrors. It asserts a 125-second seated reading hold, in-place sketching, descent and exactly one world-clock update per step. Feature-routing tests assert that Home retains main traversal while v2 remains preview-only.

The browser review also exposed an accelerated-inspector race: a short step could restore pause while a quiet-activity decode was still pending. The inspector now awaits the admitted activity promise before restoring its previous paused state; existing cancellation revisions and eligibility checks still apply. A regression test covers that admission boundary.

Reproduce the combined review with:

```sh
node scripts/world-living-traversal-browser.mjs http://127.0.0.1:3020
```

Full screenshots, captured frame names and state traces are in `.screenshots/world-preview/living-traversal/`, including `results.json`, individual ascent/descent frames, seated study images and coastal/alpine contact sheets. The reviewed policy remains opt-in and no deployment has been performed.

The isolated optimized production build also passes `world-home-traversal-browser.mjs`: main's normal homepage crosses the stock alpine boulder in both directions, renders all seven native ascent/descent cells, exposes no review controls or inspector, and preserves saved scenery. This verifies the traversal reconciliation independently of enabling the new policy in preview.

## Stock driftwood preview profile

The 39 px stock log previously retained its 18.72 px seat collider and hopped: small steps stop at 12 px and the approved supported band starts at 21 px. Its trunk calibration is 20.28 px, which also falls outside that default band.

The autonomy preview now admits a separate `stock-driftwood` profile in `supportedSceneGeometry`, limited to driftwood at 40.5–43 atlas units (20.25–21.5 world pixels at scale .5) and sufficient width. Existing 42–43-unit default admission and boulders remain unchanged. Only the lower portion needs the new profile. Home and traversal-only previews do not opt into it; all unsuitable geometry and failed contact checks retain the existing fallback.

This profile uses the actual calibrated trunk plane as the fixed sprite origin. A simple height-band expansion with the old origin failed rightward descent's hand-contact check. Registering the unchanged atlas to the trunk instead produces hand gaps from -1.66 to +1.59 px and foot gaps from -1.66 to +0.78 px across both directions and mirrors, within the existing hand/foot tolerances. No tolerance was loosened, artwork resized or frame sequence changed. The stock case has a 0.72 px terminal ground-root correction; the profile's maximum is 0.75 px at scale .5. Ground and support collision roots still resolve exactly.

`world-stock-driftwood-browser.mjs` uses the real stock 39 px log, rather than temporary supported-height fixtures. Four independent sessions cover both directions × both mirror orientations. All seven ascent and seven descent frames are captured, followed by seated reading, in-place sketching and utility-driven departure. Every case returns to ground with two completed supported clips, preserves the saved layout, and has no runtime or asset errors. Captures and measured contact gaps are in `.screenshots/world-preview/stock-driftwood/results.json`; contact sheets are `mirror-false-contact-sheet.png` and `mirror-true-contact-sheet.png` in the same directory.

Real-physics regression tests additionally cover both mirrors/directions at actor scales .35 and .5, exact world-clock advancement, absence of jump/fall fallback, profile opt-in, height exclusions and unchanged source artwork. The combined coastal/alpine browser suite and isolated production build pass after this extension.

## Ground-level passages and activity continuity

In the autonomy preview, ordinary walks and manual ground destinations can pass **in front of driftwood** and behind suitable rocks. Driftwood never occludes Ben on these passages. An intentional visit to a seat/read/sketch location still excludes that support from the bypass and uses the approved ascent/descent. The support being left is also excluded so a seated actor can descend normally. Narrow edge outlooks admit standing and walking without admitting wider lying poses, making both sides of edge rocks reachable.

`depth-route.mjs` belongs to the planner's route execution boundary. It supplies a fixed per-route set of prop IDs to navigation, traversal admission and a scoped collision view around the original physics tick. Canonical obstacle/platform arrays are restored in `finally`, before companion/perception/render work. It never writes positions, adds a physics update, edits layouts or runs a scheduler. Interrupting a passage removes future bypasses while allowing the actor to clear its current prop without a snap. Removed/ineligible props release their ownership.

For rock occlusion, the renderer paints Ben before that foreground prop and Andy afterward. Each prop is painted once, preserving its existing opacity. Ordinary driftwood paint order remains scenery → Ben, keeping the full figure in front. The existing transition compositor retains control during scene transitions/reveals.

A continuity bug also made some quiet activities harder to encounter: selecting a different activity while seated or lying down requested wake, then discarded that selected intention and rolled again. A bounded pending choice now survives the stand/leave transition, with fresh affordance/type/cooldown/weather checks before execution. Manual interruption and cancellation clear it. Reading receives a modest utility increase and lower relative approach cost for its multi-minute duration; stretching becomes more attractive after time without a stretch. No activity quota or fixed rotation is introduced.

The separately preserved `LIVING-DEPTH.json` corpus uses the same 24 seeds, scenes and 10–30 minute lengths as the previous policy report, with the new route and selection policy. Compared with `LIVING-V2.json`:

| Measure across eight simulated hours | Previous v2 | Depth/continuity revision |
|---|---:|---:|
| Reading intentions | 9 | 30 |
| Sketching intentions | 5 | 8 |
| Stretch intentions | 11 | 25 |
| Ground sitting intentions | 57 | 36 |
| Rock sitting intentions | 12 | 11 |
| Mean stationary time | 83.50% | 89.33% |

Sitting was already common; more of the quiet time now becomes longer study. Individual sessions can remain almost entirely stationary when a legitimate long activity is chosen. Tests verify route progress and meaningful changes rather than enforcing a stationary cap on each individual seed. Aggregate pacing and reproducibility remain checked. These are tuning measurements, not promises that a short visit will show every behavior.

## Long reading cadence

Reading and sketching require completed seating, not merely standing on an elevated seatable support. The seat controller exposes readiness only after the full stand → crouch → seated clip and one second in its seated hold. The planner waits for readiness, and asynchronous artwork admission checks it again after loading. Changing between study activities on the same seat retains that completed posture. Coastal and alpine browser traces each show the 0.6-second sit-down followed by about 1.07 seconds seated before the first reading pose; captures include `*-sit-down.png` and `*-seated-before-reading.png`. Regression tests cover all sit-down poses, the seated pause, standing rejection, and posture changes during loading.

The exit uses the same activity queue and physics clock: a 0.25-second lowered-book pose, 0.75 seconds in the approved empty-handed seated pose, then the full 0.6-second ledgeStandUp clip. Root position and support stay fixed throughout; walking and native descent start only after standing completes. Autonomous changes retain the chosen next destination through this queue. Clicking a ground destination also preserves this exit rather than resetting the actor directly to standing/walking. Sketching shares the same exit contract. `world-reading-exit-browser.mjs` covers both scenes and both autonomous/manual departures, capturing put-away, stand-up and walking under `.screenshots/world-preview/reading-exit/`. All four live traces begin walking around 1.67 seconds after the exit request, with no runtime/asset failures or saved-layout changes. The one-second prop-to-empty-handed transition reuses approved frames; it does not claim new intermediate book-closing artwork.

The approved reading sequence previously repeated every four seconds, including its look-up pose. `ReadingCadence` now reuses the same five untouched poses with variable reading holds, page turns and occasional glances. Typical attentive holds are 6–18 seconds, with occasional 25–45 second holds; consecutive quiet holds are valid. A page turn follows the existing read2 → read3 → read2 order. Glances use read5 → read4 → read5 → read2, become eligible after a longer period reading, and have varied dwell. They are not tied to two page turns or a fixed loop length.

The existing fixed world step advances this small pose controller only while reading. Rendering reads its current frame without advancing time or consuming randomness. A separate seeded random stream keeps rendering/cadence independent of intention decisions, and a bounded 16-entry history is available in the preview inspector. The approved manifests, image bytes, posture anchors and shared document-world renderer are unchanged. The existing activity layer retains ownership and cancellation.

`world-reading-cadence.test.mjs` covers 30-minute seeded sessions, timing variation, coherent page/glance transitions, bounded state, render purity and equivalent event timing at different physics step sizes. In one browser sample Ben read for 90 seconds with a single page turn and no look-up; another sample showed a coherent glance after about 31 seconds. This variation is deliberate, replacing the obvious four-second pattern.

`world-depth-browser.mjs` checks back-and-forth ground routes in coastal/alpine, no jump/fall or traversal completions for incidental crossings, correct driftwood/rock draw order, one paint per prop, deliberate supported study, reading cadence and a live stretch. Captures and state traces are in `.screenshots/world-preview/depth-activities/`, including `review-strip.png`. The lifecycle browser checks additionally cover manual interruption, pause, visibility, resize, reduced motion and saved-layout preservation. All changes remain preview-only.

## Remaining limits

- No certified leaning surface is present. This behavior remains visible as a rejection in the inspector.
- After completed seating, read/sketch opens directly into the approved study poses. The library does not yet provide a finished book retrieval sequence; no new artwork is requested for this iteration.
- Route admission uses semantic clearances and the existing navigator. Unusual edited obstacle combinations can still fail; bounded destination cooldowns and per-segment timeouts handle recovery. Default-scene simulated sessions do not exhaust every possible customized arrangement.
- The corpus uses dry weather for before/after comparability. Shelter retains its existing runtime priority, with dedicated priority/exposure checks; this report does not claim a long-session storm distribution study.
- Browser acceleration yields to real asset loading, so its live trace is not bit-for-bit identical to the immediately loaded simulation harness. Background visibility is exercised through a simulated visibility event; OS-level tab lifecycle throttling is not exhaustively characterized.
- Human approval of real-time coastal/alpine pacing is required before enabling this policy on the homepage or deploying it.
