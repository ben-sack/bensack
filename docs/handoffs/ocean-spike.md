# Anime City ocean study

Development only, pending Ben's review. The two existing labs still return 404
in production. Neither Home nor the public Between Worlds exhibit opts in.

- Open `/craft/playground/coast?ocean=wasm` and press **explore**. Watch the
  drawn shore give way to the bay as the camera turns and the colour returns.
- Open `/craft/playground/anime-city?ocean=wasm&cam=fly&palette=teal` or use
  `district=waterfront` with the street camera. The other palettes are `fog`
  and `indigo`. The NVIDIA panel is on the full city tour (`&tour`).
- Remove `ocean=wasm` to compare. For a repeatable bridge view, call
  `a.setView(.5,'fly'); a.play(false); a.seek(.18)` where `a` is the canvas's
  existing `__animeCity` API. `a.inspect().ocean` reports the solver compile,
  bake and GPU warm-up times in ms, plus the texture's byte count.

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

## Integration and limits

Only the two lab pages pass the switch. The coast waits for the gesture, then
continues the illustrated idle scene while preparing the bay. The standalone
city lab has no Explore gesture and admits the experiment on explicit entry.
Reduced motion at entry, a failed fetch or an unsupported worker/SIMD path
keeps the existing flat water. A later reduced-motion change freezes the new
wave phase. The prototype compositor keeps its original three attachments.

The worker samples 64 instants from the solver's repeating ten seconds. It
packs height, cross-shore slope, short-wave slope and compression into a
128 × 128 × 64 RGBA8 volume and transfers it once. Worker termination frees
the 16 MiB Wasm memory. The 4 MiB CPU array stays available for WebGL context
restoration. One trilinearly filtered 4 MiB texture drives displacement and
cel shading on the city's clock. The fixed camera-independent grid carries
the existing water surface. The shader uses the sky weights, haze, mist and
coast sea tag. The flat bay and boardwalk box indices are removed from the
local meshes only after warm-up. The fountain and illustrated foam stay intact.

The city owns scheduling, disposal and context release. Aborting load stops
the fetch/worker and fences late installation. Mesh material disposal releases
the volume. No new route, dependency, cache or animation loop is involved.
Review the repeating pattern, crest shimmer, startup delay and phone cost
before considering use elsewhere. Keep the original water available.
