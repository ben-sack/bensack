// City edges (gate: edges-gate.mjs). The city keeps its solid bounds (the
// seawall, the outer streets' kerbs) and stays fully coloured everywhere,
// the entrance road included. The quay's east end, the street the entrance
// animation drives in by, is the door: settled there facing out, "head
// home?" is offered, and the way out itself does the graphite transition.
// Plan metres, as network.mjs.
import { bounds } from './network.mjs'
import { bay } from './route.mjs'

export const door = { x:bounds.x1, z:bay, half:4.5 }
export const inDoor = (x,z) => x>door.x-6 && Math.abs(z-door.z)<door.half+.5

/**
 * The "head home?" offer, only in the entrance road: the quay's east end,
 * the street the entrance animation drives in by, heading back out east.
 * Dwell and hysteresis keep a pass at speed or a slide through the mouth
 * from showing it. Returns 'door' or ''. Every other edge only fades.
 * `dismiss()` ("keep exploring") hides it until the car has left the
 * door's mouth and come back.
 */
export function createOffer() {
  let held = 0, shown = '', muted = false
  const leftDoor = s => !inDoor(s.x,s.z)
  return {
    step(s,dt) {
      if (muted && leftDoor(s)) muted = false
      const heading = Math.sin(s.yaw)
      const slow = s.speed<5.5 && Math.abs(s.slip ?? 0)<.2
      const want = !muted && inDoor(s.x,s.z) && heading>.3 && slow
      held = want ? held+dt : 0
      if (!shown && want && held>=.6) shown = 'door'
      else if (shown && (leftDoor(s) || s.speed>9 || heading<.1)) { shown = ''; held = 0 }
      return shown
    },
    dismiss() { if (shown) muted = true; shown = ''; held = 0 },
    reset() { held = 0; shown = ''; muted = false },
    get shown() { return shown },
  }
}
