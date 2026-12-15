# Graphite: creative studio & public playground (Phases I–II handoff)

**Historical checkpoint, reconciled during Phase II.5 (2026-12-15):** this work
was subsequently committed as `7abe52d` and merged into main as `3a5a453`.
The current origin/main was inspected, not assumed from this handoff. Public
directory/world/motion routes returned 200 and live Craft included playground
links; that is route/content evidence, not identification of an exact deployed
commit. The authorization/unshipped statements below describe the earlier
checkpoint. See [continuation](creative-experience-refinement.md).

Branch `codex/creative-studio-playground`, base `19e5f26` (main). Local only:
nothing is committed to main, pushed, merged or deployed. The user reviewed the
work on 2026-12-15 and chose Candidate A for the Craft entrance (production
behavior behind the new `CRAFT_ENTRANCE_PRODUCTION` gate); B stays
development-only. No sprite/manifest bytes, frozen vendor modules, generative
algorithms, canonical seeds, saved-scene formats or retention budgets changed;
the only new release gate is `CRAFT_ENTRANCE_PRODUCTION`.

## Outcome

| Milestone | Status | Notes |
|---|---|---|
| 0 Audit and baseline | Complete | Branches, archives, `/dev` boundaries, storage/route ownership audited; untouched baseline build measured |
| 1 Craft foundation | Complete (pending visual review) | Contents line, exhibit shelves, unchanged studies |
| 2 Playground directory and legacy exhibits | Complete (pending review) | Directory, ASCII worlds, generative lab, Buddy Run return |
| 3 World sandbox | Complete (pending review) | Shared runtime, isolated scene store, reset |
| 4 Motion studio | Complete (pending review); climb deferred | 12 Ben and 8 Andy actions; supported climbing needs certified obstacle geometry |
| 5 Craft entrance candidates | Complete; A approved | A ships behind `CRAFT_ENTRANCE_PRODUCTION`; B review only |
| 6 Integrated validation | Complete with stated limits | See Validation; WebKit/physical devices not measured |
| Phases III–V | Deferred (context only) | No `/craft/graphite` page or placeholder was published |

### Craft (`/craft`)

- The approved sketchbook is unchanged above the fold apart from one quiet
  contents line under the introduction: `studies · worlds · motion · experiments
  · playground →` (anchors, then the playground). The introduction copy is kept.
- After the 18 studies (same curation, numbering `01`–`18`, seeds and routes,
  pinned by a test), three shelves follow in the same heading/hairline rhythm:
  **World-building** (Graphite world), **Motion studies** (motion studio) and
  **Experiments** (ASCII worlds, Buddy Run). Each entry pairs a static preview
  (2:1 with its annotation, alternating sides; stacked on phones) with
  `title →` and a one-line note. A closing line repeats the playground link.
- Shelf hairlines are decorative (no `data-platform`): Ben keeps the one
  approved support near the top. Previews are lazy, multiply onto the study
  frames' `$gray2` tone and start no runtime.

### Playground (`/craft/playground`)

`Playground` / *A place to experiment with the things I’ve made.* Five numbered
editorial rows: the first exhibit leads at column width, the rest alternate a
half-width preview with its annotation. Only titles are keyboard links (previews
repeat them for pointers, `aria-hidden`, `tabIndex=-1`); each row has the
preview's text alternative for screen readers. Nothing on the directory
initializes an engine (zero canvases, zero sprite requests, measured).

| Exhibit | What a visitor can do |
|---|---|
| Graphite world | Beach or alpine; arrange (drag, add cloud/driftwood/dune grass or rock/grass, scale, flip, remove, keyboard editing); pause; reset; Ben and Andy live as on Home; ambience through the existing Dock sound consent |
| Motion studio | Ben: idle, walk, run, jump, wave, greet, think, stretch, sit, sleep, read, sketch. Andy: idle, wag, walk, run (trot), sit, sleep, play bow, stretch. Play/pause, replay, 1×/½×/¼×, facing. Reading and sketching sit on a hairline ledge fixture (the seated frames need elevated support) |
| ASCII worlds | The original landscapes, effects (clouds/rain/stars), worlds, add/remove buddies, drag buddies, keyboard 1–n and [ ], the hidden game buddy that opens Buddy Run |
| Generative lab | Published families only, each study's canonical seed, new seed (or click the artwork), pause/resume, shareable `?study=&seed=` URL, *open full view* (the existing study page, with PNG export) |
| Buddy Run | Unchanged game at `/play`, plus `← playground` (hidden during a run, with the Dock) |

## Architecture and boundaries

Route map (Next.js Pages Router; static routes take precedence over
`/craft/[slug]`; `RESERVED_CRAFT_SEGMENTS` = `playground`, `graphite`, tested
against every study slug):

```text
/craft                           Craft sketchbook + shelves
/craft/[slug]                    18 study views (unchanged)
/craft/playground                directory (document route)
/craft/playground/world          sandbox      (isolated)
/craft/playground/motion         motion       (isolated)
/craft/playground/ascii          ASCII worlds (isolated)
/craft/playground/generative     lab          (document route)
/play, /archive/ascii, /archive/density, /dev   unchanged routes
```

- **Content model.** `lib/data.ts` keeps studies and collections. Interactive
  work is a small typed list in `lib/exhibits.ts` (`exhibits`, `craftShelves`,
  `composeShelves`, `PLAYGROUND_PATH`, `RESERVED_CRAFT_SEGMENTS`) used by both
  Craft and the directory: metadata only, no registry/runtime/event bus. It is
  separate from `lib/data.ts` so Work and study bundles carry none of it.
- **Route isolation.** `ISOLATED_ROUTES`/`isolatesEnvironments()` in
  `lib/route-retention.mjs` extend the `/dev`/`/archive` policy to the world,
  motion and ASCII exhibits: arriving disposes retained Home/Work and releases
  the Craft artwork pool, so only one world (or atlas owner) exists. The
  directory, lab and Buddy Run are document routes with normal retention.
  Exhibits are never retained (dispose on exit), so no new budget or lifetime.
- **Sandbox capability boundary.** `sandboxFeatures()` (`traversal-config.mjs`)
  admits Home's living policy and traversal, `dockWelcome` mode without
  autoplay (no perch needed, no claim read or consumed), no `homeWelcome`, no
  `previewStudio`. The editor APIs were already production code; only the
  public shell (`WorldSandbox.tsx`) exposes them. `/dev`'s studio, inspectors and
  `canvas.__worldPreview` remain compile-time development-only.
- **Persistence isolation.** `createWorld({sceneStorage})` is the one adapter
  change in `runtime.mjs`: layout load, save, coastal-migration check and flag
  use the injected store (Home omits it: unchanged behavior). The sandbox store
  (`lib/world/sandbox-storage.mjs`) is the `sack.playground.world.v1:` namespace
  in sessionStorage (memory fallback): bounded to the runtime's fixed keys,
  per tab, cleared only by reset. Home's layout, migration flag and welcome
  claim were byte-identical after edit/reset in the browser check.
- **Motion studio.** `lib/world/motion-studio.mjs` composes the frozen physics
  World, Relaxation, GraphiteRenderer, ExpressionController/Renderer, Companion
  and DogRenderer, BowController (`configuredBow` defaults) and
  `createQuietActivities` (seeded cadences). Frames, timing and strides come
  from the manifests; nothing is copied or interpolated. Packs load per action
  (base Ben → expression / reading / dog / bow). One fixed-step scheduler; speed
  is its `timeScale`; pause stops it; replay resets the take and the seed; a
  hidden tab stops it; the canvas is bounded to the stage at ≤ 2× DPR and zeroed
  on dispose. `motion-catalog.mjs` is plain data, so the page shell loads no
  vendor code before mount.
- **ASCII.** `AsciiControls.tsx` holds the archive's control rows verbatim
  (plus `aria-pressed`/labels); `/archive/ascii` and the exhibit share it. The
  exhibit uses its own introduction (not the old homepage copy), does not touch
  `body` styles or archive localStorage, and under reduced motion waits for an
  explicit start (SignalField has no reduced-motion mode).
- **Previews.** `public/craft/previews/*.webp` (960×600, 4–103 KiB) are
  screenshots of each exhibit's own canvas with chrome hidden, produced by
  `scripts/capture-craft-previews.mjs` against the running site: coastal
  sandbox (living scene, not byte-deterministic), motion studio (Ben
  sketching on the ledge), ASCII nature scene, `curl-flow-i` at its canonical
  seed in its full view, and the arcade launcher. No artwork was edited or
  composited; regenerate and review visually before replacing them.

## Craft entrance

**Decision (2026-12-15):** the user chose Candidate A, *arriving at the studio*.
Production resolves to `'arrive'` through `CRAFT_ENTRANCE_PRODUCTION=true`
(`lib/world/craft-entrance.mjs`, registered in `scripts/feature-governance.mjs`);
`false` restores the instant seat. Candidate B was not chosen: its module and the
review panel are excluded from production chunks and remain for development
review only (remove them if B is rejected outright).

| | A · Arriving at the studio | B · Drawn into existence |
|---|---|---|
| Sequence | Approved Work climb (`grip0 → climbA–D → climbStand → stand`), clipped at the hairline's real bottom edge at the far (right) end of the clear corridor; walks ~120 px with the approved walk; native `ledgeSitDown → ledgeDangle`; sketching after 1–2 s | Approved `ledgeDangle` seat at the usual place; 0.25 s settle, 1.8 s sketch-in, 0.9 s held seat; then sketching |
| Assets | Graphite climb, walk and ledge frames (unchanged) | Same seat frames; Home's `environment-transition.mjs` stamp recipe (upward `trees` columns) and paper grain; a 16 % underdrawing of the same frame |
| Geometry | `planWorkEntrance(surface:'craft')`: clipped envelope clear of heading/count text, viewport and chrome; walk lane certified on the same hairline | Seat envelope only |
| Final frame | Native draw | Native draw (mask removed; unit-tested) |
| Fallback | Unsettled hairline, no corridor, no lane, reduced motion, < 640 px → approved seat | Reduced motion, < 640 px → approved seat |

Claim policy: once per tab session (`sack.craft.entrance.v1` + module guard),
like the Home welcome. Navigation away disposes the runtime mid-entrance;
a geometry change retires and re-seats instantly. Both run on Craft's single
shared frame scheduler. Candidate A reuses the Work climb, so it is the
"physically supported" candidate; the hairline is bounded by text at both ends,
so no walk-in path exists without changing the layout. The optional "emerging
from the sketchbook" candidate was not built: the approved frames have no
page-edge contact geometry.

Production check: `creative-studio-browser` asserts the first visit passes
through the entrance and ends seated on the measured hairline contact, the claim
is recorded and a revisit is seated at once. Review: `npm run dev`, open `/craft`
on a desktop-width window, expand **Craft entrance · dev** (top right), pick a
mode, **Replay arrival**. Pause,
Step and ¼× speed allow frame inspection; *Reset session claim* lets a reload
replay the chosen candidate. Page captures for the other surfaces:
`node scripts/creative-studio-browser.mjs <url> --captures` writes them to the
ignored `.screenshots/world-preview/creative-studio/`.

## Validation (2026-12-15, macOS, Chromium via the managed runner)

- `npm run check`: typecheck clean, 272/272 (258 existing + 14 in
  `creative-studio.test.mjs`). Sprite/vendor integrity unchanged.
- `npm run build`: passes. First-load JS vs untouched baseline `19e5f26`:
  `/` 138 = 138 kB, `/work` 153 = 153, `/craft/[slug]` 146 = 146, `/archive/ascii`
  143 = 143, `/play` 139 → 140, `/craft` 146 → 149 (contents line and shelves),
  `/dev` 148 → 149. New: directory 144, generative 148, motion 146, ASCII 145,
  world 152 kB. Production chunks contain no candidate panel or reveal code.
- `npm run test:browser -- --skip-build` (smoke): 9/9 pass, including the new
  `creative-studio-browser`. Its first run failed twice on its own request
  assertions (the Craft actor's late atlas loads; Blink's memory cache hiding
  a repeated dog atlas); the check now waits for the actor and measures pack
  admission in a fresh, cache-disabled document. No product change was needed.
- `--suite=production --only=world-preview-production-browser,craft-lifecycle-browser,runtime-retention-matrix,performance-lifecycle-browser`: 4/4 pass.
- `--suite=development --only=work-entrance-browser,work-typography-browser,feature-isolation-browser,world-customization-browser`: 4/4 pass.
- Not run: `scroll-policy` (no scroll/viewport code changed), the dock
  production check, other development subsystem checks, the extended soaks,
  WebKit and physical devices. `home-startup-browser` timing profiles were not
  re-measured: Home's bundle is unchanged and its runtime change is the
  injected-store indirection (default path identical); the startup regression
  in smoke passed.
- Entrance candidates: filmstrips of A (normal speed) and B (¼×, zoomed) on the
  real `/craft` page in development, inspected frame by frame: climb clipped at
  the hairline, no text overlap, walk on the line, native sit-down; B resolves
  to the native frame.

## Performance

`scripts/creative-studio-metrics.mjs`, production builds on one Mac, headless
Chromium (GPU disabled), fresh document per sample, HTTP cache disabled, no
throttling, 3 samples, medians. Readiness is a DOM/canvas marker polled every
25 ms (not compositor presentation). Long tasks over 4 s after readiness; rAF
over 2 s.

| 1440×900 | Baseline | Candidate |
|---|---|---|
| Craft visual / interactive | 101 / 18 ms | 95 / 16 ms |
| Craft transfer (sprites) | 1145 KiB (680) | 1149 KiB (680) |
| Craft artworks initialized / animating, backing | 4 / 1, 1.65 MiB | 4 / 1, 1.65 MiB |
| Craft long tasks, rAF/s | 0 ms, 60 | 0 ms, 60 |
| Buddy Run visual, transfer | 79 ms, 465 KiB | 84 ms, 471 KiB |

| Candidate exhibits, 1440×900 | Visual / interactive | Transfer (sprites) | Canvases / backing | rAF/s | Long tasks |
|---|---|---|---|---|---|
| Directory | 59 / 24 ms | 603 KiB (0; ≈160 KiB previews) | 0 / 0 | 0 | 0 |
| Graphite world | 228 / 243 ms | 2668 KiB (2128) | 1 / 4.94 MiB | 60 | 0 |
| Motion studio | 126 / 153 ms | 930 KiB (443) | 1 / 0.72 MiB | 60 | 0 |
| ASCII worlds | 79 / 72 ms | 479 KiB (0) | 1 / 4.94 MiB | 60 | 0 |
| Generative lab | 89 / 89 ms | 475 KiB (0) | 1 / 1.20 MiB | 60 | 0 |

390×844 (DPR 3, mobile emulation): Craft 100 → 93 ms visual, 464 → 469 KiB,
5 artworks (3–4 animating, sampling noise), no sprites (actor suppressed);
directory 27 ms, 603 KiB, no canvas; world 223 ms, 5.02 MiB backing; motion
150 ms interactive, 1.25 MiB backing (DPR capped at 2).

Interpretation: no Craft, Home, Work or study regression is attributable to
this work (bundles equal; Craft workloads identical; the directory is inert).
The world sandbox costs what Home costs (same runtime and assets), but only on
its own isolated route. Remaining bottlenecks are unchanged known limits:
CPU-bound attractors (off-thread computation is Phase IV), and the directory's
lazy previews being fetched within Chrome's lazy-load distance on short pages.

## Known limitations and follow-ups

- The user reviewed the implementation ("looks great") and chose the Craft
  arrival on 2026-12-15. Commit, merge, push and deployment are not yet
  authorized.
- Arrival validation after promotion: `npm run check` 272/272; production
  build; `--only=craft-sketchbook-browser,craft-lifecycle-browser,creative-studio-browser,work-world-browser` 4/4 pass.
- Buddy Run: touch users still cannot pause, and a hidden tab skips but does not
  pause a run (pre-existing game behavior, not changed).
- SignalField has no reduced-motion mode; the exhibit only defers it.
- Craft artwork still animates under reduced motion (existing proposal).
- Motion studio: supported climbing, leaning, petting and fetch are not offered
  (they need certified obstacle geometry or two placed actors).
- No WebKit/Safari or physical-device measurements; ambience audio not reviewed
  on devices.
- Generative lab parameter editing (Phase IV), `/craft/graphite` (Phase III),
  and Phase V experiences are deferred.
