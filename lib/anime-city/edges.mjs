// City edges (gate: edges-gate.mjs). The seawall stays a drawn railing. Past
// the other bounds the drawing runs out ahead of the car: pencil, hatching,
// then paper, and the car eases to a stop. The quay's east end is the
// entrance road, the only door back to the coast. Plan metres, as network.mjs.
import { bounds } from './network.mjs'
import { bay } from './route.mjs'
import { clamp } from './tour.mjs'

// How far past a bound the car may roll (a backstop, never reached in
// practice) and the quay band that leads out to the coast.
export const runoutReach = 60
export const door = { x:bounds.x1, z:bay, half:4.5 }
// Collision limits while the gate is on: the same seawall, open elsewhere.
export const runoutBounds = { x0:bounds.x0-runoutReach, x1:bounds.x1+runoutReach, z0:bounds.z0, z1:bounds.z1+runoutReach }

const smooth = (a,b,x) => { const u = clamp((x-a)/(b-a)); return u*u*(3-2*u) }
const sides = [
  { name:'west', nx:-1, nz:0, c:-bounds.x0 },
  { name:'east', nx:1, nz:0, c:bounds.x1 },
  { name:'north', nx:0, nz:1, c:bounds.z1 },
]
// Signed distance past one side (negative: inside the city).
const past = (side,x,z) => side.nx*x+side.nz*z-side.c

/** The deepest side the car is near or past: { side, depth }. */
export function nearestEdge(x,z) {
  let best = null
  for (const side of sides) {
    const depth = past(side,x,z)
    if (!best || depth>best.depth) best = { side,depth }
  }
  return best
}

export const inDoor = (x,z) => x>door.x-6 && Math.abs(z-door.z)<door.half+.5
const inDoorBand = z => Math.abs(z-door.z)<14

/**
 * The gentle stop: past a bound, throttle fades and the outward speed
 * bleeds away, gently at walking pace and firmer the further it rolls.
 * Inward motion is never resisted. Call around each fixed step.
 */
export function runout(s) {
  const { side,depth } = nearestEdge(s.x,s.z)
  // Only while the nose points out: a car on the paper can always turn and
  // drive back into the city.
  const outward = side.nx*Math.sin(s.yaw ?? 0)+side.nz*Math.cos(s.yaw ?? 0)>0
  return {
    // A crawl stays, so a car stopped on the paper facing out can turn round;
    // the outward bleed below keeps it from rolling any further out.
    throttle:t => depth>0 && outward ? t*(1-.65*smooth(0,6,depth)) : t,
    after(x0,z0,dt) {
      const d = past(side,s.x,s.z)
      if (d<=0) return
      const out = ((s.x-x0)*side.nx+(s.z-z0)*side.nz)/dt
      const v = Math.hypot(s.vx,s.vy)
      if (out<=0 || v<1e-4) return
      // Down to a walking crawl (enough to turn round), never below it.
      const slower = Math.max(Math.min(out,1.5),out-(3+.25*d)*dt)
      const k = Math.max(0,1-(out-slower)/v)
      s.vx *= k; s.vy *= k
    },
  }
}

// Shader parameters for the paper ahead: the active side's line, how much
// of the fade shows and where it starts (`lead`, metres past the line; the
// city's geometry goes at lead+16). While the car is on the city's streets
// the drawing only runs out past the line, so the streets along the bounds
// are never pencilled or erased under it. Once the car itself leaves the
// road past the line, the drawing runs out around it and it stands on
// paper. The entrance band's road stays drawn (it is the way home).
export function edgeFade(x,z) {
  const { side,depth } = nearestEdge(x,z)
  const east = side.name==='east'
  const road = east && inDoorBand(z)
  return { nx:side.nx,nz:side.nz,c:side.c,k:smooth(-42,-22,depth),sky:road ? 0 : smooth(-14,6,depth),
    lead:depth<=0 ? 2 : Math.max(-17,2-4*depth),door:east,
    // Out past the line (not on the road home): the car's shadow.
    deep:road ? 0 : smooth(1,8,depth) }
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
