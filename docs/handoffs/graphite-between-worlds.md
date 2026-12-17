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
| Graphite 3D pack 0.3.0, 993 Carrera S (default) | `public/graphite-3d/993-carrera-s/` from the 3D lab branch (`1163a0b`, merged), read-only | CC BY-NC-SA 4.0 model by Ddiaz Design (credit in its manifest). Ben chose no credit line in the dev lab (2026-12-16); CC BY requires it if these renders are ever published, and the 3D session flags provenance to resolve before any non-dev use. Pre-rendered PNGs only, no mesh |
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
- **Pose ownership:** a single writer at a time — departure dynamics until the junction, then the
  route; transfer once, carrying position, speed, acceleration and pitch.

## What the lab does

`departure.mjs` (2D adapter) → `director.mjs` (one deterministic 120 Hz timeline: pose, body,
camera rig, reveal) → `lab.mjs` (Canvas 2D renderer, clock, lifecycle). `world.mjs` holds the
provisional route and greybox; `camera.mjs` the single camera model.

1. **Approved departure, verbatim** — approach, reach, door, entry, close, ignition and the first
   3.2 s of the drive. Pixel comparison against the original lab at source scale over 133 sampled
   frames (approach → junction): car, Ben, door masks and wheel phases identical; residual ±1-level
   anti-aliasing on the stage's ground-mark caps only.
2. **Junction (J = drive + 3.2 s)** — the route takes the car at its exact position/speed. The
   Garage 993 model is a side-stage model (tops out ≈130 px/s ≈ 1.6 m/s at the calibrated
   scale), so after J an authored speed envelope (≈4.6 m/s through the bend, 9 m/s cruise,
   ≤1.7 m/s², jerk-limited) is **bridge staging, not a vehicle simulation**. The engine keeps
   running in the dynamics for the body's shake; pitch follows acceleration with the 993's own
   response. Steering and body roll follow the path (3D-lab constants).
3. **Drawn into existence** — curbs, centre dashes and sidewalks draw in as pencil lines, then
   tone, outward from the corner; the stage hairline fades. The parked street stays open: at true
   scale any building or fence behind the car becomes a wall over the flat stage. Density
   (two greybox building rows, utility poles and wires, a faint far ridge) arrives with the turn.
4. **Swap: line first, then tone** — around the first instant the nearest rendered view is no
   longer the side view (heading ≈185°, "the swap"), over 1.6 s (`HAND` in `lab.mjs`, ms):
   - *match* (−1150 → −550, car still straight): the drawing leans 85% toward the render's
     tones (luminance histogram match, `handover.mjs`; the approved files are untouched).
   - *lines* (−800 → −300): the render's own contours (Sobel, thinned to 1 px) are pencilled in
     nose to tail over the drawing, like construction lines.
   - *shade* (−450 → +250): short diagonal hatch strokes (40°, tapered, growing from their
     middles) replace the drawing with the render, nose to tail.
   - *back* (−450 → +350): the render starts matched to the drawing (tones toward the drawing,
     and compressed above the near axle to the drawing's height: the 10° render shows the roof
     and far side, so it stands ~10% taller than the flat side drawing) and lets go, rising
     into its own volume. Wheels stay round.
   - *line fade* (−50 → +450): the pencil lines dissolve into the render's own edges.

   Every field is fixed to the car, so nothing swims. Same ground point and scale; one car.
   The lab holds before *match* if the wheel atlas is still decoding. Cost: ~5 ms of script per
   frame during the hand-over (headless software raster measured 12–14 ms at 1×, 24 ms at 2×,
   mostly canvas flushes). **Visual approval pending** (Ben approved the hatch for now;
   line-first + matching is under test).
5. **Into depth → chase** — camera yaw stays 270 and pitch stays at the pack's 10°; the target
   follows x briskly and z with a lag, so the car recedes (1.0 → ~0.55× apparent scale), then
   catches up. Distance eases from orthographic (250 000 px) to the chase distance at constant
   scale (a dolly-zoom without focal pop); the horizon descends into frame. Chase framing uses a
   21.6° vertical FOV so phones and desktops frame alike; a framing constraint keeps the whole
   side-view car on narrow screens. Max frame-to-frame screen-velocity change: 0.8 px (desktop),
   1.4 px (390 px wide).

## Unresolved visual discrepancies (for Gate A)

- **Vehicle:** the default pack is now a 993 (Carrera S): roofline, glasshouse, arches and
  wheels carry through the swap. The approved 2D car is a 993 Turbo, so its fixed rear wing
  disappears at the swap; Ben is making a 993 Turbo variant, which closes this. The lab's *car*
  choice keeps the 930 stand-in for comparison.
- **Ben disappears at the swap:** the pack has no driver; the cabin is empty from 190° on.
- **Fixed chase elevation:** the chase is necessarily 10° (pack elevation), a long-lens, low
  chase. Any other camera height needs renders or a mesh path.
- **Speed scale:** the side-stage dynamics are ~7× slower than a city cruise; the bridge stages
  speed. Real driving physics at city scale belong to the vehicle workstream (Phase 3).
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
