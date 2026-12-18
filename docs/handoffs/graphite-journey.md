# Graphite journey (development only)

One continuous piece: the approved Between Worlds animation hands over to the live Graphite City,
the world turns through the style progression, and the visitor may take the wheel. Route
`/craft/playground/journey`: production 404, `noindex`, unlinked. The public Between Worlds exhibit is
unchanged (its frames are byte-identical before and after this work); City stays development only.

Round 1 (Dec 2026). The navigating autopilot and the life/career billboards are not started; the
seams for them are named below.

## How the hand-over works

**Where it cuts.** In the lab's rear chase once its camera has settled (`chase` + 2.6 s, round 4): the
car is straight, at the lab's cruise (~17 m/s), the camera at the pack's 10°. The `chase` marker is
where the dolly ends, but the camera keeps catching up for ~2.5 s more (the car slid ~23 px down the
frame and grew ~8%); cutting at +0.6 s left that motion inside the hand-over, and the City camera,
which took the pose captured at the cut when the lab was released, jumped the car 15.8 px and 5.5%
in one frame at the end of the hand-over (every run). Now the camera is still to < 1.5 px (tested). Cutting
during the drift was considered and rejected: the car is turning, the camera is dollying from
orthographic, the pack is being turned between its 10° views, and three things would have to match
at once. At the settled chase only the world has to change, and the car can hold its pixel.

**Car.** The lab already drives the drift and the chase with Graphite City's own vehicle model
(`lib/graphite-city/vehicle.mjs`), in the same axes (x right, z toward the viewer, yaw = 90° −
heading). The City car takes the lab sample's position, heading, speed, slip and yaw rate
(`match.mjs` `carState`), and the autopilot continues the lab's own exit controller (heading hold +
cruise throttle) with lane keeping, so the two cars run side by side: within 1 cm while the opening
passes over the car, ≤ 15 cm by the end of the longest hand-over (the lab uses the model's default
spec, the City the 993's; tested). Through the hand-over the City camera follows the City car, so
the car never moves on screen; only the street behind the opening slides by that much. Wheel phase
is not visible from the rear chase, so it is not carried.

**Street.** The greybox street into depth becomes the avenue the City already starts on (roadLine(4),
right-hand lane, heading −z toward the highway), the car 14 m past the southern junction: the
crossing behind is below the frame at desktop and phone framings and the next one is 49 m ahead, so
the opening lands on an empty stretch (round 2, Ben). The City is the same seeded district, unedited.
Its grid crosses a junction every 80 m and the car covers ~95 m during the camera move at the lab's
16–17 m/s, so the next junction comes into frame during the move; keeping it out until after would
need a slower cruise or a longer block (open, below).

**Camera.** The lab's pinhole camera (target T, distance, 10° pitch, focal length in CSS px, T at
70% of the height via a lens shift) becomes a three.js camera at the same position with the same
vertical field of view (21.6°), tilted so T lands on the same pixel (the City's post pass assumes a
centred frustum, so no lens shift). At this long lens the tilt differs from the shift by < 1 px on the
car and < 2.5 px 150 m down the street (tested). Because the pack is an orthographic render scaled at
the wheelbase centre and the City car is true perspective, the live car's rear would read ~8% larger;
the matched camera backs off 1.4 m along its own ray (the target keeps its pixel) so the rear section
reads at the drawn size. Neither car is reshaped. After the hand-over the camera eases (4 s) from the
matched long lens into the City's own chase, as one dolly: position and aim interpolate and the field
of view follows so the car's apparent size changes steadily (log-interpolated). Then the City camera
is the City's again.

**Paper and tone.** The world's tone is not matched: the opening is drawn (a ragged edge with a pencil
line, the 2D twin of the City's own progression edge), so the change reads as the City being drawn in.
The car's is (round 2, Ben): the lab paints its pack car once more, exactly as in its frame and with the
paper tooth over it (`paintCar`, opt-in), onto a canvas above everything; it covers the live 993 (same
pixel, same size) from the cut and fades out over 0.1–1.1 s. The cut frame is the lab's frame, so the
car does not pop; mid-fade the two outlines differ by ~1–2 px at the roof (no reshaping, by rule). The
City renders with FXAA in the journey (`createGraphiteCity({ aa })`, off by default), so the 993's
silhouette and pencil lines are not stepped at the long lens's small size.

### Hand-over options (all built; `?handover=` or the dev control)
| | |
|---|---|
| `reveal` (default, recommended) | The drawing opens from the car outward: the car turns in ~250 ms, then the street and the frame over ~1 s (1.3 s in all). A ragged edge with a pencil line, eased out, growing exponentially. Reuses the series' language (line first, the City's progression sphere). |
| `dissolve` | 0.7 s cross-dissolve of the whole frame; the car holds its pixel so only the world ghosts. Shows two different streets at once mid-way. |
| `cut` | Hard match-cut on the matched frame. Clean, but the jump in density (greybox → furnished street) reads as a jump. |

## Runtime (`lib/graphite-journey/`)
- `match.mjs` (pure, tested): avenue and offset, car state, camera match (+ the rear-face back-off),
  car-frame rig transfer, the autopilot, the timeline (`journeyTimeline`: `handover` = cut − 1 s (a
  review jump), `cut`, `city` (hand-over done), `progression`, `control`).
- `journey.mjs`: one scheduler. It seeks the Between Worlds lab (created with `autoplay: false`, so
  its own clock never starts) and draws the City in manual mode (`createGraphiteCity({ manual: true })`,
  `frame(now, sync)`: the City's fixed-step simulation is advanced exactly to the journey's clock). At
  the control beat it stops and hands the clock to the City's own loop (`setManual(false)`): one owner
  at a time, never two loops.
- Loading: three.js, the City and the car load in parallel with the lab's assets; the City is built,
  every progression style compiled (the real style's sky loaded), and the hand-over pose drawn twice
  under the opaque drawing *before* the drawing starts. Building the City is one long task (~4 s
  headless) and loading the real style re-keys the graphite programs, so both have to happen before,
  not during, the animation. The City canvas stays presented under the drawing: making it visible
  only at the cut cost a 4–5 s first frame headless.
- Lifecycle: the lab is disposed when the hand-over ends (its canvases zeroed, atlases released:
  ArrayBuffer backing store 236 → 85 MB headless) and re-created if a seek or replay goes back into it;
  pauses when hidden; no autoplay under reduced motion (the first drawn frame holds; "skip to the
  wheel" is the cut path); dispose releases both (City WebGL context lost on purpose, as in City).
- City additions (`game.mjs`, defaults unchanged): `manual`, `autofocus`, `onTakeover`, `aa`; `frame`,
  `setManual`, `place`, `advance`, `simTime`, `setAutopilot(fn, {takeover})`, `allowTakeover`,
  `setCameraRig`, `setAA`, `preloadStyles`, `warmStyles`, `finishGpu`, `car`; `seekProgression` takes a
  pace; `post.setAA` (FXAA, off by default) and `post.compileAsync`. The lab gained
  `autoplay` (default true) and `paintCar(g)` (never called by the exhibit).

**Seeks match play.** The chase camera lags the car and widens its view with speed; seeks used to snap
it to rest (narrow, close), so a scrubbed real-style frame looked brighter than the same moment at the
wheel (the real style's exposure is fixed per sky; there is no adaptation). `advance` now replays the
last 1.5 s of camera at 60 Hz: scrubbed and played frames agree (luma 67.82 vs 67.79, same field of
view, headless). In manual mode a resize (City's adaptive resolution) redraws at once; a pause right
after one used to leave the stage blank.

**The car locked through the switch (round 4).** City takes the rig in the car's own frame and
resolves it against the pose it draws (the journey had positioned the camera from the car before
stepping it to the frame's time: a one-frame lag, 1→6 px); during the hand-over it is the lab camera
relative to the lab car at that instant, and the last one carries on after the release. The matched
camera aims the centre of the car's rear section at the pixel where the pack's orthographic sprite
draws it. The car layer is painted ~100 ms before the cut and the City drawn once at the cut's pose
~50 ms before, so the cut's own frame no longer drops (it did, 33 ms, every run). Real GPU, from a
real start, 2 cold + 2 warm runs, identical: 0 frames > 20 ms from 1 s before the cut to 1.6 s after
the hand-over; no step > 0.54 px per frame (the drive away); the two layers hold together to 0.1 px
(scale 1%). Left: mid-fade the pack's and the GLB's outlines differ by ~2 px at the roof and mirrors
(a faint double edge; neither car is reshaped).

**Progression without stalls (round 3).** On Ben's M2 each morph opened with one blocked frame
(measured cold, real GPU: 283–667 ms, 4 frames > 34 ms over the 21.4 s progression). Cause: the post
pass makes each style's composite, the blend's mix and the real style's passes on first use, and
three.js with ANGLE on Metal finishes linking a program (and Metal builds its pipeline) only at its
first draw; compiling scene programs ahead (`renderer.compile`) was not enough. Fix: `warmStyles`
(City) loads the real style's sky, compiles every style's scene and post programs in parallel
(`compileAsync`) and draws each style and each consecutive blend once; the journey runs it as soon as
the City is built, overlapping the lab's asset loading, and holds at the cut if it is unfinished.
After (cold, real GPU): 0 frames > 20 ms in the progression at 1×, 2×, 3×, 4×; the program count
no longer grows. Warming while the drawing played was tried and rejected: compiles still land on
the main thread and blocked the approved drawing for 0.2–1.8 s. Cost: ready ~5.3 s from navigation
with cold shader caches (the warm-up ~2.7 s of it), ~1.6 s with warm caches. Also: the car overlay
is painted once, cropped to the car, and moved by the compositor (repainting it every frame at device
resolution made 33–67 ms frames through the fade); the blend path allocates nothing per frame.
Measuring cold needs a shader salt that survives ANGLE's translation (a renamed `main`), since the
Metal compiler caches by translated source across processes and comments are stripped.

**Pace (round 3; now the 'steps' option).** `?progression=steps&progression-speed=1|2|3|4` (and the dev control): × the City demo's pace; holds
shrink with √speed, morphs with speed (`progressionPace`), so every style stays readable. 1× is the
21.4 s timing; 3×, the default candidate, is 8.8 s (holds 0.81 s, morphs 1.2 s); 2× 12.1 s; 4× 7.1 s.

**The drive (round 8).** `createDrive` (match.mjs), deterministic, re-planned on seeks:
- *Cruise*, then the *launch* 0.3 s before the progression: flat out (the 993's own 300 kW, AWD share,
  City's vehicle model) with the visitor's calm governor (~115 km/h) lifted for the scripted run only
  (`input.governor`, 70 m/s): 60 → 169 km/h by the end of the 2.5× chain. Never longer than 6.6 s
  (`launchMax`): longer progressions launch later and cruise slower first, so the run always fits.
- *Landing* once real has fully arrived: brakes on a planned profile (8.5 m/s²) for the first cross
  street it can reach, then a 90° right-hand handbrake slide (turn in, the locked rear swings the tail,
  released on a 0.7 s look-ahead so it never spins, then caught and braked square to the street) to a
  stop, held on the handbrake; the wheel is offered 7.6 s after the progression (`landing`). Tested for
  every progression mode and speed, both launches: never touching anything, always on the road, ≥ 1.5 m
  from every post, a 55–75° slide, stopped ≥ 0.5 s before the wheel.
- Reduced motion: a gentler launch (half throttle, 34 m/s cap: 118 km/h), no rumble, no speed effect.

Drama (City, embedding options, off by default; redesigned in round 9 after Ben's review: the round-8
radial "speed tunnel" read as an artefact): `setDrama(k)`: past 30 m/s the chase pulls back, rises and
widens a touch (chase.mjs, capped: at 169 km/h the car is still ≥ 70% of its 60 km/h size, tested),
lags slightly under hard acceleration, and a very faint deterministic rumble; `post.setSpeedFx`: camera
motion blur from the depth buffer, each pixel's world point (or the sky's direction) reprojected with
the camera's pose 1/60 s earlier (carried back along the car's velocity and yaw rate: deterministic),
over half that motion (a 180° shutter), capped at 24 px, so near facades at the sides streak along
their true motion while the distant centre and the car (masked within ~3 m) stay crisp; taps nearer
than the pixel are refused (no halos, no doubles); faint style accents only at the side edges (a few
ink or white strokes along the motion in graphite and blueprint, a slightly longer soft drag in
watercolour, nothing beyond the true blur in clay and real); it grows in from ~65 km/h; `setTyreMarks`: rubber laid in
the fixed step where the rear tyres slide or spin up (deterministic, seeks lay the same), drawn in
colour only. Rear squat on launch is the vehicle model's own pitch. Dev knob `?drama=0|0.5|1`.
Warm-up adds the speed pass's program and uploads every block's geometry (a street first seen in the
slide dropped a frame otherwise, measured). Seeks now replay the chase camera at 60 Hz of simulated
time from the car's placing, and synced frames step it by simulated time: a scrub and live play show
the same frame (camera position and field of view identical, tested in a browser).
Real GPU, cold shaders: hand-over, City, launch + progression and landing 0 frames > 20 ms.

**Chain (rounds 6–7, the default).** The morphs back to back: each starts the moment the last ends, no
holds, no overlap (`progressionTimeline({ mode: 'chain' })`), each at `chainSpeed` × the demo's 3.6 s
morph, except the last (to real), which runs `CHAIN_LAST` = 1.35× longer: its sphere sweeps the sky
late in the morph, which at 2.5× took 0.29 s and arrived abruptly (now 0.40 s). `?progression=chain`
(the default), `?chain-speed=1.25|1.5|2|2.5|3|4` and dev controls; 2.5× is the default (round 7).
Totals: 1.25× 12.53 s, 1.5× 10.44 s, 2× 7.83 s, 2.5× 6.26 s, 3× 5.22 s, 4× 3.92 s. Each style still
holds the street on its own (its sphere past 100 m while the next has not left the car) for 1.05 s
at 2.5× and 0.88 s at 3× (tested ≥ 0.75 s). `?progression=steps` (3×) and `?progression=cascade` stay
as development options. Real GPU, cold shaders: 0 frames > 20 ms at every chain speed (one 33 ms frame
in one of four 2.5× runs, 3 ms of script, not reproduced in three more).

**Cascade (round 5, development experiment).** `?progression=cascade` (or `?progression-mode=cascade`)
and the dev "mode" control; `?cascade=0.4|0.7|1` (default 0.7 s). After graphite's hold, blueprint,
clay, watercolour and real race out from the car at once, each ragged sphere 12% of the cascade after
the one before (~5 frames at 0.7 s), nested, so the styles lie in rings for a moment; real covers
everything at the end and holds (`progression.mjs` cascade timeline). Drawn by `post.renderStack`:
one normals/depth and AO pass, then each visible style's colour and composite folded in by the
blend's mix pass (ping-pong through a third target); a layer that already holds the whole view hides
what is beneath it, which is then not rendered. Warmed with the rest (one stack draw at load).
Real GPU, cold shaders: 0 frames > 20 ms at 0.4, 0.7 and 1 s (max 16.8); no new programs. The stepped
3× progression stays the default.

**Seams.** The autopilot is a function `(car, t) → input` evaluated every fixed step
(`setAutopilot`); a navigating autopilot replaces `createAutopilot` without touching the runtime. The
end state is explicit (`control`: the City's loop, the autopilot driving on until the visitor's first
drive input, then `driver: 'visitor'`; if nobody takes over it stops before the far junction).
Billboards/signs would be City geometry along the autopilot's route; nothing is reserved yet.

## Checks
- `node --test scripts/graphite-journey.test.mjs` (5): cut placement (the crossing behind below the
  frame, the next ≥ 45 m ahead), camera match (car within ¾ px,
  target exact, back-off keeps the target pixel and sizes the rear), car continuity through the
  window, autopilot (lane < 5 cm, no contacts, stops before the far junction, room left at the control
  beat), timeline order for all three hand-overs.
- Between Worlds byte identity: 19 seeked frames at 1280×900 and 390×844 hashed before the change
  and after; identical (and deterministic across runs).
- Headless (SwiftShader, pessimistic, relative): lab frames 16.7 ms; hand-over frames max 400 ms vs
  City alone 350 ms (no stall beyond the City's own frame cost once the warm-up moved before play).
  Profile on a real device before any promotion.

## Decisions
- Round 1 (Ben, 2026-12-17): `reveal` is the default; `dissolve` and `cut` stay as dev options. Ease
  the car from the pack's reading to the live 993 over ~1 s; fix stepped car edges; start on a calm
  stretch; fix mirrored sign lettering (done in City, every style: `READING_U`, tested); explain the
  darker frame at the wheel (done: seek framing, above). Pacing unchanged; Ben judges live.
- Round 2 (Ben watched live, 2026-12-17): fix the stalls at each style change (done, above); a
  faster progression with a dev speed control (3× candidate default, 1× kept).
- Known, not the journey's: the approved Between Worlds drawing itself has a few 33–50 ms frames in
  its change (around J + 3 s to J + 5 s, lab render 20–50 ms on an M2); the public exhibit shows the same.
- Round 3 (Ben, live): the progression is smooth; the remaining lag at the 2D→3D car switch is fixed
  in round 4 (above).
- Round 4 (Ben): liked the locked switch. Round 5: the cascade, as a dev option beside the 3× default.
- Round 5 (Ben): the cascade was a bit too quick. Round 6: the chain, at 1.5×, is the default.
- Round 6 (Ben): 1.5× still a bit slow. Round 7: 2.5× default, knob 1.25–4×, the last morph eased out.
- Round 7 (Ben): likes 2.5×. Round 8: the launch, drama and the landing slide.
- Round 8 (Ben, live): "the speed tunnel looks super off" (sky rays, a zoom blur doubling the
  facades, streaks across the road, a tiny car). Round 9: camera motion blur from depth, edge-only
  accents, the pull-back capped, a fainter rumble; drama 1 is now the tasteful level.
- For Ben (round 8): top speed (169 km/h now; set by the 6.6 s launch), drama intensity (`?drama=`),
  how strong the real style's blur and the watercolour smear are, where the slide ends (in the
  junction, square to the cross street, rather than in its lane), exhaust shimmer (not done).
- Open: a junction enters the frame during the camera move (see Street): accept, slow the cruise
  after the cut, or give the avenue a longer block; the faint mid-fade double roofline.
