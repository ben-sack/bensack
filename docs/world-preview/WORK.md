# Work document-world review

> Historical implementation/review record. Current release status is in
> [PROJECT_STATE](../PROJECT_STATE.md); portable commands are in
> [DEVELOPMENT](../DEVELOPMENT.md). Earlier branch/deployment claims describe their checkpoint.

Release scope: Work is approved for `main`. Craft remains a local prototype;
its page changes and dedicated browser harness are excluded from this push.
The quiet-variant notes below are historical prototype validation, not enabled
functionality on `main`.

This records the initial integration checkpoint. See [the optimization
audit](OPTIMIZATION.md) for subsequent staged asset loading, flicker/lifecycle
corrections and current performance measurements.

Work was implemented and validated as the first reviewable local checkpoint,
before adding the quieter Craft variant. Craft retains its masonry gallery and
generative artwork. Home, My Story, shared navigation and the existing world
runtime files are unchanged by this pass. Nothing is deployed.

The Work change removes MushWalker and LineBuddies, including their ASCII frames,
particles, dragging and mushroom-controlled choreography. Existing content,
spacing (including the project lead-in), typography, project images, breakpoints,
text scrambles and staggered Framer Motion entrances remain in place.

`components/DocumentWorld.tsx` mounts the adapter after the education section's
existing entrance completes. Divider and project-card completion callbacks mark
individual surfaces settled. The adapter also waits for fonts, decoded artwork
and a quiet DOM measurement interval, so long text scrambles finish before Ben
appears. Labels retain their existing semantic attributes but are not treated as
physical lines.

`lib/world/document-world.mjs` uses the existing World physics, Relaxation,
GraphiteRenderer, ExpressionController/Renderer, AmbientRenderer and fixed-step
scheduler. The approved Graphite, expression, ambient and existing traversal
atlases are unchanged. Reading uses the traversal pack's existing read clip;
unused candidate retrieval/entry frames are not played. No new sprite engine,
artwork, world settings, audio, persistent state or permanent controls are added.

Ben starts sitting and dangling on a clear experience divider. Long holds are
interrupted by short walks, quiet rests, reading or stretches. Certified paths
allow hanging and drops between dividers. From the final experience divider,
the center gutter can provide a clear drop to the first project border. Project
images exclude sitting/hanging there, while standing, walking and a short hop
between adjacent top borders can remain eligible. These are opportunities, not
guaranteed loops: unsafe or unavailable paths are skipped.

Geometry admission checks decoded atlas dimensions and occupied alpha bounds in
both themes. Per-action envelopes include all relevant frames, both facings,
anchor offsets and padding. DOM Range rectangles exclude text; media, form
controls and page chrome also receive clearance. Narrow lines, low headroom,
insufficient room for legs, text-crossing corridors and moving/unrevealed cards
are rejected. Every proposed drop/hop is trialled using the original physics at
1/120 second before playback. Layout changes revalidate support and any active
route; invalid paths disappear safely and wait for settled geometry.

Two small birds occasionally cross upper whitespace. They do not follow scrolling
content. Ben's clock pauses while he is offscreen or behind navigation; hidden
tabs stop the scheduler. Widths below 640px and heights below 400px suppress the
document world in production. Development review uses the responsive terrain in
[WORK-TYPOGRAPHY](WORK-TYPOGRAPHY.md): no dead zone, and title typography on compact rows. Reduced motion shows one still seated pose without birds or a
running animation loop. Resize, font loading, image loading and route disposal
are handled without mutating document flow or scrolling the page.

## Divider entrance

Since 2026-12-11 the divider pull-up replaces the instant seat in production. See
[WORK-ENTRANCE](WORK-ENTRANCE.md) for its controller, clipping, admission,
lifecycle, review panel and validation. Everything below is unchanged.

## Local review

The isolated development snapshot is at `http://127.0.0.1:3003/work`; the production
snapshot is at `http://127.0.0.1:3004/work`. They use a temporary project copy and
separate build directories so other local Next.js sessions cannot overwrite the
review output. The source changes remain in this repository. These servers are
local only. On a normal repository dev server, simply open `/work`.

Screenshots and machine-readable results are under
`.screenshots/world-preview/work/` (git-ignored). The development-only canvas
review API lets the browser harness exercise individual actions; it is absent
from production and has no visible interface.

## Validation

- `node --test scripts/work-world.test.mjs`: four geometry/physics tests cover
  width, headroom, dangling clearance, text corridor splits, trial isolation,
  blocked/missed landings and adjacent-border hops in both directions.
- `node node_modules/typescript/bin/tsc --noEmit --incremental false` and
  `git diff --check` pass.
- An isolated optimized Next.js build passes.
- `node scripts/work-world-browser.mjs http://127.0.0.1:3003`: checks over 200 motion
  samples for content obstruction; exercises reading, walking, stretching,
  hanging, drops, central-gutter descent and project-border crossing. Checks
  stable text/image geometry and scroll position, pointer access, light/dark,
  reduced motion, 2× DPR, widths 900/640/620/390/320, offscreen suspension,
  unmount cleanup and a single loop after route return. Browser/HTTP errors: zero.
- The production smoke check runs with the same script and `--production`.

The original Work rows have a minimum content width of approximately 394px on
narrow phones (390px and 320px viewports were checked). This existing overflow is
preserved; hiding the entire new character layer produces the same measurement.
Physical mobile devices, Safari/Firefox and subjective motion approval remain
outside these Chromium checks. The local Work screenshots provide the initial motion review checkpoint. Craft
uses the quiet variant described below.


## Deferred local Craft prototype

Craft adds semantic gallery attributes and a layout-neutral wrapper around its
existing Masonry component. All card markup, item ordering, hover behavior,
video handling, seeds and GenArt rendering are preserved. The shared
DocumentWorld component receives `variant="craft"`; it uses the same physics,
Graphite renderer, approved sketch clip and lifecycle as Work.

The entire card rectangle is an exclusion zone, including before a dynamic
canvas has mounted. Margin seats are derived from the actual outer gallery edges
and available viewport whitespace; they never use the narrow masonry gutters.
One Ben faces the artwork, sits quietly and occasionally sketches at 1.5 frames
per second, with 30–65 second holds. Craft has no walking, hanging, falling,
project traversal or birds. If the margin cannot contain the whole pose with
padding, the character is omitted. This includes the tested 900px view as well
as phone widths. Reduced motion leaves a still seated pose.

`node scripts/craft-world-browser.mjs http://127.0.0.1:3003` passes: the wrapper
produces the same card rectangles as the original direct masonry root; all 18
generative canvases remain mounted; sitting/sketching stay outside every card
and label; the character never traverses or spawns birds. Light/dark, 2× DPR,
widths 1024/900/620/390/320, the original 3/2/1-column breakpoints, reduced motion,
offscreen suspension and route cleanup are checked. Browser/HTTP errors: zero.
Screenshots and results are in `.screenshots/world-preview/craft/`.

Final production smoke checks pass for both pages using the browser scripts with
`http://127.0.0.1:3004 --production`. Both omit development review APIs, honor
reduced motion and mobile constraints, and report zero browser/HTTP errors. The
production Craft check also confirms all 18 generative canvases and omission of
the figure at unsafe 900px margins.
