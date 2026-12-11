# Coastal seagull motion

> Historical implementation/review record. Current release status is in
> [PROJECT_STATE](../PROJECT_STATE.md); portable commands are in
> [DEVELOPMENT](../DEVELOPMENT.md). Earlier branch/deployment claims describe their checkpoint.

Branch: `codex/coastal-bird-fix`, based on main at `33d2218`. No deployment or
replacement artwork is included.

## Cause

The four approved 396x132 gull images share a canvas size but not a body anchor.
Drawing every image at the same rectangle moved the head about 6–7 CSS pixels
when frames changed. Bounding-box centering would also move with the wings.

The runtime additionally used `ambient.time + x * .009` for wing timing. Since x
changes during flight, left/right travel produced different wing rates, and
wrapping or responsive repositioning could change the pose abruptly. Browser
measurements of the original code found roughly .80-second cycles rightward and
1.12-second cycles leftward, despite a common animation definition.

## Fix

- Register the existing frames to a measured eye landmark at draw time. Apply
  the horizontal correction in mirrored coordinates and retain the existing
  size, opacity, single-sprite rendering and original asset bytes. No blended
  double-wing poses or per-frame pixel readback are added to the app.
- Use `model.time + bird.phase` for wings, independent of moving x, speed,
  direction, wrapping and viewport width. Read the gull's .85-second period from
  the supplied manifest instead of the old hardcoded .95 seconds.
- Route coastal birds at the named scene layer. Alpine retains the original
  bird renderer, flap/glide selection, flight path and cadence. The common flight
  path, gentle vertical drift, clock, suspension and reduced-motion policy remain
  unchanged. Clouds, vegetation, waves, foam and asset loading are preserved.

## Checks

`world-coastal-birds.test.mjs` checks registered poses in both directions/themes,
single-sprite rendering, manifest timing, unchanged water blending, and phase
independence from position, speed, direction and scene selection.

`world-coastal-birds-browser.mjs` independently reads the head landmark from the
actual source pixels in the test harness, then tracks it through the real canvas
draw transforms. It checks frame-boundary discontinuities at 390, 1440 and 2560px,
both directions, scene switching, native alpine draws and reduced motion. Runtime
code uses constant registration metadata; it does not read canvas pixels.

The development run measured .849–.851-second cycles in both directions and no
frame-boundary motion exceeding the expected flight velocity plus the test's
subpixel tolerances (.35px horizontal, .2px vertical). Original measurements were
up to 6.7px horizontal and 2.4px vertical beyond that velocity allowance.

All 113 Node regression tests, TypeScript and the production build pass in the
isolated worktree. Development and optimized browser checks pass with no page
errors or failed requests. Browser checks cover emulated viewports, not physical devices. The
four-pose wing animation still has its original discrete artwork; the fix removes
the unintended body translation and direction-dependent timing.
