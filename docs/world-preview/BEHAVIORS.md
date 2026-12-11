# Approved behavioral expansion through v0.18

> Historical implementation/review record. Current release status is in
> [PROJECT_STATE](../PROJECT_STATE.md); portable commands are in
> [DEVELOPMENT](../DEVELOPMENT.md). Earlier branch/deployment claims describe their checkpoint.

Integrated on the existing sprite preview branch. Production `/`, ASCII, Work,
Craft, copy, typography and the separate story work are unchanged. Nothing is
published. Alpine/coastal remain the active scenes; meadow remains archived only
for saved-world compatibility.

## Review locally

Open `/world-preview?behaviors=1` and expand **behavior review** at the upper right.
The ordinary `/world-preview` has no additional controls. Resume the world before
requesting an action. Ben and Andy must be on eligible clear ground; actions
will decline protected poses, active seating, weather danger or blocked routes.

- Click/tap Ben for the approved turn-and-wave greeting. The review tools also
  expose wave, think, stretch and all six reusable orientation clips.
- Add a stick or pebble, pick up, then tap clear ground to carry. Place or throw
  uses the calibrated handling controller, not provisional manifest clip timing.
- Fetch coordinates pickup, anticipation, throw, chase, retrieve, raise, return,
  drop, lift and the existing pet/wag reward. It can create one stick if needed.
- For push/pull, **add tall rock**, or select an existing 48–55px boulder through
  customize world. Close customization before requesting the action. Weight is a
  transient review setting. Added rocks and deliberately moved scenery save
  normally and can be removed through the existing editor.
- Escape or **cancel action** releases ownership and drops a held prop safely.
  **clear prop** removes the temporary prop. Scene changes remove it too.

There are no automatic gestures, object movements or fetches. Existing quiet
living behavior remains authoritative. The human greeting is explicit input.
Reduced motion stays still until the existing resume control opts into motion.

## Implementation and ownership

- `lib/world/behavior/{expression,manipulation,handling,fetch}.mjs`: the four exact
  approved controller bodies, wrapped in private per-instance registries. The
  inventory reverses the wrapper and checks the original source hashes.
- `public/sprite-world/{expression,manipulation,handling,fetch}/`: distinct asset
  namespaces; all twelve approved manifest/light/dark files remain byte exact.
  No labs, base64 artwork, reference PNG duplicate or regeneration ships.
- `lib/world/behavior-world.mjs`: central admission, lazy asset loading, ownership,
  cancellation, intent restoration and adapted rendering. Fetch owns both actors
  and delegates human handling; each actor is updated once in the existing loop.
  One independent prop has ground/held/flight/dogHeld states. Normal throw retains
  220/-180/390 launch/gravity; only fetch chooses shorter clear-route throws.
- `lib/world/runtime.mjs`: hooks into the existing update/draw, input, editor,
  weather, pause, resize, visibility and disposal boundaries. Moving rocks update
  responsive source coordinates and existing geometry, saving once on release.
  Boulder silhouette contact uses one cached alpha read, never per-frame reads.
- `lib/world/seating.mjs`: exposes whether its existing seat plan owns intent.
- `pages/world-preview.tsx`, `components/WorldBehaviorReview.*`: optional review
  controls and discrete phase/status reports; no React animation frames.
- `scripts/world-behavior.test.mjs`, `world-behavior-browser.mjs`: repository
  integration coverage. `BEHAVIOR-INVENTORY.json` records exact asset/source hashes.

Eligible pending requests hold human intent during lazy decoding, so autonomy
cannot start a protected rest while artwork loads. Pending requests cannot acquire ownership after input, scene change or
teardown. Completed gestures restore valid prior navigation targets. Weather,
explicit input, editor activation, pause, resize, reduced-motion changes and
visibility suspension cancel incompatible ownership. Scene changes and teardown
clear transient props. Andy retains the original collar-free artwork, gait,
scale and grounded movement; fetch does not give him obstacle jumps.

## Validation

- 97/97 supplied reference tests pass separately from repository integration.
- 57 repository Node tests pass: original source/asset inventories, existing
  physics/scene/companion/compositor/editor tests, plus thirteen behavior tests.
  Coverage includes ten expression clips in both facings, protected-state
  admission, pending-load cancellation, weight/contact/blocked manipulation,
  pickup/carry/place/throw events, repeated fetch in both directions, default
  coastal obstacle layouts, mobile bounds, interruption and prop cleanup.
- Browser acceptance passes with no runtime errors or failed requests: lazy
  loading, actual character click/touch, both themes, mirrored silhouette contact,
  persisted rock movement, ground-tap carrying, placement/throw, fetch reward,
  dog-held cancellation, scene cleanup, short viewport and route disposal.
- Existing entrance/weather/navigation/lifecycle, direct editing/touch/persistence
  and Ben/Andy hover browser regressions pass.
- TypeScript and the optimized production build pass. Optimized public-UI
  checks also pass for greeting, fetch, dog-held cancellation, adding/pushing a
  tall rock, lazy artwork and absence of private/global inspectors. Optimized
  customization/persistence and two-scene transition/mobile checks pass too.

## Retained limits

Push/pull supports tall boulders only, with the approved approximate hand anchors
and limited gait. Fetch requires a clear outbound/return ground corridor and the
existing refined Andy gait; it declines incompatible gait modes rather than
changing the user's choice. Elevated retrieval, obstacle-crossing fetch, carrying
jumps, autonomous fetch policy, new sprites, site-content interactions and story
integration remain out of scope. Temporary props are not persisted. Physical
mobile hardware and Safari/Firefox remain follow-up platform checks.
