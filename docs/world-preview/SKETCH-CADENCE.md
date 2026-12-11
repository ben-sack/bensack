# Seated sketching cadence

Status: **approved and shipped**. Pacing was visually approved and release authorized on
2026-12-11 (branch `codex/sketch-cadence`, base `beac129`).

## Cause

`readingAnimations` defines `sketch` as the manifest clip
`sketch1 sketch2 sketch3 sketch5 sketch4 sketch5 sketch3` at 1.5 fps, looping. Before this
change, `createQuietActivities` created a `ReadingCadence` only for `read`. Its renderer
override, `tick` and `snapshot` handled only reading, so sketching replayed the full clip.
Ben looked outward (`sketch4`) every 7 / 1.5 ≈ 4.67 s, about 385 times in 30 minutes.

## Approved poses (measured, unchanged)

Pixel comparison of the approved atlas frames (threshold 40 summed RGBA):

| Frame | Role | Evidence |
|---|---|---|
| `sketch1` | Head down, pencil on page; resting/studying | `sketch3` is pixel-identical |
| `sketch2` | Drawing stroke | Differs from `sketch1` only in hand/pad, y169–199 |
| `sketch5` | Head lifted, same hands; considering, look transition | Differs from `sketch1` only in head, y139–175 |
| `sketch4` | Head up, pencil lifted, pad tilted; outward look | Head and hands differ |

Reading's page-turn semantics do not apply. There is no separate lowered-sketchbook
pose. The existing put-away remains `sketch5 → seat0 → ledgeStandUp`.

## Cadence (`lib/world/sketch-cadence.mjs`)

Every scheduled run starts after and ends on `sketch1`. `sketch2` therefore only
neighbours `sketch1`, and `sketch4` is always bracketed by `sketch5`. A decision is
made once per run, not per frame, so frames are never independently random.
Candidate ranges (simulated seconds):

- **Drawing passage**, the remaining ~70–74% of decisions: 2–7 strokes
  (`sketch2 ↔ sketch1`) at a per-passage tempo of 0.32–0.7 s. Each frame is held
  for 0.7–1.4× the tempo. 12% of strokes are held for 1–2.4 s of shading. The pencil
  then rests for 0.6–2.6 s (15%: 3–7 s). The tempo is around the old 0.67 s
  frame, but rhythm and phrase length vary.
- **Studying page**: 16% (26% when a considered pause is ineligible) hold
  `sketch1` still for 3–9 s (12%: 10–18 s).
- **Considered pause**: 10% when more than 20 s have passed since any head lift.
  `sketch5` for 1.2–3.5 s, then `sketch1` for 0.6–2 s.
- **Outward look**: eligible only after 40 s without a look. Probability is
  6% + min(18%, (since − 40)/400) per decision. The sequence is `sketch5` 0.3–0.6 s →
  `sketch4` 1.6–4.5 s (12%: 5–9 s) → `sketch5` 0.25–0.5 s → `sketch1` 1–3.5 s.

Rationale: sketching should read as more absorbed and more continuously active
than reading. It has frequent small motion, rarer head lifts and a slightly later,
slower-ramping look threshold than reading's 30 s/8%. As in `ReadingCadence`,
randomness is drawn only when a queue is scheduled. Long segments are retained, so
results do not depend on step size. History is capped at 16 entries and a queue
holds at most 14 segments.

Measured over 30 minutes for seeds 1–8 (`node` trace):

- Outward looks: 18–22 per session, against 385 before. The median gap is 73–96 s,
  the minimum 42 s and the maximum 128–190 s. The first look occurs at 57–188 s.
- Time share: `sketch1` 61–67%, `sketch2` 28–33%, `sketch5` 2–3% and `sketch4` 3–5%.
- About 700–880 strokes and 9–17 considered pauses per session. Planner sketch
  sessions last 100–260 s, so some have no look.

## Integration

`createQuietActivities` maps `read`/`sketch` to their cadence. See
[ARCHITECTURE](../ARCHITECTURE.md) for ownership/stale-controller rules. One reading
change accompanies it: an in-place same-kind `start` (for example, a compatible
read→read change at the same rock) now keeps the running cadence instead of
restarting it. Planner `continue` was already non-restarting. Planner frequencies,
the document surface, artwork, manifests and saved scenery are unchanged.

## Validation evidence

- `scripts/world-sketch-cadence.test.mjs` covers seeds, coherent neighbours, bounds,
  purity, step-size equivalence, rendered selection, put-away/stale ownership,
  read↔sketch switches and stale asynchronous admission.
- `scripts/world-sketch-cadence-browser.mjs` (development server) runs coastal (seed 7)
  and alpine (seed 3) at desktop 1440×900 and mobile 390×844. It checks the actually
  painted traversal-atlas frame against the cadence over 150 s of simulation, then
  records 1× real-time pacing. It also covers in-place read→sketch switching and the
  departure frames. Captures go to the ignored
  `.screenshots/world-preview/sketch-cadence/`.
- On compact/mobile layouts, departure walks off the low seat (`walk → fall → land`)
  without supported descent. Reading does the same with the same seed, so this predates
  the change and is outside its scope.

Tuning, if revisited: the 40 s minimum gap between looks and the 6% starting look
probability are the main frequency controls; the longest still moment can reach about 20 s.
