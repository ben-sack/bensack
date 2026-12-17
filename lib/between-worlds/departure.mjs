// Graphite — Between Worlds: the approved 2D departure (v0.6) as a pure adapter.
//
// Reproduces graphite-departure-v0.6/lab.html's playback from its manifest:
// the same walk timing, interaction frame starts and durations, ignition
// schedule, throttle ramp and fixed-step 993 dynamics (the Garage's
// DYNAMICS['993-turbo'], identical arithmetic to the package's dynamics.js).
// No pixels, anchors, durations or layering are changed here; the renderer
// draws exactly the files this adapter names, at the origins the manifest
// records, in car-local source pixels (car top-left at 0,0).
//
// The only new concept is the junction: the moment, inside the approved drive,
// where the bridge director takes ownership of the car's pose. Everything
// before it is the approved sequence verbatim.

import { DYNAMICS, FIXED_STEP, initialDrive } from '../garage/vehicle-dynamics.mjs'

export const DEPARTURE_VERSION = '0.6'
const dyn = DYNAMICS['993-turbo']

/** Timeline of the approved departure, in ms from the start of the approach walk. */
export function departureTimeline(M) {
  const walk = M.walk, mech = M.mechanical
  const walkMs = walk.distance / (walk.stride * walk.fps / walk.frames.length) * 1000
  let cursor = walkMs
  const frames = M.interactionFrames.map(f => { const o = { ...f, start: cursor }; cursor += f.durationMs; return o })
  const ignitionStart = cursor
  const idleS = (mech.crankMs + mech.settleMs + mech.idleBeforeThrottleMs) / 1000 // 1.9 s in v0.6
  const driveStart = ignitionStart + idleS * 1000
  const end = driveStart + mech.driveSeconds * 1000
  const enter = frames.find(f => f.name === 'key_lower').start
  const close = frames.find(f => f.name === 'close_reach').start
  return { walkMs, frames, ignitionStart, driveStart, end, idleS, enter, close, last: frames[frames.length - 1], first: frames[0] }
}

/** Throttle intent of the approved drive (lab.html): smoothstep ramp after the idle hold. */
export function departureThrottle(M, elapsedS, idleS) {
  const a = Math.max(0, Math.min(1, (elapsedS - idleS) / M.mechanical.throttleRampSeconds))
  return M.mechanical.throttleMax * a * a * (3 - 2 * a)
}

/**
 * Drive states from ignition at FIXED_STEP, as lab.html precomputes them
 * (state i is the state at i steps after ignition, recorded before advancing).
 * `untilS` may run past the approved drive: the throttle then holds at its
 * maximum, which is only used for the engine's running shake (heave).
 */
export function driveTrace(M, untilS, idleS) {
  const s = initialDrive(); s.phase = 'cranking'
  const n = Math.ceil(untilS / FIXED_STEP), out = new Array(n + 1)
  for (let i = 0; i <= n; i++) {
    out[i] = { ...s }
    dyn.advance(s, FIXED_STEP, { throttle: departureThrottle(M, i * FIXED_STEP, idleS), brake: 0 })
  }
  return out
}

/** Index of the recorded drive state for a time (ms), as lab.html's driveState(). */
export const driveIndex = (ms, ignitionStart) => Math.max(0, Math.floor((ms - ignitionStart) / 1000 / FIXED_STEP + 1e-8))

/**
 * What the approved lab draws at `ms` (car-local source px):
 *   walk/interaction: { car, person, at }  — drawn directly, car then person
 *   drive:            { wheel, person, at, distance } — composed into the
 *                     362×140 car buffer (person clipped to it), then the
 *                     suspension deform, exactly as lab.html.
 */
export function departureFrame(M, T, ms, distance = 0) {
  if (ms < T.walkMs) {
    const d = M.walk.distance * ms / T.walkMs
    const i = Math.floor(d / M.walk.stride * M.walk.frames.length) % M.walk.frames.length
    return { kind: 'walk', car: 'parked.png', person: M.walk.frames[i], at: [T.first.origin[0] + M.walk.distance - d, T.first.origin[1]] }
  }
  if (ms < T.ignitionStart) {
    const f = T.frames.find(x => ms < x.start + x.durationMs) || T.last
    return { kind: 'interaction', car: f.car, person: f.visibleFile || f.file, at: f.origin, phase: f.phase }
  }
  const wp = dyn.wheelPhase(distance)
  return { kind: 'drive', wheel: M.mechanical.wheelFrames[wp] + '.png', wheelPhase: wp, person: T.last.visibleFile || T.last.file, at: T.last.origin }
}

/** Every file the departure draws (for loading). */
export function departureFiles(M) {
  const files = new Set(['parked.png', 'suspension-mask.png', ...M.walk.frames, ...M.mechanical.wheelFrames.map(f => f + '.png')])
  for (const f of M.interactionFrames) { files.add(f.car); files.add(f.visibleFile || f.file) }
  return [...files]
}
