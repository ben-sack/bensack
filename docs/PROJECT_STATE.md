# Project state

Canonical release/context entry point. Base reviewed for this readiness pass:
`99c02e4` on main (Living Engine v2 homepage enablement). Agentic readiness was
subsequently approved and merged in PR #3 after macOS and Linux validation.
Further releases still require scoped human authorization.
Update this file when shipped behavior or an approved/deferred boundary changes.

| State | Functionality |
|---|---|
| Shipped | Coastal Graphite Home and shared `/dev`; coastal/alpine picker, saved scene compatibility and approved dock foreground welcome (once per session, native petting and natural Living Engine handoff) |
| Shipped | Living Engine v2 enabled on Home by default, utility intentions and quiet persistence, independent Andy, approved contextual expression/pet/fetch opportunities |
| Shipped | Ground passages in front of driftwood/behind suitable rocks; deliberate supported seat traversal; sit-before-read and put-away/stand-before-walk transitions; irregular reading cadence |
| Shipped | Work document-surface actor with geometry/lifecycle safeguards and lazy optional packs; current Craft masonry/generative gallery |
| Shipped | Lazy gesture-authorized ambience and current site-wide light presentation; responsive and reduced-motion behavior |
| Shipped | Canonical agent/context docs, Node 22/npm ci, portable managed CDP validation, full CI checks and provider-neutral OpenCode V1 commands/permissions |
| Shipped | Work divider entrance: once per Work runtime, Ben pulls up from behind the first safe Experience divider, then sits through native Relaxation. Unsafe layouts and reduced motion fall back to the instant seat. The review panel is development-only. See [WORK-ENTRANCE](world-preview/WORK-ENTRANCE.md) |
| Candidate, pending visual approval | Irregular seated sketching cadence (`sketch-cadence.mjs`) on `codex/sketch-cadence`: sustained irregular strokes, quiet pauses and rare outward looks replace the 4.7 s looping clip. Pacing is not yet approved or released. See [SKETCH-CADENCE](world-preview/SKETCH-CADENCE.md) |
| Review only | Development customization/editor and unified 27-take animation controls at `/dev`, with replay, pause/step, speed, seed and inspection; old `/world-preview` links redirect; production lacks internal review APIs |
| Deferred | Storytelling homepage on `codex/my-story`; Craft document actor on `codex/deferred-craft-document-world`; intermediate book retrieval/closing artwork, certified leaning contacts and persistent autonomous scenery manipulation |
| Active parallel work, unshipped | Old ASCII and hero prototypes retained. See the dated branch audit before cleaning any worktree. |
| Approved release | Dock welcome and development controls visually approved; user authorized main merge/push/deployment on 2026-12-11 |
| Approved release | Work divider entrance visually approved and authorized for production, main merge, push and deployment on 2026-12-11 |

The new engine is **not** preview-only. Preview flags select reproducible review
and experimental modes; they do not describe whether the Home engine is live.
`worldFeatures` and the Home route are the code authorities for this distinction.

Known limits: edited obstacle combinations can fail route admission and cool down;
reading/quiet time varies by seed, without frequency guarantees; contact clips
have narrow approved geometry bands; dormant lean/retrieval candidates are not
finished actions. Headless CPU measurements are historical environment-specific
observations, not production performance budgets. Physical-device/audio and long
background lifecycle checks remain human review work.

## Documentation authority

[ARCHITECTURE.md](ARCHITECTURE.md), [DESIGN.md](DESIGN.md), this file and
[DEVELOPMENT.md](DEVELOPMENT.md) are current entry points. Detailed inventories,
simulation JSON, branch notes and measurements under `world-preview/` remain
historical evidence. Their earlier claims such as “no deployment,” “preview-only,”
old Node versions or local ports apply to those checkpoints, not the current site.
[AGENTIC_READINESS.md](AGENTIC_READINESS.md) records the assessment/verification
for this pass rather than becoming a second release manifest.

For future handoffs, record scoped unfinished work and exact checks in the task's
handoff note. Put durable architecture/design changes in the canonical docs;
avoid a second provider-specific memory or configuration duplicating these facts.

[BRANCH_AUDIT.md](BRANCH_AUDIT.md) records the 2026-12-11 cleanup, local preservation
refs, remaining branches and protected uncommitted/active work. It is a dated
snapshot; inspect Git again before resuming or deleting anything.
