// City edges (gate: edges-gate.mjs). The city keeps its solid bounds (the
// seawall, the outer streets' kerbs) and stays fully coloured everywhere,
// the entrance road included. The quay's east end, the street the entrance
// animation drives in by, is the door: driving into it brakes the car to a
// smooth stop short of the bound (never a bounce), the drive pauses and
// "head home?" is offered; the way out itself does the graphite transition.
// Plan metres, as network.mjs.
import { bounds } from './network.mjs'
import { bay } from './route.mjs'
import { bodyCircles, STEP } from '../graphite-city/vehicle.mjs'

export const door = { x:bounds.x1, z:bay, half:4.5 }
export const inDoor = (x,z) => x>door.x-6 && Math.abs(z-door.z)<door.half+.5

// The exit's brake: the front bumper stops `margin` short of the bound.
// Peak deceleration `decel` (m/s², a firm road-car stop), easing to nothing
// over the last metres (`tau`, s) so it settles without a jolt or rebound.
export const exitStop = { decel:10, tau:.2, margin:.45 }
const ease = exitStop.decel*exitStop.tau
/** Highest speed (m/s) toward the door that still stops at the line, `gap` metres away. */
export const stopSpeed = gap => gap<=0 ? 0 : Math.sqrt(2*exitStop.decel*gap+ease*ease)-ease
/** Distance (m) from the front of the car to the stop line, along x. */
export const exitGap = (s,P) => door.x-exitStop.margin-Math.max(...bodyCircles(s,P).map(c=>c.x+c.r))
// The entrance road's width at the door, heading out (within 60° of east).
const exiting = s => Math.abs(s.z-door.z)<door.half+1 && Math.sin(s.yaw)>.5

/**
 * Runs after each fixed vehicle step, before the solid bounds: in the
 * entrance road heading out, cap the speed toward the door to what still
 * stops at the line (the car keeps its own heading; nothing is reflected),
 * and hold it at the line. Returns true while it is braking or holding.
 */
export function exitBrake(s,P) {
  if (!exiting(s)) return false
  const sy = Math.sin(s.yaw), cy = Math.cos(s.yaw)
  const wx = s.vx*sy+s.vy*cy
  let gap = exitGap(s,P)
  if (gap<0) { s.x += gap; gap = 0 } // a step's overshoot: back to the line, never off it
  const cap = stopSpeed(gap)
  if (wx<=cap) return gap<.01 && wx>0
  // Settle on the line itself (the last few millimetres at walking pace),
  // so pressing on against it never creeps the car forward.
  if (cap<.03) { const d = Math.min(gap,.03)/sy; s.x += d*sy; s.z += d*cy }
  const k = cap<.03 ? 0 : cap/wx, vx = s.vx*k
  // The body dives under the brake; pressing on at the line keeps it level.
  s.ax = gap<.01 && wx<.3 ? 0 : Math.max(-15,(vx-s.vx)/STEP)
  s.vx = vx; s.vy *= k; s.r *= k
  s.speed = Math.hypot(s.vx,s.vy)
  return true
}

/**
 * The "head home?" offer, only in the entrance road: the quay's east end,
 * the street the entrance animation drives in by, heading back out east.
 * It shows once the car has come to rest there (the exit's brake brings a
 * car driven in at speed to rest at the line); while it shows the view
 * holds the car. Returns 'door' or ''. `dismiss()` ("keep exploring")
 * hides it until the car has left the door's mouth and come back, so
 * holding the throttle against the line never offers it again.
 */
export function createOffer() {
  let held = 0, shown = '', muted = false
  const leftDoor = s => !inDoor(s.x,s.z)
  return {
    step(s,dt) {
      if (muted && leftDoor(s)) muted = false
      const heading = Math.sin(s.yaw)
      const want = !muted && inDoor(s.x,s.z) && heading>.3 && s.speed<.05
      held = want ? held+dt : 0
      if (!shown && want && held>=.3) shown = 'door'
      else if (shown && (leftDoor(s) || s.speed>9 || heading<.1)) { shown = ''; held = 0 }
      return shown
    },
    dismiss() { if (shown) muted = true; shown = ''; held = 0 },
    reset() { held = 0; shown = ''; muted = false },
    get shown() { return shown },
    get muted() { return muted },
  }
}
