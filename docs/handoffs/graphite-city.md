# Graphite City (development only)

A calm free-roam drive through a drawn district, rendered live with three.js. The route
`/craft/playground/city` returns 404 in production and nothing links to it. No score or missions;
arriving at a named place shows a quiet caption.

## Where it sits
- Branch `codex/graphite-city`, from the Between Worlds transition lab (`codex/graphite-between-worlds`,
  tag `between-worlds-transition-ref-v0.1`), which is based on the 3D session's `codex/graphite-3d-lab`.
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
| `vehicle.mjs` | Pure handling: dynamic bicycle model at 120 Hz, power-limited rear drive, friction circles, load transfer, locked-rear handbrake slide, reverse from rest, speed-sensitive rate-limited steering with a gentle countersteer assist, kinematic blend at walking pace, visual pitch/roll springs; car as three circles against boxes/posts. |
| `city.mjs` | Seeded 7×7 district (66 m blocks, 14 m streets, kerbs), places, highway, harbour/pier, bounds; `heightAt` for kerbs. |
| `graphite.mjs` | Lambert/Phong lighting with the output replaced by the approved v13 tone (`base·(lift+(1−lift)·diffuse^γ)+spec·glossy`, form darkening, surface-attached grain, warm tint), facade windows, light hatching in shade, lamp colours (only colour in the art); post pass: normals + linear depth in one override render, lines from inverse-depth second differences and normal creases (tone 0.3, alpha 0.7), paper tooth, page vignette; car contact footprint. |
| `scene.mjs` | Builds the scene: merged ground/kerbs/markings, instanced buildings/lights/trees/columns, highway, pier, lighthouse, far ridge and bridge, sun with car-following texel-snapped shadows. |
| `game.mjs` | Runtime: fixed-step loop with interpolation, keyboard/touch/gamepad, chase/far/low cameras with building pull-in and drag-to-look, places, adaptive pixel ratio, pause, visibility and context-loss handling, full dispose, dev-only `canvas.__graphiteCity`. |

Controls: WASD/arrows, Space handbrake, C camera, R back to the road, H lamps, Esc pause, drag to look;
touch hold pads; gamepad (triggers, stick, A handbrake, Y camera, Back reset, Start pause). The site
dock hides while driving (shared `setChromeHidden`).

## Checks
- `node --test scripts/graphite-city.test.mjs`: GLB hash/manifest, handling ranges, limit stability,
  handbrake and reverse, determinism, walls, district layout, a 90 s scripted drive staying in bounds.
- Production build: three.js is two lazy chunks (~655 KB minified) referenced only from the webpack
  runtime; no page, including `_app`, loads them initially.
- Visual review frames (gitignored): `.screenshots/world-preview/city/`. Headless SwiftShader timings
  are not representative; profile on a real device before any promotion.

## Known gaps
- 930 stand-in, not the 993; no driver; no engine sound.
- Limit handling has a mild ~1 Hz yaw wobble with full lock held above ~90 km/h.
- Window panes occasionally speckle with grain; kerb and marking edges alias at 1× pixel ratio.
- One fixed time of day; lamps are drawn colour only (no light cast).
