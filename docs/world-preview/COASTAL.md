# Coastal integration — v0.14 supplement

> Historical implementation/review record. Current release status is in
> [PROJECT_STATE](../PROJECT_STATE.md); portable commands are in
> [DEVELOPMENT](../DEVELOPMENT.md). Earlier branch/deployment claims describe their checkpoint.

Coastal is the current preview default. The optional personal story lives on
`codex/my-story`; see [BRANCHES.md](BRANCHES.md) for the shared transition and
branch boundary.

The current Next.js runtime remains authoritative. The supplied coastal lab is
used as a visual/behavioral reference; its embedded HTML and engine are not shipped.
The original ten vendor modules and 70 runtime assets retain their original hashes.

## Local review

Open `/world-preview`, then **customize world → landscape → coastal**. The fresh
default is coastal. With the world running on clear ground, changing any landscape
uses a 2.2-second layered graphite erase/redraw while the same actor walks and Andy
follows. Incoming foreground props complete their soft reveal within 0.49 seconds
and draw directly at native resolution for the final 36% of the transition.
Paused/reduced-motion worlds switch without starting motion. Airborne actors or
actors on objects switch scenes without a forced walk.

With **customize world** open, select and drag driftwood directly. Use its floating
**scale / flip / remove** toolbar. Sitting remains autonomous or internally
available, without an editing-menu action. Keep the world running to watch approach, low hop,
settling, dangle, stand-up and descent. Add/remove driftwood and dune grass there.
Scene, prop, cloud and local weather edits autosave on interaction. Andy is always
present; the inline customization pass is documented in [CUSTOMIZATION.md](CUSTOMIZATION.md).

## Changed files

- `lib/world/coastal.mjs`: supplied composition, opacity, staggered wave/foam
  animation, grass/gull cycles, driftwood drawing and manifest-derived geometry.
  Water spans the viewport; actors and physical objects retain CSS-pixel sizing.
- `lib/world/scene-config.mjs`: extends v1 validation outside the vendor module.
  Existing scenes survive migration. Missing coastal data gains default props,
  clouds and gulls; deliberately empty sky lists remain empty. Driftwood's seat
  follows x/y, scale and mirroring.
- `lib/world/runtime.mjs`: cached lazy coastal decoding, prop editing, support
  invalidation/recovery, walking transition, and restored bird/layer settings.
  The existing scheduler owns all simulation; shared layer-local masks erase and
  reveal environments while each actor renders once.
- `lib/world/seating.mjs`: semantic log seat anchors and rejection of unreachable
  elevated seats. Boulder calibration, reduced-height traversal, ordinary jumps
  and approved poses remain intact.
- `lib/world/companion-adapter.mjs`: the Labrador walks on the foreground ground
  plane past props. Human colliders are no longer assigned to the dog, so following,
  roaming and shelter-seeking cannot trigger the baseline obstacle leap. The
  original gaits, rest, wake and petting behavior remain unchanged.
- `pages/world-preview.tsx`, `components/WorldPreview.module.css`: coastal, wind
  and compact object controls inside the existing hidden customization panel.
  Typography, copy and production pages are unchanged.
- `public/sprite-world/coastal/`: 38 unchanged light/dark WebPs and the manifest.
  Artwork decodes on first coastal/prop use and is shared on subsequent switches.
  No base64 artwork or stepping poses are requested at runtime.
- `docs/world-preview/coastal-source/`: four unchanged inactive stepping PNGs
  and the package README, outside public runtime assets.
- `COASTAL-ASSET-INVENTORY.json`: supplemental asset hashes.
- `scripts/world-coastal.test.mjs`, `scripts/world-coastal-browser.mjs`: focused
  regression and browser acceptance checks. The original asset-count assertion
  now excludes the separately inventoried supplement.

## Validation

- Original handoff Node suite: 73 pass. Supplemental package Node suite: 2 pass.
- `node --test scripts/world-preview.test.mjs scripts/world-coastal.test.mjs scripts/world-companion.test.mjs`:
  32 pass. Covers both log approaches/orientations, 18/39/55px sizes, moved/elevated
  props, low-hop bounds, supported hips, stand-up/descent, autonomous selection,
  traversal, schema migration, renderer frame groups, all asset/source hashes,
  and the original entrance/rock/lifecycle tests.
  Companion checks cover crossing prop positions in both directions in all three
  environments, grounded roaming, gait-speed limits, resting/petting, dry shelter,
  mobile bounds and waiting below an elevated human.
- `node node_modules/typescript/bin/tsc --noEmit --incremental false` — passed.
- Production build (`node node_modules/next/dist/bin/next build`) — passed, 27 pages
  generated. Optimized-build Chromium smoke checks at 1440/390/320/667px passed:
  coastal light/dark, pause/resume, reload persistence, entrance, reduced motion
  and existing routes, without browser/HTTP errors. Both local ports 3000 and
  3001 serve this build; no external deployment occurred.
- Browser harnesses: `world-preview-browser.mjs`, `world-responsive-browser.mjs`,
  `world-coastal-browser.mjs` against the development preview. These check both
  themes, actual seating and edited seating, occupied-support recovery, lazy
  requests, object controls, HTTP-origin reload persistence, old-save migration,
  all three environments, walking transition/pause/resume, reduced motion,
  typography entrance, viewport/DPR/Dock behavior and lifecycle cleanup.
  Reports/screenshots are under `.screenshots/world-preview/`.

## Remaining limits

The supported trunk rectangle excludes branch tips. Overlapping props may block
approaches. Seats more than 55px above ground are rejected instead of using an
exaggerated jump. No new stepping animations, swimming or water physics are active.

The panel exposes requested coastal objects and existing boulders. The complete Scene
Studio asset catalog and JSON import/export remain deferred. The original wide-screen
weather-particle domain is unchanged. Physical touch devices, Safari/Firefox and
long-duration profiling remain manual follow-up.

Local commits separate the sprite and story work. No production-homepage replacement, push or deployment is part of this pass.
