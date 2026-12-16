# Graphite Phase III.1–III.2

Base `8e15343`, branch `codex/graphite-phase-iii-refinement`. The user approved both exhibits’
visuals and authorized committing, merging to main and pushing. The site uses
its existing light appearance across browser color preferences.

## Traversal inventory

| Capability | Approved source and geometry | Admission, owner and exit | Regression coverage |
|---|---|---|---|
| Step up and step down | `traversal` manifest and atlases, v0.25 foot anchors. At .5 actor scale the support is more than 6 and at most 12 units high and at least 17 wide. | Ground or obstacle-top walk at the approach edge. The traversal clip owns the root until it returns to the top or ground. | `world-traversal.test.mjs`, `graphite-control.test.mjs`, Graphite browser |
| Supported ascent / hoist | `mantle-up` manifest and atlases, approved Home Alpine profile. At .5 scale, support is 21–21.5 units high and at least 30 wide. The registered foot and hand must match the alpha surface and the body corridor must be clear. | Ground at the fitted entry. Up requests ascent in Control. The traversal clip owns motion until idle on the support. | `world-supported.test.mjs`, Home traversal browser, Graphite browser |
| Supported descent | `mantle-down` manifest and atlases. Same support band and direction-specific hand/foot fit, with a clear ground exit. | On top at the fitted edge, walking toward the edge or pressing Down there. The traversal clip owns motion until idle on ground. | Same as ascent |
| Jump, grab and hang | Approved v0.12 physics and Graphite atlas. The jump reach point must cross the hairline going up, within the native grip margin. | An intentional held Jump or Up during ascent allows native grab. The native World enters hang or continues into fall. | `graphite-control.test.mjs`, Graphite browser |
| Pull-up and hand-over-hand traverse | Native Graphite climb and hang frames. The native grip margin governs horizontal movement. | Up from hang pulls up to idle on the line. Left/right while hanging stay on that line. Native World owns both paths. | `graphite-control.test.mjs`, Graphite browser |
| Climb-down, release and landing | Native Graphite climb-down, release-fall and landing frames. Climb-down requires a grippable hairline. Release uses the frame's native feet offset. | Down on the hairline transitions to hang. Down from hang releases. World owns fall until a valid surface intercepts the feet, then landing or locomotion. | `graphite-control.test.mjs`, Graphite browser |

The course uses a 10-unit step boulder at x225, the Home Alpine 24-unit boulder
at x425 (21-unit calibrated support, .87 opacity, original orientation), and
the v0.12 first hairline's y385 and 360-unit span at x505. All share the native
y490 ground and .5 actor scale. The hairline supports the existing sit, read
and sketch actions. Assets and frozen vendor code retain their approved bytes.
The old lab references and approval provenance are in
[Traversal](../world-preview/TRAVERSAL.md) and
[Supported descent](../world-preview/SUPPORTED-DESCENT.md).

## Natural environments

Full coastal and alpine exploration is deferred. Home's scenery compositor
changes occlusion based on the depth route, and the same depth route changes
which scenery is solid in physics. It is planned from an autonomous navigation
goal. Manual input reaches no equivalent goal boundary for choosing or updating
that route. Home's viewport composition also gates scene traversal and can defer
collider replacement until Ben clears a prop. A reusable scene admission seam
needs to own that geometry, depth and renderer lifecycle together before a
manual host can admit a scene safely. The isolated course reuses the calibrated
Alpine contact geometry in the existing Control stage. Andy's rest and wag
behavior stays with open ground; independent following remains deferred.
