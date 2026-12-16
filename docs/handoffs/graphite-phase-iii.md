# Graphite Phase III — Garage & Character Control

Branch `codex/graphite-phase-iii`, base `66e8f60` (main). Approved by the user,
with main merge, push and deployment authorized, on 2026-12-15.

## Exhibits

- **Graphite Control** `/craft/playground/control` (motion studies shelf).
  Manual Ben over the vendor physics, certified traversal step clips,
  Relaxation and quiet activities. Presets: *open ground* (two 10-unit step
  boulders, Andy resting at the right) and *ledges* (two hairlines reachable by
  a held jump). Contextual actions appear only when valid: sit (ground or
  ledge), read/sketch while seated, stand, pet Andy (within reach, from the side
  he faces). Keys: ←/→ or A/D, Shift run, Space jump (hold to grab), ↑/W pull up,
  ↓/S climb down or release, E first action, R reset, Esc pause. Touch: hold pad.
- **Graphite Garage** `/craft/playground/garage` (experiments shelf). Garage
  v1.0 993 Turbo and 2020 Tacoma. Inspect: engine, door, lights, tailgate
  (Tacoma only). Drive: W/↑ accelerate, release to coast, S/↓ brake, ←/→ face
  only at rest, E engine, L lights, R reset, Esc pause; touch pedals.

## Assets

`public/garage/` holds byte-identical copies of the package's `vehicles/` PNGs
and manifests plus `garage-manifest.json` (≈1.2 MB; `dynamics.js` and labs not
served). Every file matches the package integrity hashes; composed frames match
each manifest `rgbaSha256` (`scripts/garage.test.mjs`). The package README and
the 993 manifest describe the art as a final candidate whose scene integration
was not yet authorized; the Phase III brief and the user's release approval
are that authorization. No character art was changed.

## Decisions

- One movement owner per tick (traversal clip → activity → `manualStep`); one
  scheduler per exhibit; held input shared in `lib/playground/held-input.mjs`.
- Only certified geometry; the supported mantle needs Home's alpha contact fit
  and is excluded. Andy rests and wags only.
- Orientation admits approved views only (canonical + mirror); rotation is not
  offered until directional art exists. No warping.
- Vehicle dynamics are the package's own code, pinned by golden traces.

## Deferred

Supported mantle in Control; Ben/Andy in the Garage; Tacoma trail terrain;
rotation (no directional art); Andy's independent behavior and expression
gestures in Control; coastal/alpine scenery for Control; WebKit and physical
device testing.

## Verification

`npm run check` (295 tests), `npm run build`, smoke suite with the new
`graphite-exhibits-browser.mjs` (trusted keys/touch, lazy admission, fenced
switching, pause/blur/hidden, reduced motion, 390×844 and 844×390, isolation,
journeys). Directory and Craft request no runtime or vehicle assets.
