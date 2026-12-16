# Graphite seated clean silhouette v2.0.6

Status: light-theme refinement approved by the user and authorized for main merge, push and
deployment on 2026-12-15. Dark-theme equivalents were not adopted (see Open items).

## Approval and scope

Visual approval for the light-theme artwork was given through the standalone
animation labs (final: `graphite_continuity_lab_v2_0_6.html` in the external
handoff package `graphite-seated-v2.0.6-handoff`, not committed). The
refinement removes the dark wedge beneath the seated thigh and behind the dangling legs,
plus residual protruding contour pixels, preserving leg separation, identity,
proportions and graphite texture.

| Atlas | Frames | Changed alpha pixels |
|---|---|---:|
| `graphite/atlas.webp` | `ledgePose`, `dangle0–7` | 782 |
| `traversal/atlas.png` | `seat0`, `read1–5`, `sketch1–5` | 913 |

Unchanged: every RGB value, all other decoded pixels, atlas/frame dimensions and
coordinates, seat/ledge anchors, manifests, cadence, traversal and the legacy
Relaxation atlas (its simpler seated art lacks the wedge). Standing, walking,
crouching and the seated transition frames (`sit`, `seatPocket1/2`, `readClosed`,
`sketchClosed`) are standing/stepping poses with no wedge and are untouched.

## Method and decoded-pixel audit

The package's guarded patcher (Pillow 13, NumPy 2.4, isolated venv) passed its
preflight against the current checkout (source file hashes equal to the package's
baseline), applied, and a second dry run reported zero pending changes. An
independent audit then decoded before and after atlases and confirmed, per atlas:
identical dimensions and RGB; changes confined to the target tiles and strictly
reducing alpha; per-frame before/after RGBA hashes equal to `patch.json`; light
tiles identical to the approved PNG tiles; decoded atlases identical to the
package's reference atlases; no other manifest frame overlaps a changed pixel.
WebP files are byte-identical to the reference; PNGs differ only in compression
(decoded pixels identical; no colour chunks before or after).

| File | Before SHA-256 | After SHA-256 | Bytes |
|---|---|---|---|
| `graphite/atlas.webp` | `9d917457…4e79` | `54f53ddc…36db1` | 445538 → 445170 |
| `traversal/atlas.png` | `fe99c418…1c44` | `e3bdfb65…99dc` | 241487 → 217343 |

Only the affected entries in `ARTWORK-INTEGRITY`, `ASSET-INVENTORY`,
`SUPPORTED-ASSETS` and `TRAVERSAL-ASSETS` were updated, each recording
`previousSha256` and `revision`; no assertion was relaxed.

## Validation (2026-12-15)

- `npm run check`: typecheck + 280/280 tests pass.
- `npm run build`: passes.
- `npm run test:browser -- --skip-build --only=world-home-traversal-browser,work-world-browser,craft-sketchbook-browser,creative-studio-browser,creative-refinement-browser`:
  5/5 pass (seated sequences sit → cadence → put-away → stand → walk, Work seat,
  Craft actor contact, motion studio and sandbox).
- Runtime draw-call capture (hooked `drawImage` on the real pages) confirmed the
  served atlases carry the new hashes and that all 20 refined poses are drawn from
  them: Work and Craft (both facings, production), public motion studio
  sequences and world sandbox (production), Home coastal (left) and alpine (right)
  through the development review API. Enlarged captures show no residual wedge,
  stray contour or seat-contact change; the live irregular read/sketch cadence and
  in-seat read → sketch switch draw consistently.

## Open items

- Dark variants: the package's matching dark masks passed pixel integrity and were
  briefly committed, but the user chose not to adopt them; `atlas-dark` files keep
  their original hashes. Production renders light sheets only. Re-apply with the
  package patcher only after separate dark-theme visual approval.
- `public/craft/previews/motion.webp` (static Craft shelf preview captured before
  this change) still shows the old wedge; regenerating it with
  `scripts/capture-craft-previews.mjs` is a separate visual decision.
