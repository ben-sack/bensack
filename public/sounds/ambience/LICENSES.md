# Graphite environmental ambience

All three supplied source recordings are CC0 1.0 Universal (public domain dedication).
Source pages and license labels verified on 2026-12-09. License:
https://creativecommons.org/publicdomain/zero/1.0/

| Output | Source and creator | Source file supplied by the user |
| --- | --- | --- |
| coastal.mp3 | [oceanwaves-1.wav](https://freesound.org/people/Rmutt/sounds/145213/) — Rmutt | 145213__rmutt__oceanwaves-1.wav |
| alpine.mp3, primary tree layer | [Forest, close up of trees rustling in the wind.wav](https://freesound.org/people/Anya_Media/sounds/523389/) — Anya Media / Anya_Media | 523389__anya_media__forest-close-up-of-trees-rustling-in-the-wind.wav |
| alpine.mp3, quieter mountain layer | [Rocky Mountain Outdoors: wind and birds](https://freesound.org/people/petebuchwald/sounds/288899/) — Pete Buchwald / petebuchwald | 288899__petebuchwald__rocky-mountain-outdoors-wind-and-birds.wav |

No substitute recordings, synthesized sound, music, or mono conversions were used.
The coastal source was recorded at Point Reyes, California; the tree layer in
Hexham, Northumberland; the mountain layer is described by its creator as a Rocky
Mountains recording. The alpine composite is sound design, not a claim that both
layers were recorded at the same location.

## Preparation

Reproduce with `python3 scripts/prepare-world-ambience.py /path/to/source/wavs`
from the repository root. Requires an offline ffmpeg installation with libmp3lame;
this is an authoring tool, not a website dependency. Current preparation used
ffmpeg 9.0.2, preserving stereo channels throughout.

- Coastal: entire 55.369274-second source; 65 Hz high-pass and 7.5 kHz low-pass;
  ffmpeg adeclick transient interpolation; -4 dB source gain, then -2.5 dB final
  gain. A two-second equal-power tail/head overlap replaces the boundary. Output
  is 53.369274 seconds. The source is shorter than the preferred 60–120 seconds;
  it has not been stretched or repeated to fill that target.
- Alpine: tree source 20–104 seconds, 100 Hz high-pass / 6.5 kHz low-pass,
  adeclick, +31 dB gain; mountain source 4–88 seconds, 140 Hz high-pass / 5.5 kHz
  low-pass, adeclick, +28 dB gain. Summed without automatic mix normalization.
  Peak safety limiter at 0.5 amplitude with automatic makeup disabled and latency
  compensation enabled. Final -1.4 dB gain. Four-second equal-power tail/head
  overlap. Output is 80 seconds. Low original recording levels require substantial
  gain; louder bird/transient content and the noise floor still need listening review.
- Each loop starts with the body after its head overlap and ends with the tail/head
  blend, so the wrap returns to contiguous source material. No silence or fade to
  silence is inserted. No broad loudness compression or time stretching was applied.
- Both outputs: MPEG Layer III, constant 128 kbps, 44.1 kHz stereo, libmp3lame,
  Xing/LAME gapless metadata retained, source metadata removed. Runtime uses
  Howler's default Web Audio path for buffered looping.
- Internal playback gains start at 0.20 for both environments. These are provisional
  until listening approval. Existing UI effect gains are unchanged.

## Encoded-file checks and listening status

Decoded the final MP3 files, not just the intermediate WAVs. Measured approximately
-24.4 LUFS coastal / -24.3 LUFS alpine, with true peaks below -5.7 / -7.2 dBFS.
Loudness ranges remain 13.9 / 9.6 LU. Both channels have nonzero audio at the first
and last samples, and the boundary sample steps fall below the 99th percentile of
ordinary adjacent-sample steps. These are technical checks, not proof that a loop
is perceptually seamless or that its content is free of distracting sounds.

**Listening approval pending:** this execution environment does not provide the
agent with audible playback. Source audition, final encoded seam audition and
in-world mix approval by ear have not been completed. Do not treat these assets
as final sound-design approval until that listening pass is recorded. In
particular, check the transient interpolation for damage to natural rustling and
surf, and check the amplified alpine source for noise or prominent birds.

## SHA-256

```text
6d98c5993d3bb9980e6c28f8bbdb23ab22ee97d5c3ef9d05e4951429814c24e8  145213__rmutt__oceanwaves-1.wav
f772b858f7f78431b04ea0151cea1dadaab2a036cbd0da12673cc8e4d1bda01e  523389__anya_media__forest-close-up-of-trees-rustling-in-the-wind.wav
c830dbff2b72e6590a6396ea7d0b070946b22b13dafe61a3de8158d8bb2c2dcf  288899__petebuchwald__rocky-mountain-outdoors-wind-and-birds.wav
fd55a0764da245ab2497cc9697d5b594090a4758d7528e581f557ec7af5ec4d5  coastal.mp3
5f26a9de9583d1046ff94fb5c81b316f40e2ec04ce0d918a720259a52da0502b  alpine.mp3
```
