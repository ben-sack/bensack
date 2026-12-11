# Living world homepage — formerly world preview

The development [preview control panel](CONTROLS.md) is now available directly at
`/dev`: choose, play, replay, freeze, step and inspect animations without
editing URL flags. The approved dock welcome now runs on Home; controls stay development-only.
> Historical implementation/review record. Current release status is in
> [PROJECT_STATE](../PROJECT_STATE.md); portable commands are in
> [DEVELOPMENT](../DEVELOPMENT.md). Earlier branch/deployment claims describe their checkpoint.

[Living Engine v2](LIVING-ENGINE-V2.md) is enabled on the homepage by default.
Seeded review remains available at `/dev?autonomy=1&seed=7`.

See [the optimization audit](OPTIMIZATION.md) for current asset admission, shared
runtime boundaries, measurements and regression results. The former content-page
ASCII density background is preserved at `/archive/density`; it is no longer
mounted behind active content pages.

The living world now serves `/`, with coastal as the default and no public pause
button. The original ASCII playground is preserved at `/archive/ascii`. The
preview remains available for testing, and both routes use one shared component.
See [homepage promotion and archive notes](HOMEPAGE.md). Earlier integration and
validation notes below are retained for provenance.

The [approved supported traversal](SUPPORTED-DESCENT.md) is enabled on Home with
calibrated geometry and the existing small-step and collision fallbacks. Craft
remains on hold.

Andy’s [bow/stretch/invitation pack](ANDY-BOW.md) is integrated with configurable
timings and opt-in autonomous triggers.

The [approved behavior expansion](BEHAVIORS.md) adds manual gestures, push/pull,
object handling and fetch. Optional review controls are at
`/dev?behaviors=1`; the ordinary preview stays uncluttered.

The [inline customization controls](CUSTOMIZATION.md) now sit beneath the home
copy, matching the minimal playground structure. Select art directly for the contextual scale/flip/delete controls. The primary UI
has only customize/scene/add rows; the old item settings form is gone. Andy is always present.
The scene picker offers alpine and coastal. Retired meadow selections migrate to
alpine while retaining all saved layouts in the existing v1 format.

This is the sprite feature branch, `codex/world-preview`. The optional personal
story is isolated on `codex/my-story`; its controls, controller and captions are
absent here. The shared graphite scene-transition renderer remains in the scene
picker. See [branch separation and transition notes](BRANCHES.md).

The v0.14 coastal supplement is integrated. See [COASTAL.md](COASTAL.md) for the
current environment controls, changed files, migration behavior and validation.

Open **http://127.0.0.1:3000/**. The review route remains **http://127.0.0.1:3000/world-preview**. Work is on `codex/world-preview`; local commits separate the features; nothing has been pushed, merged, or deployed. `/` now uses the approved world homepage; the ASCII version is archived.

## Run locally

Use a working Node runtime (validated with Node **22.22.2**) and the existing installed dependencies:

```sh
npm run dev -- --hostname 127.0.0.1 --port 3000
```

For the optimized preview:

```sh
npm run build
npm run start -- --hostname 127.0.0.1 --port 3000
```

Use `nvm install` and `nvm use` with the repository’s `.nvmrc`; do not depend on a personal Node executable path. Node 22 is standardized for current development, CI and Netlify.

The entrance runs once per tab session, including refreshes and route revisits. To review it again, use a fresh tab session or clear only `sack.world-preview.intro.v1` from sessionStorage and reload. Widths below 640px, heights below 520px, unsafe text perches, and reduced motion skip the entrance. Reduced motion starts a still scene. Home has no playback control; `resume world` remains available on the development preview.

## Changed files and behavior

- `components/WorldHome.tsx` (shared by Home and preview): real HTML intro and link, Los Angeles clock, editable working copy, and accessible hidden controls. Uses the existing font, theme tokens, shared Dock, and provider.
- `components/WorldPreview.module.css`: full-viewport, borderless composition; responsive copy and controls, with no body style mutation.
- `components/Dock.tsx`: shared mobile overflow fix. The horizontal scroll track reserves space for enlarged icons, labels and click bounce, stays within the screen, and keeps hovered edge icons in view. The transparent space above the visible shell does not intercept the canvas.
- `pages/_app.tsx`: two route-specific changes: remove preview padding and exclude its background ASCII density. Existing route conditions and components are preserved.
- `lib/world/runtime.mjs`: instance-owned client adapter, asynchronous asset/font readiness, normalized settings, input, weather/activity priority, viewport recomposition, theme updates, observers, and disposal.
- `lib/world/{projection,entrance,scheduler,seating,ambient-adapter,modules}.mjs`: shared coordinate mapping, DOM Range/glyph-aware perch selection, original gravity/landing, fixed-step single loop, Scene Studio rock orchestration, and viewport-aware ambient edges.
- `lib/world/composition.mjs`: keeps compact scenery and progressively adds approved trees/vegetation above 900px. Wide layouts retain the original ridge count, with at most 15% additional ridge growth and 35% tree growth instead of enlarging every layer by 65%. Meadow foothills move lower and toward the edges, and the distant range sits closer to the terrain. Actor and physical rock sizes remain fixed. Height limits preserve the copy's negative space, including short windows. Responsive props are derived from the saved source, never accumulated or saved back into it.
- `lib/world/vendor/`: ten approved v0.12 modules inside private registry factories. Only the CommonJS identifiers `module` and `require` are renamed at this boundary so Next/SWC retains ES module exports. The original source bodies can be recovered and checked against `SOURCE-INVENTORY.json`. There are no browser global runtime registries.
- `public/sprite-world/`: all 70 approved runtime files, byte-identical to the handoff inventory. The original physics manifest remains the simulation dependency; Graphite supplies the human's render identity. No labs, embedded base64, archival source illustrations, or new art are shipped.
- `scripts/world-preview.test.mjs`, `scripts/world-preview-browser.mjs`, and `scripts/world-responsive-browser.mjs`: focused Node tests and dependency-free, disposable-profile Chromium review harnesses.

The canvas and typography share a translated coordinate space: one logical unit is one CSS pixel, with a DPR cap of 2. The human remains approximately 56px tall and the Labrador retains its original relative scale. Scenery placement adapts to the screen, and visible mobile ground constrains navigation and companion motion. The ground is at 88% of viewport height. The lab's fixed bitmap scenery cache is bypassed so it cannot clip the viewport edges.

Resolution changes are observed separately from CSS layout changes, so a paused canvas also refreshes its pixel buffer when moving between display densities. A density-only change does not cancel activities, reposition actors, or recompose scenery. Font loading still recalculates an active typography perch independently.

The entrance chooses a suitable word from the actual rendered copy, rejects positions that cover preceding lines, waits 4.8 simulated seconds, converts the hip anchor to the feet anchor, and uses the original release/fall/land states. The typography is never added to navigable collision geometry. One actor continues through the full sequence, then the original activity controller takes over. World input interrupts the hold and preserves an explicit destination. Reduced-motion changes safely initialize the ground pose. Resize/font events recalculate an active perch without replaying the entrance.

The Scene Studio patch allowing relaxation on **solid, seatable** rocks is applied at the activity instance boundary; the collider stays solid. Rock seating now uses a height-specific hop, original landing recovery, and a short physical walk to the illustrated crown before sitting. For the default 24px boulder, the measured apex is about 31px above ground, down from 78px. Both approach directions settle within .8px of the crown without position snapping. The navigator's separate crossing path uses this same small hop: land on the boulder, recover, walk across, and step down, including when turning back after sitting. Ascent/descent pose selection is normalized to the smaller hop; unrelated jumps and the typography entrance retain their original physics. No new art or climb-over poses have been added. Explicit destinations and petting take precedence over weather, which takes precedence over ordinary activity selection.

Settings use the baseline validated scene v1 schema at `sack.world-preview.scene.v1`, separately from the introduction and the existing ASCII keys. Scene, weather, companion, and cloud edits save on user actions. Theme always comes from the shared provider; persisted scene theme is ignored on restore. Actor positions and active introduction poses are not saved.

## Checks performed

- Original handoff: `/Users/ben/.nvm/versions/node/v22.22.2/bin/node --test tests/*.test.js` from the handoff's `baseline/`: **73/73 passed**.
- New checks: `node --test scripts/world-preview.test.mjs`: **20/20 passed**. Covers projection/inverse mapping, responsive scenery without saved-scene mutation, restrained ridge layering and enlargement, quiet copy space, mobile Home geometry, DPR, private module instances, ambient edge bounds, perch safety, session guard, drop/landing/handoff, reduced motion, actual rock seating via physics, loop lifecycle, all 70 asset hashes, and all ten original source hashes. Rock regressions cover 18/24/55px rocks from both directions, bounded hop height, landing recovery, crown alignment, no position snaps, and unchanged unrelated jumps. Crossing tests cover three approach distances (including an immediate turnaround), reaching the destination with one small hop, walking over the top, stepping down, and the full sit/exit/turn/recross choreography. `rock-fix-motion.png` shows actual apex, landing, and seated frames; `rock-crossing-motion.png` shows the turn/hop/land/step-down sequence using approved light/dark sprites.
- TypeScript: `node node_modules/typescript/bin/tsc --noEmit --incremental false`: **passed**.
- Existing repository baseline and final `npm run build`: **passed**. The first sandboxed attempt reached compilation but could not open Next's local IPC listener; rerunning with the required local listener permission completed successfully. Existing Browserslist data emits an age notice; no dependencies were updated.
- Chromium: `node scripts/world-preview-browser.mjs` against the development server: **passed**, with **zero browser errors and zero HTTP error responses**. Checked 1440×900 light, 1280×720 dark, 390×844 light/dark, 667×400 short viewport, meadow/alpine, rain, pause/resume, cloud drag/save, Labrador wag response, settings after reload, resize while perched, pointer interruption, route return, and reduced motion. The entrance's perched → dropping → landed → autonomous phases were observed, not inferred from a static screenshot.
- Responsive review: `node scripts/world-responsive-browser.mjs` against the development server: **passed** at 1710×986, 1440×900, 900×900, 620×986, 390×844, 320×844, and 667×400. Measured actual ancestor clipping of Home/Craft/Theme enlarged icons and labels at narrow sizes, verified no page overflow, switched theme through the shared Dock, and verified pointer access to the world above the Dock. Screenshots include light/dark wide scenes and narrow hover states; `responsive-results.json` records the measurements.
- Retina review covers wide/compact views in both themes at 2×, with actual buffer dimensions of 3420×1972 and 1240×1972. DPR changes are tested while paused. Headless Chromium changes resolution matches without dispatching the native media-query change event, so this harness delivers that notification explicitly to the app's existing resolution query. Physical monitor switching remains a manual follow-up.
- Lifecycle instrumentation observed **one** world rAF while active, **zero** while paused/offscreen, and **zero world listeners/frames after unmount**. Route return reinstated one loop and the same nine listeners (including the resolution observer), with no duplicates.
- `/`, `/work`, `/play`, `/craft`, and `/craft/flow-field-i` loaded without browser errors or a preview canvas. Existing production page source files were not edited.
- The optimized production bundle was smoke-checked separately at desktop and mobile sizes for successful loading, actual entrance/landing, clickable content, pause/resume, and no horizontal overflow or browser/HTTP errors.

Browser artifacts are in `.screenshots/world-preview/`, including `browser-results.json`, desktop perch/landing, dark alpine rain, mobile meadow, mobile dark/light, short viewport, and resized perch screenshots. These are local review artifacts, not runtime assets.

Font, copy, and activity timers remain unchanged in the responsive pass, pending discussion. Existing activity choices are weighted randomly, but short fixed holds, recurring rock visits, and immediate dog following can still read as a repeated loop. A later behavior pass should consider longer varied rests, rarer rock visits, more memory of recent destinations, and independent companion resting, while preserving user/weather priority.

## Scenic resolution audit

The supplied mountain image is 342×110px and the hills image is 320×85px. The combined source sheet is 1536×1024px, rather than a larger master for each individual prop. The previous wide layout rendered the mountain 278.85 CSS px high, requiring 557.7 pixels at 2× (5.07× its native height). After the cleanup it renders at 194.35 CSS px / 388.7 Retina pixels (3.53×). The right hill is 155.25 CSS px / 310.5 Retina pixels (3.65×).

Restrained scaling reduces the quality difference between compact and wide views, but cannot create source detail. For crisp large/Retina scenery, genuinely higher-resolution source exports would help: approximately 4× the current mountain/hill dimensions and 2× the tree-frame dimensions. Simply resampling the current files produces larger files without recovering pencil detail. No artwork has been upscaled, regenerated, or overwritten in this pass; the approved hashes remain intact. `scenic-resolution.json` and `landscape-clean-*-retina-*.png` under the review screenshots record the audit and visual checks.

## Limits and next review

This is an integration preview requiring visual and motion approval. The 18px hip-to-feet conversion is calibrated to the approved atlas rather than new pose art; the release silhouette should be judged in motion. No subjective animation approval is claimed. The mobile meadow is recomposed/cropped from the existing art; alpine is denser and merits a visual review at narrow widths.

The core simulation retains its original 900-unit horizontal domain on wide screens; scenery extends beyond it. Ambient wrap and cloud dragging follow the viewport, but weather particles still retain the prototype's horizontal bounds. Consequently very distant edge clouds on wide screens can have truncated precipitation. Expanding the physics/weather domain should be an explicit later adapter pass with regression coverage.

The complete Scene Studio asset catalog, JSON import/export, advanced wind/activity UI and Work traversal remain deferred. The preview now supports direct cloud/driftwood/grass placement and removal with saved layouts; live cloud drift and actor positions are not persisted. The original editor and traversal labs remain untouched in the handoff.

Physical iPhone/Android testing, touch cancellation on hardware, Safari/Firefox, and long-duration performance/heap profiling remain outstanding. The browser suite uses Chromium with emulated dimensions, not a physical mobile device. Copy remains the supplied working placeholder. Recommended next pass: approve the composition and entrance, tune mobile density/anchor alignment if needed, then extend responsive weather bounds and editor parity before considering any homepage replacement.

## Dock welcome review

The optional development-only entrance is documented in [DOCK-WELCOME.md](DOCK-WELCOME.md), with test results, actual asset/controller paths, production contact calibration and explicit viewport fallbacks. The integrated entrance is approved for Home; development review tools remain gated.
