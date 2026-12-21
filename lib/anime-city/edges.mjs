// City edges (gate: edges-gate.mjs). The city keeps its solid bounds (the
// seawall, the outer streets' kerbs) and stays fully coloured everywhere.
// The one exception is the quay's east end, the entrance road: driving back
// out the way the entrance came in, the land past the east line goes to
// pencil, leading into the "head home?" offer and the way out. Plan metres,
// as network.mjs.
import { bounds } from './network.mjs'
import { clamp } from './tour.mjs'
import { bay } from './route.mjs'

export const door = { x:bounds.x1, z:bay, half:4.5 }
export const inDoor = (x,z) => x>door.x-6 && Math.abs(z-door.z)<door.half+.5

const smooth = (a,b,x) => { const u = clamp((x-a)/(b-a)); return u*u*(3-2*u) }

/**
 * Shader parameters for the pencil fade at the entrance road: the east
 * line, how much of the fade shows (only while the car is in the quay band
 * nearing the east end) and where it starts (`lead`, metres past the line;
 * the city's geometry goes at lead+16). The quay itself, the shore and the
 * bay stay drawn (the way home); the sky stays. On the way out, as the car
 * passes the line, the drawing runs out round it.
 */
export function doorFade(x,z) {
  const depth = x-bounds.x1
  const band = 1-smooth(10,18,Math.abs(z-door.z))
  return { nx:1,nz:0,c:bounds.x1,k:smooth(-42,-22,depth)*band,sky:0,
    lead:depth<=0 ? 2 : Math.max(-17,2-4*depth),door:true,deep:0 }
}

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
