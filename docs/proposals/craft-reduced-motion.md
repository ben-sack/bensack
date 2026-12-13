# Craft static artwork proposal — review required

Status: proposal only, 2026-12-13. No approved presentation or application behavior
changes in this follow-up. Craft currently animates even under reduced motion.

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
