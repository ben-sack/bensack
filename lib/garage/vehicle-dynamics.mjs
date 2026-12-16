// Vehicle-specific driving dynamics, ported unchanged from the approved Graphite
// Garage v1.0 package: the 993's `vehicles/993-turbo/dynamics.js` and the
// Tacoma mechanical lab's `step()`. Units are native sprite pixels and seconds;
// positive distance is forward along the vehicle's heading. The two models are
// deliberately not unified (the package keeps them vehicle-specific); they only
// share one state shape so the garage runtime can host either.
//
// Pure functions: no DOM, clock or randomness. The garage's fixed-step
// scheduler calls `advance` at FIXED_STEP. scripts/garage.test.mjs compares
// both against traces recorded from the original package code.

export const FIXED_STEP = 1 / 120
export const WHEEL_PHASES = 24
const clamp = (n, a, b) => Math.max(a, Math.min(b, n))

/** Engine phases shared by both vehicles. 'stopping' is the Tacoma's 'Shutdown'. */
export const ENGINE_PHASES = Object.freeze(['off', 'cranking', 'settling', 'running', 'stopping'])

export function initialDrive() {
  return { distance: 0, speed: 0, acceleration: 0, pitch: 0, heave: 0, phase: 'off', age: 0, elapsed: 0, throttle: 0, brake: 0 }
}

// ── 993 Turbo (dynamics.js, verbatim arithmetic) ────────────────────────────
const DRIVE_993 = Object.freeze({ radius: 23, maxSpeed: 300, accel: 95, brake: 190, drag: 0.32, rolling: 12, step: 1 / 120 })
function advance993(s, dt, input) {
  const d = DRIVE_993; s.age += dt; s.elapsed += dt
  if (s.phase === 'cranking' && s.age >= .65) { s.phase = 'settling'; s.age = 0 }
  if (s.phase === 'settling' && s.age >= .9) { s.phase = 'running'; s.age = 0 }
  if (s.phase === 'stopping' && s.age >= .55) { s.phase = 'off'; s.age = 0 }
  s.throttle = s.phase === 'running' && !input.brake ? input.throttle : 0; s.brake = input.brake
  const old = s.speed
  const force = s.throttle * d.accel * (1 - old / d.maxSpeed) - input.brake * d.brake - (old > 0 ? d.rolling + old * d.drag : 0)
  s.speed = Math.max(0, Math.min(d.maxSpeed, old + force * dt)); s.acceleration = (s.speed - old) / dt; s.distance += (old + s.speed) * .5 * dt
  // Nose is at negative x; positive pitch raises the nose.
  const pitchTarget = Math.max(-1.5, Math.min(1.5, s.acceleration / 100))
  s.pitch += (pitchTarget - s.pitch) * (1 - Math.exp(-dt * 8))
  let h = 0
  if (s.phase === 'cranking') h = .9 * Math.sin(s.age * 42) * Math.min(1, s.age / .12)
  else if (s.phase === 'settling') h = -1.6 * Math.exp(-s.age / .27) * Math.sin(s.age * 17)
  else if (s.phase === 'running') h = .16 * Math.sin(s.age * 24) + .06 * Math.sin(s.age * 39)
  else if (s.phase === 'stopping') h = .65 * Math.exp(-s.age / .18) * Math.sin(s.age * 18)
  s.heave = h
  return s
}
function wheel993(distance) { return Math.floor(((distance / (2 * Math.PI * DRIVE_993.radius)) % 1 + 1) % 1 * 24 + 1e-9) % 24 }

// ── Tacoma (tacoma-lab step(), verbatim arithmetic; booleans as in the lab) ──
function advanceTacoma(s, dt, input) {
  s.age += dt; s.elapsed += dt
  if (s.phase === 'cranking' && s.age >= .8) { s.phase = 'settling'; s.age = 0 }
  if (s.phase === 'settling' && s.age >= 1) { s.phase = 'running'; s.age = 0 }
  if (s.phase === 'stopping' && s.age >= .6) { s.phase = 'off'; s.age = 0 }
  const brake = !!input.brake, drive = !!input.throttle && s.phase === 'running' && !brake
  s.throttle = drive ? 1 : 0; s.brake = brake ? 1 : 0
  const a = (drive ? 105 * (1 - s.speed / 300) : 0) - (s.speed > 0 ? 9 + s.speed * .09 : 0) - (brake ? 220 : 0)
  const old = s.speed
  s.speed = clamp(s.speed + a * dt, 0, 300); s.acceleration = (s.speed - old) / dt; s.distance += (old + s.speed) * .5 * dt
  const target = clamp(s.acceleration / 100 * 1.5, -2.5, 2.5)
  s.pitch += (target - s.pitch) * Math.min(1, dt * 7)
  const h = s.phase === 'cranking' ? Math.sin(s.age * 36) * 1.5
    : s.phase === 'settling' ? Math.sin(s.age * 15) * Math.exp(-s.age * 4) * 1.2
      : s.phase === 'running' ? Math.sin(s.age * 20) * .22 : 0
  s.heave += (h - s.heave) * Math.min(1, dt * 12)
  return s
}
function wheelTacoma(distance) { return Math.floor(distance / (2 * Math.PI * 38) * 24) % 24 }

export const DYNAMICS = Object.freeze({
  '993-turbo': Object.freeze({ advance: advance993, wheelPhase: wheel993, wheelRadius: 23, maxSpeed: 300 }),
  'tacoma-2020': Object.freeze({ advance: advanceTacoma, wheelPhase: wheelTacoma, wheelRadius: 38, maxSpeed: 300 }),
})

/** Ignition is a toggle, as in both labs: off starts cranking; any other phase stops. */
export function toggleIgnition(s) {
  if (s.phase === 'off') { s.phase = 'cranking'; s.age = 0 } else { s.phase = 'stopping'; s.age = 0 }
  return s
}

/** Parked: at rest with no throttle applied (the Tacoma lab's `parked()`). */
export const isParked = (s, throttle = 0) => s.speed < .01 && !throttle
/** Settled enough to stop scheduling frames. */
export const isAtRest = s => s.phase === 'off' && s.speed === 0 && Math.abs(s.pitch) <= .001 && Math.abs(s.heave) <= .001
