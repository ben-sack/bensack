# Dev controls

The development `/dev` page is the animation workspace. Open it directly;
no URL flags are needed. The homepage and production build keep their existing
behavior and do not expose the panel or its review methods.

## Review a take

1. Choose a named animation from **Animation library**. There are 30 playable takes
   grouped into Welcome, Ben's movement/gestures/activities, Andy, Together and
   Traversal. Leaning is listed but disabled because there is no certified surface.
   Welcome contains the full **First-visit welcome**, **Environment reveal**,
   **Andy's arrival** and **Ben's dock entrance** (the approved dock take). The
   first three expose **Environment hold** and **Pause before Ben** (0–2.5 s) and
   never read or consume Home's session claim. See [HOME-WELCOME](HOME-WELCOME.md).
2. Choose **Direction** and **Scene**. Contact fixtures additionally expose object,
   height, mirror, contact markers and local dark artwork controls. The welcome
   can use Andy's live location or explicitly stage her for a directional take.
3. Press **Play animation**. After a successful start the button becomes **Replay
   animation**, which prepares a fresh take with the current options.
4. **Pause** freezes the actual active controller, including mid-welcome and native
   traversal. **Step one frame** advances exactly one 1/120-second simulation step
   and stays paused. **Resume** continues the held take. **Stop** cancels safely.
5. Use normal, half or quarter speed for motion review. **Inspect current take**
   provides a readable frame/position/scale/time snapshot on explicit refresh.
6. **Welcome & lifecycle** shows, on refresh, the welcome phase and phase time,
   active owner, Ben/Andy visibility and positions, Andy's destination/route
   progress, reveal completion, asset cache hits/misses and decodes, Home
   suspend/resume counts, scheduler state and the session claim. It also offers
   **Skip to autonomous** and a development-only **Reset Home welcome claim**.

The panel can be hidden with its close button or Escape; keyboard focus returns to
its launcher. It opens initially on sufficiently large screens and starts collapsed
on compact/short screens. Options scroll internally while Play, Stop, Pause and
Step stay visible in a fixed transport footer. The panel leaves the normal ground
actor band and actual navigation dock available. No second canvas or mock dock is used.

## Isolated takes and ordinary life

The plain preview starts grounded, ready for Play, with autonomous choices off so
short takes do not immediately turn into unrelated actions. Enable **Autonomous
life between takes** to return to the existing Living Engine v2. No new autonomous
policy or mandatory follow-up action was added.

For isolated gestures, native movement and activities, the actors are temporarily
staged on clear ground. Reading/sketching use a fresh approved 21px elevated
support, independently of previously selected traversal height/dark/mirror options.
They follow the normal approach, sit-down and seated readiness before opening the book. Traversal
uses the existing supported-contact fixture. Fetch uses the real handling/game/
companion execution and a temporary stick. These takes never save actor positions,
write new scenery placements, or rewrite the saved layout. The existing scene
selector still preserves the user's selected environment as usual.

Opening another take or Stop invalidates pending artwork admission and releases
owned goals. Direct ground interaction takes navigation back from an active review.
Paused takes do not accumulate hidden time. Reduced motion disables playback and
stepping while leaving animation choices and navigation available. Contact takes
need the existing minimum viewport and show a useful explanation when unavailable.

## Seeded simulation

Expand **Reproducible simulation** to restart the runtime with a chosen seed. This
happens in place without changing the URL, remounting the page, or discarding saved
scenery. It reproduces the planner's randomness; loading, weather and user input
remain external inputs. With autonomous life enabled, the existing +1/+10 minute
simulation controls remain available without a separate inspector.

Old `entrance`, `autonomy`, `supported`, `traversal`, `behaviors` and `seed` links
remain compatible; production-only legacy review links keep their existing tools.
An explicit entrance link still auto-plays the welcome. The
plain page no longer depends on those flags for review capabilities.

## Implementation boundary

- `WorldPreviewControls.tsx` and its scoped CSS supply the unified UI, readable
  statuses and responsive launcher. Old floating review panels are no longer
  rendered alongside it. The old inline pause button is suppressed in this studio.
- `preview-config.mjs` is the named recipe catalog, not a new animation renderer.
- `worldFeatures` exposes studio capabilities only on the development preview;
  Home and the new production capabilities remain gated. Ordinary preview autoplay is off until Play.
- `runtime.mjs` delegates recipes to the existing expression, relaxation,
  companion, fetch, navigation, seating, traversal and quiet-activity controllers.
  Every stage uses the existing asset cache, renderer and one scheduler.
- The scheduler's optional preview time scale changes accumulated wall time, not
  its fixed 1/120-second simulation step. Default callers remain at normal speed.
- Preview-only pause and frame-step methods preserve active owners. Existing
  production pause/interruption and reduced-motion paths retain their semantics.
- Status updates are emitted on controller/state transitions, not every animation
  frame. Precise frame values are refreshed explicitly; there is no React poller,
  extra rAF, global inspector, new sprite art or modified frozen vendor body.

## Validation

- `npm run check`: TypeScript and all 164 deterministic tests pass. New checks
  exercise scaled accumulation, unchanged fixed steps, no pause catch-up, plain
  preview capabilities and Home/production gating.
- `world-preview-controls-browser.mjs`: all 27 playable takes pass through the
  actual React controls on `/dev`, including real walk/run/jump states,
  complete fetch, seated reading/sketching and supported ascent/descent.
- Browser checks also cover welcome ownership across freeze/step/resume, playback
  rate, scene/direction selection, saved-layout preservation, in-place seed restart,
  keyboard Escape/focus return, mobile bounds, contact viewport admission and
  reduced motion. No browser errors or asset failures were recorded.
- The existing Living Engine browser regressions pass with the consolidated UI.
- Existing Home and Work production browser regressions pass, including legacy
  flagged preview routes.
- The isolated production build passes; production gating is checked separately.

Reproduce with:

```sh
npm run dev -- -p 3041
node scripts/world-preview-controls-browser.mjs http://127.0.0.1:3041
npm run check
```

Stop that development server before building in the same checkout, or use an
isolated copy. Review screenshots/traces are under
`.screenshots/world-preview/controls/`. Nothing has been deployed.

The previous `/world-preview` URL redirects to `/dev`, preserving query parameters.

The Work page has its own development-only **Work entrance** panel built from the
same styles: entrance/facing choice, replay, skip, pause/step, speed and
diagnostics. It exercises the real Work markup and runtime. See
[WORK-ENTRANCE](WORK-ENTRANCE.md).
