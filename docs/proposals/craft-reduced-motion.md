# Craft static artwork proposal — review required

Status: Phase II.5 candidate implemented, awaiting human visual approval
(2026-12-15). The original proposal below records the constraints considered.

This explicitly revises the earlier proposal's no-warmup preference: bounded,
withheld development is the review candidate authorized by Phase II.5's bounded
rendering direction. It is not an approved poster or new renderer.

The candidate develops a withheld canvas one native runner frame per shared
scheduler turn, using virtual 60 Hz timestamps, then reveals it once and retires
the job. No synchronous batch, fade, new renderer, artwork poster files or worker
is introduced. Normal-motion frames are unchanged.

| Family | Frame budget | Reason |
|---|---:|---|
| Flow field | 120 | Accumulated trails through a particle-life interval |
| Charge field | 120 | Developed field lines rather than initial particles |
| Curl flow | 180 | Longer curved trails and visible eddies |
| Strange attractor | 90 | 7.2 million native density samples |
| Reaction diffusion | 180 | Developed pattern using the native iterations/frame (not currently published in Craft) |
| Truchet | 1 | The native complete tile composition at one fixed phase (not currently published in Craft) |

At 60 Hz these budgets take about 0.02–3 seconds before presentation; actual
readiness depends on the device and combined workload. Computation remains on
the UI thread and still incurs native per-frame CPU cost. This is bounded, not
algorithmically faster. All 18 published canonical stills were captured for
review; unpublished families have budget/unit coverage, not visual approval.

Live preference reduction preserves current ink immediately. Reseeding returns
to a new seeded still, including after explicit playback. Study HUD and lab
offer intentional playback; gallery stills have no additional controls.

## Proposed behavior

When `prefers-reduced-motion: reduce` applies, show a coherent, seeded still for
each admitted card at the existing size, palette and resolution. Preserve gallery
layout, links, labels and seed selection. No animated growth, crossfade, continuous
simulation or background warmup. Keep distant cards uninitialized as today.
A seed click would replace the still once; it would not start motion.

Use a deterministic representative frame for each algorithm and canonical seed.
Flow/charge/curl fields need enough accumulated trails; reaction diffusion needs
a developed pattern; attractors need a sufficiently sampled density histogram;
Truchet needs a fixed phase. Freezing the first frame would leave several types
blank or immature and is not an acceptable fallback. Existing runners have
`frame`/`resume`/`dispose`, but no deterministic seek or completed-still contract.
Time-based runners also depend on frame timestamps, so a single generic number
of calls cannot define all six representative compositions.

Prefer reviewed, precomputed canonical posters for the gallery if responsive
quality and delivery costs are acceptable. Arbitrary reseeds would need either a
bounded deterministic still generator (worker feasibility to be measured) or a
reviewed change to seed interaction. Do not synchronously simulate seconds of
artwork on the main thread. A poster set adds assets/versioning and must not be
confused with permission to regenerate approved character sprites.

On a live preference change to reduce, stop animation immediately and preserve
existing ink until a reviewed still is available. Returning to ordinary motion
would use the existing runner clock reset, without catching up missed time.
Whether to preserve the current composed image or replace it with a canonical
still is a visual decision for review. Static and animated retention keys must
be distinct so a reduced-motion still cannot resume as an animation accidentally.

## Review and validation before implementation

Review all six families, desktop/mobile crops, cold visit, revisit, reseed and
preference changes. Agree on poster versus bounded generation, representative
compositions, and arbitrary-seed behavior before implementation. Measure poster
transfer/decoded bytes against generation CPU/worker memory and main-thread
latency. Verify zero recurring frames in reduced motion, lazy admission, coherent
nonblank cards, disposal/expiry, resize, navigation and no content/layout change.
Use production image comparisons and human visual approval. No new public control
or temporary release gate is justified until there is a concrete review candidate.
