# Workstream B handoff — Craft rendering, scheduling and artwork retention

Status: implemented and validated on a branch. Not merged, pushed or deployed.
Release needs integration-agent reconciliation and human review of the revisit
presentation (see Recommendation).

## Baseline, branch and worktree

| Item | Value |
|---|---|
| Baseline | `aec280beea411dce228105074c92b742c8eaf9f6` (main, "Enable approved first-visit Home welcome in production"). `origin/main` was fetched and is still this commit; nothing changed since the audit. |
| Branch | `codex/craft-rendering-lifecycle-neon` (3 commits: `fc058a2`, `a70f73a`, `18e16e1`, plus this handoff) |
| Worktree | OpenCode worktree `neon-sailor`. The suggested `codex/craft-rendering-lifecycle` branch was already checked out, clean, in another worktree (`bensack-worktrees/craft-performance`), so it was left untouched and a separate branch name was used. |

## Summary

All Craft artwork now runs through one page-wide frame scheduler. An artwork
schedules callbacks only while it is actually animating, so suspended, offscreen,
hidden-tab and inactive-route artwork costs zero callbacks.

Cards use two shared IntersectionObservers for visible / near / distant tiers,
and distant artwork is never initialized. A bounded retention pool (priority,
LRU, byte cap, expiry) keeps suspended runners together with their canvases.
Scrolling back to a card, or revisiting Craft, continues the same simulation.
Anything evicted is reconstructed from its seed, which is the baseline behaviour.

The artwork algorithms are unchanged. Deterministic output is pixel-identical
to the baseline, with one intentional exception: no elapsed-time catch-up when a
suspended artwork resumes.

## Files changed

| File | Change |
|---|---|
| `components/GenArt.tsx` | Runners become factories returning `{frame, resume, dispose, bytes}`. They no longer call `requestAnimationFrame` or poll `isPaused`, and the algorithm bodies are unchanged. A per-instance lifecycle controller (idle / ready / active / suspended, `data-genart` attribute) handles retention adoption, settled resize restarts, the shared theme signal and module-scope singletons. New optional props: `lazy`, `prepare`, `active`, `retainKey`. |
| `pages/craft/index.tsx` | Shared viewport tracker in context and the `active` route prop (default `true`). Cards opt in with `lazy prepare active retainKey`. The video `src` also requires `active`. `scatterItems` is computed once at module scope (pure and deterministic). |
| `pages/craft/[slug].tsx` | "save png" selects `canvas[data-genart-canvas]` instead of the first canvas in the document; with Home retained, the first canvas can be Home's. |
| `lib/genart/scheduler.mjs` | New. Shared rAF loop with visibility gating and resume hooks. |
| `lib/genart/retention.mjs` | New. Generic bounded pool and the `CRAFT_RETENTION` budget. |
| `lib/genart/viewport.mjs` | New. Shared visible/near tier tracker with `setEnabled`. |
| `lib/genart/scratch.mjs` | New. Reference-counted shared render scratch per grid size. |
| `lib/genart/resize.mjs` | New. One shared ResizeObserver. |
| `scripts/craft-genart.test.mjs` | New Node tests (scheduler, pool, tracker, source contracts). Runs as part of `npm test`. |
| `scripts/craft-lifecycle-browser.mjs` | New production lifecycle measurement with `--assert`. Page-level instrumentation only, so it also runs against the baseline. |
| `scripts/craft-equivalence-browser.mjs` | New deterministic pixel comparison between two builds, using a manual rAF clock. |

Outside the strict GenArt/Craft-index scope, but in Craft/GenArt territory: the
`[slug].tsx` canvas selector and the `useSiteTheme` switch (see Decisions).
Not touched: `_app.tsx`, Home/Work runtimes, retained Home, sprite caches,
feature-flag architecture, canonical docs and `scripts/browser/production.mjs`.

## Architecture decisions

1. **Shared scheduler over individually suspendable loops.** It gives one
   ownership point for visibility and inactivity, makes duplicate loops
   impossible (`start` is idempotent and each artwork has at most one job), and
   brings callbacks per frame from 18 to 1. Per-frame work order and `now` are
   the same as before. A throwing job is isolated and removed.
2. **No catch-up on resume.** Truchet and curl advance time-based fields. In the
   baseline, `lastNow` was not updated while paused, so a resumed card jumped by
   the whole suspended interval. `resume()` restarts the delta clock instead.
   This is the only behavioural difference, verified below. Frame-stepped
   algorithms (flow, charge, attractor, reaction diffusion) were already
   frame-count based.
3. **Tiers.** Visible means within 80 px of the viewport, preserving the gallery's
   existing early start. Near means within 75% of the viewport height, and only
   prepares (initializes) the artwork. Distant artwork is not initialized; a
   distant artwork that already has a runner is parked in the pool.
   Registration-time geometry guesses were tried and removed:
   react-masonry-css lays out its default 3 columns first and re-flows in
   `componentDidMount`, so the guess goes stale and initialized distant phone
   cards.
4. **Retention holds the live runner plus its canvas, not snapshots.** For these
   algorithms the full simulation state is small, except the attractor
   histogram. Keeping the runner gives a true continuation: the same pixels
   immediately, then the same next frames. An image snapshot cannot continue a
   trail or histogram simulation. Evicted artwork is reconstructed from its seed,
   and stale configurations are never displayed: the retention key is
   `retainKey | GENART_VERSION | type | seed | WxH | dark`.
5. **Exact shared scratch.** Attractor and reaction-diffusion renders rewrite
   every ImageData pixel and draw synchronously, so artworks with equal grid
   sizes share one offscreen canvas and ImageData. This saves 3.9 MB per
   attractor with no pixel change, verified below.
6. **Resize.** Zero-size layouts (a hidden route, or before layout) keep the
   last real size, so there are no 1×1 simulations and no restarts. With a
   runner present, restarts wait 150 ms for the layout to settle and happen only
   if the effective canvas size changed; the old frame stays visible, scaled,
   meanwhile. This removes the baseline's double start at mount (direct call
   plus the initial ResizeObserver callback).
7. **Theme.** `useSiteTheme()`, the existing next-themes signal, replaces 18
   MutationObservers. The baseline checked `classList.contains('dark')`, but
   next-themes applies Stitches' dark class name, so GenArt could never detect
   dark mode. Under today's forced light theme the output is identical. When dark
   returns, GenArt will follow it and use its existing dark palette.
8. **No component-scope closures in long-lived objects.** The first
   implementation leaked a whole detached gallery after leaving Craft. The
   production minifier inlined the lazy pool getter into per-card controller
   scope, so the pool's expiry-timer closure retained that scope. Singletons are
   now created at module scope, retained artwork is a class instance, and the
   ResizeObserver callback is module-level. A heap-based assertion catches the
   leak: it fails on `a70f73a` (40 detached cards) and passes now (0).
9. Kept unchanged: algorithms, seeds, ordering, masonry breakpoints, card
   sizes, `resolutionScale={0.62}`, hover overlay, click-to-reseed (reseeds
   still reset to canonical on remount), titles/labels and navigation.

## Route-activity interface (for Agents One and Four)

```tsx
import Craft from './craft'            // pages/craft/index.tsx
<Craft active={isCraftRoute} />        // `active` defaults to true
```

- **Remounted configuration (current `_app`):** nothing to do. Retained artwork
  is restored by key on the next mount.
- **Retained configuration:** keep the page mounted, hide it (`hidden`/`inert`,
  like `RetainedHome`) and pass `active={false}`.
  - While inactive, every runner stops (zero frames), both observers disconnect
    (verified at 0 targets), resize and theme reactions are deferred, videos stop
    and every runner is released to the bounded pool. Priorities come from the
    last laid-out geometry, because the wrapper is already hidden in the
    deactivating commit.
  - On reactivation, dimensions and theme are revalidated, retained frames are
    already in place and visible cards resume; anything evicted is rebuilt
    lazily.
  - If `active` is forgotten while the page is hidden, cards still suspend:
    hidden elements never intersect, and zero-size measurements never restart
    anything.
- **App-wide memory policy hooks:** `craftRetentionPool()` (`clear()`,
  `stats()`, `enforce()`) and the `CRAFT_RETENTION` constants in
  `lib/genart/retention.mjs`.
- **Rollback without code churn:** remove the `retainKey` prop in `CraftCard`.
  Cards then keep their suspended runners only while mounted and dispose on
  unmount (the baseline's retention semantics), while keeping the scheduler,
  lazy initialization and observer savings.

Retained Craft was exercised with a temporary `_app` patch in a throwaway build;
the patch is not part of this branch. With retained Home and Craft at desktop and
mobile sizes:

- Inactive Craft painted 0 artwork frames/s on both Work and Home, with 0
  IntersectionObserver targets.
- Every fully visible card showed its continued artwork immediately on return.
- Mobile recreated 0 canvases on return; desktop recreated 6, the partially
  visible and near cards evicted by the budget.
- No page errors.

## Retention budget and eviction (proposal)

Only *suspended, evictable* artworks count. Animating and near artworks are
owned by their cards and are bounded by the viewport.

| Constant | Value |
|---|---|
| `maxEntries` | 12 suspended artworks |
| `maxBytesWide` / `maxBytesNarrow` (≤ 480 px) | 16 MB / 8 MB |
| `expiryMs` | 5 minutes since release, using one timer (Home uses 10 minutes) |

Eviction priority (higher is kept longer), then the oldest release:

- visible at release: 2 + visible fraction
- near: 1
- distant: 0
- landing viewport (what a Dock revisit opens on): +0.5

Repeated reseeding disposes the intermediate seeds; only the canonical artwork
is retained across mounts.

Resource estimates (RGBA = 4 B/px; particle objects ≈ 56 B):

| Item | Size |
|---|---|
| Card canvas: desktop 141² / phone 231² | 78 KB / 209 KB |
| Strange attractor histogram, 700² Float32 (same for any square card) | 1.96 MB per attractor |
| Attractor in the baseline: histogram + own ImageData + own offscreen canvas | 5.88 MB each; ≈ 53 MB for the gallery's 9 |
| Shared attractor scratch (ImageData + offscreen canvas) | 3.92 MB once, while any attractor lives |
| Particle artworks (flow 350–700, charge 400–800, curl 120–5000) | ≈ 7–280 KB |
| Reaction diffusion (not in the gallery), card grid | ≈ 0.3 MB |
| Worst case kept after leaving Craft | ≤ 16 MB + 3.9 MB scratch (desktop), ≤ 8 MB + 3.9 MB (phone), ≤ 5 min |

That last row is a new cost. The baseline released everything on unmount, but
spent 18–37 MB of canvas backing store (plus about 35 MB of histograms and
ImageData) while Craft was open. Given that Home's continuity has higher value,
the integration agent may lower the budgets, shorten the expiry or call
`craftRetentionPool().clear()` under pressure. All of these degrade only to
regrow-from-seed.

## Measurements

The production builds of baseline `aec280b` and `18e16e1` were run back to back
with the same script. The setup was headless Chrome with `--disable-gpu`, DPR 1,
on a heavily contended shared macOS host (load average 30–55 on 8 cores during
much of the work). Wall-clock frame rates and CPU percentages are therefore
environment-specific. Treat the work counts (callbacks, frames, initializations,
bytes) as the reliable comparison. CPU ms per artwork frame shows that per-artwork
work is unchanged, as intended: the visible simulations still dominate active
CPU.

**Desktop 1440×900**

| Metric | Baseline | Optimized |
|---|---|---|
| Cold: canvases created / 2D contexts | 36 / 36 | 19 / 19 |
| Cold: canvas size writes (runner starts) | 54 | 19 |
| Cold +500 ms: initialized artworks / cards in near window | 18 / 18 | 18 / 18 |
| Cold: live canvas backing store, MB (of which detached) | 18.19 (16.82) | 3.23 (1.87) |
| Cold: IntersectionObserver / ResizeObserver / MutationObserver instances | 18 / 18 / 18 | 2 / 1 / 0 |
| Cold: first artwork stroke, ms | 200 | 141 |
| Gallery top: rAF callbacks per rendered frame | 17.9 | 1.0 |
| Gallery top: artwork frames per rendered frame (cards in 80 px window) | 15.0 (15) | 15.0 (15) |
| Gallery top: CPU ms per artwork frame (contended host) | 4.61 | 4.71 |
| Gallery bottom: rAF callbacks per rendered frame | 18.0 | 1.0 |
| Hidden tab: rAF callbacks/s; CPU % | 1078.2; 3.9 | 0; 0.2 |
| Rapid scroll: frame interval p50 / p95, ms | 66.7 / 83.4 | 66.7 / 83.4 |
| Rapid scroll: visible blank-card samples | 0 | 0 |
| On Work / Home: artwork frames/s | 0 / 0 | 0 / 0 |
| Craft revisit: new canvas contexts per visit | 36, 36, 36 | 6, 6, 6 |
| Craft revisit: fully visible cards with ink immediately | 0/9, 0/9, 5/9 | 9/9, 9/9, 9/9 |
| Home → Craft: fully visible cards with ink immediately | 0/9 | 9/9 |
| 6 Work↔Craft cycles: live page canvases | 31 → 31 | 22 → 22 |
| 6 cycles: page canvas backing store, MB | 33.03 → 33.03 | 18.07 → 18.07 |
| 6 cycles: JS heap after GC, MB | 7.27 → 7.54 | 7.29 → 7.65 |
| 12 rapid reseeds: live canvases; callbacks per frame after | 31 → 31; 18.0 | 22 → 23; 1.0 |
| Resize sequence: canvas size writes / new contexts | 90 / 54 | 37 / 20 |
| After resize: live canvases / backing MB (before GC) | 31 / 33.03 | 26 / 18.77 |
| After leaving Craft + GC: detached Craft cards | 0 | 0 |
| Page errors | 0 | 0 |

**Mobile 390×844**

| Metric | Baseline | Optimized |
|---|---|---|
| Cold: canvases created / 2D contexts | 36 / 36 | 5 / 5 |
| Cold: canvas size writes (runner starts) | 54 | 5 |
| Cold +500 ms: initialized artworks / cards in near window | 18 / 4 | 4 / 4 |
| Cold: live canvas backing store, MB (of which detached) | 37.31 (33.65) | 2.68 (1.87) |
| Cold: IntersectionObserver / ResizeObserver / MutationObserver instances | 30 / 18 / 18 | 2 / 1 / 0 |
| Cold: first artwork stroke, ms | 185 | 207 |
| Gallery top: rAF callbacks per rendered frame | 18.0 | 1.0 |
| Gallery top: artwork frames per rendered frame (cards in 80 px window) | 3.0 (3) | 3.0 (3) |
| Gallery top: CPU ms per artwork frame (contended host) | 6.04 | 5.91 |
| Gallery bottom: rAF callbacks per rendered frame | 18.0 | 1.0 |
| Hidden tab: rAF callbacks/s; CPU % | 1083.7; 4.2 | 0; 0.2 |
| Rapid scroll: frame interval p50 / p95, ms | 16.7 / 33.3 | 16.7 / 33.3 |
| Rapid scroll: visible blank-card samples | 0 | 0 |
| On Work / Home: artwork frames/s | 0 / 0 | 0 / 0 |
| Craft revisit: new canvas contexts per visit | 54, 54, 54 | 0, 0, 0 |
| Craft revisit: fully visible cards with ink immediately | 0/2, 2/2, 2/2 | 2/2, 2/2, 2/2 |
| Home → Craft: fully visible cards with ink immediately | 0/2 | 2/2 |
| 6 Work↔Craft cycles: live page canvases | 30 → 30 | 11 → 11 |
| 6 cycles: page canvas backing store, MB | 24.33 → 24.33 | 7.14 → 7.14 |
| 6 cycles: JS heap after GC, MB | 7.11 → 7.35 | 7.06 → 7.3 |
| 12 rapid reseeds: live canvases; callbacks per frame after | 30 → 29; 17.0 | 11 → 12; 1.0 |
| Resize sequence: canvas size writes / new contexts | 52 / 16 | 19 / 8 |
| After resize: live canvases / backing MB (before GC) | 42 / 46.76 | 9 / 6.73 |
| After leaving Craft + GC: detached Craft cards | 0 | 0 |
| Page errors | 0 | 0 |

Notes on reading the tables:

- "Ink immediately" is sampled right after a revisit renders. Baseline values
  above 0 are blank restarts that had already regrown for a few frames (36–54
  new contexts each visit). Optimized values are the continued artwork with 0–6
  new contexts.
- Desktop cold-load initialization is unchanged because the whole short gallery
  (6 rows) falls inside the near window at 900 px. On phones, 4 of 18 artworks
  initialize.
- "Page canvases" include Home's and Work's world canvases in both columns.
- The baseline's hidden-tab rate (≈ 1,080/s ≈ 18 × 60) confirms the audit's
  theoretical estimate. Real browsers already throttle rAF in background tabs.
  The everyday saving is 18 → 1 callbacks per frame while Craft is visible,
  plus nothing at all for inactive or offscreen artwork.
- First artwork stroke varied run to run by ±100 ms in both builds
  (e.g. 305 vs 131 ms in an earlier pair). No regression was observed.

## Visual comparison

`scripts/craft-equivalence-browser.mjs` replaces rAF with a manual 60 Hz clock,
so both builds advance identical frames. It then hashes every artwork canvas in
the 80 px window.

| Viewport | Comparisons | Result |
|---|---|---|
| Desktop | 54 | All identical: gallery after 90 frames, at the bottom, after returning to the top, and the attractor-IV, curl-I, charge-II and flow-III detail pages |
| Mobile | 17 | 16 identical. These include 3 cards that were suspended offscreen and then resumed (true continuation), plus cards initialized lazily at the bottom. One expected difference: a curl card that animated, was suspended while 60 frames of time passed, and then resumed. This is decision 2. |

Captures were inspected manually (revisit on desktop: continued artwork, normal
gallery). The `/genart` sandbox algorithm switching (one canvas, correct size,
art drawn) and detail-page spacebar reseeds were smoke-tested against both
builds. Some random reseeds produce degenerate attractors, which draw a static
background with no frames in *both* builds; this behaviour is pre-existing.

## Tests run

| Command | Result |
|---|---|
| `npm run check` | Typecheck plus 216/216 Node tests, including 10 new ones, pass |
| `npm run build` | Pass. `/craft` first-load JS is 144 kB, up from 143 kB |
| `npm run test:browser -- --skip-build` | 4/4 pass (Home, Work, Home traversal, retained Home) |
| `node scripts/craft-lifecycle-browser.mjs <base> optimized --assert [--mobile]` | Pass on both viewports. The baseline fails the same assertions (hidden-tab callbacks first); the leak commit `a70f73a` fails the detached-DOM assertion |
| `node scripts/craft-equivalence-browser.mjs <base> <label> [--mobile]` and `--compare a.json b.json` | As above |

To run the Craft checks, start a production server (`npm run build && npx next
start -p <port>`) and pass its URL. They are not wired into
`scripts/browser/production.mjs`, which is shared tooling; adding
`['craft-lifecycle-browser.mjs',['ci','--assert']]` to its check list is the
suggested integration step, at about 2 minutes per viewport.

## Known limitations and risks

- **Not covered by these measurements:**
  - Physical phones, GPU-accelerated canvases, native memory and real
    background-tab behaviour were not measured. Backing-store bytes are
    estimates from canvas dimensions.
  - The host's contention makes fps and CPU percentages unrepresentative.
- **Dark theme** cannot be exercised while `forcedTheme="light"`. The theme key
  invalidation is covered by the key design, not by a browser run.
- **Reduced motion:** GenArt has never honoured `prefers-reduced-motion`. This
  is unchanged, because a static fallback would be a visual design decision.
- **Retained priority accuracy:** visible fractions come from the last
  sync/render. After a long scroll with no tier change they can be slightly
  stale, which affects only which equal-priority card is evicted first.
- **Unchanged detail-page behaviour:** full-bleed detail canvases are not
  retained. Window resizing now restarts once after 150 ms of settling instead
  of on every resize callback; the frame is shown scaled in between.
- **Retention cost:** up to ≈ 20 MB (desktop) or ≈ 12 MB (phone) may stay
  resident for 5 minutes after leaving Craft, where the baseline kept 0.
- **Masonry re-flow:** a phone revisit depends on one microtask retry after
  react-masonry-css re-columns. It is covered by the presence assertion.

## Integration dependencies

- **Agent One (route lifecycle):** if Craft becomes a retained route, render
  `<Craft active={...}/>` inside a hidden/inert boundary. There is no other
  dependency, and remounting stays supported.
- **Agent Four (integration):** decide the Craft budget against Home's
  retention, wire the lifecycle check into the browser runner, and add durable
  canonical-doc text. Proposed text:
  - **ARCHITECTURE.md, application section:** "Generative artwork runs through
    `lib/genart/` (one scheduler, shared viewport tiers and ResizeObserver,
    bounded retention pool, shared render scratch). Runners never schedule
    frames; `pages/craft/index.tsx` accepts `active` for retained-route
    integration."
  - **PROJECT_STATE.md row:** "Craft lifecycle: offscreen/inactive artwork
    suspended, lazy initialization, bounded retention across revisits."

## Recommendation

The branch is technically ready to integrate: all checks pass, output is
pixel-identical apart from the documented no-catch-up fix, inactive and
offscreen artwork does zero work, and retention is bounded with no leak.

Before release, a human should review one visible change: revisiting Craft
continues each artwork instead of regrowing it from a blank canvas. Also confirm
or adjust the retention budget alongside Home. If revisit continuation is not
wanted, remove `retainKey` and keep the rest.
