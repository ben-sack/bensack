# Environmental ambience

`useWorldAmbience` consumes the ready/paused/scene/destination status already
owned by WorldHome. Its controller runs outside the rendering loop, owns only its
own two Howls, and never changes global Howler gain, mute, suspension or resources.
Both the homepage and world-preview use this same integration.

The shared sound preference still defaults to enabled for UI effects. On world
routes, the dock speaker starts off until this visit authorizes ambience, even
when the saved preference is enabled. Its first click authorizes playback without
accidentally muting an already-enabled preference. The speaker turns on after
world interaction or explicit dock enabling, and resets on returning to the world.
Ambience
also needs a trusted click/tap or editing key inside the canvas/customize area,
or an explicit enable from the existing dock. Navigation, scrolling, and pointer
movement cannot authorize it. This permission lasts only for the mounted world;
returning from another route or reloading needs fresh intent. Howler is loaded in
the same asynchronous chunk as use-sound; recordings load only when needed.

On browsers with the Audio Session API, `lib/audio-session.mjs` asks for
`playback` after an audio gesture while sound is enabled. This lets iPhone
visitors request audible sound with the silent switch on. The Dock, Home,
Explore, car labs and arcade share this one document setting. Playback can
interrupt other apps, so mute, page hiding and leaving the active world or
route restore `auto`. Returning to a visible page restores playback only for
an authorized visit. Unsupported browsers keep their existing audio routing.

Each scene owns one reusable looping sound. The outgoing track stays audible
until the incoming sound emits `play`, then both fade over the runtime's existing
2.2-second transition duration. Rapid reversals start from current gains. The
scene commit and unrelated editor status updates do not restart a fade. Muting or
pausing replaces either scene fade with 250 ms to silence. Hidden documents pause
immediately. Resume chooses the latest destination/scene. Unmount invalidates
callbacks, clears timers, and unloads just these sounds. Unknown scene names fade
to silence. Failed loads wait for a new intentional interaction to retry;
play errors can also retry on Howler's unlock event.

Internal gains and asset mappings live in `lib/world/ambience.mjs`. UI effects,
scene persistence, rendering, character behavior and artwork are unchanged.
See [asset provenance and preparation](../public/sounds/ambience/LICENSES.md).

## Repeatable validation

```sh
node --test scripts/audio-session.test.mjs
node --test scripts/world-ambience.test.mjs
node --test scripts/*.test.mjs
npm run build
npm run start -- --hostname 127.0.0.1 --port 3037
# In another terminal (isolated, muted headless Chrome):
node scripts/world-ambience.browser.mjs
GRAPHITE_MOBILE=1 node scripts/world-ambience.browser.mjs
```

The public scene selector starts as a small “scene” button. Clicking it reveals
alpine and beach (the existing coastal scene); clicking it again collapses them.
The row is positioned eight pixels higher than the former customize trigger. Full customization controls are rendered only by `npm run dev`;
production builds hide the customize trigger, editor controls and preview pause
button. Error messages and the dock sound control remain available in production.

The browser script uses native CDP with Node 22's WebSocket, without an extra
dependency. It defaults to the macOS Chrome application. Override
`GRAPHITE_CHROME` for the Chrome executable or `GRAPHITE_BASE_URL` for another
preview. It uses an isolated temporary profile and checks real Web Audio source
nodes/gains, trusted mouse/touch activation, both routes, mute/pause, scene
reversal, customization, navigation cleanup, reload, stored preferences, and a
404 asset/retry when run against a development server with
`GRAPHITE_DEVELOPMENT=1 GRAPHITE_BASE_URL=http://127.0.0.1:3000`. By default it
checks that production hides full customization on both world routes, the public
scene selector switches alpine/beach, and the dock can still start and mute ambience. The visibility event is simulated rather than a physical tab
switch. Desktop Chrome, touch emulation, and a separate development preview with
React Strict Mode enabled passed on 2026-12-09.

Production build and TypeScript checks pass. The full unit suite currently has
80 passes and one existing sprite inventory failure: 78 files instead of 70,
caused by eight pre-existing ` 2.webp` files under `public/sprite-world/style/`.
Their contents and the inventory test were left unchanged. A clean snapshot of
the staged files passes all 81 unit tests. The 12 new audio controller tests pass.

## Listening and device approval still required

- With iPhone silent mode on and media volume up, try the Dock enable sound,
  Home ambience, Explore engine and card chime in Safari and Chrome. Test
  mute, app switching and leaving Explore with another app's music playing.
- Audition the supplied WAVs and complete encoded MP3s. Check amplified source
  noise, birds, surf harshness, and transient interpolation artifacts.
- Listen across several wraps of each encoded loop, at normal in-world volume
  and at a raised monitoring volume. Technical boundary checks cannot establish
  that a seam is inaudible.
- Listen to coastal/alpine in both directions and rapidly reverse scenes. Check
  mute and pause partway through a fade and compare with existing dock effects.
- Check genuine tab switching, navigation/back, and lock/unlock on Safari and
  physical iOS/Android devices. Chrome touch emulation is not a device test.
  Safari WebDriver could not start here because Allow Remote Automation is off.

Listening approval is pending; the agent cannot hear playback in this execution
environment. Asset preparation and volume choices are review candidates until
that pass is complete.
