# Compact Work typography terrain — review implementation

Status: **approved and enabled in production on 2026-12-12, as is.** The user
approved the Architect perch at 0.375 with no vertical title traversal, and
authorized main merge, push and deployment. `WORK_TYPOGRAPHY_PRODUCTION = true` in
`lib/world/typography-terrain.mjs`. Setting it to `false` restores the earlier
policy: the divider world from 640 px up, with compact widths suppressed.
Branch `codex/mobile-work-typography` from `7259cfa`.

**Follow-up:** mobile traversal between titles. The user will design how Ben moves
around Work on mobile before anything is implemented. Do not promote the relaxed
step-off or add new traversal without that design. The findings below are the
starting constraints.

On compact layouts, Ben pulls himself up onto the end of **Architect** in
"Specialist Solutions Architect". He sits through the native sit-down, then lives on
that title: dangling, resting, reading, sketching, stretching and short walks.
No new artwork, platforms, underlines, boxes or layout changes are added.

## Review

```sh
npm run dev
# open http://localhost:3000/work in a phone-sized window (e.g. 402 × 874)
```

Open **Work entrance · dev** (top right). It is the existing panel, extended:

- **Terrain**: automatic (geometry), dividers forced or typography forced.
- **Compact scale**: 0.375 (proposed), 0.42 or 0.5 (the desktop reference).
- **Title perch**: the current role (Architect) or any other title.
- **Contact offset** and **perch inset** in px.
- **Geometry diagnostics overlay**. It draws on the excluded world canvas:
  - title boxes, contact lines (red) and last-word ends
  - sit (green) and walk (cyan) intervals
  - nearby blockers, with the support's glyphs in orange
  - envelope (dashed purple) and exact pose (magenta)
  - route paths, and terrain/owner/stage/route reasons as text
- **Poses on the current title**: Sit, Rest, Read, Sketch, Walk, Stretch.
- **Vertical routes → Check routes from here**. It lists every candidate with its
  rejection reason. Relaxed review candidates have a **Play** button.
- The existing controls: replay, skip, pause/resume, step one 1/120 s frame,
  playback speed (1×/0.5×/0.25×) and Inspect (terrain, contact line, root, frame,
  scale, admission).

Terrain/scale/contact/perch changes apply on **Replay entrance**. The review API
also has `entrance.theme(true)` for the dark actor sheets: the site forces its light
appearance, so they are otherwise unreachable.

## Terrain policy (`selectTerrain`)

| Condition | Terrain | Scale |
|---|---|---|
| Viewport shorter than 400 px | none (unchanged) | — |
| First Experience divider's layout width ≥ 160 px (≥ 192 px when coming from typography) | divider (approved desktop world) | 0.5 |
| Otherwise, settled title surfaces exist | typography | 0.375 |
| Otherwise | none | — |

- The divider width is `offsetWidth`, so its scale-in transform does not affect it.
- The 32 px hysteresis stops resizing near the edge from flickering. Measured
  boundary: about 552 px wide (`width − 392`).
- There is no dead zone. The previously suppressed 552–639 px band now keeps the
  divider climb, and 639 px gets the same approved climb as 640 px.
- Terrain and scale change only while the actor is unplaced. A terrain change retires
  the actor and places it again with the instant seat. The entrance never replays.
- Craft and Home are untouched. The Craft (`quiet`) variant never opts in.

## Typography surfaces (`measureTypography`)

The Work title span carries `data-world-surface="title"`. It also carries a stable
`data-world-surface-id` (`databricks-2025`, `disney-streaming-2024`, and so on, from
company + start) and `data-world-text`. `data-world-perch="primary"` marks the current
role. There are no nested spans. `shuffleLetters` keeps rewriting the same text node.

- **Settled admission:** a title is eligible only when `textContent === data-world-text`
  (the scramble has finished) and no ancestor is fading or transformed. The entrance
  also requires two identical measurements 250 ms apart. The browser test confirms
  that every title had settled before the first climb frame.
- **Lines:** `Range.getClientRects()` returns one surface per rendered line
  (`title:<id>:<line>`). Per-character ranges find the line's last word.
- **Contact line:** the measured x-height top. Baseline = rect top +
  `fontBoundingBoxAscent` (scaled to the rect height). Contact = baseline −
  `measureText('x').actualBoundingBoxAscent` + the review offset. This uses the same
  preloaded `X` webfont. At 402 px the line box is 158–176, the baseline 171 and the
  contact 164.5.
- **Blockers (typography only):** each text node's ink band is baseline −
  ascent … baseline + descent of its measured string. It is not the taller line box.
  The usual 5 px clearance still protects every glyph, but a seated pose fits in the
  24 px gap between rows. Divider terrain keeps line-box blockers unchanged.

## Contact policy

- **Static poses on a title:** only that line's own glyphs are exempt
  (`supportBlockers`). Every typography pose there keeps only feet, seat, dangling
  legs or gripping hands at or below the contact line. Other lines of the same
  wrapped title, company names, dates, links, media and other titles keep their
  clearance.
- **Exact sprite pixels:** typography envelopes use exact atlas alpha with both
  facings and a 1 px antialiasing pad. They do not use the 48 px hit mask. Routes use
  a per-facing occupied profile, one box per 8 atlas rows.
- **Routes:** departure and landing glyphs may touch only slabs inside the lowest
  48 atlas rows (feet, shins and knees: about 42% of the 113-row figure). The torso
  and head never may.

## Entrance on typography

It is the same `createWorkEntrance` phase machine, timing, approved frames, local
canvas clip and native `ledgeSitDown → ledgeDangle`. Additions:

- **Surface wording:** `planWorkEntrance({surface:'title'})`. Divider messages are
  unchanged.
- **Reveal scale:** the reveal offset follows a scale getter, fixed before the climb.
- **Perch:** the body hidden below the contact line has a horizontal extent of
  ±10.1 px at 0.375 (exact below-line alpha, both facings). It is right-aligned with
  the last glyph of the line's last word, so the hidden body is always behind real
  letters, never beside them. At 402 px the root is x 254.5 (viewport) on "e|c" of
  "Architect". The shins dangle in front of the final "t" and just past it. That is
  the limited leg overlap.
- **Fallbacks, in order:**
  1. Nearby contacts on the same line (2 px steps, still behind the letters)
  2. Other lines and titles in view
  3. An instant seat on any safe title
  4. Otherwise, no actor

  Reasons are shown in the panel.

Stepped capture at 402 × 874 at 3× (388 steps):

- The root is fixed, and the first visible frame is only the knuckles.
- There are no blank frames after that, and no pixel below the contact line in
  clipped phases.
- No actor pixel covers any non-support glyph. Exactly one handoff.

## Scale

0.375 is proposed. At 402 px the rows are 43 px apart (baseline to baseline).

| Pose | 0.375 | 0.42 | 0.5 |
|---|---:|---:|---:|
| Standing height | 42.4 | 47.5 | 56.5 |
| Seat above contact / legs below | 27 / 13.5 | 30.2 / 15.1 | 36 / 18 |
| Seat on a lower title (between rows) | most of the title | an 11 px sliver before the date | none |

All three fit the Architect perch, which has open space above it (see `scale-*.png`).
Only 0.375 lets Ben sit along lower titles. 0.42 and 0.5 remain review options. Walk speed
already scales with `world.scale`, so the apparent speed is consistent. The canvas
keeps its existing 2× DPR cap.

## Autonomy (typography)

- **Choices:** irregular, longer quiet periods. Seat holds are 18–40 s.
  - read 20% (25–60 s) · sketch 14% (30–70 s) · rest 22% (20–40 s)
  - otherwise, when standing is safe: walk, stretch, or rarely a strictly certified
    descent
- **Cadence:** reading/sketching use the shared `ReadingCadence`/`SketchCadence`. The
  world step advances them, and the renderer only reads the frame. The book or
  sketchbook is always put away while seated (`readPutAway`/`sketchPutAway`).
- **Standing:** standing from a seat uses `ledgeStandUp`. Sitting from standing always
  uses the native `ledgeSitDown` after walks, stretches and landings. Only the initial
  instant placement appears seated.
- **Walks:** these are short and proportionally scaled, along "Solutions Architect"
  (walk interval at 402 px: 97.6–234.6 local). Lower titles allow seats only. Standing
  there would cover the row above, so autonomy never stands or walks there.
- **Excluded:** no birds, hanging, long jumps, project-card traversal, dock
  interaction, audio or new artwork on typography.
- **Simulated soak:** 8–12 simulated minutes at 402 px ran sit, rest, read and sketch
  (with cadence frames and put-aways), plus walks, stretches and native
  stand-up/sit-down. There were no retirements or errors.

## Vertical traversal: findings

**Autonomous vertical traversal is not enabled. No route certifies under the strict
policy at any width tested (320–548 px).**

- **Downward:** the route is the native edge fall when walking off the end of a title,
  trialled at 1/120 s with exact profiles.
  - At walk speed, the torso passes the departed last glyph about 4 px past the edge
    while the feet are only about 9 px down. That fails torso clearance.
  - At ≥ 430 px a **review-only candidate** certifies Databricks → Senior ML Platform
    Engineer. It lets the body pass only the departed line's final 20 atlas px
    (7.5 px), with no clearance, during the step-off.
  - The candidate's standing landing frame puts the head about 3.4 px from the final
    "t". It plays wake → walk → drop → land → native sit-down onto "Engineer"
    (`step-440-*.png`).
  - At 402 px even the candidate fails, because the date is too close. Candidates are
    computed in development only. Autonomy never uses them.
- **Upward:** approved hang frames (`grip0`) put the feet 135 atlas rows below the
  hands, which is 50.6 px at 0.375. Rows are 43 px apart, so grabbing the title above
  would push the feet 7.6 px through the lower title. No approved standing reach or
  jump-to-grip pose exists, and the mantle clips are calibrated for 42-unit obstacles.
  Upward climbs are rejected with this reason, and no candidate is played.

A lower title can still be reviewed with **Title perch** or the Sit review. Its seat
clears the row above. Approving the relaxed step-off would let Ben descend once and
then stay seated on that title, because there is no way back up.

## Lifecycle

These reuse the existing document-world paths:

- **Resize, orientation, DPR, font/media load:** remeasure, keep a valid support,
  otherwise retire safely.
- **Terrain changes:** retire and re-place, never replay.
- **Offscreen or behind navigation:** the scheduler stops. Hidden tabs stop it too.
- **Reduced motion:** one still seat, no climb or loop.
- **Route departure:** one disposal. A returning route climbs once.
- **Theme:** decode, then commit.
- **Stale async:** reading/sketch/expression loads are fenced by `intent`. The test
  checks that a superseded read never starts.
- **Active routes:** each frame and each remeasure is checked against the exact pose
  and is recertified from the current physics state.

## Layout finding (independent of the character)

The Experience rows have a 394 px minimum content width, so 320/375/390 px viewports
scroll horizontally (scrollWidth 394). Hiding the world canvas gives the same
measurement, so the character does not cause this. It was already recorded in
[WORK](WORK.md). No layout change was made. The smallest correction would be
`flexShrink: 1; minWidth: 0` on the title span, which wraps long titles only below
394 px. Wrapped titles are supported (one surface per line, with fallbacks). This
change is a visual design decision and needs approval.

## Validation (2026-12-12, macOS, Node 22.22.2, Chrome)

- **`npm run check`:** TypeScript and 195/195 tests. The new
  `scripts/work-typography.test.mjs` has 12 groups, covering:
  - the gate and wiring
  - terrain hysteresis and forced modes
  - exact facing boxes and profiles
  - support exemption and clearance between rows
  - route contact rules
  - perch, fallback and letter containment
  - title admission wording (divider wording unchanged)
  - the entrance scale getter
  - upward rejection at all candidate scales
  - real-physics step certification (strict rejection, relaxed candidate, blocked
    landing, unseatable landing, miss, trial isolation)
  - single scheduler/loop and the review-only relaxation
- **`npm run build`:** passes. Production chunks have no
  `document-world-entrance`, panel, diagnostics, probe or review API. The only
  `__documentWorld` reference is the existing `delete` in dispose.
- **`npm run test:browser -- --skip-build`:** passed Home, Work `--production` and Home
  traversal on the second run.
  - Review checkpoint: production Work suppressed 390 px (flag off). After promotion
    the production smoke test expects the still seated title pose at 390 px instead.
  - The first run failed the timing-sensitive Home landscape sketch-coverage assertion
    (`world-home-browser.mjs:114`). Home is unchanged. The immediate rerun with no code
    change passed.
- **`node scripts/work-typography-browser.mjs <dev-url>`:** passes. It checks:
  - initial 402 × 874 at 3× load and settled-text admission
  - natural climb (one entrance, one handoff, root on the contact, perch on the last
    word)
  - layout, overflow and scroll parity with the canvas hidden; link clickability;
    one loop
  - stepped climbs at 3× and 2× DPR
  - 1× and 0.25× real-time flipbooks
  - poses, cadences and stale reads
  - route reports and diagnostics
  - scale comparison and dark sheet
  - the 440 px review step candidate, with per-step pixel checks against non-contact
    text
  - wrapped-title fallback
  - orientation and hysteresis, with no replay and scale set only while unplaced
  - widths 320/375/390/402/430/440/639/640/720/900/1440
  - short-height suppression and reduced motion
  - offscreen suspension, route departure/return and listener parity
  - zero browser/HTTP errors
- **`node scripts/work-entrance-browser.mjs` and `work-world-browser.mjs` (dev):** pass.
  The dev assertions that encoded the old compact dead zone now expect divider terrain
  at 620/639 px and typography at 390/320 px. Short-height suppression and every
  production assertion are unchanged.
- **Desktop before/after:** the divider climb was captured step by step from an
  untouched `origin/main` export and this branch, at 1440/1024/900/720/640 px. The
  actor-pixel sequences are identical (27 distinct frames each, same support and
  root). See `desktop-<width>-before|after.png`.

**Performance (dev server, Chromium, 4× CPU throttling):**

- Neither 402 px typography nor 1440 px dividers produce long tasks over 8 s of
  steady state.
- At load, typography adds one ~96 ms long task (about 24 ms unthrottled) at first
  placement. That is the one-time exact-alpha scan of the needed frames. It is cached
  per runtime and rebuilt only on theme change.
- The route report computes in about 8 ms.

These are environment-specific observations, not budgets.

Evidence is in ignored `.screenshots/world-preview/work-typography/`:

- `architect-seated.png`, `phone-402-seated.png`
- `phases/*.png`
- `entrance-1x.html`, `entrance-0.25x.html`
- `pose-*.png`, `scale-*.png`
- `theme-dark-sheet.png`, `theme-light-sheet.png`
- `lower-title-seat.png`, `phone-402-*diagnostics.png`
- `step-440-*.png`, `wrapped-title.png`, `reduced-motion.png`
- `width-*.png`, `desktop-*.png`
- `results.json`

**Not validated:** physical iPhone/Android devices, Safari/WebKit and Firefox, iOS
browser-chrome collapse on real hardware, and subjective motion approval. The
headless captures use Chromium device emulation only.

## Open decisions

1. Mobile traversal between titles: to be designed by the user (follow-up). The
   relaxed step-off stays review-only until then.
2. Whether to fix the pre-existing < 394 px Experience overflow by wrapping the
   title.
