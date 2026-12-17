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
export function progressionTimeline({ start = 'blueprint', hold = 1.4, morph = 3.6 } = {}) {
  const stages = Object.freeze(start === 'graphite' ? ['graphite', ...PROGRESSION] : [...PROGRESSION])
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
  return { stages, duration, hold, morph, at }
}
