// Mechanical components (door, Tacoma tailgate) as positions along their
// approved frame sequences. A component moves toward its goal at the lab's
// rate and paints the nearest approved frame, so opening, closing and a
// reversal part-way always pass through neighbouring approved poses; nothing
// ever jumps between unrelated frames. Pure; the garage runtime owns the clock.
//
// Rates: the 993's door clip shows each in-between frame for 75 ms
// (manifest `animations.door.durationsMs`); the Tacoma lab moves door and
// tailgate at 10 frames/s. Door and tailgate are parked-only controls, and
// throttle is inhibited until both are closed (the Tacoma lab's `safe`).

const clamp = (n, a, b) => Math.max(a, Math.min(b, n))
const pad = n => String(n).padStart(2, '0')

/** Per-vehicle component descriptions, derived from each approved manifest. */
export function mechanicsFor(manifest) {
  const id = manifest.vehicleId, caps = manifest.capabilities ?? {}
  const parts = {}
  if (id === '993-turbo' && caps.door) {
    // door clip: parked, door_01 … door_09 (open), then the same frames back.
    const open = manifest.animations.door.frames.slice(0, 10)
    parts.door = { frames: open, rate: 1000 / manifest.animations.door.durationsMs[1] }
  } else if (id === 'tacoma-2020' && caps.door) {
    parts.door = { frames: Array.from({ length: manifest.doorFrames }, (_, i) => 'door' + pad(i)), rate: 10 }
  }
  if (id === 'tacoma-2020' && caps.tailgate) {
    parts.tailgate = { frames: Array.from({ length: manifest.tailgate.poses }, (_, i) => 'gate' + pad(i)), rate: 10 }
  }
  return parts
}

export function initialMechanics(parts) {
  return Object.fromEntries(Object.keys(parts).map(k => [k, { position: 0, goal: 0 }]))
}

/** Advance every component toward its goal. Returns true while any is moving. */
export function advanceMechanics(state, parts, dt) {
  let moving = false
  for (const [k, part] of Object.entries(parts)) {
    const s = state[k], goal = s.goal * (part.frames.length - 1)
    s.position += clamp(goal - s.position, -part.rate * dt, part.rate * dt)
    if (Math.abs(goal - s.position) > 1e-9) moving = true
    else s.position = goal
  }
  return moving
}

/** The approved frame a component currently shows. */
export function componentFrame(state, parts, k) {
  const part = parts[k]
  return part ? part.frames[clamp(Math.round(state[k].position), 0, part.frames.length - 1)] : null
}

/** Every component at rest and closed, with no pending opening. */
export const allClosed = state => Object.values(state).every(s => s.goal === 0 && s.position < .001)

/**
 * Request a component open (1) or closed (0). Only parked vehicles may open
 * anything; closing is always allowed. Returns whether the request applied.
 */
export function setComponent(state, parts, k, open, parked) {
  if (!parts[k]) return false
  if (open && !parked) return false
  state[k].goal = open ? 1 : 0
  return true
}
