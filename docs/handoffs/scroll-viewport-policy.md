# Scroll synchronization & viewport policy — handoff

Branch `codex/scroll-viewport-policy`, base `0584b38` (main, including the merged
post-release lifecycle hardening). Reviewed by the user and authorized for main merge, push and deployment on 2026-12-14. No
artwork, manifests, frozen vendor modules, release gates, retention budgets or
saved-scene formats changed. This is a technical correction with no alternate
product behavior, so no `*_PRODUCTION` gate was added; rollback means reverting
the branch.

## Root cause (Work)

Work painted Ben on a `position: fixed` viewport-sized canvas, offsetting each
paint by the container's `getBoundingClientRect()`. Chromium (and Safari) scroll
on the compositor thread: a wheel/touch scroll is presented before the main
thread runs the scroll handler and the next rAF repaint. In those frames the
document has moved and the canvas still shows the previous offset, so Ben is
drawn away from his divider by the scroll delta. Programmatic `scrollTo` is
synchronous on the main thread and showed no separation, which is why earlier
DOM-geometry assertions could not see it. Geometry was not stale: support/
blocker measurement was already container-relative and correct.

Reproduced with real presented frames (CDP screencast; actor head row tracked
against the compositor's own `scrollOffsetY`), 1440×900, DPR 1, production
builds of `0584b38` and the branch:

| Scroll input | main: max separation (frames > 1 px) | branch |
|---|---|---|
| Rapid wheel reversals | 120 px (42 of 181) | 0 px (0) |
| Slow wheel | 10 px (32 of 181) | 0 px |
| Continuous wheel, 30 ms main-thread load per frame | 14 px (48 of 102) | 0 px |
| Trackpad-like ramped deltas | 18 px (32 of 149) | 0 px |
| Programmatic `scrollTo` | 0 px | 0 px |
| Phone compact perch, touch flings (per-frame DOM registration) | — | 0 px over all samples |

## Decision: document-anchored actor layer (option B)

`DocumentWorld` now renders Ben through a transparent canvas positioned
`absolute` inside the Work content container and moved by `transform` in
container coordinates, so native scrolling carries it with the dividers and
titles. The runtime stays authoritative for physics, animation, support, scale,
registration, activities, autonomy and entrance; the layer is placement only.

- Size: the container's width by the union of every pose envelope the renderers
  can paint at the current scale (sit, walk, rise, hang, flight, entrance climb,
  sit-down, stretch, every read/sketch/put-away/look frame) + 12 px padding,
  following the actor root vertically and clamped inside the container (no
  overflow). `anchoredLayer()` in `document-geometry.mjs`, unit-tested.
- Allocation only while placed; 0×0 before placement, while suspended and after
  disposal (unchanged lifecycle contract).
- Birds stay viewport-relative on a separate fixed strip (`data-document-world=
  "work-sky"`), allocated (innerWidth × 80 px) only while a flock is actually in
  view. Same scheduler, same `draw()`: no second loop or simulation.
- A pure scroll does not repaint, remeasure or move Ben. The scroll listener only
  recomputes offscreen/chrome-occlusion/sky state and calls `sync()` when that
  state changes. A height-only viewport resize (mobile browser chrome) no longer
  remeasures geometry; width/DPR/terrain changes still do. Container reflow keeps
  reporting through the existing ResizeObserver/MutationObserver/font paths.
- Scheduler frames repaint only an actor that can advance (or a moved layer);
  offscreen actors keep their last pose in the document, so a returning actor is
  already attached in its first visible frame. No catch-up, replay or relocation.

Option A (better repaint coordination) cannot beat compositor scrolling by
construction. Option C (CSS-translated sprites) would duplicate frame selection,
clipping and registration outside the approved renderers. Full-document canvases
were rejected for memory.

Canvas memory (backing estimate, RGBA):

| Viewport | main (viewport canvas) | branch (actor layer) |
|---|---|---|
| 1440×900 DPR 1 | 1440×900 = 4.94 MiB | 672×157 = 0.40 MiB |
| 1440×1000 DPR 2 | 2880×2000 = 21.97 MiB | 1344×314 = 1.61 MiB |
| 402×874 DPR 3 (compact, DPR capped at 2) | 804×1748 = 5.36 MiB | 708×242 = 0.65 MiB |
| Birds (transient, desktop only) | (shared canvas) | 1440×80 DPR 1 = 0.44 MiB, only while a flock is visible |

Scroll-triggered repaints of a still actor (40 visible scroll steps, reduced
motion): main 28, branch 0.

## Home viewport containment

Baseline findings: at ordinary sizes Home's document already fit the viewport,
but root overscroll was `auto` (macOS/iOS rubber-banding), heights below the
world's 400 px minimum scrolled the scene by up to 40 px, and on touch devices a
scroll attempt on the scene canvas was a `pointerdown` that interrupted the
first-visit welcome (it jumped straight to autonomy).

- `_app.tsx` sets `main[data-scroll-policy]` from the **active route**
  (`contained` only for `/`; `/dev`, archive, Work and Craft are `document`). It
  is server-rendered, so it never depends on the retained Home being mounted.
- `globalStyles`: `html:has(main[data-scroll-policy="contained"])` gets
  `overscroll-behavior: none` (html and body) and, at `min-height: 400px`,
  `overflow: hidden`. Below 400 px the deliberate fallback keeps vertical
  scrolling so the ground and intro are never clipped. No wheel/touch listeners
  are intercepted; pinch-zoom (`touch-action: pan-y pinch-zoom` on the canvas),
  keyboard and focus are untouched.
- Touch input on the Home canvas (and the welcome's document-level interruption)
  now acts on a release within 10 px; a moved or browser-cancelled touch is a
  scroll/zoom attempt, not direct interaction. Mouse, pen and the scenery editor
  are unchanged and immediate. Navigation, pagehide, keys, reduced motion, hidden
  tabs, visual-viewport changes and dock geometry changes still interrupt or
  reflow. In the short-viewport fallback a real document scroll is a geometry
  change for the dock presentation (safe settle), like a visual-viewport scroll.

## Validation (this branch)

- `npm run check`: 250/250 (typecheck, unit, artwork/vendor integrity), including
  new `anchoredLayer`, scroll-wiring and route-policy tests.
- New `scripts/scroll-policy-browser.mjs` (production suite): rendered-frame
  attachment for five scroll patterns, zero scroll repaints, offscreen sleep and
  in-place return, chrome-height change, resize while scrolled at DPR 2, reflow
  while seated, Craft round trip with retained Work; phone compact perch under
  touch flings; Home wheel/horizontal/programmatic and mobile touch attempts
  throughout the welcome (scene never moves, welcome completes through the dock
  and petting); Home → Work/Craft scrolling with Home retained; scrolled Work →
  Home origin; back/forward; browser zoom; chrome resize; orientation; short
  landscape fallback; reduced motion. Passed twice in the managed runner. Run
  `--report-only` against main: Work attachment, repaint and backing assertions
  fail as expected.
- Managed `smoke`, `production` and `development` suites: see the final report in
  the session handoff; updated expectations only where they encoded the old
  viewport-sized canvas (layer size/position mapping, sky strip inventory).
- `world-home-welcome-browser` (dev server): candidate 3/3. The same Work → Home
  assertion (line 76) also fails intermittently on untouched main (1 of 2): it
  reads the canvas when `pathname` flips, before the resume layout effect. That's
  an existing dev-only test race and was left unchanged.

## Limitations / remaining

- Chromium only (headless, desktop and emulated mobile). No WebKit/Safari or
  physical iPhone run was possible here. Headless does not render macOS/iOS
  rubber-banding, so `overscroll-behavior: none` is verified as computed style,
  not visually. iOS Safari ≥ 16 supports it; `:has()` needs Safari 15.4 / Chrome
  105 / Firefox 121. Older browsers keep today's behavior.
- Touch taps on Home act on release instead of press (more reliable than a
  scroll-ambiguous press; please confirm on a device).
- A physical iPhone check (rubber-banding, tap-on-release) is still recommended after deployment.
