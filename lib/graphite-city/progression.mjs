// Graphite City: the creative progression (development exploration), continuing Between Worlds'
// drawn-to-3D idea: blueprint → clay → watercolour → real, optionally starting from graphite.
// Pure timing: `at(t)` is a function of time alone, so a seek lands exactly and captures repeat.
//
// Each step holds a style, then morphs to the next through a sphere growing from the car with a
// ragged, drawn edge (post.mjs MIX): the car turns first, then the street, then the district; the
// sky turns as the sphere passes ~300–1200 m. The radius grows exponentially so every scale gets
// time on screen.

export const PROGRESSION = Object.freeze(['blueprint', 'clay', 'watercolour', 'real'])
export const PROGRESSION_STARTS = Object.freeze(['blueprint', 'graphite'])

/**
 * A pace for the progression at `speed` × the demo's own (1: holds 1.4 s, morphs 3.6 s, 21.4 s from
 * graphite). Morphs shorten with the speed, holds only with its square root, so every style still
 * stands still long enough to read: 3× is 8.8 s in all with 0.81 s holds.
 */
export const progressionPace = (speed = 1) => { const k = Math.max(.25, +speed || 1); return { hold: 1.4 / Math.sqrt(k), morph: 3.6 / k } }

const R0 = 2.5, RMAX = 1600
/** Sphere radius (m) at morph progress p (0..1): 0 at the start, RMAX at the end. */
export const morphRadius = p => p <= 0 ? 0 : p >= 1 ? RMAX : R0 * ((1 + RMAX / R0) ** p - 1)
const ease = p => p * p * (3 - 2 * p)

/**
 * The timeline: `stages` (styles in order), `duration` (s) and `at(t)` → { from, to, amount,
 * radius, stage, step }. Between morphs `amount` is 0 and `from` is the style on screen.
 */
export function progressionTimeline({ start = 'blueprint', hold = 1.4, morph = 3.6, mode = 'steps', cascade = .7, last = CHAIN_LAST } = {}) {
  const stages = Object.freeze(start === 'graphite' ? ['graphite', ...PROGRESSION] : [...PROGRESSION])
  if (mode === 'cascade') return cascadeTimeline(stages, hold, cascade)
  if (mode === 'chain') return chainTimeline(stages, morph, last)
  const step = morph + hold, duration = hold + (stages.length - 1) * step
  function at(t) {
    const tt = Math.min(Math.max(+t || 0, 0), duration)
    const k = Math.floor((tt - hold) / step) // the morph in progress (or just finished)
    if (tt < hold || k >= stages.length - 1) {
      const s = tt < hold ? 0 : stages.length - 1
      return { from: stages[s], to: stages[s], amount: 0, radius: 0, stage: s, step: null }
    }
    const local = tt - hold - k * step
    if (local >= morph) return { from: stages[k + 1], to: stages[k + 1], amount: 0, radius: 0, stage: k + 1, step: null }
    return { from: stages[k], to: stages[k + 1], amount: 1, radius: morphRadius(ease(local / morph)), stage: k, step: k }
  }
  return { stages, duration, hold, morph, mode: 'steps', at }
}

/** The chain at `speed` × the demo's morphs (3.6 s at 1×): no holds; `morph` = 3.6 / speed. */
export const CHAIN_SPEEDS = Object.freeze([1.25, 1.5, 2, 2.5, 3, 4])
export const progressionChain = (speed = 2.5) => ({ mode: 'chain', hold: 0, morph: 3.6 / Math.max(.25, +speed || 2.5) })
/**
 * The chain's last morph (to real) runs this much longer than the others: its sphere sweeps the sky
 * late in the morph (300–1200 m), which at 2.5× took 0.29 s and read as an abrupt arrival; 1.35× eases
 * it to ~0.39 s. The other morphs keep their speed.
 */
export const CHAIN_LAST = 1.35

/**
 * The chain: the morphs back to back, each starting the moment the last ends (no holds, no overlap);
 * every morph lasts `morph` s but the last, `morph·last`. Same `at(t)` shape as the stepped timeline.
 */
function chainTimeline(stages, morph, last) {
  const n = stages.length - 1, lengths = stages.slice(1).map((_, i) => i === n - 1 ? morph * last : morph)
  const starts = lengths.map((_, i) => lengths.slice(0, i).reduce((a, b) => a + b, 0)), duration = starts[n - 1] + lengths[n - 1]
  function at(t) {
    const tt = Math.min(Math.max(+t || 0, 0), duration)
    if (tt >= duration) return { from: stages[n], to: stages[n], amount: 0, radius: 0, stage: n, step: null }
    let k = n - 1; while (k > 0 && tt < starts[k]) k--
    return { from: stages[k], to: stages[k + 1], amount: 1, radius: morphRadius(ease((tt - starts[k]) / lengths[k])), stage: k, step: k }
  }
  return { stages, duration, hold: 0, morph, last, mode: 'chain', at }
}

/** Each layer of the cascade starts this fraction of its length after the one before (~5 frames at 0.7 s). */
export const CASCADE_LAG = .12
export const CASCADE_DURATIONS = Object.freeze([.4, .7, 1])

/**
 * The cascade (development experiment): after the first stage's hold, every later style races out
 * from the car at once, each sphere a few frames behind the one before, nested (the first outermost),
 * so for a moment the stages lie in rings; the last covers everything `cascade` s later and holds.
 * `at(t)` adds `stack`: [{ style, radius }] outermost first, for post.renderStack; between, as in
 * the stepped timeline (amount 0, `from` on screen).
 */
function cascadeTimeline(stages, hold, cascade) {
  const n = stages.length - 1, span = 1 - (n - 1) * CASCADE_LAG, duration = hold + cascade + hold
  function at(t) {
    const tt = Math.min(Math.max(+t || 0, 0), duration)
    if (tt < hold) return { from: stages[0], to: stages[0], amount: 0, radius: 0, stage: 0, step: null }
    if (tt >= hold + cascade) return { from: stages[n], to: stages[n], amount: 0, radius: 0, stage: n, step: null }
    const p = (tt - hold) / cascade
    const stack = stages.slice(1).map((style, i) => ({ style, radius: morphRadius(ease(Math.min(1, Math.max(0, (p - i * CASCADE_LAG) / span)))) }))
    let stage = 0; for (let i = 0; i < n; i++) if (stack[i].radius > 0) stage = i + 1
    return { from: stages[0], to: stages[n], amount: 1, radius: stack[n - 1].radius, stage, step: 0, stack }
  }
  return { stages, duration, hold, morph: cascade, cascade, mode: 'cascade', at }
}
