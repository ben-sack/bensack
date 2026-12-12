# Engineering reliability — Workstream C

## Baseline and ownership

- Common baseline: `aec280beea411dce228105074c92b742c8eaf9f6`.
  `git fetch origin main` confirmed that exact latest main; no commits since the
  previous audit. All three named initiative worktrees started there.
- Branch: `codex/engineering-reliability`; worktree: `bensack-worktrees/engineering-reliability`.
  Initially clean. No other worktree was changed.
- Scope: existing tests, portable harness, inventory and **proposed** governance.
  No production runtime, artwork, dependencies, release defaults or canonical
  architecture/release docs changed. No merge, push or deployment authorized here.
- Late status inspection found untracked `scripts/world-preview-production-browser 2.mjs`.
  It is byte-identical to the baseline original (SHA-256
  `300e8b507d2af890a2e14aa16e72a0fd579e35fbe0adf8158bbf37dbeebdbb00`).
  Its origin is unknown; preserved untouched and excluded from this commit.
- Evidence root (ignored): `.screenshots/world-preview/reliability/`.
  Initial development used the public Next custom-server API with a supplied
  `distDir`, but Next's dev watcher still wrote to `.next`. The overlapping
  production results were invalidated, both servers stopped and production
  rebuilt/retested serially. Do not use that technique for isolation.
  Ports 3193/3194 were local run ports, not committed configuration.
  Browser profiles and debugging ports remain individually allocated.

## Inventory conventions

This is a baseline inventory and integration proposal, **not another release
manifest**. Current canonical docs retain authority. “Unknown” means no release
date was found, not that approval is absent. Grouped rows enumerate related
settings, not a recommendation to turn every conditional into a flag.
No remote operational flag service exists. All three `*_PRODUCTION` constants
require rebuild/deploy; they are release rollback gates, **not remote kill switches**.

### Temporary release gates (all retained)

| Name / declaration; callers | Purpose and current default | Production / development; dependency | Alternative | Coverage | Documented approval | Necessity / retirement |
|---|---|---|---|---|---|---|
| `HOME_WELCOME_PRODUCTION`, `homeWelcomeEnabled` — `lib/world/traversal-config.mjs`; `worldFeatures` → `WorldHome` → runtime | First-visit reveal/Andy/dock sequence; `true` | Home enabled; development enabled even if rollback false. Requires existing reveal, dock admission, session claim, motion/lifecycle eligibility; never plain-preview autoplay | Approved dock welcome alone; retention is independent | `world-home-welcome.test.mjs`, welcome/retention browser, Home smoke; governance matrix | 2026-12-12, `HOME-WELCOME.md`, canonical state/design | Recent stabilization; retain. Graduate only after production sequence + route/reduced-motion evidence, relevant checks green, no material defect or continuing dock-only requirement |
| `WORK_ENTRANCE_PRODUCTION`, `workEntranceEnabled` — `lib/world/work-entrance.mjs`; `document-world.mjs` | Divider climb; `true` | Enabled in both; development still enabled on rollback. Requires certified settled geometry, loaded poses, sufficient viewport and non-reduced motion | Instant safe seat (also a permanent capability fallback) | `work-entrance.test.mjs`, entrance browser, Work production smoke; governance matrix | 2026-12-11, `WORK-ENTRANCE.md`, canonical state/design | Recent stabilization; retain. Remove release branch only after production climb/safety checks and no need for release alternative; retain unsafe-geometry instant seat |
| `WORK_TYPOGRAPHY_PRODUCTION`, `workTypographyEnabled` — `lib/world/typography-terrain.mjs`; `document-world.mjs` | Compact title terrain; `true` | Enabled in both; development still enabled on rollback. Depends on actual divider/title geometry, assets and entrance certification, not a new flag dependency | Earlier divider-only/suppression compact policy | `work-typography.test.mjs`, typography browser, Work smoke; governance matrix | 2026-12-12, `WORK-TYPOGRAPHY.md`, canonical state/design | Recent stabilization; retain. Graduate after mobile/wide contact, resize and reduced-motion evidence; retain geometry selection, not obsolete release alternative |

`scripts/feature-governance.mjs` inventories these gates for engineering tests;
it is deliberately **not imported by production**. Exported `*_PRODUCTION`
declarations under application source are checked against it. This is a naming
convention guard, not a claim to detect arbitrary future boolean gates.

### Preview routing and permanent review capabilities

| Name / location | Category, default and actual production / development behavior | Dependencies / alternative | Coverage; date; recommendation |
|---|---|---|---|
| `preview` prop, `previewStudio`, local `studio` — `WorldHome`, traversal-config, runtime | Permanent development admission; false on Home, true on development `/dev`, false on production `/dev` | `NODE_ENV`, route prop; production legacy preview remains | preview-controls unit/browser, governance + isolation; date unknown; keep |
| `homeTraversal` — traversal-config | Runtime Home policy, `!preview`; true on Home in both modes | Home enables living/traversal without query flags | traversal + Home smoke; unknown; keep, not a temporary rollout |
| `livingV2` — traversal-config | Runtime policy; true on Home and dev studio; production preview requires `autonomy=1` | Chooses `LivingPlanner` vs frozen legacy `LivingController` in runtime | living unit/browser, preview-controls; shipped per state, exact date not inferred; evaluate legacy production-preview compatibility before removal |
| `dockWelcome` — traversal-config | Runtime presentation admission; Home/dev studio true, production preview false | `preview`, environment; old preview entrance remains fallback | dock tests/browser; unknown; keep Home policy |
| `homeWelcome` — traversal-config | Derived release admission, Home only | `homeWelcomeEnabled`; preview replay separate | welcome + governance; 2026-12-12; retire only with parent gate |
| `welcomeAutoplay` — traversal-config | Runtime/review admission; Home true, dev studio only explicit `entrance=1`, production preview false | Route/environment/query; manual Play remains | preview-controls + governance; unknown; keep explicit review semantics |
| `previewAutonomy` — traversal-config/runtime | Review recipe; false by default, `autonomy=1` or `entrance=1` true; only studio consumes it | Does not enable studio on production or Home; ordinary Home already lives | governance + preview-controls; unknown; keep |
| `livingSeed`, `seed` — traversal-config, WorldPreviewControls | Permanent reproducibility; undefined on Home; preview living defaults 1; explicit numeric query/restart | Planner randomness only, not deterministic network/weather/input | living/preview-controls; unknown; keep bounded UI seed |
| Craft `?seed=<hex>` — pages/craft/index.tsx, pages/craft/[slug].tsx | Supported artwork/share-link input, **not the Home numeric review seed**; defaults to authored canonical seed, parsed base 16/nonnegative uint32; shallow URL synchronization in both builds | Existing artwork algorithms and click/Space reseed; gallery links include authored hex seed | Home/Craft route smoke only here; no dedicated seed-link regression in baseline; date unknown; preserve URL compatibility, Agent Two owns new lifecycle/seed coverage |
| `entrance=1` — traversal-config | Legacy review URL; does not change Home defaults, dev studio autoplay; production preview does not gain dock/replay APIs | Session claim remains independent | dock/controls/isolation; unknown; keep compatibility pending explicit retirement |
| `autonomy=1` — traversal-config | Legacy review URL; production preview selects living engine; dev studio ordinary-life opt-in | `livingV2`, `previewAutonomy` | living/controls/isolation; unknown; keep compatibility |
| `traversal=1`, `supported=1` — traversal-config, WorldHome | Legacy preview admission/UI; production preview can render traversal panels; dev uses studio | `supported` also implies traversal; Home already enabled | traversal/supported unit + browser; unknown; do not silently remove production legacy UI |
| `behaviors=1` — WorldHome | Legacy UI; production preview renders behavior review; Home ignores; development unified panel replaces it | Optional traversal panel embedding | behavior production/browser, Home smoke; unknown; keep until compatibility explicitly retired |
| `diagnostics=1` — WorldEntranceReview | Legacy diagnostic presentation, false by default | Component is no longer mounted by WorldHome; unified controls supersede it | Historical dock suites; unknown; dormant component eligible for later call-site-confirmed deletion, not production flag removal |
| `canvas.__worldPreview` — runtime | Development-only inspection/mutation API; absent in production, including legacy URLs | Compile-time environment guard | isolation browser + controls/welcome tests; unknown; keep dev-only |
| Internal `api.requestAction`, `spawnProp`, `cancelAction`, `reviewTraversal`, `clearTraversalReview`, editor/scene setters — runtime/WorldHome | Component-owned controller API, **not wholly compiled out** in production; legacy production preview panels use supported operations via React refs while `canvas.__worldPreview` remains absent | Traversal methods require `options.traversal`; behavior/art/geometry admission still enforced. Unified studio/replay/inspect additions are dev-only | behavior/traversal production suites and Home smoke; documented compatibility, date unknown; integration must explicitly decide any future public legacy-tool retirement, not silently assert all review implementations are absent |
| `inspectHome`, `inspectEntrance`, `replayWelcome`, `replayEntrance`, `skipEntrance`, `setWelcomeTuning`, `resetWelcomeClaim` — runtime | Permanent dev welcome review; absent production | Dock enabled + nonproduction; explicit claim reset only | welcome, dock, controls browser; unknown; preserve after release graduation |
| `runPreview`, `stopPreview`, `pausePreview`, `stepPreview`, `setPreviewRate`, `setPreviewAutonomy`, `inspectPreview` — runtime/preview-config | Permanent studio controls; no production capability; rates .25/.5/1, ordinary-life off initially | One scheduler, recipes delegate existing controllers; no new simulation | preview-controls tests/browser; unknown; keep |
| `inspectAutonomy`, `reviewIntention`, `advanceAutonomy` — runtime | Permanent dev simulation; no production API; advance bounded to 1800 seconds | Living policy, lifecycle eligibility; no catch-up on pause | living + controls/welcome browser; unknown; keep |
| `inspectBehavior`, `inspectTraversalSupport`, `reviewPerformance`, `reviewTransition`, `reviewMask` — runtime | Permanent dev inspectors/replay; absent production | Existing renderer/controllers/assets; explicit review only | behavior, supported, transition/depth suites; unknown; keep |
| `canvas.__documentWorld` (`inspect`, `advance`, `review`, `entrance`) — document-world | Permanent dev Work tools; absent production | Ready geometry, motion/lifecycle eligibility; advance ≤90 seconds | work-world, entrance, typography + isolation; unknown; keep |
| Work entrance `mode`, `facing`, forced `terrain`, `scale`, `contact`, `inset`, `perch`, `diagnostics`, local `theme`, probe/routes, pause/step/speed — document-world/WorkEntranceControls | Dev overrides only; normal climb, .5 divider/.375 typography, automatic terrain, diagnostics off | Unplaced-only scale/terrain, finite ranges; same runtime | work-entrance/typography unit/browser; unknown; keep |
| Preview direction, staged Andy/posture, object/height/mirror, contact guides, dark artwork, welcome holds — WorldPreviewControls/preview-config | Permanent dev recipe options; never saved scenery or new art; default automatic direction, no staging/guides/dark override | Existing geometry/art/asset eligibility; invalid takes rejected | controls/welcome/support suites; unknown; keep |

### Capability, preference and experiment inventory

| Name / location | Category and default; production vs development | Dependencies / alternatives | Coverage; history; necessity / recommendation |
|---|---|---|---|
| `selectTerrain`, `TYPOGRAPHY` geometry thresholds/hysteresis — typography-terrain | Permanent runtime policy; automatic in both; min height 400, divider ≥160 (+32 return hysteresis), .375 title/.5 divider | Measured settled DOM + alpha contacts, not viewport-only release gate | typography tests/browser; 2026-12-12 approved geometry; retain |
| `quiet`/compact media query, safe intervals/envelopes, settled markup, scroll/resize/occlusion admission — document-world/document-geometry | Permanent runtime policy; unsafe actors/poses suppressed or instant-safe-seated | Actual geometry/viewport/chrome/assets; no visual overlap workaround | Work geometry/entrance/typography tests; unknown; retain |
| `prefers-reduced-motion`, visibility, intersection, editing/paused/disposed/suspended, active route — runtime, scheduler, document-world, RetainedHome, ambience | Permanent accessibility/lifecycle policies; actual media/lifecycle state | No catch-up; bounded Home eviction (10 min baseline), backing-store release | scheduler/assets/welcome/retention/ambience/browser; unknown; retain, integration owns retention semantics |
| Lazy optional expression/traversal/supported/handling/manipulation/fetch assets; decode/admission failure — assets/runtime/document-world | Permanent resource capability; lazy in both modes | Retry-safe packs and approved fallback; no permanent global object cache | assets + reliability + Work tests; unknown; retain |
| Weather exposure, shelter, protected dog/action ownership, seat feasibility, contact certifications — runtime/living/seating/traversal/behavior | Permanent capability policy; safe ordinary life in both modes | Current geometry, approved poses, planner eligibility; blocked routes cool down | living/behavior/support/navigation/depth tests; unknown; retain |
| `traversalLimits`, `companionBehaviors` options — runtime, traversal-world, behavior | Adapter/test tuning, no public production URL gate; defaults in owning policies | Existing safe bounds/action ownership | traversal/companion/behavior tests; unknown; keep local, do not centralize |
| `settings.scene`, v1 `scenes` layouts, clouds/weather/mirror, `wind`, `pace`, `dogMode`, `layers` sky/ridge/birds/trees/ground/weatherOn/shelterOn/ambientOn — scene-config/runtime + frozen SceneEditor | Supported user preferences; validated saved values in both, stock coastal default | `sack.world-preview.scene.v1`; public scene picker, dev editor; retired meadow migrates to alpine without deleting layouts; Andy always enabled despite legacy `dog` | preview/coastal/editor/ambience tests + customization browser; unknown; preserve schema and inactive saved layers |
| `sack.world-preview.coastal-default.v1` — scene-config/runtime | Compatibility migration marker; missing triggers one-time coastal default | Existing settings storage; not release flag | coastal/preview/editor tests; unknown; retain migration until explicit compatibility policy |
| `sack.world-preview.intro.v1`, module claim — entrance/runtime | Per-tab welcome claim, initially unclaimed; storage failure guarded; dev replay independent | Session storage/user visit, reduced motion doesn't consume claim | dock/welcome tests/browser; unknown; retain |
| `theme`, `forcedTheme="light"` — _app/useTheme/runtime | Saved user preference plus **current approved presentation policy**, light override in both builds; stored dark not deleted | Dark tokens/art retained for future coordinated design; not an operational switch | Home smoke, Work/preview tests; exact initial approval unknown; no graduation/removal without design authorization |
| `__sound_enabled__`, user gesture, audible-active route — useSound/useWorldAmbience/ambience | User preference, stored default true; playback still gesture/visibility constrained | Lazy Howler and browser audio permission; no automatic permission bypass | ambience unit/browser; unknown; preserve |
| `__color_on__` — useColor/ColorWash, Dock | User preference, default false; retained storage overlay in both; current Dock hides toggle | Existing compatibility, not release config | Home/responsive checks partly cover; no dedicated color-store unit; unknown; don't delete storage |
| `sf:playground`, `sf:scene`; `__buddyrun_best__` — archive/ascii, SignalField/AsciiGame | Archived surface preferences; lazily loaded on archive/play, not Home; playground off, scene nature, score 0 | Legacy archived implementations, browser storage | Home/archive/play smoke; unknown; preserve |
| Archived `FieldMode` density/waves/rain/city/bots; `BotEffect` rain/stars/clouds; `BotScene` nature/city; `animate`, `maxFps`, `fullControls`, buddy spawn/remove requests — SignalField/archive | Archive renderer/interaction capabilities, not rollout flags; required mode, effects empty, scene nature, animate/fullControls true, optional FPS cap, requests 0 | Route props, mobile/effect preference and current site theme; lazy archive mount, no Home background loop | Home/archive lazy-code smoke; no exhaustive archived interaction rerun; date unknown; preserve archive contract, do not centralize in release config |
| Craft `type`, `seed`, `paused`, `resolutionScale`, dark-class observation — GenArt, Craft pages | Rendering inputs/capability policy, not release gates; flow-field, random seed if absent, unpaused, resolution 1 (clamped .25–1); gallery passes authored type/seed, resolution .62 and visibility pause (initially paused; 80 px observer margin) | Same algorithms in both builds; baseline creates runners before visibility pause; not proof of reduced-motion/off-route scheduling compliance | Craft lifecycle improvements/tests belong to Agent Two; unknown; retain visual algorithms, integrate explicit runner lifecycle coverage |
| Craft `hud`, `mobile`, `isExternal` — Craft pages | Ordinary presentation/capability conditions, not experiments; HUD initially on/3 s inactivity hide, mobile below 720, external HTTPS opens separate tab; both builds identical | Mouse/resize/actual link target, no release alternative | Route smoke only here, detailed interaction not rerun; date unknown; keep local policy |
| Relaxed title `candidate`, `forcedStep.relaxed`, `stepOffMargin` — document-world/typography-terrain | **Development experiment**, off for autonomy; no production relaxed route generation | Unsafe strict route can be reviewed via certified relaxed departure; not approved mobile title traversal | typography unit/browser; deferred per canonical state; keep dev isolation pending human design decision |
| `lean` recipe `unavailable` — preview-config | Explicit unavailable dev take; no certified surface; no new production leaning | Certified contact needed; frozen art retained | controls unit/browser; unknown; keep truthful unavailable tool or remove recipe deliberately |
| Intermediate book retrieval/closing, certified leaning, persistent autonomous scenery manipulation — frozen vendor/adapters | Dormant/unapproved alternatives, no rollout toggle | Artwork/behavior approval absent; canonical deferred boundary | integrity/reading/behavior tests protect current behavior; unknown; do not promote or edit frozen modules |
| Craft document actor — document-world; absent pages/craft mount | Dormant implementation, not a feature flag; Home/Work adapter includes kind but Craft gallery doesn't mount | Separate preserved deferred branch | Home/Work smoke; canonical deferred; leave to assigned workstream |
| WorldEntranceReview, WorldAutonomyReview — components | Superseded unmounted review shells (confirmed import search), not active rollout gates | Unified controls replace them; legacy behavior/traversal panels remain mounted in production preview | Historical harness assumptions require repair; unknown; later scoped cleanup with import checks |
| ASCII/hero/storytelling prototypes — archive routes, preserved branches | Archive/deferred implementations, not production Home flags | See canonical state and dated BRANCH_AUDIT; do not modify other branches | Archive smoke; history not inferred; deliberate future cleanup only |

### Environment and harness configuration

| Name / location | Purpose/default and category | Production/development, dependency/alternative; recommendation |
|---|---|---|
| `NODE_ENV` — all review guards | Build/runtime environment, Next-managed | Production strips inspection exports; development review; keep compile-time guards |
| `NEXT_PUBLIC_SITE_URL` — SEO, .env.example, CI | Public canonical origin; fallback `https://sack.sh`, example localhost, CI example.com | Both builds; never secret; SEO checks; keep |
| `NEXT_PUBLIC_IPINFO_TOKEN` — archive/ascii | Optional public archived location lookup; blank disables | Archived route only; no release gate; unknown approval date; keep optional |
| Node `22.x`, `.nvmrc`, Netlify `NODE_VERSION`/build command | Toolchain/reproducibility, not release flag | Local/CI/deploy; baseline Node 22.22.2; keep aligned |
| `NEXT_TELEMETRY_DISABLED` — production harness | Tooling-only env, runner sets 1 | No application flag; keep |
| `CHROME_PATH`, legacy `GRAPHITE_CHROME` — browser/chrome | Test executable override; defaults macOS locations/Linux PATH | No application effect; explicit override fails rather than falling back; discovery tests; retain legacy alias until callers migrated |
| `CHROME_NO_SANDBOX` — browser/chrome | Test environment escape hatch, unset; exact `1` opt-in | No application effect; no automatic sandbox disable; discovery tests; retain explicit opt-in |
| `WORLD_ARTIFACT_DIR` — browser helpers/focused scripts | Tooling output root; ignored screenshot root by default | No application effect; some older evidence scripts still hardcode output (see harness limits); migrate incrementally |
| `WORLD_BUILD_DIR` — world-home-browser | Test manifest lookup only, defaults `.next` | Does **not** configure Next distDir; worktree isolates build; document distinction |
| `WORLD_WIDTH`, `WORLD_HEIGHT` — retention/welcome browser | Measurement viewport, 1440×900 default | No production config; report overrides for comparable evidence |
| `GRAPHITE_BASE_URL`, `GRAPHITE_MOBILE`, `GRAPHITE_DEVELOPMENT` — world-ambience.browser | Focused audio harness URL/mode/viewport; localhost:3037, false/false defaults | Tooling-only legacy names; retain while migrating runner |
| `--production`, `--assert`, baseline/retained mode, `--record-baseline`, `--realtime`, `--from` — focused scripts | Explicit test/evidence modes, not application gates | Performance baseline recording isn't acceptance; no automatic fixture refresh |
| `--skip-build`, `--suite`, `--only` — managed runner | Tooling selection; smoke default, strict valid names | No retry suppression; same managed Chrome; dev and production cannot share same distDir concurrently |

## Proposed canonical integration edits (not applied concurrently)

### AGENTS.md — concise addition under Git/release

> Use a temporary release gate only when an unapproved candidate must coexist with
> the shipped implementation. Expose visual candidates through existing development
> review tools; keep replay/inspection APIs development-only. Record owner, default,
> fallback, approval evidence and a concrete retirement condition in the relevant
> canonical feature entry. Technical changes with no alternate product behavior
> usually need no flag. Runtime capability checks and saved preferences are not
> release configuration. After technical checks and required human visual approval,
> enable production, verify the actual deployment, stabilize, then explicitly
> graduate and remove obsolete release branches. Preserve useful development
> replay, safety fallbacks and storage compatibility. Never add a flag just to avoid
> resolving an unclear requirement.

### DEVELOPMENT.md — release lifecycle and test tiers

Proposed single authoritative home for the policy (link from AGENTS, not duplicate):

1. Name the candidate, owner and shipped fallback; declare default/retirement.
2. Review via existing `/dev` or Work tools, not new public query capabilities.
3. Complete deterministic, production, targeted lifecycle and accessibility checks.
4. Obtain visual approval when applicable; record evidence without inventing dates.
5. Enable production only with scoped release authorization; verify deployment.
6. Stabilize for **approximately 7–14 days**, adjusted for risk and actual usage.
   Calendar time alone is not evidence; low usage may require longer observation.
7. Graduate explicitly only with production verification, passing relevant
   regressions, no unresolved material defect, no continued need for the alternate
   implementation and a known rollback deployment/commit.
8. Remove the temporary gate, obsolete release branch, registry row and obsolete
   release tests together. Preserve runtime safety fallback and dev replay.

Rejected development candidates should be removed with their dead code or
deliberately archived with the rejection/rationale and an owner. Deferred is not
rejected. Do not delete approved art, frozen modules, saved preferences or durable
replay tools as incidental “flag cleanup.” Any genuinely permanent operational
switch needs a documented operational need and actual control/rollback mechanism;
a build-time boolean does not become remote operations infrastructure by naming it
a kill switch.

Integration should update the canonical feature entries with owners/retirement
conditions, not create a competing feature-state directory. The three recent gates
remain true and available throughout stabilization; **no graduation here**.
While integrating, reconcile PROJECT_STATE's older “27-take” count with the
baseline catalog/test: 30 playable takes plus unavailable leaning. This is a
documentation count correction, not promotion of another animation.

### Configuration migration map — integration owner only

Three distributed release gates justify at most **one small local module**,
`lib/world/release-config.mjs`, if consolidation makes next release review clearer.
Do not create a config hierarchy or service.

| Current | Proposed integration action |
|---|---|
| Three `*_PRODUCTION` declarations and enabled helpers | Optionally move constants to release-config; preserve named re-exports at existing paths until callers/tests migrated; keep helpers' environment and rollback behavior identical |
| `worldFeatures` | Keep route/legacy-preview admission in traversal-config; don't mix it with release constants |
| `TYPOGRAPHY`, selectTerrain, contact rules; Work/home lifecycle gates | Stay with capability owners; don't centralize geometry, scheduler or asset policies |
| Preview recipes/overrides | Remain preview-config + dev tools; dev-only admission stays enforced at runtime boundary |
| User preferences/storage/migrations | Stay in current stores/adapters; no release-config dependencies |
| Harness env/selection | Remain under scripts/browser, never imported into app |

No actual production migration is necessary to obtain this workstream's benefits.
Integration Agent Four owns it if chosen; Agent One owns Home/Work runtime changes,
Agent Two Craft. A later retirement can delete a gate instead of moving it.

## Regression inventory and authority

- **Required deterministic:** `npm run check` = TypeScript + every
  `scripts/*.test.mjs`; no quarantined failures or refreshed artwork/vendor hashes.
  Baseline: 24 Node files, 206 tests. Covers assets, scheduler, vendor/art integrity,
  preview, coastal/birds, companion/behavior, Work geometry/entrance/typography,
  navigation/traversal/support/depth, living policy, reading/sketching, editor,
  audio, transitions and welcome/retention source wiring.
- **Required release production:** optimized build + `npm run test:browser -- --skip-build`.
  Baseline four checks: Home, Work production, Home traversal, retained Home.
  This branch adds capability-based feature isolation. These are integration
  smoke, not exhaustive visual or lifecycle certification.
- **Focused current feature suites:** entrance/lifecycle/replay, preview-controls,
  welcome, Work entrance/typography, scenery/customization, behavior/bow,
  living/living-traversal/navigation/depth/reading-exit/support, responsive,
  coastal/birds/graphite, audio and production isolation scripts. Not automatically
  obsolete merely because they are not in CI.
- **Extended/performance/evidence:** retention measurement without `--assert`,
  stock-driftwood, sketch-cadence realtime/accelerated, dock/home welcome evidence,
  screenshots/recordings and performance review. Environment-specific measurements
  distinguish request transfer, decode work, JS heap and canvas buffers.
- **Historical assertions needing reconciliation:** legacy standalone dev-panel
  markup and obsolete `perched` flow; production preview editor/pause/dark-theme
  assumptions. Keep their valid original requirements (hover, scene persistence,
  reduced-motion, navigation and nonblocking editor); replace only the retired UI.
- **Archived/generators:** `attractor-scout.mjs` is a generator, not required test.
  Preserved branch Craft harness and historical reports are not authoritative
  against current main. Do not execute a historical script as a release gate
  without checking its route/mode assumptions.
- CI currently runs install, check, build, production smoke on Linux, read-only
  permissions; uploads reports always. No dependency or provider coupling added.

### Focused script catalog

All names below are under `scripts/`. “Targeted” means run when that boundary
changes, **not a claim of a passing run in this session**.

| Tier / status | Exact script basenames |
|---|---|
| Required production | `world-home-browser.mjs`, `work-world-browser.mjs --production`, `world-home-traversal-browser.mjs`, `world-home-retention-browser.mjs retained --assert`, new `feature-isolation-browser.mjs` |
| Reconciled focused production | `world-dock-production-browser.mjs`, `world-preview-production-browser.mjs` |
| Reconciled development / reproduction group | `world-reliability-browser.mjs`, `world-hover-browser.mjs`, `world-dock-replay-browser.mjs`, `world-customization-browser.mjs`, `world-responsive-browser.mjs`, `world-behavior-browser.mjs`, `world-coastal-birds-browser.mjs`, new `feature-isolation-browser.mjs --development` |
| Targeted current development | `world-home-welcome-browser.mjs`, `world-preview-controls-browser.mjs`, `world-dock-entrance-browser.mjs`, `world-dock-lifecycle-browser.mjs`, `work-entrance-browser.mjs`, `work-typography-browser.mjs`, `work-world-browser.mjs`, `world-living-browser.mjs`, `world-depth-browser.mjs`, `world-reading-exit-browser.mjs`, `world-supported-browser.mjs`, `world-living-traversal-browser.mjs`, `world-bow-browser.mjs`, `world-scenery-edit-browser.mjs`, `world-graphite-browser.mjs` |
| Targeted production, not rerun here | `world-behavior-production-browser.mjs`, `world-supported-production-browser.mjs`, `world-bow-production-browser.mjs` |
| Extended performance/soak/evidence | `world-home-retention-browser.mjs` measurement mode, `world-stock-driftwood-browser.mjs`, `world-sketch-cadence-browser.mjs`, `world-dock-evidence-browser.mjs`, `world-home-welcome-evidence-browser.mjs`, `world-ambience.browser.mjs` (env-selects mode/mobile; real audio/device review still needed) |
| Historical fixtures needing migration, **not safe to delete** | `world-preview-browser.mjs`, `world-traversal-browser.mjs`, `world-traversal-production-browser.mjs`, `world-ground-navigation-browser.mjs`, `world-coastal-browser.mjs` |
| Harness/entry point, not standalone application assertions | `world-browser-session.mjs`, `world-production-checks.mjs`, `browser/*.mjs` |

Static evidence for the last historical group: explicit `perched` assertions on
Home or after reload remain in these scripts; current Home uses the approved
welcome/ordinary life. Original traversal/navigation/coastal visual and geometry
requirements remain valid. These scripts were **not browser-reproduced/repaired**
in this pass; they need current fixture/readiness and mode review, not retirement
of coverage. The newer Home traversal/retention/controls suites cover portions,
not every historical case.

## Validation results and failure matrix

Environment: macOS, Node 22.22.2, npm 10.9.7 lockfile install, Google Chrome
159.0.8154.58, managed headless Chromium, DPR 1 unless a suite specifies otherwise.
Application source/asset bytes are identical before/after; only tooling changed.
These are regression execution times, not application performance measurements.

Baseline commands:

- `npm ci`: succeeds; audit reports 4 dependency vulnerabilities (3 high, 1
  critical). `npm audit --json` saved in evidence; dependency upgrades require
  separately scoped compatibility/security work, not `audit fix --force`.
- `npm run check`: 206/206 plus TypeScript passes.
- `npm run build`: passes twice (second after discarding contaminated build).
- Existing focused scripts invoked serially with base URL argument and per-check
  `WORLD_ARTIFACT_DIR`. Initial mixed-mode run is retained as **invalid evidence**
  for retention/dock/preview production; missing static-page files and dev chunk
  requires explain the 500s. Fresh serial production results below replace them.

| Baseline check | Reproduced outcome | Classification / evidence / original requirement |
|---|---|---|
| Home production smoke | Pass twice (34.8 s first run) | Historical reveal flake **not reproduced here**. Source serialized screenshot + 800 ms sleep can miss intermediate ink. Proactively changed to progress polling; still requires increasing ink and final greater coverage, no assertion removal |
| Work production | Pass, 10.3 s | Current authoritative boundary; no repair |
| Home traversal production | Pass, 47.8 s | Current approved behavior; no repair |
| Home retention strict | Pass, 57.4 s fresh serial run | Initial failure was invalid mixed-build environment, not retention defect |
| reliability dev | `ReferenceError: requested is not defined`, 9.5 s | Deterministic harness defect; also unbound blockedPattern and no Fetch request handler. Restore actual request collection/interception and assert each failure fixture was exercised |
| hover dev | Waits `phase==='perched'`, 19.6 s | Obsolete fixture, confirmed grounded flag-free studio in CONTROLS. Hover/tooltip requirements remain; test current grounded pose, touch/viewport/navigation cleanup |
| dock-replay dev | Rejects any `<details>` in review root, 12.9 s | Obsolete markup assumption; unified permanent tools intentionally have details. Preserve dismissibility and real dock hit-testing plus replay/handoff/contact assertions |
| customization dev | `Blocked alpine scene`, 1.5 s | Harness targets duplicate public/editor label and open review chrome. Scope palette to editor; dismiss real panel using existing control. Keep actual pointer/keyboard/alpha-hit-map tests |
| responsive dev | Link hit-test false at small viewport, 7.2 s | Open review panel obscures copy. Dismiss panel before testing ordinary layout. Preserve link, buffer/DPR, Dock and overflow assertions |
| behavior dev | Waits retired behavior panel summary, 21.7 s | Incorrect dev UI assumption. Use unified panel readiness/dismissal; motion scenarios also must release startup reduced-motion fixture rather than attempt animation under it |
| coastal-birds dev | Pass, 24.3 s | Historical failure not reproduced; no assertion/timeouts changed |
| dock production | 15 s startup deadline sees `greet`, 19.1 s | Old dock-only duration assumption, before stale chunk assertion is reached. Full welcome now has Andy's run. This scoped isolation check explicitly interrupts a loaded welcome, verifies autonomous recovery/no API/approved assets; Home smoke keeps full phase-order coverage. Remove noncontractual chunk-name requirement |
| preview production | Missing button `.click`, 5.2 s | Incorrect production UI assumption: no editor/pause/local dark UI, public coastal button is “beach”. Verify public picker/persistence/light preference and current reduced-motion/navigation behavior. Keep animated-transition assertions on grounded Home, since a perched legacy-preview actor intentionally commits scenes instantly |

After repair, the first preview run exposed an additional fixed-sleep assumption:
after viewport change, `settled(scene)` can already be true before the resize
observer updates canvas dimensions. The static-frame comparison was between
390×844 and 667×400 buffers, not animation. Wait for actual backing-store size
before testing stillness; no tolerance or timeout increase.

### Repaired validation

- `npm run check`: TypeScript + **210/210** pass (206 baseline + four governance,
  selection and checkout-lock tests).
- `WORLD_ARTIFACT_DIR=…/repaired-smoke npm run test:browser -- --skip-build`:
  **5/5 pass**, single attempts, managed ephemeral production server cleaned up.
- `…/repaired-production npm run test:browser -- --skip-build --suite=production`:
  **2/2 pass**, 8.1/24.7 s.
- First repaired development run: **5 pass / 3 fail**, not hidden or retried
  automatically. Reliability, hover, responsive, behavior and isolation passed. Dock replay
  then reached its velocity assertion: separate CDP time/position evaluations
  could straddle a simulation frame. Sample both in one synchronous page turn;
  **retain 48 px/s and 1e-6 tolerance unchanged**. Customization's panel dismissal
  hid its own pause button; reopen/dismiss the real panel on demand for physical
  transport clicks and wait for actual scene commit before editing.
- The unchanged coastal-birds script passed baseline, then failed its final
  reduced-motion stillness assertion in that repaired run. This is a reproduced
  pre-existing stillness failure against unchanged app source, not an introduced
  runtime change. Event delivery is the suspected timing cause. Replace the fixed 200 ms
  delay with a MediaQueryList-event/frame acknowledgment and, in development,
  actual paused/stopped scheduler readiness. Keep the exact still-image assertion.
- Second repaired full development run (`repaired-development-2`): **7/8 pass**.
  Native replay velocity is exactly `[48,48]` px/s with atomic sampling; birds'
  cadence/contact/reduced-motion assertions pass with event readiness. The
  remaining customization failure now reaches the 667×400 edge-toolbar case:
  actual physical **Remove selected scenery** is obstructed. Do not bypass the
  hit test, move the fixture to conceal it, or replace it with `.click()`.
- The second run verifies editor scene palettes/add/scale/flip/delete round trips,
  slider isolation, cloud persistence/alpha padding, keyboard/cache checks,
  scene/preference captures and 390/320 px edge tests before that failure.
  Later 1440 px edge, inactive-editor and hidden-layer/migration cases remain
  **unreached in the repaired suite**, not passing by implication.
- `customization-diagnostic-2`, managed `--suite=development
  --only=world-customization-browser`: reproduces the obstruction with target
  rectangle and the exact hit element in its failure log; screenshot saved.
  The prior diagnostic attempt hit a new failure-capture scope error
  (`screenshot` helper was local to `try`); fixed to use the session's
  `browser.screenshot` in `catch` and rerun. Both failed outcomes remain recorded.
- Final `WORLD_ARTIFACT_DIR=.screenshots/world-preview/reliability/final-smoke
  npm run test:browser`: **optimized build + 5/5 smoke checks pass**, single
  attempts. Build 49.7 s; Home 39.7 s, Work 11.5 s, Home traversal 51.5 s,
  retention 58.1 s, isolation 5.2 s. This includes the final test/harness source.
- Final `…/final-focused-production npm run test:browser -- --skip-build
  --suite=production`: **2/2 pass** (dock 7.3 s, preview 15.5 s).
- Final `npm run check`: **TypeScript + 210/210 pass**, no skipped tests.
- Injected missing `CHROME_PATH` through the managed runner (`--skip-build
  --only=feature-isolation-browser`): expected exit 1 and failed JSON report,
  no server launched, checkout lock released. Wrapper asserts the failure is
  expected; it is not counted as a passing application browser scenario.
- `git diff --check`: passes. Application source, public art/manifests, frozen
  vendor, package/lockfile, canonical docs, agent configuration and CI YAML have
  no diff. No new tracked generated output.

### Remaining development defect / owning boundary

At 667×400, `minimal-editor-edge-667.png` shows the collapsed **Preview controls**
launcher occupying the same top-right band as the contextual scenery toolbar.
The ordinary panel has already been dismissed through its actual UI. Pointer
interaction must remain meaningful; this is no longer the obsolete `<details>`
assertion or duplicated scene-button fixture issue.

`WorldHome.tsx`'s existing `getEditorAvoidRects` supplies intro, customization and
footer rectangles but omits development review chrome. Proposed smallest
compatible integration change: include the existing preview launcher/root's
visible rectangle in that same callback **only when present**; retain the
existing `toolbarPosition` placement logic. No new flag, styling, artwork,
storage format, scheduler or renderer is needed. Agent One/integration owns this
  shared component; this branch does not independently change it. Targeted
  `elementFromPoint` evidence confirms the exact blocker:
  `button[aria-controls="world-preview-panel"][aria-expanded="false"]`;
  Remove's rectangle is `{x:620,y:32.5,width:32,height:32}`.

No production runtime defect was confirmed by this workstream. This development
tool obstruction is a real usability/coverage integration blocker; it must not be
reclassified as obsolete merely to make the extended suite green.

## Harness decisions and remaining limits

- Managed runner now has explicit smoke/production/development selections and
  strict targeted `--only` names; no unrelated tests accidentally silently skipped.
  Each selected check runs once; failures don't conceal later selected outcomes.
  Original failures remain in JSON/logs and process exits nonzero.
- The runner saves per-check logs/artifact subdirectories and checkpoints JSON
  after each completed check, so an interrupted extended run retains earlier
  outcomes. Managed checkout locks reject overlap without stealing another run's
  lock; CDP disconnects reject outstanding commands instead of waiting out every
  RPC timeout. Unit tests cover lock isolation/idempotence and strict selection.
- Existing OS-assigned loopback server/CDP ports, profiles, process-group cleanup,
  deadlines and artifact uploads remain; no unrestricted retries/timeouts.
- Separate worktree/build ownership remains mandatory. `WORLD_BUILD_DIR` is only
  a test manifest path, not a Next build override. Development runner uses `.next`
  and must not run alongside a build/production server in that checkout.
- Existing CDP request list is session-lifetime, appropriate for bounded checks,
  not a production retained-object cache. Expected blocked requests must be
  individually observed, not hidden by disabling all network/error reporting.
- Windows remains unvalidated (POSIX process-group handling and executable
  fixtures); Linux CI must be rerun after integration. No physical-device,
  Safari/WebKit, native memory, GPU/battery or long-duration soak certification.
- No live deployment or separate optimized build with each release gate disabled
  was exercised. Unit helpers cover false-gate rollback/development independence;
  the real browser validates the current enabled production build. Verify an
  available previous deployment/commit rollback path before future graduation.
- Older evidence scripts still include ignored `port` options/hardcoded output
  subdirectories; launcher no longer uses those fixed debug ports. Migrate scoped
  scripts when touched, not every historical artifact script in one broad rewrite.
- After the first repaired development run failed, connection probes confirmed
  that its owned port and prior manual/smoke/focused-production server ports were
  closed (3193, 3194, 49245, 65195, 65516). Failure did not leave those servers live.

## CI recommendation

```sh
npm run check
npm run build
npm run test:browser -- --skip-build                    # required smoke
npm run test:browser -- --skip-build --suite=production # focused production
npm run test:browser -- --suite=development             # owns dev server
npm run test:browser -- --suite=development --only=world-hover-browser
```

Run production before development, or rebuild after development. Stop any manual
server using the checkout first. The managed-run lock protects **managed runs
only**, not arbitrary `npm run dev/build`; it is not a sandbox. A crashed run may
leave its owner/PID lock for manual inspection; never auto-steal it.

1. Every PR: fast deterministic check + build + required production smoke/isolation.
2. Affected feature: targeted focused suite before review; report selection.
3. Coordinated lifecycle release: Home/Work/Craft integration, resize/reduced-motion,
   editor, audio and route cleanup, plus all repaired regression suites.
4. Extended: scheduled/manual soak, repeat runs for flake diagnosis, device/native
   memory measurements and visual evidence; never represent a retry pass as clean.
5. Keep visual approval separate from passing machine assertions. No arbitrary
   timeout inflation or screenshot/hash regeneration to conceal defects.

## Integration dependencies and production readiness

### Changed files / boundaries

- `docs/handoffs/engineering-reliability.md`: inventory, evidence, proposed
  canonical guidance and integration dependencies only.
- `scripts/feature-governance.mjs`, `scripts/feature-governance.test.mjs`:
  engineering-only release inventory and environment/default/rollback checks.
- `scripts/feature-isolation-browser.mjs`: observable production/development
  Home/preview/Work capability checks, including legacy redirect/query cases.
- `scripts/browser/suites.mjs`, `scripts/browser-suites.test.mjs`:
  explicit tier/target selection, validated names; no application imports.
- `scripts/browser/checkout-lock.mjs`, `scripts/browser-lock.test.mjs`:
  per-checkout managed-run ownership, no forced lock stealing.
- `scripts/browser/production.mjs`: mode selection, serial collect-all reports,
  isolated check artifacts, report checkpoints, managed checkout ownership;
  retains existing portable server/Chrome process lifecycle.
- `scripts/world-browser-session.mjs`: reject disconnected/closed transport
  commands and clear pending timers promptly.
- Existing repaired scripts: `world-home-browser.mjs`,
  `world-reliability-browser.mjs`, `world-hover-browser.mjs`,
  `world-dock-replay-browser.mjs`, `world-customization-browser.mjs`,
  `world-responsive-browser.mjs`, `world-behavior-browser.mjs`,
  `world-coastal-birds-browser.mjs`, `world-dock-production-browser.mjs`,
  `world-preview-production-browser.mjs`.
  No new Agent One/Two tests touched; no source/asset/hash/fixture refresh.

- Do not edit new Agent One/Two tests before integration. Reconcile intentional
  Work canvas retention, Craft lazy runner admission, inactive scheduler ownership,
  revisit reveal and resource disposal semantics with their owners.
- Specific existing integration assertions: `work-world-browser.mjs` stores
  `window.__retiredWorkCanvas` and requires its review API to disappear after
  leaving Work (around line 159); retained Work needs an intentional suspended
  ownership assertion instead, plus bounded disposal coverage. This workstream
  leaves that baseline assertion unchanged. `world-home-welcome.test.mjs`
  includes exact source-shape checks for retained lifecycle wiring; preserve the
  underlying ownership requirement when Agent One intentionally changes structure.
  Home/Work build-time gate imports may require compatible re-exports if Agent Four
  chooses centralization; update the inventory source paths with that migration.
- Home baseline tests already expect retained hidden/inert Home on client routes;
  full Page.navigate still makes a new document. Do not confuse these paths.
- No runtime behavior changes or production graduation requested by this branch.
- Recommendation: suitable for review/integration as an engineering-only change,
  **not a fully green coordinated release**. Resolve the confirmed development
  toolbar obstruction through its owner, reconcile new retention/lazy-runner
  semantics with Agent One/Two, run Linux CI and targeted integration/visual checks,
  and triage the existing dependency audit findings. Historical fixtures listed
  above remain migration work; this pass does not certify every archived suite.
  No new production visual approval is requested because production source and
  assets are unchanged. Merge/deploy remain integration/human decisions.

## Review server / handoff state

After final optimized validation, a development server is left running from this
worktree via `npm run dev -- --hostname 127.0.0.1 --port 3194`:
`http://127.0.0.1:3194/dev` and `/work` (Home `/` also unchanged).
Review the confirmed editor obstruction at 667×400; no new visual candidate is
being proposed. Stop this server before rebuilding/running another managed suite
in this checkout. Implementation and local commits only; no push, merge or deploy.
