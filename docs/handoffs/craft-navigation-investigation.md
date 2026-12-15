# Craft navigation lag investigation

Investigation on 2026-12-14. Base `808b740`; branch
`codex/craft-navigation-performance`. The user reviewed the local improvement
and authorized main merge, push and deployment on 2026-12-14. The remaining
main-thread bottleneck is accepted as follow-up work for this release.

## Finding and scope

The local production build reproduces severe main-thread saturation on `/craft`.
A Home → Craft CPU profile observed canvas arrival approximately 107 ms after a
Dock click, followed by effectively continuous computation. The largest sampled
functions were strange-attractor `render` (1,850 samples), `iterate` (1,352) and
`frame` (559); idle accounted for two samples. Six attractor cards intersected the
1440×900 viewport, with additional cards admitted by the existing 80 px margin.
Each attractor performs 80,000 iterations and shades a fixed 700×700 histogram
per frame even though its displayed thumbnail is much smaller. This is sufficient
to explain persistent sluggishness without a laptop memory problem; it does not
rule out additional GPU/browser-specific costs on the user's laptop.

The shared scheduler correctly stops callbacks when hidden. Existing lifecycle
bounds do not bound the combined computational cost of visible artworks.

## Local optimization

`components/GenArt.tsx` memoizes exact per-count shades within each frame in a
bounded 256 KiB table, writes packed RGBA pixels in native byte order, and uses
scalar iteration functions selected once per runner. The table is counted in the
runner's retention byte estimate. Formulas, simulation dimensions, iteration
counts, seeds, scheduler, viewport admission and output version remain unchanged.

An isolated Chromium benchmark alternated baseline/candidate/candidate/baseline
using all nine gallery attractor seeds, each advanced by 90 frames at 144×144 output:
6,666 / 5,315 / 5,255 / 6,751 ms total. This is approximately 21% less computation;
all nine final pixel hashes matched in every run. It is a kernel benchmark, not
route latency or a physical-device measurement.

Full-page quick probes observed roughly 12 fps before and 18 fps after, both at
100% main-thread task utilization. The initial baseline probe overlapped the
manual-clock equivalence run, so those frame rates are diagnostic observations,
not a controlled performance delta. The isolated alternating benchmark above is
the controlled comparison. The optimization is useful but **does not fix the
remaining lag**. Moving computation off the UI thread is the next implementation
candidate; resolution/iteration/cadence changes would require visual review.

## Validation

- `npm ci`: passed, Node 22.22.2.
- `npm run check`: 250/250 passed after allowing local sockets. The first sandboxed
  run passed 249/250; only the Chrome launcher test failed on socket permissions.
- `npm run build`: passed after allowing local sockets. The initial sandboxed build
  compiled but failed during page-data collection because Next's IPC server could
  not bind a socket.
- `node scripts/craft-equivalence-browser.mjs <local-production-url> baseline` and
  `optimized`, followed by `--compare`: 54 matching desktop artwork hashes, zero
  differences across gallery, scroll/resume and selected detail pages. The top
  capture was visually inspected.
- `npm run test:browser -- --skip-build`: all six production smoke checks passed,
  including the desktop Craft lifecycle. Report:
  `.screenshots/world-preview/runs/2026-12-15T02-14-06-229Z/report.json`.
- `npm run test:browser -- --skip-build --suite=production --only=craft-lifecycle-browser`:
  mobile Craft lifecycle passed. Report:
  `.screenshots/world-preview/runs/2026-12-15T02-18-06-467Z/report.json`.
- Desktop lifecycle recorded zero artwork frames while hidden/away, zero detached
  cards, steady canvas/backing resources across revisits, and 16.7 fps at 100%
  main-thread utilization. This independently confirms remaining saturation.
- `git diff --check`: passed. No new tracked generated files.

The remaining production/development/extended suites were not run for this
renderer-only investigation. The development server was restarted after production
validation on port 3017; review `/craft` and Home → Craft → Work → Craft. Development
server timing is not a substitute for the production measurements above.

Artifacts are ignored under `.screenshots/world-preview/`; CPU profile and the
isolated benchmark were temporary diagnostics. No artwork or vendor files changed.
Physical-device/Safari validation and an off-thread implementation remain open.
