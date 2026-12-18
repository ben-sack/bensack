# Project state

Canonical release/context entry point. Phase II.5 inspected/fetched actual main at
`3a5a453` (2026-12-15). The original readiness-pass base was
`99c02e4` on main (Living Engine v2 homepage enablement). Agentic readiness was
subsequently approved and merged in PR #3 after macOS and Linux validation.
Further releases still require scoped human authorization.
Update this file when shipped behavior or an approved/deferred boundary changes.

| State | Functionality |
|---|---|
| Candidate, gated off | Explore → Anime City on Home, branch `codex/home-explore`: an "explore" control beside "scene" (only visible change). Home's own runtime winds Ben down from his live state with its approved transitions (put the book away seated, stand fully, descend, walk), the coast continues from that pose with Andy, Home's saved scenery, clouds, wind and weather (fading by the pull-away), then the approved opening and the city; Home suspends at the hand-over (one loop) and resumes on the home control, Back or Esc. Reduced motion cuts to the parked city. The SACK-plate 993 packs are promoted into `public/graphite-3d` / `public/graphite-city` (bytes unchanged). `EXPLORE_PRODUCTION=false`: gate-off production Home matches main (parity check); review with a local `EXPLORE_REVIEW=1` build. Awaiting Ben's production review |
| Approved release | Graphite Phase IV experience cohesion: Craft project introduction and direct contents link, Graphite/independent Playground grouping, Garage under movement & mechanics, concise exhibit copy and explicit Motion Studio facing labels. User visually approved the candidate and authorized shipping on 2026-12-16. TypeScript, 14 focused tests and scoped Chromium presentation/interaction checks passed; runtime and approved artwork unchanged |
| Approved release | Graphite Phase III on `codex/graphite-phase-iii`, base `66e8f60`: Graphite Control (`/craft/playground/control`, manual Ben over native physics/traversal/activities, open-ground and ledges presets) and Graphite Garage (`/craft/playground/garage`, Garage v1.0 993 Turbo and Tacoma, inspect and drive), with Playground/Craft listings and static previews. User approved both exhibits, previews and the Garage v1.0 asset integration and authorized main merge, push and deployment on 2026-12-15. check (295), build and smoke passed. See [handoff](handoffs/graphite-phase-iii.md) |
| Approved release | Graphite Phase III.1–III.2 adds a certified traversal course and hardens Control and Garage input, pause and asset admission. User approved both exhibits’ visuals and authorized committing, merging to main and pushing. See [traversal inventory and scope](handoffs/graphite-phase-iii-refinement.md) |
| Candidate exhibit | Graphite — Between Worlds on `codex/between-worlds-exhibit`, base `3724851`: `/craft/playground/between-worlds` is promoted to a public Playground exhibit (Graphite group; Craft "Movement & mechanics" after Garage; isolated route like Garage), locked at the transition Ben approved on 2026-12-16 (departure v0.6 verbatim, launch, line-then-tone change from the eye-level `993-turbo-el0` render, handbrake drift into a 10° chase). Visitors get play/pause and replay; scrub, rate, beats, anchors and car comparison stay development only, as does the inspect API. Requests only served packs (the absent 5° companion is no longer asked for). Ben approved promotion, copy, preview and the exhibit; the 993 Turbo and `993-turbo-el0` pack manifests record his approval for this public exhibit. Not merged yet. City and the 3D lab stay development only. See [handoff](handoffs/graphite-between-worlds.md) |
| Development only | Graphite 3D lab, on `main`: `/dev/graphite-3d` (production 404, unlinked, not promoted) reviews Blender-rendered vehicle packs, selectable between `993-turbo`, `993-turbo-el0` (the same car at 0° camera elevation, for the Between Worlds transition) and `993-turbo-el5` (5°, on this branch only, for the Graphite City 993 work; Between Worlds does not request it). The 930 Turbo and 993 Carrera S stand-ins are retired and no longer in the repo. Each pack 0.3.0: 36 headings, wheels that roll and steer at every heading, lamp patches, a Blender body map for per-pixel suspension, approved-993 overlay, drive mode on the 993 dynamics. Look-dev treatment and the 0° renders visually approved 2026-12-16; the lab and any Garage promotion are not approved. No shipped route, Garage asset or approved artwork changed |
| Development only | Graphite City, on `main`: `/craft/playground/city` (production 404, unlinked, not promoted) is a calm free-roam drive in real-time three.js (lazy chunk, this page only) with the 993 Turbo (Ben's own build) exported to GLB (`public/graphite-city/993-turbo/`, the City's only car; the 930 stand-in was removed by decision), the approved v13 Graphite tone treatment as a shader plus a normal/depth line pass, a seeded district of generated architecture and street level, ambient occlusion, view-following sun shadows, time of day and seven named places, every surface carrying its real colour for a later graphite→colour reveal (dev preview only, design open), and its own 120 Hz bicycle-model handling. Keys act on the focused canvas only. Dev-only look explorations (paints, render styles incl. watercolour v2 and a lazy-loaded physically based 'real' style with CC0 Poly Haven skies, style blending and a blueprint → clay → watercolour → real progression demo) continue; the default is the approved graphite drawing with Arctic Silver paint (Ben, 2026-12-17), the first watercolour is kept over v2 (both selectable), and the progression is approved as is. Awaiting look/feel review of the 993 in the City; the 2D→3D hand-over resumes after. See [handoff](handoffs/graphite-city.md) |
| Development only | Graphite journey on `codex/graphite-journey`: `/craft/playground/journey` (production 404, `noindex`, unlinked) plays the approved Between Worlds unchanged into its rear chase, hands over to the live Graphite City (exact car state and camera pose; drawn reveal, dissolve or cut), runs the style progression and offers the wheel. One scheduler; the lab is released at the hand-over. Round 1 direction approved (reveal default); round 2 (car tone ease, FXAA, calm start, sign lettering fix, seek framing) reviewed live; round 3 (no stalls at style changes, pace control, 3× default) reviewed live; round 4 (car locked through the 2D→3D switch) liked; round 5's cascade kept as a dev option; the 'chain' at 2.5× is the default (liked); round 8 added the launch (to 169 km/h), drama and a 90° handbrake slide to a stop; round 9 redesigns the speed effect as depth-based camera motion blur with edge-only accents and a capped pull-back, awaiting review. See [graphite-journey](handoffs/graphite-journey.md) |
| Candidate, unshipped | Phase II.5 on `codex/creative-experience-refinement`, base `3a5a453`: four-family Craft selection, complete `/craft/studies` collection, grouped motion sketchbook with native contextual takes, sandbox interaction refinements, Buddy Run pause fixes and bounded seeded reduced-motion stills. Human creative review and release authorization remain outstanding. See [handoff](handoffs/creative-experience-refinement.md) |
| On main; public routes observed | Creative studio & public playground merged in `3a5a453`. Production `/craft`, directory, world and motion routes returned HTTP 200 and Craft contained the playground links on 2026-12-15; `/craft/studies` was 404. Exact deployed commit was not independently identified. The earlier [handoff](handoffs/creative-studio-playground.md) describes its pre-release checkpoint, not current branch state |
| On main, enabled | Approved Craft arrival (Candidate A, *arriving at the studio*): once per tab session Ben climbs onto the hairline's far end, walks to his place, sits and sketches. `CRAFT_ENTRANCE_PRODUCTION=true` in `3a5a453`. Candidate B (*drawn into existence*) was not chosen; development review only. Phase II.5 preserves the original support and choreography |
| Approved release | Home startup: stable server-rendered scene control, hydration-safe clock fallback, earlier runtime discovery, concurrent welcome/movement loading, and scenery readiness before actor readiness in the same runtime/scheduler. Initial reveal is 0.5 s; deliberate scene changes remain 2.2 s. User approved the presentation and authorized latest-main integration, validation, commit, merge, push and deployment on 2026-12-15. Combined-tree build, 258 tests, smoke and production coverage passed. See [handoff](handoffs/home-startup.md) |
| Shipped | Coastal Graphite Home and shared `/dev`; coastal/alpine picker, saved scene compatibility and approved dock foreground welcome (once per session, native petting and natural Living Engine handoff) |
| Shipped | Living Engine v2 enabled on Home by default, utility intentions and quiet persistence, independent Andy, approved contextual expression/pet/fetch opportunities |
| Shipped | Ground passages in front of driftwood/behind suitable rocks; deliberate supported seat traversal; sit-before-read and put-away/stand-before-walk transitions; irregular reading and sketching cadences ([sketching](world-preview/SKETCH-CADENCE.md)) |
| Shipped | Work document-surface actor with geometry/lifecycle safeguards and lazy optional packs |
| Shipped | Lazy gesture-authorized ambience and current site-wide light presentation; responsive and reduced-motion behavior |
| Shipped | Canonical agent/context docs, Node 22/npm ci, portable managed CDP validation, full CI checks and provider-neutral agent commands (`/verify`, `/review`, `/handoff`) |
| Shipped | Work divider entrance: once per Work runtime, Ben pulls up from behind the first safe Experience divider, then sits through native Relaxation. Unsafe layouts and reduced motion fall back to the instant seat. The review panel is development-only. See [WORK-ENTRANCE](world-preview/WORK-ENTRANCE.md) |
| Shipped | Compact Work typography terrain: where Experience dividers are too short (below ~552 px), Ben climbs onto the end of "Architect", sits, rests, reads, sketches, stretches and walks along that title at 0.375 scale. Wider layouts, including 552–639 px, keep the divider world. No vertical title traversal on compact layouts; the relaxed step-off stays a dev-only candidate. Rollback: `WORK_TYPOGRAPHY_PRODUCTION=false`. See [WORK-TYPOGRAPHY](world-preview/WORK-TYPOGRAPHY.md) |
| Follow-up | Mobile Work traversal between titles: the interaction is to be designed with the user before implementation (approved frames cannot climb the 43 px row pitch; the step-off overlaps the last glyph) |
| Shipped | Retained Home: one runtime kept across client-side routes, suspended while away (no scheduler, listeners, observers or backing store; hidden and inert), resumed with a synchronous coherent frame, evicted after 10 inactive minutes. No reveal/welcome replay on return. See [HOME-WELCOME](world-preview/HOME-WELCOME.md) |
| Shipped | First-visit Home welcome: reveal → hold → Andy runs in from the left and settles → approved dock welcome → pet → one handoff, once per tab session. `HOME_WELCOME_PRODUCTION=true` is the one-flag rollback |
| Approved release | First-visit welcome and retained Home approved by the user and authorized for main merge, push and deployment on 2026-12-12 |
| Shipped | Performance & lifecycle integration (base `aec280b`): hardened retained Home; bounded retained Work (2 min; established document, no reveal/climb replay on return, certified re-seat); Craft shared scheduler, lazy tiers and bounded artwork pool (2 min; revisits continue artwork); one cross-route budget; tiered regression runner. See [handoff](handoffs/performance-lifecycle-release.md) |
| Approved release | Performance & lifecycle integration, including the Work return and Craft revisit-continuation presentation, approved by the user and authorized for main merge, push and deployment on 2026-12-12 |
| Approved release | Post-release Craft wall-clock expiry/controller guards, final-frame scheduler cleanup and browser stderr ownership fix. User reviewed the correct checkout and authorized commit, main merge, push and deployment on 2026-12-13. Retention policy, artwork and release gates unchanged. See [hardening handoff](handoffs/post-release-lifecycle-hardening.md) |
| Shipped | Scroll synchronization & viewport policy: Work actor on a bounded document-anchored layer (no compositor-scroll separation; 88–93% smaller actor backing store); Home root contained by an active-route scroll policy with a short-viewport fallback; touch scroll attempts no longer interrupt the welcome. See [handoff](handoffs/scroll-viewport-policy.md) |
| Approved release | Scroll synchronization & viewport policy reviewed by the user and authorized for main merge, push and deployment on 2026-12-14. Chromium-validated; no WebKit/physical iPhone measurement recorded |
| Approved release | Craft attractor rendering optimization reviewed locally and authorized for main merge, push and deployment on 2026-12-14. About 21% less computation in the isolated benchmark; 54 desktop artwork hashes unchanged. The gallery remains CPU-bound; off-thread computation is follow-up work. See [investigation](handoffs/craft-navigation-investigation.md) |
| Shipped | Craft "living sketchbook": editorial gallery (featured study, curated pairs/asymmetric rows, a sheet of smaller studies, persistent captions with study links), typed collections, study view seed/HUD fixes, and Ben quietly sketching on the collection hairline (shared frame loop, desktop only). No release gate (it replaced the masonry outright; rollback is a revert). See [handoff](handoffs/craft-living-sketchbook.md) |
| Approved release | Craft living sketchbook reviewed by the user and authorized for main merge, push and deployment on 2026-12-15 |
| Shipped | Dock hover continuity: desktop dock magnification no longer ends the Home dock welcome mid-climb; a moved/hidden dock or any layout change still releases it. Climb animation smoothing was explored (head rise from behind the edge, `squat1` in-between, crossfade) and deliberately not shipped. See [DOCK-WELCOME](world-preview/DOCK-WELCOME.md#geometry-and-tuning) |
| Approved release | Dock hover continuity authorized by the user for main merge, push and deployment on 2026-12-14 |
| Review only | Development customization/editor and unified animation controls at `/dev` (30 playable takes plus the explicitly unavailable leaning take), with replay, pause/step, speed, seed and inspection; old `/world-preview` links redirect; production lacks internal review APIs |
| Deferred | Storytelling homepage on `codex/my-story`; Craft document actor on `codex/deferred-craft-document-world` (margin-seat prototype, superseded by the sketchbook candidate's hairline terrain); Andy on Craft (no document-runtime dog support); seeded/static Craft studies in world-building or motion (the candidate presents those mediums as interactive exhibits instead); `/craft/graphite` project study (Phase III); intermediate book retrieval/closing artwork, certified leaning contacts and persistent autonomous scenery manipulation |
| Active parallel work, unshipped | Old ASCII and hero prototypes retained. See the dated branch audit before cleaning any worktree. |
| Approved release | Dock welcome and development controls visually approved; user authorized main merge/push/deployment on 2026-12-11 |
| Approved release | Work divider entrance visually approved and authorized for production, main merge, push and deployment on 2026-12-11 |
| Approved release | Compact Work typography terrain approved as is (no mobile traversal) and authorized for production, main merge, push and deployment on 2026-12-12 |
| Approved release | Irregular seated sketching cadence visually approved and authorized for main merge, push and deployment on 2026-12-11 |
| Approved release | Graphite seated clean silhouette v2.0.6 (light): alpha-only removal of the dark wedge under the seated thigh/behind dangling legs and stray contour pixels in `ledgePose`, `dangle0–7`, `seat0`, `read1–5`, `sketch1–5`, approved through the standalone continuity lab and integrated by the guarded patcher. RGB, geometry, manifests, cadence and the legacy Relaxation atlas unchanged. Dark equivalents not adopted. User authorized main merge, push and deployment on 2026-12-15. See [handoff](handoffs/graphite-seated-v2.0.6.md) |

The new engine is **not** preview-only. Preview flags select reproducible review
and experimental modes; they do not describe whether the Home engine is live.
`worldFeatures` and the Home route are the code authorities for this distinction.

Known limits: edited obstacle combinations can fail route admission and cool down;
reading/quiet time varies by seed, without frequency guarantees; contact clips
have narrow approved geometry bands; dormant lean/retrieval candidates are not
finished actions. Headless CPU measurements are historical environment-specific
observations, not production performance budgets. Physical-device/audio and long
background lifecycle checks remain human review work. Lifecycle/memory evidence is
Chromium (headless, GPU disabled, emulated mobile): RSS is process-level and not
attributable, RGBA/backing bytes are dimension estimates, and no WebKit/Safari or
physical iOS measurement exists. Phase II.5's reduced-motion artwork stills are
implemented locally but await visual approval; production was previously animated.
Blink's
`JSEventListeners` growth in historical synthetic-click soaks was traced to Howler
audio-unlock `AudioBufferSourceNode.ended` handlers: DOM clicks do not grant
browser audio activation. A trusted-input 30-cycle mobile control keeps the full
native listener inventory constant (347); no Framer Motion attribution is supported.
The combined soak now defaults to trusted pointer input, retaining an explicit
synthetic-input comparison. See the [hardening investigation](handoffs/post-release-lifecycle-hardening.md).

## Feature configuration

Four categories; keep them separate and do not centralize them into one config:

| Category | Current members | Owner / rule |
|---|---|---|
| Temporary release gates (build-time rollback, **not** remote kill switches; require rebuild + deploy) | `HOME_WELCOME_PRODUCTION` (`traversal-config.mjs`, enabled 2026-12-12), `WORK_ENTRANCE_PRODUCTION` (`work-entrance.mjs`, 2026-12-11), `WORK_TYPOGRAPHY_PRODUCTION` (`typography-terrain.mjs`, 2026-12-12), `CRAFT_ENTRANCE_PRODUCTION` (`craft-entrance.mjs`, approved 2026-12-15, enabled on main); all `true`; `EXPLORE_PRODUCTION` (`lib/explore/gate.mjs`, Explore → Anime City on Home, added 2026-12-18) is `false` until Ben approves the production build; local `EXPLORE_REVIEW=1` builds (never Netlify) preview it | Inventoried by `scripts/feature-governance.mjs` (tests only, never imported by the app). All are still stabilizing and are retained |
| Development review capabilities | `/dev` studio, `canvas.__worldPreview`, `__documentWorld`, Work entrance panel, replay/inspect/advance APIs, `seed`, `entrance=1`, `autonomy=1` | Permanent; compile-time `NODE_ENV` guarded; preserved after any gate graduates |
| Runtime admission policies | `worldFeatures`, geometry/terrain selection, reduced motion, visibility, route activity, retention budgets, lazy asset admission | Stay with their capability owners; not flags |
| User preferences | Scene/layout storage and migrations, sound, colour wash, theme (currently forced light), welcome session claim | Preserve schema/compatibility; never "cleaned up" as flags |

Gate lifecycle and retirement criteria live in
[DEVELOPMENT.md](DEVELOPMENT.md#release-gates). No current gate meets them yet.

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
