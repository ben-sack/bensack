# Graphite sound: the 993 (development only)

The car's sound for the Graphite journey (`/craft/playground/journey`) and Graphite City
(`/craft/playground/city`), both development-only routes. The public Between Worlds exhibit and the
Garage are unchanged and make no sound (adding it there is a decision for Ben). Round 1, Dec 2026.

## Approach: procedural Web Audio, no recordings

The engine, turbo, tyres and wind are synthesized from the car's state; nothing is downloaded and
there is no licence to record. Why: the sound has to follow a simulated car exactly (RPM, load, boost,
slip and seeks), and a synthesized engine moves continuously with those values, where recordings
need RPM-crossfaded loop sets (several MB, CC0 flat-six turbo loops are rare and usually not clean
enough to crossfade). It is deterministic, so the same journey gives the same audio and captures can
be rendered offline. Trade-off: a synthesized engine is less photographic than a good recording; a
hybrid (a CC0 idle/exhaust loop under the synth) stays open if Ben wants more realism.

## Pieces (`lib/graphite-sound/`)
- `model.mjs` (pure, tested): the car's audible state at a fixed 120 Hz step. None of the driving
  models has an engine speed, so it derives one: the 993 Turbo's six-speed ratios and 3.44 final drive
  turn road speed into RPM; a calm automatic schedule (up at ~2,500 rpm cruising, ~6,300 flat out,
  hysteresis and a 0.6 s hold); the clutch slips from rest and is in during a handbrake slide; a
  limiter if the box runs out. Turbo boost spools with load and RPM behind a 0.45 s lag and bleeds in
  0.12 s; a blow-off when the throttle shuts (or an upshift cuts it) with boost up. Ignition follows
  the approved departure's engine (crank 0.65 s, its compression chugs at the body shake's 6.7 Hz;
  catch with a flare; settle 0.9 s to 850 rpm idle). Tyre squeal comes from the same slide the City
  lays tyre marks for (slip angle past ~6°, handbrake, a hard launch's spin-up) so sound and marks agree.
  `mixFor` maps it all to gains, pitches and filter frequencies.
- `synth.mjs`: one Web Audio graph, built once. Engine: two oscillators on the engine cycle (rpm/120 Hz)
  with a flat-six spectrum (the firing order strongest, the uneven orders between give the burble),
  saturated harder with load and low-passed brighter with revs; exhaust burble (noise pulsed at the
  firing rate) at idle and on the overrun; induction noise; turbo whistle and whoosh. Starter whine
  pulsed by the compression strokes. Tyre roll, squeal (a narrow band plus two beating tones), brakes,
  wind. One-shots reuse fixed voices (blow-off, shift, handbrake ratchet and release, contact thump,
  the door's latch and shut): no node is created after the graph is built.
- `car-sound.mjs`: the controller. No loop of its own: the page's scheduler hands it a frame of the
  car's state after each drawn frame. Seeks reset the model to the new state under a 40 ms duck.
  `renderOffline` runs the same model and synth on an OfflineAudioContext; `encodeWav` for captures.
- `lib/useCarSound.ts`: the page hook (authorization, the site's sound toggle, visibility, dispose).
  `components/GraphiteSoundDebug.tsx`: the `?sound` overlay.

## Where the state comes from
- Journey, before the cut: the Between Worlds lab's sample (speed, acceleration, heading and course,
  slip) and its markers (door latch at `enter` − 1.85 s, shut at `close` + 0.605 s, from the v0.6
  manifest's frames, tested; ignition). The lab's models carry no driver input: the throttle follows
  the acceleration; the handbrake turn's input is the lab's own script (`BRIDGE_DEFAULTS.drift`).
- Journey after the cut and the City: `city.audioState(o)` (new, allocation-free): the vehicle state,
  the input it was driven with (autopilot or visitor), contact, the car's place and size in the frame,
  and the style blend. `city.setOnFrame(fn)` (new, off by default) feeds sound from the City's own loop
  once the wheel is offered.
- Space: pan from the car's x in the frame (±0.7), level from its size in the frame (0.45–1). No
  doppler: the chase camera moves with the car, so there is no relative speed to hear.
- Style: graphite (and the drawing before the cut) is low-passed at 3.2 kHz, opening through blueprint,
  clay and watercolour to full range in real, following the progression's blend.

## Rules kept
- Nothing plays before an intentional gesture: a click or key inside the page (`data-car-audio-interaction`)
  or the dock's sound toggle (`WORLD_AUDIO_INTENT`); the AudioContext is created inside that gesture.
  The dock's toggle shows off until then (`registerWorldAudio`, as the world ambience does).
- Silent when the site's sound is off, the page hidden, the journey paused or scrubbed, or frames stop
  (a 250 ms watchdog, e.g. the City paused). Reduced motion: calmer (×0.7, squeal and blow-offs halved),
  not silent.
- One audio graph per page; dispose stops every source, disconnects every node, closes the context
  (tested on a fake Web Audio).
- Visuals untouched: the City additions only read state; the journey's frames are unchanged.

## Checks
- `node --test scripts/graphite-sound.test.mjs`: gearing, ignition, the shift schedule flat out,
  turbo lag and blow-off, squeal and handbrake, clutch in the slide, limiter, the mix's mappings,
  determinism, the door cues against the manifest, authorization/mute/dispose, WAV encoding.
- Captures: `__journey.soundCapture(fromMs, toMs)` (development) renders offline and returns a WAV;
  the review set is in `.screenshots/graphite-sound/`.

## Open (for Ben)
- The sound itself (character, levels, how much squeal, the style muffling).
- The public Between Worlds exhibit and the Garage: no sound; adding it there needs a gate and Ben's call.
- Kerb/suspension thumps beyond contacts; a recorded idle/exhaust layer (hybrid) if the synth is too clean.
