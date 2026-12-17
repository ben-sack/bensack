# Graphite — Between Worlds · Phase 0 + Phase 1 transition lab

**Status:** development only, stopped at **Approval Gate A (cinematic continuity)**. Nothing is
linked from the site; production builds return 404 for the lab. No city, landmarks, content
overlay, manual driving or audio. Branch `codex/graphite-between-worlds`, based on
`codex/graphite-3d-lab` @ `291a918` (the vehicle pack it consumes is not on `main`).

**Lab:** `/craft/playground/between-worlds` (`npm run dev`). Controls: play/pause (space), replay,
skip to bridge, ½×/¼×, beat jumps, scrub, ← → step (shift: 1 s), *anchors* (route, car and camera
target, live pose/speed/camera readout), *compare cars* (ghosts the other car at the swap).

## Inputs and provenance

| Input | Where | Verification |
|---|---|---|
| Departure v0.6 (`graphite-departure-v0.6.zip`, sha256 `b48009b2…70bc35`) | `public/graphite-between-worlds/departure-v0.6/` — `manifest.json` + 91 `assets/*.png`, copied unchanged; `source/`, `lab.html`, `review.png` not served | All 91 manifest hashes and the manifest's own hash (`bf8cf32c…79dc`) are pinned in `scripts/between-worlds.test.mjs`. `parked.png` and `suspension-mask.png` are byte-identical to the Garage 993's |
| v0.6 lab (`graphite-departure-lab-v0.6.html`) | reference only | identical to the zip's `lab.html`; its playback is reproduced by `lib/between-worlds/departure.mjs` |
| Graphite 3D pack 0.3.0, 993 Turbo (default) | `public/graphite-3d/993-turbo/` from the 3D lab branch (`c89c5e5`, merged), read-only | The Carrera S below with a 993 Turbo wing grafted from niev's Sketchfab model (labelled CC BY 4.0; the 3D session flags it as a likely re-posted commercial asset). Same terms and provenance caveats as the Carrera S; dev lab only. Pre-rendered PNGs only, no mesh |
| Graphite 3D pack 0.3.0, 993 Carrera S (selectable) | `public/graphite-3d/993-carrera-s/` from the 3D lab branch (`1163a0b`, merged), read-only | CC BY-NC-SA 4.0 model by Ddiaz Design (credit in its manifest). Ben chose no credit line in the dev lab (2026-12-16); CC BY requires it if these renders are ever published, and the 3D session flags provenance to resolve before any non-dev use. Pre-rendered PNGs only, no mesh |
| Graphite 3D pack 0.3.0, 930 Turbo stand-in (selectable) | `public/graphite-3d/930-turbo/` on the 3D lab branch, read-only | CC0 model (Lionsharp Studios), per the 3D workstream's `PROVENANCE.md`; only pre-rendered PNGs are served, no mesh |

Ben's approval of v0.6 (2026-12-16) supersedes the manifest's `0.6-review` label; the bytes are
unchanged.

## Boundary contract v0 (agreed with the Graphite 3D workstream, 2026-12-16)

- **Vehicle = pre-rendered pack**, not a mesh: 36 headings every 10°, orthographic, **10°
  elevation**, camera-relative lighting. No WebGL path is planned; a free chase camera (other
  elevations, true perspective on the car) needs new renders or a mesh — a decision for Ben.
- **Headings:** Garage convention (0 = screen-right, 90 = toward viewer, 180 = screen-left,
  270 = away); movement along (cos h, sin h) in (x, z), +z toward the viewer. The handoff's
  historical 2D convention (0 = nose to viewer, 90 = nose left, 180 = rear) equals Garage − 90°
  for the left-facing art; the lab uses Garage headings only.
- **Units:** world units are native sprite px (the 2D art and the pack share a plane: wheelbase
  186 px). Metres enter once, through the 993's 2272 mm wheelbase: `PX_PER_M ≈ 81.87`
  (`lib/between-worlds/world.mjs`). The pack's `nativePxPerUnit` is per Blender unit of a
  1.37×-scale proxy, not per metre — never used as metres.
- **Placement:** pack `views[].ground` (under the wheelbase centre) at the car's world point;
  the 2D art's ground anchor `[181,126]` at the near tyre-contact line, which is the pack side
  view's `anchor − ground` (12.07 px at 10°, i.e. 69.5 px toward the viewer). Read from the
  manifest, not hard-coded; atlas URLs resolve beside the manifest.
- **Composition** (pack): base → wheel tiles (rear, front[steer]) → lamps → body suspension,
  via the 3D branch's pure `compose.mjs`; the lab uses `nearestView`/`nearestSteer` from its
  `lab.mjs`. Nothing in `lib/graphite-3d/` was modified.
- **Continuous turn** (`turn.mjs`): painting only the nearest 10° render stepped the car round
  in nine visible jumps (~380 ms apart). The two bracketing renders are each carried to the
  car's exact heading through the pack's body map (per-pixel car-space long/lat; an
  orthographic turn about the vertical moves each footprint analytically), forward-splatted,
  then summed by nearness. Unit-tested on the real pack: a turned view overlaps its 10°
  neighbour at IoU 0.94–0.99 (0.82–0.93 unturned), so the blend shows no doubled wheels.
- **Pose ownership:** a single writer at a time — departure dynamics until the junction, the launch
  envelope until the drift, then the City vehicle model; each transfer carries position and speed.

## What the lab does

`departure.mjs` (2D adapter) → `director.mjs` (one deterministic 120 Hz timeline: pose, body,
camera rig, reveal) → `lab.mjs` (Canvas 2D renderer, clock, lifecycle). `world.mjs` holds the
provisional route and greybox; `camera.mjs` the single camera model.

1. **Approved departure, verbatim** — approach, reach, door, entry, close, ignition and the first
   3.2 s of the drive. Pixel comparison against the original lab at source scale over 133 sampled
   frames (approach → junction): car, Ben, door masks and wheel phases identical; residual ±1-level
   anti-aliasing on the stage's ground-mark caps only.
2. **Junction (J = drive + 3.2 s)** — the bridge takes the car at its exact position/speed
   (≈1.2 m/s; the Garage 993 model is a side-stage model). The engine keeps running in the
   dynamics for the body's shake; pitch follows acceleration with the 993's own response.
3. **Launch (Ben's direction, 16 Dec)** — dead straight along the approved street, speed grows
   exponentially for several seconds (e^(1.1·t), a logistic levelling at 16 m/s ≈ 58 km/h,
   acceleration eased in; Ben asked to *see* it speed up, 16 Dec, so it is >12 m/s before the change
   begins). The camera tracks with velocity feed-forward, so the car pulls ahead under
   acceleration, then re-centres. Speed effects (`lab.mjs`, *speed*): pencil speed lines trailing
   the body, redrawn every 1/12 s like drawn animation; the stage's ground ticks streak into a
   1/40 s motion blur; spokes blur between 5 and 11 m/s (the approved wheel frames averaged over
   the current one; the pack's roll phases likewise, side-on views only, six views cached).
4. **The change: line first, then tone** — centred on an explicit instant on the straight, at
   speed (`swap`, J + 4.6 s), side-on throughout (heading exactly 180), over 2.8 s
   (`HAND` in `lab.mjs`, ms from the swap):
   - *match* (−1700 → −900): the drawing leans 85% toward the render's tones (luminance
     histogram match, `handover.mjs`; the approved files are untouched).
   - *lines* (−1500 → −400): the render's own contours (Sobel, thinned to 1 px) are pencilled in
     nose to tail over the drawing, like construction lines.
   - *shade* (−600 → +700): short diagonal hatch strokes (40°, tapered, growing from their
     middles) replace the drawing with the render, nose to tail.
   - *line fade* (+300 → +1100): the pencil lines dissolve into the render's own edges.
   - *no reshaping*: neither car is deformed. The render's outline is honestly taller (its 10°
     camera shows roof, bonnet and far side) and the Carrera body's tail a little longer, and
     the pencil lines show that. Squeezing the render into the drawing looked squashed;
     stretching the drawing into the render distorted the approved sprite (both tried and
     rejected by Ben, 16 Dec). With the 993 Turbo pack the outlines are close enough. The
     render keeps the drawing's tones until the drift and lets them go as the car turns in
     (`RELAX`, −150 → +850 ms from the drift).

   Every field is fixed to the car, so nothing swims. The lab holds before *match* if the wheel
   atlas is still decoding. Ben approved line-first + matching (16 Dec).
   - *camera height*: the approved drawing is a level side view; the 10° pack is seen from
     above (roof, bonnet, ground under it), so the two cars stood on different grounds (Ben,
     16 Dec). The car may have eye-level companions of its pack (`ELEVATION_PACKS` in
     `lab.mjs`: 993 Turbo at 0° and 5°, requested from the Graphite 3D session; same scale,
     anchors and lights). The camera pitch (`elev`, director) is then level through the
     launch and the change, and climbs to 10° over the drift (`elevFromRel` −0.1 →
     `elevToRel` +2.6 s), opening the stage's ground line into the street; the car is drawn
     from the elevation packs either side of the pitch, each tilted to the exact pitch
     through its body map (`turnView`'s `tilt`: height recovered from row and depth, then
     reprojected; IoU-tested both ways between 0° and 10°) and blended through the middle
     40% of each step — an untilted cross-fade doubled the wing. Without them everything
     stays at 10°. The 0° pack has no contact shadow (edge-on it rendered as a horizon
     line), so a soft pencil band is drawn under the car while the camera is low
     (`contactShadow`), appearing as the hatching takes the drawing's own away and giving
     way to the packs' shadows by 6°. The 0° pack (`4f3e823`) is merged; 5° to follow. Ben approved the eye-level change, climb
     and contact shadow visually (16 Dec, `9a315ec`: "looks perfect").
5. **Handbrake drift into depth** — 0.5 s after the change completes (J + 6.2 s), Graphite
   City's own vehicle model (`lib/graphite-city/vehicle.mjs`, brought over unchanged; the game's
   handbrake) drives a scripted turn: brake 0.25 s, turn in 0.3 s, handbrake 0.25 s, then a
   countersteer controller and throttle out, cruising at 17 m/s. Simulated once in the
   director at the same 120 Hz step (deterministic, tested). It slides to ~35° of body angle,
   over-rotates ~6° and is caught; the street into depth is laid where it settles, with a 13 m
   corner radius on the side it sweeps across (the tests keep all four car corners on the road).
   The rear tyres leave pencil skid marks and graphite dust puffs while the body slides (by its
   angle to its travel, so straight braking leaves nothing). The turn is continuous through the
   10° renders (`turn.mjs`, above).
6. **Drawn into existence** — the street draws in around the drift (from 0.35 s before it,
   1.5× the clock): curbs, dashes and sidewalks as pencil lines, then tone, outward from the
   corner; the stage hairline fades. The parked street stays open.
7. **Chase** — camera yaw stays 270 and pitch stays at the pack's 10°. Distance eases from
   orthographic (250 000 px) to the chase distance at constant scale (−0.2 → +4.2 s around the
   drift); z lags out of the drift so the car recedes, then catches up with feed-forward.
   Chase framing uses a 21.6° vertical FOV so phones and desktops frame alike; a framing
   constraint keeps the whole side-view car on narrow screens.

Cost: ~5 ms of script per frame during the change; headless software raster measured 12–14 ms
(1×) / 24 ms (2×) during the change and ~10 ms (2×) through the drift, mostly canvas flushes.

## Unresolved visual discrepancies (for Gate A)

- **Vehicle:** the default pack is the 993 Turbo (16 Dec): roofline, glasshouse, arches,
  wheels and now the fixed rear wing carry through the swap. The rendered body is still the
  Carrera S's, a little longer in the tail than the drawing (drawn in during the change). The
  lab's *car* choice keeps the Carrera S and the 930 stand-in for comparison.
- **Ben disappears at the change:** the pack has no driver; the cabin empties as it shades in.
- **Fixed chase elevation:** the chase is necessarily 10° (pack elevation), a long-lens, low
  chase. Any other camera height needs renders or a mesh path.
- **Speed scale:** the side-stage dynamics are ~7× slower than a city cruise; the launch is
  staged (an envelope), the drift is the City vehicle model.
- **Environment:** greybox, CAD-clean lines with light hatching and paper tooth; not the art
  direction for the city (that is Gate B). No road-surface texture, no ambient life.
- **Rear-view tone:** the pack's rear views are lit like every heading; the drawn art's rear
  views are darker (3D LOOKDEV note 3).

## Not done / deferred

City, landmarks/content registry, guided route, overlays, manual takeover, audio, site entry
point, the orchestrator's full state machine (this lab has play/pause/skip/replay only), WebGL
context-loss handling (Canvas 2D), pack-load fallback to 2D-only (a load failure shows an error),
a profile on a representative physical device (headless timings only: ~1–6 ms per frame).

## Checks run

`node --test scripts/between-worlds.test.mjs` (6 tests: asset bytes/hashes, timeline vs v0.6,
dynamics trace, route continuity, camera projection, hand-over continuity); `npm run check`
(typecheck + 312 tests) passed once. Browser (headless Chromium, ad-hoc CDP scripts, not
committed): pixel comparison vs the original lab; frame captures at 1280×900 and 390×844; a
transition recording; reduced motion does not autoplay; no page errors during playback. No
production build was run (the page uses the same production 404 gate as `/dev/graphite-3d`).
