# Craft — the living sketchbook (candidate handoff)

Branch `codex/craft-living-sketchbook`, base `5a0a7e1` (main: approved Craft
rendering optimization), integrated with main's dock hover continuity merge.
Visually approved by the user and authorized for main merge, push and
deployment on 2026-12-15. No sprite/manifest bytes, frozen
vendor modules, generative algorithms, retention budgets, saved-scene formats,
release gates or Home/Work behavior changed.

## Outcome

Craft is now an editorial page in Work's 720 px column instead of a dense
masonry of rounded cards with hover overlays:

1. A two-line introduction: **Craft** / *Experiments in code, motion and form.*
2. A collection row that mirrors a Work experience row: *Generative studies*,
   hairline, *18 studies*. The hairline is Ben's support surface.
3. A featured study across the column (Strange Attractor II, the densest and
   most sculptural output when the 18 renders were inspected side by side).
4. Curated rows: pair, left-lead (2:1), right-lead (1:2), pair. The fields
   alternate with the line work.
5. A quieter three-column sheet of the remaining nine studies.
6. Persistent captions under every study: `01 / strange attractor ii →` (the
   one link to the study) and `seed aab83b`. There are no overlays, badges or
   chips.

Ben sits on the hairline at Work's scale with the approved ledge seat. On
arrival he is already sketching (the approved irregular cadence, including its
rare outward looks). Over time he puts the sketchbook away, rests seated, and
occasionally stands, takes a few steps along the same line and sits down again.
A 12-minute simulated run measured about 65% sketching, 34% seated and two
walks of roughly 50–75 px. There is no entrance sequence on any visit.

## Design decisions

- **Work's column and rhythm** (720 px, 24 px gutters, 120 px top): Craft reads
  as a sibling of Work, not a separate template. Spacing uses the 8 px scale:
  88 px between rows, 32 px between the heading and the featured study, and
  10 px between an artwork and its caption.
- **Square artwork everywhere.** Attractors map their bounds onto the canvas, so
  a non-square frame would stretch them. The featured study keeps its square
  frame and the layout composes around it.
- **Borderless frames.** Each study sits on its own `#f3f3f3` tone with 2 px
  corners and no border or shadow.
- **Lead rows.** The large square is exactly twice the small one, so a
  `margin-top: 100%` on the small study aligns the frame bottoms regardless of
  caption height. The mirrored row aligns the frame tops.
- **Hairline terrain, not artwork perches.** The approved sketch frames have
  dangling legs and a seat anchor and need an elevated line. Work's divider
  contact geometry is already approved for exactly this. Perching on an
  artwork's top edge would put his legs over the art. The deferred prototype's
  invisible margin seats would have floated him.
- **Phones.** Pairs stay two-up, lead rows become one full-width study plus a
  half-width one, and the sheet becomes a staggered single column at
  two-thirds width (see Performance). The actor keeps the shipped suppression
  below 640 px.
- **Interaction.** A canvas click still reseeds in place. The caption seed and
  link follow it, so opening a study shows the artwork that was on screen.
  Keyboard and touch users open studies through the caption links. No
  interactive elements are nested.

## Study view (`/craft/[slug]`)

The view is still a full-bleed canvas with a small HUD. Fixes:

- **Seed race.** The seed waits for `router.isReady`, so a custom `?seed=` is
  never overwritten by the canonical seed, and the canonical artwork is no
  longer initialized and then thrown away.
- **Click/tap reseed sync.** Clicking or tapping the artwork previously
  reseeded the canvas but left the HUD seed, URL and PNG name stale. They now
  stay in sync.
- **Navigating between studies** remounts the view (keyed by slug), so one
  study never inherits another's seed.
- **The HUD reappears** on pointer, touch, key or focus activity. While faded
  its controls are not clickable, but they stay in the tab order and focus
  reveals them.
- **Keys:** Space reseeds and Escape returns to Craft. Native controls keep
  their own keys (Space on a focused button no longer double-fires).
- **Back link:** `← craft` is a real link. The number and title match the
  gallery captions (`18 / strange attractor iv`).
- **Hint:** contrast is raised (`gray10` and up). On touch it reads *tap the
  artwork to reseed*; on phones it sits away from the dock.
- **PNG export** reads only this view's canvas.

## Collections (Phase III)

The model is `craftCollections` / `composeCraft()` in `lib/data.ts`; see
ARCHITECTURE.md (Craft sketchbook). Only `generative` is published.
`world-building`, `motion` and `experiments` are reserved ids. Publishing
Graphite scenery or motion studies needs editorial and artwork approval, so no
placeholder content was added.

**Andy is deferred.** The document runtime has no dog physics, companion or
renderer. Adding them would be a second actor system, not a reuse.

## Files and boundaries

- `pages/craft/index.tsx`: editorial layout, captions, actor mount (lazy).
- `pages/craft/[slug].tsx`: HUD and seed lifecycle (canvas unchanged).
- `lib/data.ts`: collections, curation, `seedHex`/`parseSeed`. `craftItems` is
  unchanged.
- `components/GenArt.tsx`: optional `onSeedChange`. Runners and lifecycle are
  untouched.
- `lib/genart/scheduler.mjs`: `sharedFrameRequests`, a rAF-shaped bridge.
- `components/DocumentWorld.tsx`: explicit `active` prop; the Craft variant uses
  the shared frame bridge.
- `lib/world/document-world.mjs` (quiet path only): ledge seat, native sit-down,
  `SketchCadence`, put-away, `chooseCraft`, preloaded sketch pack, `frames`
  option.
- `lib/world/document-geometry.mjs` (quiet branch only): hairline platforms and
  artwork-frame exclusion zones. Work's branch is unchanged.
- `pages/_app.tsx` (Craft main padding), `stitches.config.ts` (removed the
  masonry `.grid`/`.column` globals), `package.json` (removed the unused
  `react-masonry-css`).
- Tooling:
  - new `craft-sketchbook.test.mjs` and `craft-sketchbook-browser.mjs` (smoke);
  - Craft browser scripts accept both layouts (`[data-craft-study]` or
    `.grid a`) and count the actor's frames separately;
  - revisit presence and readiness also cover partly visible studies;
  - two source/browser contracts that pinned "Craft actor deferred" and
    "cadence typography-only" were updated to the new scoped rule.

## Performance

Production builds, headless Chromium (GPU disabled), same machine and script,
baseline `5a0a7e1` vs candidate. `craft-lifecycle-browser.mjs`; CPU is the
main-thread task share.

| 1440×900 | Baseline | Candidate |
|---|---|---|
| Cold first gallery paint | 194 ms | 108 ms |
| Artworks initialized on cold load | 18 | 4 |
| Landing: animating studies / fps / CPU | 12 / 17 fps / 100% | 1 (+ actor) / 60 fps / 50% |
| Landing long tasks (4 s sample) | 3,993 ms | 0 ms |
| Bottom: animating / fps / CPU | 12 / 19.6 fps / 100% | 9 / 28.5 fps / 100% |
| Fast scroll frame interval p50 / p95 | 50 / 66.7 ms | 16.7 / 50 ms |
| Fast scroll long tasks | 10,637 ms | 0 ms |
| Hidden document: rAF/s, art and actor frames | 0 / 0 / – | 0 / 0 / 0 |
| rAF callbacks per frame (shared loop incl. actor) | 1 | 1 |
| Live canvases / backing after 6 Work↔Craft cycles | 19 / 3.23 MB | 15 / 4.03 MB (larger featured canvas) |
| Heap / listeners across 6 cycles | 7.54→7.85 MB / +12 | 7.89→8.18 MB / +12 |
| Detached gallery cards after leaving | 0 | 0 |

| 390×844 | Baseline | Candidate (final) |
|---|---|---|
| Cold first paint / initialized | 194 ms / 4 | 131 ms / 5 |
| Landing: in view / fps / CPU | 3 / 60 / 83.5% | 3 / 60 / 86.7% |
| Bottom: in view / fps / CPU | 3 / 60 / 51% | 3 / 60 / 79.7% |
| Fast scroll p95 / max frame interval | 16.7 / 16.8 ms | 33.3 / 33.5 ms |

A first mobile candidate with a two-column sheet kept 5–7 studies animating
(36 fps, 100% CPU). The final staggered single column restores three in view.
Mobile mid-scroll is still slightly costlier than baseline (p95 33 ms): the
two-up pairs show more attractors at once, and attractor CPU does not scale
with size. Off-thread attractor computation remains the real fix (existing
follow-up).

Transfer and bundle:

- First-load JS: Craft 145 → 146 kB; Work 152 → 153 kB.
- The actor shell is lazy. On desktop, Craft now fetches the Graphite and
  traversal atlases Work already uses (about 0.75 MB, shared with Work). On
  phones it fetches no sprite assets at all.
- Caption links do not prefetch on viewport entry.

Artwork integrity: deterministic-clock hashes of the full-bleed study views are
identical to baseline for `strange-attractor-iv`, `curl-flow-i`,
`charge-field-ii` and `flow-field-iii` (1440×900). Gallery thumbnails differ in
size by design, so their hashes are not comparable across layouts. Sprite
integrity and frozen-vendor tests pass.

## Commands and results (2026-12-14)

- `npm run check`: 257/257 pass, typecheck clean.
- `npm run build`: passes.
- `npm run test:browser -- --skip-build` (smoke) on the final build: 7/7 pass,
  including `craft-lifecycle` and `craft-sketchbook`. The first smoke run
  failed only `world-home-browser`'s "Craft integration remains deferred"
  assertion, which was then updated.
- `--suite=production`:
  - First run: dock, preview, Craft lifecycle (mobile) and the retention matrix
    passed. `performance-lifecycle` failed on readiness (it required a fully
    visible study; fixed). `scroll-policy` failed once on a **Work**
    measurement: 2 px separation, budget 1 px, in the
    "continuous wheel + 30 ms main-thread load" case.
  - Re-run on the same build: Craft lifecycle, `performance-lifecycle` (30
    cycles) and `scroll-policy` all pass.
  - Focused `scroll-policy` runs: candidate passed twice and baseline once. One
    baseline run aborted because Chrome auto-updated and failed to start. Work
    code paths are unchanged, so this is treated as a timing-sensitive flake;
    re-check before release.
  - The final mobile-sheet change was re-measured with focused
    `craft-lifecycle --mobile --assert` (pass). The full production suite was
    not re-run after it.
- `--suite=development --only=work-entrance-browser,work-typography-browser,feature-isolation-browser`:
  all pass.
- Not run: the `extended` soak (~30–40 min), the remaining development checks
  (Home-only subsystems), WebKit, and physical devices.

## Known limitations and follow-ups

- **Dark mode.** The site is force-light. Dark captures only preview tokens
  (canvases and the actor stay light). A real dark Craft is part of the
  site-wide day/night decision.
- **No actor on phones** (shipped suppression below 640 px). Using Work's
  approved compact 0.375 scale on Craft would need its own visual approval.
- **One support surface** per published collection, so Ben stays near the top.
  Further hairlines appear only when more collections are published.
- **Reduced motion.** The artwork still animates, as before (see the proposal).
  The actor holds a still seat.
- **Andy, world-building and motion collections** are deferred (above).

## Review

Run `npm run dev`, then review `/craft`, `/craft/strange-attractor-ii` and
`/craft/curl-flow-i?seed=0badc0`. Compare with `/work` and `/`. Desktop
captures: `node scripts/craft-sketchbook-browser.mjs <url> --captures`.

Release still needs: visual approval of the layout, curation and actor
presence; authorization to commit, merge, push and deploy; and a
production-suite re-run on the final commit.
