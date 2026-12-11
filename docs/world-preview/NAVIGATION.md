# Multiple-object rock stall

> Historical implementation/review record. Current release status is in
> [PROJECT_STATE](../PROJECT_STATE.md); portable commands are in
> [DEVELOPMENT](../DEVELOPMENT.md). Earlier branch/deployment claims describe their checkpoint.

The original navigator picked the first collider matching a route in saved drawing
order. Returning from the right of the coastal boulder toward the left of the log
could therefore approach the farther log and walk into the nearer rock until the
route timed out.

The Home adapter now chooses the nearest encountered collider face in the travel
direction. It preserves saved object order, the existing 22px approach distance,
hop input, height-limited seating/physics adapter and landing recovery. Frozen
vendor sources are unchanged. No stepping poses, traversal assets, review controls
or experimental foot-anchor tolerances are included in this fix.

`world-ground-navigation.test.mjs` reproduces the original stall and checks both
directions, reversed drawing order, unequal-width collider faces, retained low
hops and unchanged single-obstacle/no-obstacle intent. The browser check exercises
the real coastal homepage return across both props, the typography entrance,
scene selection and reduced-motion mobile layouts.

Validation: all 85 Node regression tests, TypeScript and the production build pass
in the isolated worktree. Optimized Chromium checks pass with no page errors or
failed requests.

The separate stepping candidate remains on `codex/rock-traversal` for future art
and motion work.
