// Engineering inventory, not application configuration. Keep runtime gates local
// until the integration owner migrates them; never import this from the app.
export const releaseGates = Object.freeze([
  {
    name: 'HOME_WELCOME_PRODUCTION',
    source: 'lib/world/traversal-config.mjs',
    owner: 'Home runtime maintainer',
    approved: '2026-12-12',
    fallback: 'Approved dock welcome without the scene/Andy sequence',
    retireWhen: 'Production welcome and retained-route coverage pass; no material welcome defect or remaining need for the dock-only alternative',
  },
  {
    name: 'WORK_ENTRANCE_PRODUCTION',
    source: 'lib/world/work-entrance.mjs',
    owner: 'Work runtime maintainer',
    approved: '2026-12-11',
    fallback: 'Instant certified divider seat',
    retireWhen: 'Production divider entrance, unsafe geometry and reduced-motion checks pass; instant-seat release alternative no longer needed',
  },
  {
    name: 'WORK_TYPOGRAPHY_PRODUCTION',
    source: 'lib/world/typography-terrain.mjs',
    owner: 'Work runtime maintainer',
    approved: '2026-12-12',
    fallback: 'Earlier divider-only or suppressed compact actor policy',
    retireWhen: 'Compact/wide responsive and contact checks pass; no material terrain defect or remaining need for the earlier compact policy',
  },
  {
    name: 'CRAFT_ENTRANCE_PRODUCTION',
    source: 'lib/world/craft-entrance.mjs',
    owner: 'Craft runtime maintainer',
    approved: '2026-12-15',
    fallback: 'Instant certified hairline seat, already sketching (the earlier approved Craft placement)',
    retireWhen: 'Production arrival, unsafe geometry, session-claim and reduced-motion checks pass; instant-seat release alternative no longer needed',
  },
  {
    name: 'EXPLORE_PRODUCTION',
    source: 'lib/explore/gate.mjs',
    owner: 'Home runtime maintainer',
    approved: '2026-12-18', // enabled for everyone on Ben's release instruction, 2026-12-18
    fallback: 'Rollback: EXPLORE_PRODUCTION=false restores the approved Home without the explore control (no Anime City code, requests or assets) and with the approved first-visit welcome; the gate also admits the shorter, interruptible welcome',
    retireWhen: 'Production Explore from every Home state, exit/return, disposal, reduced-motion and mobile checks pass; no material Home regression or remaining need for the Explore-free Home',
  },
  {
    name: 'WORLD_PLAY_PRODUCTION',
    source: 'lib/world/play-gate.mjs',
    owner: 'Home runtime maintainer',
    approved: '2026-12-20', // shipped as Home's default on Ben's release instruction
    fallback: 'Approved Home with fixed scenery: no direct drag, no "+" and the scene editor development-only',
    retireWhen: 'Desktop drag, touch long-press without scroll capture, persistence, explore hand-over with moved scenery, retention and reduced-motion checks pass in production; no material Home regression',
  },
  {
    name: 'CITY_EDGES_PRODUCTION',
    source: 'lib/anime-city/edges-gate.mjs',
    owner: 'Home runtime maintainer',
    approved: '2026-12-21', // enabled for everyone on Ben's release instruction, 2026-12-21 (after r2/r3 review)
    fallback: 'Rollback: CITY_EDGES_PRODUCTION=false restores the previous Anime City: hard invisible bounds at every edge and the home key as the only way out (instant return to Home)',
    retireWhen: 'Door and paper-edge drive, the way out from door and edges, Home hand-back without a blip (header unchanged), reduced-motion and mobile checks pass in production; no material Explore or Home regression',
  },
])
