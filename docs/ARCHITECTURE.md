# Architecture

This is the current map. Read [PROJECT_STATE.md](PROJECT_STATE.md) for release
status and [DESIGN.md](DESIGN.md) before changing visible behavior.

## Application

Next.js Pages Router in `pages/` owns routes; `components/` owns the React shells,
navigation, portfolio UI and generative canvases. `lib/data.ts` supplies content.
Stitches defines shared tokens/styles; Framer Motion handles React entrances.
`pages/_app.tsx` renders `components/RetainedHome.tsx` for `/` and keeps it mounted
(hidden, inert, its runtime suspended) while other routes are active, with bounded
eviction; `pages/index.tsx` renders nothing. `pages/dev.tsx` mounts the same
`WorldHome` directly and is not retained.
Do not fork the world for Home and preview. `lib/useWorldAmbience.ts` connects the
existing sound preference/user gesture boundary to `lib/world/ambience.mjs`.

## Illustrated world

| Boundary | Owns | Extend here for |
|---|---|---|
| `components/WorldHome.tsx`, `RetainedHome.tsx` | DOM shell, status, scene/settings controls; active/suspended boundary | UI and mount options; no frame-by-frame React state |
| `lib/world/traversal-config.mjs` | Home defaults and preview feature/seed routing | Feature admission, preserving production/debug separation |
| `lib/world/runtime.mjs` | Assets, scene composition, input/lifecycle, update arbitration, painting | Integration and priority ordering; no competing policy loop |
| `lib/world/living-planner.mjs` | Utility intentions, motivations, bounded history/cooldowns | Ordinary autonomous decisions, persistence and contextual eligibility |
| `lib/world/ground-navigation.mjs`, `depth-route.mjs` | Destination routing and incidental ground passages | Route feasibility; driftwood stays behind the actor's paint layer |
| `lib/world/physics-adapter.mjs`, `traversal-world.mjs`, `supported-traversal.mjs` | Original physics boundary, traversal ownership and calibrated contacts | Movement/admission; never move roots in a policy or renderer |
| `lib/world/seating.mjs`, `quiet-activities.mjs`, `reading-cadence.mjs`, `sketch-cadence.mjs` | Seat lifecycle and approved quiet activities | Coherent entry/exit and variable seated reading/sketching, using the same clock |
| `lib/world/behavior-world.mjs`, `behavior/` | Exclusive action ownership, expression, handling, manipulation, fetch, dog bow policy | Short/special actions and their existing cancellation rules |
| `lib/world/scheduler.mjs`, `assets.mjs` | One scheduler boundary, per-instance resources and lazy decode | Lifecycle/performance work without extra loops or global caches |
| `scene-config.mjs`, `scene-objects.mjs`, `projection.mjs`, `coastal.mjs` | Persistent scene compatibility, presets, geometry and coastal rendering | Environment edits preserving art/contact registration |

Explicit interaction, weather/shelter, transitions, protected companion actions
and lifecycle suspension retain priority over ordinary intentions. A frame has one
human movement owner. Seating/traversal may adapt physics, but canonical colliders
are restored before other subsystems inspect them. The depth route does not write
actor positions or saved layouts. Rendering reads simulation state; it does not
advance decisions, consume cadence randomness or schedule animation.

`createQuietActivities` holds at most one seated cadence (read or sketch). It is
created when admission succeeds and is kept for an in-place change to the same study.
Put-away, cancellation or another activity discards it. Only the world step's `tick`
advances it, and only while its own activity owns playback. The quiet renderer's own
`selection` override paints its frame. `snapshot()` remains reading-only for
existing consumers. `sketchSnapshot()`/`inspect()` feed development inspection
(`inspectAutonomy().sketching`). `document-world.mjs` uses `readingRenderer` directly
and keeps its looping clips.

Ben uses persistent, irregular quiet intentions. Andy retains independent behavior;
shared pet/fetch opportunities must respect both characters' protected activity.
Scene choices/customization retain their existing storage schema and migrations.

`core.mjs` installs the smaller frozen physics/Graphite/relaxation registry;
`modules.mjs` composes Home's additional frozen modules and adapters. Frozen vendor
code is a compatibility boundary, not the place to add new policy.

## Document surfaces and validation

`components/DocumentWorld.tsx` and `lib/world/document-world.mjs` adapt the same
core to settled Work content. `work-entrance.mjs` owns the Work divider climb,
including its phases, clipped-envelope admission and production switch. It is a
transient presentation over the canonical document actor, stepped by Work's one
scheduler, and releases once to Work's own `choose()` loop rather than Home's
planner. `WorkEntranceControls` is its development-only review panel. `typography-terrain.mjs` owns
the review-gated compact Work policy: geometry-driven terrain choice (dividers vs
settled title lines), title/ink measurement, exact sprite-alpha profiles, support contact and
title-step certification. `document-world.mjs` applies it through the same runtime, entrance
controller, scheduler and Relaxation/Graphite rendering. Scale changes only while unplaced.
`document-geometry.mjs` certifies DOM surfaces and
routes; document actors must not overlap text or block interaction. Craft support
in the adapter is dormant; the shipped Craft page does not mount this actor.

`scripts/*.test.mjs` contains Node tests, including source/art integrity.
`scripts/world-browser-session.mjs` owns CDP RPC; `scripts/browser/chrome.mjs` owns
portable executable discovery, isolated profiles and process cleanup.
`scripts/browser/production.mjs` owns build/server/test orchestration. Keep focused
browser assertions in their existing subsystem scripts. None of this tooling is
imported by the shipped application.

Detailed rationale: [optimization](world-preview/OPTIMIZATION.md),
[living policy](world-preview/LIVING-ENGINE-V2.md),
[contacts](world-preview/SUPPORTED-DESCENT.md),
[document geometry](world-preview/WORK.md), and
[audio](world-ambience.md). Historical reports are not current release manifests.

`dock-entrance.mjs` owns the transient foreground presentation on Home, with the
existing session claim and safe geometry fallback. `home-welcome.mjs` (production switch `HOME_WELCOME_PRODUCTION`)
sequences the first visit around it: actual reveal completion, a hold, Andy's
native arrival from beyond the left edge, then the unchanged dock entrance via its
`canBegin` gate. It owns the session claim and releases exactly once.
`runtime.suspend()/resume()` own the retained-Home lifecycle: every listener and
observer is registered in `attachLifecycle()` and removed by `detachLifecycle()`. `WorldPreviewControls` and
`preview-config.mjs` supply development-only playback recipes at `/dev`, delegating
to the existing controllers and scheduler. They never save staged actor positions.
