# Work divider entrance — review implementation

Status: **development review only; not visually approved.** Production keeps
Work's shipped entrance (Ben appears already seated and dangling). Nothing has been
merged, pushed or deployed. Branch: `codex/work-divider-entrance`, based on `df7bf26`.

Instead of appearing seated, Ben pulls himself up from behind the first safe
Experience divider. Then he sits down and returns to Work's existing autonomous
behavior. There is no greeting, wave, dog, depth scaling, extra travel or prescribed
follow-up.

## Review

```sh
npm run dev
# open http://localhost:3000/work
```

In development the climb runs automatically once per Work runtime. A small
**Work entrance · dev** launcher (top right, collapsed) opens the review panel. It
reuses the `/dev` panel styles:

1. **Entrance**: *Climb from behind the divider · review* or *Current production
   · appear seated* (side-by-side comparison with the shipped behavior).
2. **Facing**: right (the production seat direction) or left (review only).
3. **Replay entrance** retires the actor and re-runs real admission on the current
   page: settled-divider confirmation, envelope and viewport/navigation checks.
   It keeps your scroll position and uses the first safe divider in view.
4. **Skip** completes the handoff at the same root (seated).
5. **Pause / Resume / Step one frame** hold the real scheduler; step advances one
   1/120 s simulation step. **Playback speed** offers 1×, 0.5× or 0.25×.
6. **Inspect entrance → Refresh details** shows phase and phase time, owner and
   handoff count, admission or fallback reason, support id, measured divider box,
   root (document and viewport), frame, reveal offset, scale, facing and clip line.

The panel is portaled outside the measured Work content, so it never becomes a
document blocker. It has no poller or extra rAF; status updates arrive through a
development-only `document-world-entrance` event on phase changes. Production
compiles out the panel, the canvas review API and that event.

## Controller and assets

| Part | Source |
|---|---|
| Phase machine, admission, clip geometry, gate | `lib/world/work-entrance.mjs` (new) |
| Integration (one owner, one scheduler, drawing) | `lib/world/document-world.mjs` |
| Climb frames | `public/sprite-world/graphite/manifest.json` + `atlas.webp` / `atlas-dark.webp`: `grip0`, `climbA`–`D`, `climbStand`, `stand` |
| Sit-down and seat | Native `Relaxation` (`relaxation/manifest.json`) playing `ledgeSitDown → ledgeDangle`, rendered by the frozen `GraphiteRenderer.selection` |
| Review panel | `components/WorkEntranceControls.tsx` (development only) |

No sprite, manifest, vendor module, physics constant or saved format changed.
Home, `dock-entrance.mjs` and the Home session claim are untouched and unused.

**Why a small presentation controller, not native `climbUp`:** the native engine
holds the root at `platform.y` for `hang → climbUp → idle`. Every grip/climb frame
is platform-anchored (anchor 144,128) and `stand` is feet-anchored (144,210) at that
same line. That makes the root continuity exact. However, native `climbUp` is a
0.6 s, 10 fps candidate clip with no hidden start or reveal. It would read as a pop
at this size. The controller only selects approved frames and their timing at the
fixed canonical root. It never moves the root, adds physics or ticks the world. The
final sit-down then belongs to the native Relaxation and Graphite path.

## Sequence and timing

| Phase | Frame | Seconds | Clipped |
|---|---|---:|:---:|
| hidden | grip0, lowered 6 atlas rows | .30 | ✓ |
| gripReveal | grip0, rising 6 → 0 rows | .25 | ✓ |
| grip | grip0 | .22 | ✓ |
| peek | climbA | .55 | ✓ |
| pull | climbB | .24 | ✓ |
| hoist | climbC | .26 | ✓ |
| recover | climbD | .32 | ✓ |
| climbEndpoint | climbStand | .28 | — |
| settle | stand | .20 | — |
| sitDown | native `ledgeSitDown` (stand → squat1 → ledgePose, 5 fps) | .60 | — |
| → Work autonomy | `ledgeDangle` continues; `stage='sit'`, 14–25 s hold | | |

The grip through endpoint durations reuse the approved Home dock climb. `hidden`
gives a quiet beat after the Education reveal. `settle` replaces the dock's longer
pre-greeting hold. Total ≈ 3.2 s. Tuning lives in `WORK_CLIMB` and `WORK_ENTRANCE`.

## Clipping and contact

Atlas alpha was measured in both themes, in atlas px relative to the anchor (the
line): `grip0` rows −6…134 (only six rows of knuckles are above the line),
`climbA` −29…75, `climbB` −39…74, `climbC` −61…41, `climbD` −74…0, and
`climbStand`/`stand` −113…−1. `ledgePose`/`dangle*` −72…36.

- The clip line is the measured Work divider's bottom edge (`r.y + r.h`). That is
  the same platform y used by the shipped seat and native contact. It is a local
  canvas clip around the actor. No fill, panel, fake edge or shadow is drawn, and
  the HTML divider is unchanged. The knuckle rows overlap the 1 px line, so they
  read as gripping it while the body passes behind.
- `hidden` lowers grip0 by exactly its six visible rows, so the first presented
  frame is empty. `gripReveal` raises the hands at constant speed.
- The clip ends at `climbStand`, which has no pixel below the line. Removing it is
  pixel-identical. Legs only cross the line later, in the native `ledgePose`.
- `ledgeSitDown` begins on `stand`, the entrance's final frame, so the handoff has
  no flash. Root, scale (.5), facing and zero velocity never change.

## Admission and fallback

Admission runs only for the runtime's initial placement, after decoded artwork,
fonts and the existing settled-surface rules. It uses the same divider and x chosen
by the existing rules (the widest safe seat interval, first on-screen Work divider).
The decision steps are:

1. The same surface (id/x/y/w) must be measured twice, 250 ms apart (12 attempts maximum).
2. The divider must be `kind:'work'` and at least 96 CSS px wide.
3. An `entrance` envelope must fit: the union of the climb frames' **visible
   portions above the line**, both facings and alpha padding, plus the full
   `ledgeSitDown` and seat envelopes. It uses the normal `safeIntervals`/`clearPose`
   text, media and bounds checks. The nearest safe x on the same divider is used if
   the seat x cannot climb. Normal envelopes are unchanged. A tall blocker over a
   seat-safe divider rejects the climb (unit-tested).
4. The projected envelope must lie inside the viewport (6 px margin) and clear
   navigation chrome (8 px).

Any rejection, reduced motion or an unsettled divider consumes the entrance and
uses the shipped instant seat with a readable reason. It never loops between
placement and retirement.

## Lifecycle

| Event during the climb | Result |
|---|---|
| Scroll | Drawn from the current container rect; stays attached to the document |
| Offscreen / behind chrome / hidden tab | Scheduler stops; phase and age freeze; resumes without catch-up |
| Card hover, font `loadingdone`, media `load`, DPR change, resize keeping the divider | Remeasure; same surface and clear pose → continue (no replay) |
| Support changes, moves or unsettles; resize changes the divider; unsafe pose | `retire('geometry changed')`; shipped instant seat on the next safe divider; consumed |
| Reduced motion turns on | Retire, still seated, no loop; turning it off later does not replay |
| Pending reading/stretch load | The entrance increments `intent`, so stale completions cannot start |
| Route departure / dispose | Entrance cancelled; one cleanup; a returning route is a new runtime and climbs once |
| Theme change | Existing decode-then-commit theme path; climb continues |

Ordinary `choose()`, walks and physics ticks do not run while `stage==='entrance'`.
There is one scheduler and one rAF. The scheduler's existing optional `timeScale`
returns 1 except during development review. Compact (<640 px wide) and short
(<400 px tall) viewports keep their existing suppression.

## Validation (2026-12-11, macOS, Node 22.22.2, Chrome)

- `npm run check`: TypeScript and 175/175 tests. `scripts/work-entrance.test.mjs`
  (8 groups) covers:
  - the production gate and source wiring
  - approved frames, anchors and handoff frame
  - the full phase sequence at dt 1/120, 1/60 and .05, with a fixed root, zero
    velocity and exactly one release into `ledgeDangle` using the real
    Relaxation/physics
  - hidden start, clip and removal
  - clipped envelopes, including a seat that is safe while the climb is unsafe
  - every admission rejection reason
  - cancellation in every phase × 4 reasons, with no stale sit-down and inert
    repeats
  - supersession
- `npm run build` passes.
- `npm run test:browser -- --skip-build` passes Home, Work `--production` and
  Home traversal. Production Work now also asserts the first presented state is
  `sit`. It never presents `entrance` and shows no controls or entrance dataset.
  The built chunks contain no panel, `document-world-entrance` event or review API.
- `node scripts/work-entrance-browser.mjs <dev-url>` (real Work page and runtime)
  passes all cases with zero browser/HTTP errors. Per presented frame, it samples
  the actual canvas pixels for:
  - silhouette bounds and text/media/chrome overlap
  - pixels below the divider during clipped phases (always 0)
  - a fixed root, no blank frame and the first visible frame being grip-only
    (≤ 4.5 px tall)

  Cases covered:
  - natural load (layout, scroll, link clickability and one loop unchanged)
  - stepped captures for both facings and 2× DPR
  - real-time 0.25× and 1× recordings
  - scroll mid-climb (moves exactly with the page)
  - offscreen and hidden-tab suspension
  - card hover and font/media reflow
  - DPR change and a full 2× run
  - wide and narrowing resize
  - reduced-motion on/off
  - support removal
  - stale held reading decode
  - panel replay/pause/step/skip/production comparison
  - route departure and return (one loop, same listener count)
  - initial reduced motion
  - 639 × 900 and 1440 × 399 suppression, then growing a short window
  - widths 1024/900/640
- `node scripts/work-world-browser.mjs <dev-url>` passes after the handoff:
  reading, walking, stretching, hanging, drops, central-gutter descent,
  project-border crossing, layout/scroll, dark read, offscreen, reduced motion,
  responsive widths, 2× DPR and route cleanup.
- `scripts/world-reliability-browser.mjs` now waits for the handoff. Its
  scroll-tracking and resize-buffer assertions pass. It then fails at
  `requested is not defined`, and fails identically on unchanged `df7bf26`; this
  is a pre-existing harness defect (missing request-capture variables), not
  addressed here.

Evidence is written to ignored `.screenshots/world-preview/work-entrance/`:
`phases/*.png` (4× crops per phase), `motion-0.25x.html` / `motion-1x.html`
(real-time flipbooks), `motion-*/` frames, `width-*.png` and `results.json`.

At 1440 × 1000 the admitted plan is `document-0` (divider box 250.6, 96,
327.8 × 1), with the root at (414.5, 97) and entrance envelope (−23, −60, 46 × 83).

## Limits and open review

- Visual approval is required: emergence speed, the standing beat before the
  sit-down (climbStand + settle + the native stand ≈ .68 s), and the knuckle
  grip reading at Work's small scale.
- The `climbA` peek is the approved candidate art; its head appears in one frame
  step, as in the Home dock climb.
- An unrelated card hover pauses Work's scheduler for its existing ~180 ms
  coalescing interval. That applies to every Work action and is unchanged here.
- Only the initial placement climbs. A retired climb never re-runs in the same
  runtime by design.
- Headless Chromium on macOS only. Physical devices, Safari/Firefox and subjective
  motion quality still need human review. Production promotion is a one-line
  change to `workEntranceEnabled` and needs explicit approval.
