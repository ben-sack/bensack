# Graphite sound: the 993 (development only)

The car's sound for the Graphite journey (`/craft/playground/journey`) and Graphite City
(`/craft/playground/city`), both development-only routes. The public Between Worlds exhibit and the
Garage are unchanged and make no sound (adding it there is a decision for Ben). Round 3 awaits listening review.

## CC0 recordings with synthesis for revs and turbo

Round 1 was procedural only (Web Audio synthesis from the car's state). Ben (round 2): too clean in
places and too squeely; go hybrid with CC0 recordings. Now a 1972 911's recorded idle loop carries
idle and low revs, pitched with the engine speed (recorded at ~950 rpm, estimated from its spectrum:
peaks at 95/126.5/158.5 Hz, even orders of a 15.8 Hz crank); the synth sits under it at low revs and
carries the revs above it (the virtual gearbox) and the turbo (whistle, whoosh, blow-off). Real
recordings replace the starter, the door's latch and shut, the handbrake on and off, and the tyre
squeal (a skid loop). The synth plays alone while recordings load or if they fail.
The synth follows revs, load, boost, slip and seeks continuously. No suitable CC0 high-rev loop set
was available. Captures render offline with the same graph.

**High revs (round 3).** The two detuned voices beat against each other at a steady 6,000 rpm.
One crank now drives both exhaust banks. Six firings in two revolutions give the main note at
rpm/20 Hz. The quieter bank's level and phase bring out the alternating pulse an octave below it.
The balance is a listening choice. See [Porsche Engine Sounds](https://www.excellence-mag.com/issues/265/articles/porsche-engine-sounds)
for the firing frequency. The idle recording fades out by its 2.6× pitch ceiling (2,470 rpm)
so its strongest tone cannot hang at 329 Hz. An 8 dB cut follows the loop's pitch to soften
the repeating swell. The launch flare tapers away in first to avoid a false shift in third.

To tune the bank pulse, lower `bank` in `sixWave` for more contrast. `offset` shapes its higher
harmonics. `body` and `pipe` in `synth.mjs` set the low and upper resonances. In `mixFor`, `drive`
sets saturation, `engineCut` sets brightness, and the `pull` terms in `burble` and `intake` set
the amount of air under throttle. The tyre and turbo controls are unchanged.

**Squeal (round 2).** Only in real slides: a slip angle past ~10° (full at ~26°), the handbrake slide
above ~3 m/s, a hard launch's spin-up; ordinary cornering at the limit no longer squeals. Lower
(the handbrake slide's synth squeal ≥ 12 dB under round 1, tested; the recorded skid that takes over
from it sits at round 1's level or under), softer onset, a ~0.1 s tail, wider band, quieter tones.
Scripted journey, the squeal layer alone (offline render, 100 ms RMS windows): round 1 peak −36.4 dBFS,
0.8 s above −50 dBFS (both slides); round 2 peak −38.3 dBFS, 0.3 s above −50 dBFS, only in the two
handbrake slides (the launch chirp is gone). Round 1's squeal was already ~27 dB under the engine;
the loudest tonal high sound was the turbo whistle (peak −26.9 dBFS through the launch), which likely
read as squeal: it is 5 dB lower (peak −32.0 dBFS). One knob each: `SQUEAL`, `recSkid`, `whistle` (model.mjs).

## Pieces (`lib/graphite-sound/`)
- `model.mjs` (pure, tested): the car's audible state at a fixed 120 Hz step. None of the driving
  models has an engine speed, so it derives one: the 993 Turbo's six-speed ratios and 3.44 final drive
  turn road speed into RPM; a calm automatic schedule (up at ~2,500 rpm cruising, ~6,300 flat out,
  hysteresis and a 0.6 s hold); the clutch slips from rest and is in during a handbrake slide; a
  limiter if the box runs out. Turbo boost spools with load and RPM behind a 0.45 s lag and bleeds in
  0.12 s; a blow-off when the throttle shuts (or an upshift cuts it) with boost up. Ignition follows
  the approved departure's engine (crank 0.65 s, its compression chugs at the body shake's 6.7 Hz;
  catch with a flare; settle 0.9 s to 850 rpm idle). Tyre squeal comes from the same slide the City
  lays tyre marks for, with the stricter sound thresholds above.
  `mixFor` maps it all to gains, pitches and filter frequencies.
- `synth.mjs` builds one Web Audio graph. A periodic wave at rpm/120 Hz drives the engine and
  pulses the exhaust noise. Filtered noise varies pitch and drive together. Fixed resonances at
  175 and 640 Hz colour the harmonics as they rise through the rev range. Induction, turbo whistle
  and whoosh, starter, tyre roll, squeal, brakes and wind have separate voices. Synthesized cues
  reuse fixed voices. Recorded cues release their source and gain on end or disposal.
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

## Anime City story cards (development only)

Coast unlocks its car and card graph on a trusted Explore click. The standalone Anime City lab
uses its existing stage gesture or Dock intent. Both subscribe to `anime-city:card` on `window`
with `detail: { open, art }`. The panel owns that event and the sound tests supply it locally.
A same-turn swap plays only the new opening. Reading a billboard
freezes the engine but keeps the UI audible, as do the still stops under reduced motion.
An explicit pause, hidden page or disabled sound silences both.

Ben chose A, the chime, as the default. The labs still accept `cardSound=paper` for B and
`cardSound=off` for the original mix. Both cues join the 993's master compressor. `LEVEL` and `DUCK_DB` in
`lib/anime-city/card-sound.mjs` control the cue and the dip in the car and wind. The 335/165 ms
open and close follow the card's 64% overshoot and 28% exit tick. The 100/90 ms reduced fades
keep only the accent. Synthesis lets the paper snap follow both timings without fetching a sample.

## Provenance (recorded layers)

All sources are CC0 1.0 Universal (public domain dedication,
https://creativecommons.org/publicdomain/zero/1.0/), verified on each sound's Freesound page on
2026-12-17; no attribution is required (listed for provenance). Taken from the Freesound HQ previews
(MP3), cut, made into cyclic loops or faded one-shots, level-normalized, mono 96 kbps MP3:
`node scripts/prepare-graphite-sound.mjs <sources> <scratch>` (sources named `<id>.mp3`; ffmpeg).
Served from `public/sounds/graphite-993/` (124 KB in all), fetched only by the development pages after
audio is authorized.

| Output | Source (Freesound) | Author | Licence | Cut |
| --- | --- | --- | --- | --- |
| Anime City air (procedural) | Existing synthesized wind voice, modulated by street position in `lib/anime-city/audio.mjs` | Original synthesis | No samples | No new asset |
| Anime City cards A/B (procedural) | `lib/anime-city/card-sound.mjs` | Original synthesis | No samples | 2026-12-18, pitched chime or noise-grain paper flick, no new asset |
| idle.mp3 (loop) | [S07-11 1972 Porsche in fast; idle; stop.wav](https://freesound.org/people/craigsmith/sounds/675268/) | craigsmith | CC0 1.0 | 8.6–13.1 s, 4.0 s cycle |
| skid.mp3 (loop) | [AE0090 Volvo 740 GLE handbrake turn 01.flac](https://freesound.org/people/audible-edge/sounds/76804/) | audible-edge | CC0 1.0 | 8.15–9.35 s, 1.0 s cycle |
| crank.mp3 | [ignition turn car start.wav](https://freesound.org/people/greatsoundstube/sounds/629313/) | greatsoundstube | CC0 1.0 | 6.55–7.20 s (cranking, before it catches) |
| latch.mp3, shut.mp3 | [Classic Car Porsche 911 Car Door Open And Close.wav](https://freesound.org/people/mincedbeats/sounds/630562/) | mincedbeats | CC0 1.0 | 4.86–5.28 s (open), 6.98–7.78 s (shut) |
| brakeOn.mp3, brakeOff.mp3 | [Handbrake Engage, Disengage](https://freesound.org/people/microman502/sounds/818295/) | microman502 | CC0 1.0 | 0.86–1.41 s, 3.16–3.91 s |

Considered, not used: a Porsche 911 rumble (mharo, 55727, CC0; no steady segment), a 912 (flat-four).
No CC-BY or NC material.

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
- `node --test scripts/graphite-sound.test.mjs`: the hybrid mapping, lazy loading after authorization
  and fencing, the recorded files' size and CC0 provenance; gearing, ignition, the shift schedule flat out,
  turbo lag and blow-off, squeal and handbrake, clutch in the slide, limiter, the mix's mappings,
  determinism, the door cues against the manifest, authorization/mute/dispose, WAV encoding.
- Captures: `__journey.soundCapture(fromMs, toMs)` (development) renders offline and returns a WAV;
  the review set is in `.screenshots/graphite-sound/`.

## Open (for Ben)
- The sound itself (character, levels, how much squeal, the style muffling); the hybrid balance
  (`recIdle`, `engineWithRec` in `mixFor`).
- The public Between Worlds exhibit and the Garage: no sound; adding it there needs a gate and Ben's call.
- The idle loop is still a 4 s cycle. The filter softens the recurring swell around 315–470 Hz.
- Kerb/suspension thumps beyond contacts. A recorded drive/high-rev layer (no clean CC0 flat-six
  found, so the synth carries the revs above 2,470 rpm).
- The recordings sit in `public/`, so a production build ships the files (unlinked; only dev pages
  request them).
