# Anime City ocean

Ben approved the FFT bay for Explore. It follows the existing
`EXPLORE_PRODUCTION` build gate. Home admits the city only after a press of
Explore. This change does not turn the gate on. The standalone labs still
return 404 in production and the public Between Worlds exhibit is unchanged.

- On a local `EXPLORE_REVIEW=1` build, press **explore** on Home. Watch the
  illustrated shore give way to the bay as the camera turns and colour returns.
- In development, use `/craft/playground/coast` or
  `/craft/playground/anime-city?cam=fly&palette=teal`. The other palettes
  are `fog` and `indigo`. The NVIDIA sign is on the full city tour (`?tour`).
- Development only, `?ocean=flat` selects the original bay. `?ocean=wasm`
  bypasses the device hints. Neither overrides reduced motion or load failure.
  For a repeatable bridge view use the canvas's `__animeCity` API. Call
  `setView(.5,'fly')`, `play(false)` and `seek(.18)` together. Once uploaded,
  `inspect().ocean` includes worker compile and bake ms, bytes, triangles
  and blend amount.

## Source and licence

The working [ocean-wasm demo](https://ocean-wasm.vercel.dev/) belongs to
[Vercel Labs' zerolang examples](https://github.com/vercel-labs/zerolang/tree/f9849593f2742fbf2ec3c2bb8894403f98f9ba9a/examples/ocean-wasm).
The `.vercel.app` deployment returned 404 and `.vervel.dev` did not resolve.
There was no exact npm package. The solver lives in the zerolang repository.

- **Attribution** — Vercel Labs, zerolang contributors, ocean-wasm example.
  [Apache License 2.0](https://github.com/vercel-labs/zerolang/blob/f9849593f2742fbf2ec3c2bb8894403f98f9ba9a/LICENSE).
  The unmodified licence is [beside the binary](../../lib/anime-city/ocean/zerolang/LICENSE).
  That revision has no root or example NOTICE file.
- **Vendored file** — [ocean.wasm](https://github.com/vercel-labs/zerolang/blob/f9849593f2742fbf2ec3c2bb8894403f98f9ba9a/examples/ocean-wasm/ocean.wasm),
  unchanged, 6,347 bytes, SHA-256
  `4a5ea415b3884314c06edf0ccd9043a59827b17804b48b090a725a5d6842e7a8`.
  Its source is the upstream `ocean.hex` at that revision. The pinned hash and
  empty import table are checked by `scripts/anime-ocean.test.mjs`.
- The original uses WebGPU to raymarch the ocean. Only the SIMD FFT binary
  and licence are vendored. The worker, packing, geometry and WebGL shaders
  here are local code. No upstream shader, sky, camera or artwork is used.

## Runtime and fallback

`loadCoast` starts the worker while Home winds down, in parallel with the
artwork and the live handover. No command waits for the solver. The coast
lab starts the worker at its own Explore gesture. The standalone city lab
starts on entry. The journey's embedded view and the prototype study keep
their old water.

Reduced motion or a reported device memory of at most 2 GiB or at most
four logical cores keeps the flat water. The hints avoid competing with
the city on constrained devices. Missing hints are neutral. Failed or
blocked downloads, unsupported SIMD and worker failures leave the original
slabs visible. The fetch and bake share a 20 s timeout. Abort stops both.
A motion preference change can restore the slabs without rebuilding meshes.

The worker packs height, cross-shore slope, short-wave slope and compression
at 64 samples of the 10 s loop into a single 128 × 128 × 64 RGBA8 volume.
Its fixed 16 MiB Wasm memory goes away with the worker. The city owns one
4 MiB GPU texture and its CPU copy for context restoration. Its normal
warm draw compiles the program and allocates storage. When the result is
late the city uploads it once, then eases from the original shading and
height over 650 ms of simulation time, normally under the drawn opening.

One grid covers the bay and boardwalk and carries the existing water
surface. The coast uses 24,064 triangles, or 12,096 at a load width of
600 CSS pixels or less. The shader uses the city clock, palette weights,
mist, haze and sea tag. The fountain and illustrated foam stay intact.
The city owns pause, visibility and disposal. No additional scheduler,
audio context, retained route or dependency is involved.
