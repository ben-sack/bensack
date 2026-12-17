# Graphite City (development only)

A calm free-roam drive through a drawn district, rendered live with three.js. The route
`/craft/playground/city` returns 404 in production and nothing links to it. No score or missions;
arriving at a named place shows a quiet caption.

## Where it sits
- Merged to `main` with the Between Worlds lab (tag `between-worlds-transition-ref-v0.1` marks the lab it grew from).
  The City's 930 car is its own asset, unaffected by the retired 3D-lab 930/Carrera S packs.
- Next: a licensed 993 mesh replaces the 930 stand-in, then the 2D→3D hand-over resumes from the tag.

## Car mesh and licensing
- `public/graphite-city/930-turbo/car.glb` (+ `manifest.json`) is exported by
  `scripts/graphite-city/export_930_glb.py` from the 3D session's source scene (read-only):
  *Free 1975 Porsche 911 (930) Turbo* by Lionsharp Studios, **CC0** (provenance confirmed by Ben in
  the 3D session's PROVENANCE.md). Serving it as an extractable GLB is fine under CC0.
- A paid 993 is different: a GLB in `public/` is downloadable by anyone, and most paid licences forbid
  redistributing the model in extractable form. Check the licence and get Ben's explicit OK before
  running the exporter on a 993 (otherwise use the pre-rendered pack route).
- Export: hidden objects (shadow plane, antenna, air freshener, clear-coat shell) and sticker faces are
  dropped; front wheels are un-steered; modifiers are baked **before** anything is deleted (two Mirror
  modifiers use deleted objects as their centre). Metres, glTF Y-up, nose +Z, car-left +X, origin on
  the ground under the wheelbase centre; wheels are separate nodes pivoting at their hubs; materials
  are the lookdev classes. ~98k triangles, 2.3 MB.
  `Blender --background --disable-autoexec --python scripts/graphite-city/export_930_glb.py -- --source <911_scene.blend> --out public/graphite-city/930-turbo`

## Modules (`lib/graphite-city/`)
| | |
|---|---|
| `vehicles.mjs` | The cars the City can drive (930 Turbo, 993 Turbo; default 930 until the 993 is approved): pack path, root node, body width (collision circles, footprint), headlamp origin, body pivot, per-car lamp bands (which lamp buckets light: headlamps ahead of z and above y, brake lamps behind z and outboard of \|x\|, so indicators, fog lamps and reflector strips stay dark), `litLens` (the 993's opaque lenses cover its buckets, so its lenses carry the light) and a handling profile. Hubs, wheelbase, tyre radius and extents always come from the manifest; camera framing scales with the extents (930 = 1). The page has a dev car picker and `?car=<id>`. |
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
| `game.mjs` | Runtime: fixed-step loop with interpolation, keyboard/touch/gamepad, chase/far/low cameras with building pull-in and drag-to-look, places, adaptive pixel ratio, pause, visibility and context-loss handling, full dispose, dev-only `canvas.__graphiteCity`. |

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
- The 993 Turbo (Ben's own build, `public/graphite-city/993-turbo/`, 64k triangles) is selectable for review; the 930 stays the default until it is approved. 993 handling: 300 kW, 1500 kg, 25 % front AWD, same City governor as the 930. Its rear tyres are a little larger than the fronts; each wheel spins at its own hub radius. No driver; no engine sound.
- Limit handling has a mild ~1 Hz yaw wobble with full lock held above ~90 km/h.
- Kerb and marking edges alias at 1× pixel ratio.
- One fixed time of day; lamps are drawn colour only (no light cast); no ambient occlusion.
- Signals are static (red one way, green the other); lettering is pseudo-text by design (no
  words to localise or misread).
- Geometry: ~325k building + ~45k furniture triangles, culled per block. Ambient occlusion and the
  larger shadow map are unmeasured on real hardware; sustained slow frames drop to 1× and then turn
  AO off. Profile on a real device before any promotion.
- Time of day is three fixed moods, not a clock; lamp light is shader-only (no shadows from
  lamps), and only the nearest 24 lamps light the ground. The page's paper vignette stays at dusk.
- Realism roadmap: life (traffic, people, sound) — at full detail or not at all — then hills.
