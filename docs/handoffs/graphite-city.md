# Graphite City (development only)

A calm free-roam drive through a drawn district, rendered live with three.js. The route
`/craft/playground/city` returns 404 in production and nothing links to it. No score or missions;
arriving at a named place shows a quiet caption.

## Where it sits
- Merged to `main` with the Between Worlds lab (tag `between-worlds-transition-ref-v0.1` marks the lab it grew from).
- The City drives one car, the 993 Turbo. The 930 stand-in was removed by decision (Dec 2026); the vehicle list stays
  data-driven so cars can come back.

## Direction (Ben, 2026-12-17)
One continuous piece, built in iterations:
1. **Next:** tie the Between Worlds animation into the 3D world, so the drawn 2D car becomes the 3D 993 in
   the City (resume the hand-over from the tag; Between Worlds stays the approved public exhibit meanwhile).
2. The world then develops through the style progression (graphite → blueprint → clay → watercolour → real),
   using the existing blendable styles and `?progression` demo.
3. "Take control": the visitor can drive.
4. Goal: an autopilot drive that navigates the world, where billboards, signs and other real-world artefacts
   represent parts of Ben's life and career (content and design not started).

## Car mesh
- `public/graphite-city/993-turbo/car.glb` (+ `manifest.json`): Ben's own 993 Turbo build, exported by
  `scripts/graphite-city/export_993_glb.py` (shared steps in `glb_export_common.py`); ~64k triangles, 1.7 MB.
  Metres, glTF Y-up, nose +Z, car-left +X, origin on the ground under the wheelbase centre; root node `car993`;
  wheels are separate nodes pivoting at their hubs; materials are the lookdev classes (no plate). The manifest's
  `tyreRadius` is the front's; the rears are slightly larger and each wheel spins at its own hub radius.
- The former 930 stand-in (CC0, Lionsharp Studios) is kept outside the repo with the Graphite 3D site
  packs (`graphite-city-930-turbo/`); `scripts/graphite-city/export_930_glb.py`
  rebuilds it from the 3D session's source scene.
- Lights follow the real 993: low-beam headlamps (two beams from the lamp lenses, a soft low-beam cut-off,
  the road lit from just ahead of the bumper to ~45 m) and the lit lens drawn as a reflector glowing under
  the glass, brightest looking into the beam; tail lamps light red under braking; the bumper indicators, fog
  lamps and the red centre strip (a reflector) stay dark.

## Modules (`lib/graphite-city/`)
| | |
|---|---|
| `vehicles.mjs` | The cars the City can drive (now one: the 993 Turbo): pack path, root node, body width (collision circles, footprint), headlamp lens centre and radius (beam origins, the lit-lens drawing), body pivot, per-car lamp bands (which lamp buckets light: headlamps ahead of z and above y, brake lamps behind z and outboard of \|x\|, so indicators, fog lamps and reflector strips stay dark), `litLens` (the 993's opaque lenses cover its buckets, so its lenses carry the light) and a handling profile. Hubs, wheelbase, tyre radius and extents always come from the manifest; camera framing scales with the extents. With more than one car the page shows a picker; `?car=<id>` picks one. |
| `vehicle.mjs` | Pure handling: dynamic bicycle model at 120 Hz, power-limited rear drive (or an AWD front share, `driveFront`), friction circles, load transfer, locked-rear handbrake slide, reverse from rest, speed-sensitive rate-limited steering with a gentle countersteer assist, kinematic blend at walking pace, visual pitch/roll springs; car as three circles against boxes/posts. |
| `city.mjs` | Seeded 7×7 district (66 m blocks, 14 m streets, kerbs), places, highway, harbour/pier, edge pavements, bounds; assigns each building a type, seed, street-facing faces and a height fitted to whole floors; `heightAt` for kerbs. |
| `surfaces.mjs` | The surface table: every surface is `{mat, tone, color}`: a material id (brick, stone, glass, asphalt…), its graphite tone and its real colour. Palettes per building type. |
| `mesh.mjs` | Dependency-free mesh builder (`box` with per-face surfaces, `obox`, `gable`, `cylinder`, `poly`…); every vertex carries `color` and `aSurf` (material, tone, parameter). |
| `architecture.mjs` | Building generators: walk-up (brick/stucco/stone/civic), mid-rise, tower (curtain wall, fins, setbacks; podiums), rowhouses, market shed, arcade, garage. Street faces get real geometry (recessed glass, piers, sills, lintels, shopfronts, awnings, cornices, fire escapes, balconies, porticos, stoops); other faces use shader windows. Stoops/porticos/columns become colliders. Pure and seeded. |
| `street.mjs` | Street level, pure and seeded: hydrants, bins, benches, news and post boxes, bus shelters, street trees in pits, traffic signals at inner junctions (lit red/green, street-name blades), manholes. Furniture keeps to the 1.5 m kerbside strip, clear of lamps and building extras; everything solid is a collider. Shop signs, blade signs and café tables are part of `architecture.mjs` shopfronts (a second random stream, so they never reshuffle a building). Parked cars were tried and removed by decision: without full detail they cheapened the street; don't reintroduce low-detail cars. |
| `graphite.mjs` | Lambert/Phong lighting with the output replaced by the approved v13 tone (`base·(lift+(1−lift)·diffuse^γ)+spec·glossy`, form darkening, surface-attached grain, warm tint); per-material drawn detail (brick courses, joints, mullions, ribs, tiles, planks, paving grid, mottle, water strokes, block lettering on signs), shader windows, light hatching in shade, lamp colours; in colour, warm sunlight and cool shade; the colour reveal (below). |
| `daylight.mjs` | Time of day: `day` (the approved look, unchanged), `golden` (sun 19° from the west down the east–west streets, long shadows, warm sun and cool shade in colour, a faint warmth in graphite, peach horizon), `dusk` (sun just set, exposure .52, toned graphite sky or rose→navy colour sky, lit windows and shopfronts, the nearest 24 street lamps pooling light, headlamps on with beams). Blends smoothly; drives sun, sky light, shared uniforms, fog colour and the composite's sky gradient. In graphite, light is the only colour. |
| `post.mjs` | Post pass: normals + linear depth in one override render; screen-space ambient occlusion from that buffer (half resolution, 12-sample kernel on a 4×4 rotation pattern, 4×4 depth-aware blur, 1.2 m radius, fading with distance; `uniforms.uAO` is its strength), lines from inverse-depth second differences and normal creases (tone 0.3, alpha 0.7), paper tooth, fog to paper, page vignette; car contact footprint. |
| `scene.mjs` | Builds the scene with the mesh builder: ground, markings and manholes, kerbs/parks/court/fountain per block, buildings, furniture merged per block (frustum culling), instanced lamps/trees, highway, harbour, pier, lighthouse, far ridge and bridge; sun whose shadows (±100 m, 4096² where supported) follow a point 45 m ahead of the car along the view, texel-snapped. |
| `game.mjs` | Runtime (embeddable: the journey drives it in `manual` mode with an autopilot (which may lift the governor for a scripted run), a camera rig, drama, tyre marks and a speed effect, see [graphite-journey](graphite-journey.md); defaults unchanged): fixed-step loop with interpolation, keyboard/touch/gamepad, chase/far/low cameras with building pull-in and drag-to-look, places, adaptive pixel ratio, pause, visibility and context-loss handling, full dispose, dev-only `canvas.__graphiteCity`. |

Controls: WASD/arrows, Space handbrake, C camera, R back to the road, H lamps, T time of day, Esc pause, drag to look;
touch hold pads; gamepad (triggers, stick, A handbrake, Y camera, Back reset, Start pause). The site
dock hides while driving (shared `setChromeHidden`).

## Colour (built in, not yet designed)
Everything is drawn in graphite, but every surface also knows its real colour, so the world can
go graphite → colour. The same lighting, detail, hatching and grain shade both; the shader blends
them by a global amount (`uColor`) limited to a sphere (`uRevealO`, `uRevealR`) with a ragged,
drawn edge (`uSoft`). New geometry must carry a surface from `surfaces.mjs` (tested) so it can be
coloured. `revealColor({on, x, z, speed})` grows the sphere from a point; turning it off withdraws
it to the car. The page's "colour preview" button and dev `setColor(amount, radius)` exist only to
review the capability: how and when the colour moment happens is an open design decision, and the
palette, the car's colour (a placeholder red) and the colour grain are unreviewed.

## Looks (development exploration, Dec 2026)
Dev-only pickers on the page (also `?paint=` and `?style=`; the last choice is remembered in the browser).
Defaults: graphite (the approved v13 drawing; tests pin its shader sources) with **Arctic Silver**, the default
paint by Ben's decision of 2026-12-17 (was Guards Red). Identity baseline re-taken that day for that reason
only, still byte-exact: graphite + Arctic Silver day/dusk chase frames (gitignored
`.screenshots/city-993/baseline-silver-a/`) are byte-identical across independent runs and with or without
`?style=graphite&paint=arctic-silver`; against the previous baseline only the car changed (differing pixels
confined to the car's box), and `paint=guards-red` still reproduces the previous baseline byte for byte.
- **Paints** (`vehicles.mjs` `paints`, per car): real 993 factory colours, each with its display colour (shown
  in the colour reveal) and its graphite reading as overrides on the body class (`classTone('body')`): base
  tone, gloss and shininess, lift, form (metallic flop), grain. Silver reads lighter with a tight highlight;
  black dark and glossy. Guards Red (the old placeholder red) has no overrides: the approved v13 body exactly.
- **Styles** (`graphite.mjs` `STYLES`, `post.mjs` style composites): each replaces only the treatment's last
  line (it reuses the lighting with shadows, gloss, material ids, colours, night light) and the composite;
  geometry, world and handling are untouched. Meshes wear per-style copies of their materials
  (`restyle(base, style)`, sharing the original's uniforms); the approved materials are never recompiled.
  Styles skip three.js fog and fog in their composite. Candidates: `ink`, `blueprint`, `poster` (kept as they
  are, by decision), `watercolour` (the first version, 69fdc0d, restored verbatim and pinned: Ben preferred it
  to v2 on 2026-12-17; the progression uses it), `watercolour-v2` (kept for comparison: three washes with wandering borders, transparent pigment over the
  paper, ultramarine shadow glaze, paper left in highlights, wet-in-wet bleeding, wet-edge darkening,
  granulation, cold-press tooth, a loose doubled pencil underdrawing, a painted sky that turns with the view,
  a ragged unfinished sheet edge), `clay`, and `real` (below). Which, if any, ships is Ben's decision; Ben
  likes graphite, clay and watercolour (2026-12-17).
- **Blending** (`post.renderBlend`, `game.mjs` `setStyleBlend(from, to, amount, radius[, origin])`): each
  style renders and composites whole, then a mix pass combines them through a sphere around the car with a
  ragged edge and a thin pencil stroke along the front (world position from the normal + depth buffer); the
  sky turns as the sphere passes ~300–1200 m. Amount 0 renders exactly the single style; the same
  parameters give the same frame. A blend costs both styles.
- **Progression demo** (`progression.mjs`, dev controls under the stage, `?progression=blueprint|graphite`):
  blueprint → clay → watercolour → real (optionally from graphite), 1.4 s holds and 3.6 s morphs, the
  sphere growing exponentially from the car (car, then street, then district); `at(t)` is pure, so play,
  replay and scrub are exact. Shaders are compiled when it starts (one pause up front). On ANGLE/Metal
  that alone still left a 0.3–0.7 s stall at each morph (programs linked and post passes made at first
  draw); `warmStyles(stages)` warms by drawing every style and blend once, as the journey does at load.
  `progressionPace(speed)` gives other paces (holds ÷ √speed, morphs ÷ speed). `mode: 'chain'` runs the morphs back to back (no holds; `progressionChain(speed)`); `mode: 'cascade'` overlaps
  every change in one short burst (nested staggered spheres, `post.renderStack`; development experiment).
- **Real** (`real.mjs`, loaded by `import()` only when chosen; its own 26 KB chunk): physically based
  counterparts for every surface class (real colours, the treatment's own surface reading reused verbatim
  for courses, panes, lettering, lit rooms; roughness/metalness per material id; procedural relief:
  aggregate, tar snakes and patches on asphalt, mortar, joints, pane tilt, ribs, water) and car part
  (clear-coated paint, metallic flake for metallic paints, dark glass, chrome, rubber, red rear lenses,
  lit head and brake lamps). Light: image-based from a CC0 sky per hour, turned so its sun stands at the
  scene's sun; the sky's sun is clipped out and returned as the shadow-casting directional light with the
  energy it carried; the lower hemisphere is the ground's bounce; exposure is metered from the sky's
  horizontal illuminance plus an EV bias per hour (dusk −2). Composite: the sky image behind the city,
  aerial haze, AO, quarter-res bloom (lamps, sun), ACES filmic, sRGB. Reflections that would show the city
  (not in the sky image) are dimmed by a horizon occlusion; no screen-space reflections.
  - Skies (`public/graphite-city/env/`, 1k RGBE, 3.98 MB together, fetched only by the real style; GPU
    ~10 MB each with the prefiltered map, all three kept once seen): day `kloofendal_48d_partly_cloudy_puresky`,
    golden `table_mountain_1_puresky`, dusk `qwantani_dusk_2_puresky`; Greg Zaal and Jarod Guest,
    [Poly Haven](https://polyhaven.com/hdris), CC0 (no attribution required). Textures: none downloaded; all
    surface detail is procedural in the shader (0 bytes, no memory).
  - Ceiling: lighting, materials and the car read as real; the city's geometry is the procedural boxes and
    blobs (no window reveals, cornices, kerb bevels, leaves, interiors), so close-ups of buildings and trees
    read as a clean architectural render, not a photo. Further: detail meshes (window reveals, mullion depth,
    cornices, street furniture), scanned tree assets, PBR texture sets for façades, baked GI/lightmaps or
    probes, screen-space reflections, a lower golden sun (19° reads late afternoon), temporal AA.
- **Cost** (Apple M2, Chrome/Metal, 1280×800 at device pixel ratio 2): every single style holds 60 fps at
  pixel ratio 1.5 with AO (no adaptive fallback); the progression averages ~48 fps (morphs render two
  styles). Synced per-render ms (relative): graphite 31/60 (day/dusk), clay 34, watercolour 60/86, real
  57/82 (golden 65), a watercolour→real blend 88.

## Checks
- `node --test scripts/graphite-city.test.mjs`: GLB hash/manifest, handling ranges, limit stability,
  handbrake and reverse, determinism, walls, district layout, a 90 s scripted drive staying in bounds,
  the surface table, deterministic buildings within a triangle budget (~276k, 420k cap) with fitted
  heights, facade detail staying within pavement reach, furniture on the pavement clear of
  buildings and the spawn lane, and a street triangle budget (~45k now, 80k cap).
- Production build: three.js is two lazy chunks (~655 KB minified) referenced only from the webpack
  runtime; no page, including `_app`, loads them initially.
- Visual review frames (gitignored): `.screenshots/world-preview/city/`. Headless SwiftShader timings
  are not representative; profile on a real device before any promotion.

## Known gaps
- 993 handling: 300 kW, 1500 kg, 25 % front AWD, the City's calm governor (~115 km/h, by decision). No driver; no engine sound.
- A gap under the rear wing/engine lid shows from the chase camera; the modeler is diagnosing it (not worked around in code).
- Limit handling has a mild ~1 Hz yaw wobble with full lock held above ~90 km/h.
- Kerb and marking edges alias at 1× pixel ratio.
- One fixed time of day; lamps are drawn colour only (no light cast); no ambient occlusion.
- Signals are static (red one way, green the other); lettering is pseudo-text by design (no
  words to localise or misread). It runs to the reader's right on every face (`READING_U`; it read
  mirrored on faces looking +x or −z until 2026-12-17, when the pinned graphite shader hash was
  re-taken for that change only; graphite frames differ from the baseline on sign pixels only).
- Geometry: ~325k building + ~45k furniture triangles, culled per block. Ambient occlusion and the
  larger shadow map are unmeasured on real hardware; sustained slow frames drop to 1× and then turn
  AO off. Profile on a real device before any promotion.
- Time of day is three fixed moods, not a clock; lamp light is shader-only (no shadows from
  lamps), and only the nearest 24 lamps light the ground. The page's paper vignette stays at dusk.
- Realism roadmap: life (traffic, people, sound) — at full detail or not at all — then hills.
