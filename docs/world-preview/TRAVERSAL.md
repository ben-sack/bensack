# Rock navigation fix and v0.25 stepping review

> Historical implementation/review record. Current release status is in
> [PROJECT_STATE](../PROJECT_STATE.md); portable commands are in
> [DEVELOPMENT](../DEVELOPMENT.md). Earlier branch/deployment claims describe their checkpoint.

Branch: `codex/rock-traversal`. No merge, push or deployment is included.

## Reproduced stall

The frozen navigator's `moveTo` picked the first matching obstacle in saved-array
order. In the default coastal scene that is the left-hand driftwood, followed by
the right-hand boulder. A right-to-left route crossing both approached the distant
log's launch point and walked into the nearer boulder's wall indefinitely (until
the 55-second route timeout). A deterministic reproduction stopped at x=777 with
`state=walk`, `action=approach log`, and an active ground destination.

`ground-navigation.mjs` selects the first encountered collider face in travel
order, without sorting/mutating saved scenery or editing the frozen vendor module.
The fix applies to ordinary Home and preview navigation, including routes used by
seating, weather shelter and existing behavior approaches. The normal low-hop
impulse and landing recovery remain in `seating.mjs`.

## Optional motion candidate

Open `/world-preview?traversal=1`. The review panel provides temporary rock/log
fixtures, 10/12px stepping or a 20px low-hop comparison, either direction, mirroring,
crossing, seating, pause/resume and restoration of saved scenery. A fixture replaces
colliding props only in the current view; it never modifies `rockScenes` or v1
saved layouts. Editing or switching scenes clears the fixture. Clearing it restores
normal autonomy; completed demos wait in place for easier review.

Normal `/` and `/world-preview` do not enable stepping or request the new atlases.
The root route ignores `?traversal=1`. This respects the package's pending motion
approval while allowing a branch-local review in the actual homepage layout.
There is no replacement artwork or change to Andy, quiet behavior tuning, story,
seated petting, navigation controls or homepage typography.

## Integration

- `traversal.mjs` ports the supplied pure v0.25 planner/sampler and foot anchors.
  Default limits remain >6 to <=12 CSS px, width >=17px at 56px actor height
  (atlas thresholds 12/24/34 at scale .5). `traversalLimits` can override them at
  construction; no wider defaults are selected here.
- `traversal-world.mjs` owns the human root only while a step is active. It runs
  through the existing seating/physics step boundary and existing fixed scheduler;
  neither a second animation loop nor a patched `world.tick` is introduced.
- Eligible navigation walks to the near edge instead of launching the old jump
  early. Clear-path checks must pass, otherwise the original low hop is used.
  Descent commits the exact ground support; a one-pixel body-radius tolerance
  permits an immediate turn at the supplied 5.5px step-down endpoint.
- Seating uses the same step-up controller, settles at the existing seat anchor,
  retains sit/dangle/stand-up, then uses the same step-down controller. Both
  explicit and autonomous seating are covered.
- Geometry changes, removal, resize, scene switching, editing, suspension, pause,
  new input, weather priority and disposal cancel ownership. A nearby valid
  support is retained, otherwise ordinary gravity resumes. Behavior ownership
  excludes concurrent human actions during steps. Andy stays on his ground plane.
- Reduced motion keeps the world static on load, cancels an active step when
  enabled, and requires an explicit review playback action to animate again.
- Supplied atlas PNGs and manifest are copied unchanged into a separate namespace;
  `TRAVERSAL-ASSETS.json` records hashes. Only the eight stepping cells are used.
  The rest of the v0.24 atlas is preserved but has no new active behavior.

## Validation

Results: 93 Node tests pass in the isolated copy. TypeScript and the production
build pass. Development and optimized Chromium acceptance runs pass with no page
errors or failed requests. Mobile checks use emulated viewports; physical-device
motion review remains outstanding.

`world-traversal.test.mjs` covers saved-order and unequal-width collider selection,
limits, registered contacts, both directions and mirrors, 10/12px rock/log crosses,
seating/stand/descent, autonomous selection, immediate turns, taller/disabled
fallback, blocked paths, cancellation, geometry edits/removal and art hashes.
Existing physics, coastal, companion, behavior, editor, transition and ambience
regressions are also run.

The local workspace contains pre-existing untracked duplicate artwork files and
concurrent Work-page edits. Validation uses an isolated copy of tracked files plus
only this branch's changes; duplicates and Work edits are not removed or committed.
This also lets the baseline's exact 70-file inventory check run meaningfully.
The inventory check excludes the new supplemental traversal namespace, just as it
already excludes the other supplemental packs.

`world-traversal-browser.mjs` checks the development homepage entrance, an actual
right-to-left return across both default props, stepping in the rendered viewport,
seating/return, mobile resize cancellation, reduced motion, persistence and lazy
assets. `world-traversal-production-browser.mjs` checks the optimized homepage,
public scene picker, live step rendering, low-hop fallback, pause, persistence and
320/390/667px layouts without a production simulation inspector.

## Remaining limits

Motion is a candidate for visual approval. The two dedicated ascent poses reuse
an existing descent transfer frame; contacts are approximate single-foot anchors,
not IK. Short interpolations can still show foot sliding. The collider is a flat
supported rectangle rather than the rock/log's exact drawn contour. Very low
nonzero obstacle walk-over is not implemented: those props keep ordinary hop
navigation. Taller objects keep the established low hops; no hand-assisted climb
or expanded stepping range is enabled.
