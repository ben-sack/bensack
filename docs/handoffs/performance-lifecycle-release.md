# Workstream D — performance & lifecycle integration (release candidate)

Task log for this integration, not a release manifest. Current truth lives in
`AGENTS.md`, `docs/ARCHITECTURE.md`, `docs/PROJECT_STATE.md`, `docs/DEVELOPMENT.md`.
The A/B/C handoffs in this directory remain the detailed workstream evidence.

## Baseline, inputs and branch

- Common baseline: `aec280beea411dce228105074c92b742c8eaf9f6` (main = origin/main at
  fetch; no commits since the audit).
- Integration branch: `codex/performance-lifecycle-release-falcon` in the OpenCode
  worktree `shiny-falcon`. The suggested `codex/performance-lifecycle-release`
  branch exists, still at the baseline, checked out in another worktree; left untouched.
- Inputs actually integrated (the suggested un-suffixed branches all sit at the baseline
  with no commits):

| Workstream | Branch | Head | Handoff |
|---|---|---|---|
| C — reliability/governance | `codex/engineering-reliability` | `0865605` | `engineering-reliability.md` |
| A — runtime retention, Work | `codex/runtime-retention-hardening-a` | `edf9859` | `runtime-retention.md` |
| B — Craft rendering | `codex/craft-rendering-lifecycle-neon` | `8fd9980` | `craft-performance.md` |

Preserved, untouched: the untracked `scripts/world-preview-production-browser 2.mjs`
in C's worktree (byte-identical baseline copy, per C), A's control worktree, every
other worktree/branch. Baseline comparison used a separate detached worktree in
this session's scratch directory (not in the repository).

## Integrated history

```
e7fe19b Integrate engineering reliability workstream (C)
fc7021f Integrate runtime retention and Work lifecycle workstream (A)
2070d48 Integrate Craft rendering lifecycle workstream (B)
a86f534 Avoid development review chrome when placing the scenery editor toolbar
19a5a96 Establish one cross-route retention policy across Home, Work and Craft
bbf901b Add combined route lifecycle soak and tier lifecycle checks in the runner
a78ee36 Document the shared route lifecycle, cross-route budget, feature categories and release tiers
9952f0d Report and bound post-close teardown hangs in browser sessions; draft integration handoff
(final) Record integration validation and declare measured Work suite deadlines
```

Order C → A → B, as recommended. No textual conflicts. The one file both C and A
changed, `scripts/world-home-browser.mjs`, was reviewed semantically: C's reveal
ink-progress polling and A's stricter retained-Work canvas assertion are
independent and both kept. B never touched `_app.tsx`; integration owns that seam.

## Integration decisions

1. **Craft stays a remounted route; only its artwork pool outlives it.** A hidden
   retained Craft page would keep 18 cards, videos and a second `<SEO>` head
   mounted. B's pool already gives revisit continuity (9/9 desktop, 2/2 phone
   fully visible cards inked immediately), at bounded cost, without adding any
   inactive DOM, metadata or accessibility surface. `pages/craft/index.tsx` keeps
   B's `active` prop for a future, measured retained form.
2. **One cross-route budget** in `lib/route-retention.mjs`: Home 10 min, Work
   2 min, Craft artwork `CRAFT_ARTWORK_RETENTION_MS` = Work's 2 min (B proposed
   5 min). Eviction preference follows the brief: Craft artwork ≤ Work < Home.
   The Craft pool's entry/byte caps (12; 16 MB wide / 8 MB ≤480 px) are unchanged.
3. **Review/archive isolation also releases Craft artwork.** `/dev` and
   `/archive/*` already disposed both route slots (A); `_app` now also clears the
   Craft pool there, via a dynamic import so no other route pays for it.
4. **C's confirmed `/dev` defect fixed** at its owning boundary: `WorldHome`'s
   existing `getEditorAvoidRects` includes `[data-world-preview-controls]` when
   present. No styling, flag or toolbar-placement logic changed.
5. **Runner tiers** gain Craft lifecycle (desktop smoke; mobile production),
   A's retention matrix, the combined soak, A's late-pack and Work development
   suites, and an `extended` tier (50-cycle retention, real 10-min expiry, soak
   with real idle). Entries may declare a bounded per-check deadline instead of
   raising the shared three-minute default.
6. **Feature flags:** no retirement. All three `*_PRODUCTION` gates (welcome
   2026-12-12, Work entrance 2026-12-11, typography 2026-12-12) are within
   stabilization; categories and retirement criteria are now canonical. C's
   optional `release-config.mjs` consolidation was **not** done: three gates do
   not justify moving declarations, and leaving them avoids churn before their
   likely retirement.

## Combined-route measurements

Same machine (16 GiB MacBook Air, shared with other sessions), Chrome 159 headless
`--disable-gpu`, production builds of baseline and candidate served side by side,
the same `performance-lifecycle-browser.mjs` sequence (page-level probes only).
Activation = from Dock click until the route is coherent (Home reveal finished,
Work actor placed and not entering, every fully visible Craft card inked).

### Desktop 1440×900 DPR 1, 50 mixed cycles (~235–240 activations)

| | Baseline | Candidate |
|---|---:|---:|
| Work activation p50 / p90 / max (ms) | 6365 / 6496 / 6636 | 16 / 162 / 6697 (first visit only) |
| Home activation p50 / p90 / max | 47 / 165 / 2413 | 48 / 176 / 2380 |
| Craft activation p50 / p90 / max | 30 / 45 / 114 | 13 / 16 / 175 |
| Work runtimes created | 84 | 1 |
| Image decodes (cumulative work) | 208 | 42 |
| Steady rAF requests/s on Craft (top of gallery) | 250–264 | 13–14 |
| Steady rAF/s on Home / Work | 60 / 60 | 60 / 60 |
| Draws from any inactive route | 0 | 0 |
| Post-GC JS heap cycle 10 → 50 (MiB) | 6.71 → 6.76 | 7.52 → 8.01 |
| `JSEventListeners` cycle 0 → 50 | 335 → 562 | 353 → 580 |
| DOM nodes on Home | 216 | 485 (retained Work DOM) |
| Live sprite images (est. RGBA) | 40 (102.8 MiB) | 42 (139.6 MiB) |
| Non-zero canvases on Home | Home 4.94 MiB | Home 4.94 + Craft pool 12× 0.91 + scratch 1.87 MiB |
| Largest renderer RSS cycles 10–50 (MiB) | 223–247 | 275–433 |
| After real 125 s idle on Home | n/a | Work evicted; Craft pool and scratch released; heap 6.68, nodes 215, images 40 (102.8 MiB), RSS 214 |

The cold first Work visit still performs the approved climb (~6.4–6.7 s, which is
the presentation, not loading). Home's shipped revisit improvement is preserved
(p50 48 ms against the baseline's 47 ms; the 2.4 s values are the cold first
reveal). Cold Home controls were not re-measured here: A's alternating cold
controls (2733 vs 2741 ms mean; identical 30 decodes / 11 manifests) cover the
same Home code, and B/D changes add no Home work.

The listener counter rises ~4.5 per cycle **identically on baseline and
candidate**, so it is pre-existing. Targeted add/remove accounting shows
JS-level registrations balance (the only net type in the candidate is one
`matchMedia('(resolution: Ndppx)')` object per cycle, which is the existing,
correctly removed density watcher). Attribution of the Blink counter (Framer
Motion internals are A's hypothesis) remains open.

### Mobile 390×844 DPR 3 (emulated), 30 cycles

| | Baseline | Candidate |
|---|---:|---:|
| Work activation p50 / p90 (ms) | 6407 / 6445 | 13 / 50 |
| Home activation p50 / p90 | 58 / 76 | 55 / 73 |
| Craft activation p50 / p90 | 35 / 43 | 11 / 19 |
| Steady rAF/s on Craft | 964–996 | 52–54 |
| Work runtimes / decodes | 50 / 138 | 1 / 40 |
| Post-GC heap cycle 10 → 30 (MiB) | 6.66 → 6.57 | 7.34 → 7.52 |
| Craft pool resident canvases | — | 7 (1.42 MiB) + scratch 1.87 MiB |
| Largest renderer RSS cycles 10–30 (MiB) | 275–305 | 378–411 |

## Retained-resource accounting (application-controlled, estimates)

| Owner | While another route is active | Bound |
|---|---|---|
| Home | Runtime, 30–40 sprite images (~92–103 MiB RGBA est.), canvas 0×0 | 10 min |
| Work | DOM, runtime, Graphite atlas + bird (~36.8 MiB RGBA est.), canvas 0×0 | 2 min |
| Craft | ≤12 suspended runners + canvases, ≤16 MB (≤8 MB narrow) + one 3.9 MB attractor scratch | 2 min |

RGBA figures are image-dimension estimates; Chromium may share or purge decoded
surfaces, so they are neither resident nor additive. Observed renderer RSS on the
candidate is 50–190 MiB above baseline during active cycling and falls to below
baseline levels after the Work/Craft budgets expire. That is consistent with the
intended bounded retention but is process-level, unattributed and noisy (shared
host). No native memory-infra dump, WebKit or physical iOS measurement was made.

## Validation

macOS, Node 22.22.2, Chrome 159.0.8154.58 headless (managed runner), all serial,
evidence under this session's scratch directory (not committed).

| Command | Result |
|---|---|
| `npm run check` | TypeScript + **232/232** (206 baseline + C 4 + A 9 + B 10 + D 3) |
| `npm run build` | Pass. First Load JS: `_app` 55.6 → 56.5 kB, `/work` 150 → 152, `/craft` 143 → 145, `/` 137 → 137 (shared 136 → 137). Other routes do not gain Home/Work/Craft code |
| `npm run test:browser` (smoke, with build) | 6/7 first run: `craft-lifecycle-browser` **timed out at 300 s after printing "craft lifecycle assertions passed"**; the process was held alive after Chrome exited. Fixed in tooling (below); rerun `--only=craft-lifecycle-browser` **pass, 76 s**. Home 56 s, Work 10 s, traversal 48 s, retention 56 s, isolation 4 s all pass |
| `--suite=production` | **5/5 pass**: dock 7 s, preview 14 s, Craft mobile 63 s, retention matrix 98 s, combined lifecycle (30 cycles) 100 s |
| `--suite=development` | **11/11 pass**, including C's previously failing `world-customization-browser` (obstruction fixed) and A's late-pack, Work entrance (124 s) and typography (179 s) |
| `--suite=extended` | **3/3 pass**: 50-cycle retention 46 s, real 10-minute expiry 612 s, combined soak + real 125 s idle 227 s |
| Combined soaks vs baseline (above) | Candidate desktop 50 + idle, candidate mobile 30: pass with hard assertions. Baseline runs record-only (`--baseline`) |

Not re-run here: B's `craft-equivalence-browser` pixel comparison (integration
changed no algorithm or GenArt rendering; B's 54 desktop / 17 mobile comparisons
stand), A's alternating cold Home controls, Linux CI.

Tooling incidents, reported rather than retried away:

- An early unattended soak batch lost its Chrome mid-run (CDP closed after
  cycle 10); the following runs in that batch then timed out on their first Work
  step, on baseline and candidate alike. No crash report and no memory pressure
  (16 GiB, 42% free) were found; the cause is unknown. The soak now records
  `Inspector.targetCrashed`/`detached` events. Every later run, all serial,
  completed with no browser events.
- Post-close hang: twice (craft-lifecycle, then world-responsive), a check whose
  assertions had passed and whose Chrome had exited kept Node alive. Live handles
  were stdio plus one unidentified socket. `world-browser-session.mjs` now arms an
  unref'd 10 s watchdog after the last session closes. It logs the handles and
  exits with the script's own exit code, so a pass is never converted to a
  failure, nor a failure to a pass. Root cause open.
- Work entrance/typography now declare 300 s deadlines (measured 124/179 s against
  the 180 s default). Assertions unchanged.

Visual evidence inspected (captures from the runs above): coastal first-visit
landing; Home return from Work without reveal; alpine scene with both characters;
Work return re-seated on the Databricks divider (wide) and on "Architect"
(compact); Craft revisit with all 9 visible cards continuing; reduced-motion
production captures. No aesthetic change was made. Human approval is still
needed for the two intentional presentation changes below.

## Remaining risks and limitations

- **Human review required** (visual change, not a regression): Work returns
  with an established document and a re-seated Ben (no reveal/climb);
  Craft revisits continue artwork instead of regrowing it. Rollback for Craft
  continuation alone: remove `retainKey` from `CraftCard`.
- RSS increase while Work/Craft are retained is real; if physical-device review
  shows pressure, lower `WORK_RETENTION_MS` / `CRAFT_ARTWORK_RETENTION_MS` first
  (both degrade only to baseline rebuild behavior).
- Craft has never honoured reduced motion (unchanged design decision).
- Dark theme cannot be exercised while forced light (B fixed GenArt's dark
  detection to follow next-themes; output identical under light).
- Linux CI has not run on this branch; Windows unvalidated.
- C's historical fixtures (`world-preview-browser`, `world-traversal*`,
  `world-ground-navigation-browser`, `world-coastal-browser`) still assume the
  retired `perched` flow; not migrated here.
- `npm ci` reports 4 dependency audit findings (pre-existing; separate scope).

## Deployment and rollback

Not merged, pushed or deployed. After approval: run Linux CI on the branch, then
merge to main (Netlify deploys main) and verify the deployed Home → Work → Craft
→ Home sequence. Rollback options, cheapest first:

1. Shorten `WORK_RETENTION_MS` / `CRAFT_ARTWORK_RETENTION_MS` (behavior degrades
   to baseline rebuild-on-return).
2. Craft continuation only: remove `retainKey` from `CraftCard` (keeps scheduler,
   lazy tiers and observer savings).
3. Revert the merge commit, or redeploy `aec280b`.

No storage schema, saved-scene key, sprite or manifest byte changed, so rollback
needs no migration. The three release gates are unchanged and still `true`.

## Recommendation

Technically ready as a release candidate. Every workstream coexists, all four
suites pass, and the hard lifecycle budgets hold over long sessions. Work
revisits went from ~6.4 s to ~16 ms with 1 runtime instead of 84; Craft steady
callbacks fell from ~260/s to ~14/s (desktop) and ~990/s to ~53/s (mobile).
Retained resources expire to below-baseline levels. **Not production-ready until**
(1) human visual approval of the Work return and Craft revisit continuation;
(2) Linux CI passes; (3) a judgement on the higher renderer RSS while Work and
Craft are retained, ideally informed by a physical iPhone check; and
(4) explicit release authorization.
