// Development free drive. The road network owns the perimeter and exits.
import { STEP } from '../graphite-city/vehicle.mjs'
import { bays } from './life.mjs'
import { bounds, ground, roads } from './network.mjs'
import { clamp } from './tour.mjs'
import { designs } from './vehicles.mjs'

// Collect solid footprints at street level as the district batches are built.
// The same small grid receives the six optional furniture batches on approach.
export function streetPlan() {
  // Collect the initial batches before the road union is cut. Later batches
  // insert directly into that same collision world, once per admission.
  const boxes = [], posts = []
  let world = { addBox:b=>boxes.push(b), addPost:p=>posts.push(p) }
  function install(grid) {
    boxes.forEach(grid.addBox)
    posts.forEach(grid.addPost)
    boxes.length = posts.length = 0
    world = grid
    return {...grid,lift,cameraClear:clear}
  }
  const paving = [], flats = [], asphalt = [...roads]
  for (const {kind,x,z,yaw} of bays) if (kind==='scooter') {
    const {w,end} = designs[kind]
    for (const d of [-1,0,1]) world.addPost({x:x+d*(end-w)*Math.sin(yaw),z:z+d*(end-w)*Math.cos(yaw),r:w,low:true})
  }
  function pave(l,r,a,b,y,walk) {
    paving.push([l,r,a,b])
    if (y!=null) {
      flats.push([l,r,a,b,y])
      asphalt.push([l,r,a+walk,b-walk])
    }
  }
  function box([x,y,z],height,dx,dz) {
    const base = y-height/2-ground(x,z)
    if (base>1.3 || base+height<.35 || x+dx<bounds.x0 || x-dx>bounds.x1 || z+dz<bounds.z0 || z-dz>bounds.z1) return
    world.addBox({x0:x-dx,x1:x+dx,z0:z-dz,z1:z+dz,low:base+height<2})
  }
  function post(x,y,z,height,r) {
    const base = y-ground(x,z)
    if (base>1.3 || base+height<.35 || x<bounds.x0 || x>bounds.x1 || z<bounds.z0 || z>bounds.z1) return
    world.addPost({x,z,r,low:base+height<2})
  }
  // A tyre starts climbing just before its centre crosses the 145 mm lip.
  // Distance to the union avoids bumps across intersecting asphalt strips.
  function lift(x,z) {
    let gap = .1
    for (const [l,r,a,b] of asphalt) {
      gap = Math.min(gap,Math.max(l-x,x-r,a-z,z-b))
      if (gap<=-.26) return 0
    }
    const t = clamp((gap+.26)/.36)
    let rise = .145
    for (const [l,r,a,b,y] of flats) if (x>=l && x<=r && z>=a && z<=b) {
      // At the hillside crossing, flat corner slabs can overlap a ramp.
      // Ride the upper surface, blending across the slab's exposed edge.
      rise += Math.max(0,y-ground(x,z))*clamp(Math.min(x-l,r-x,z-a,b-z)/.36)
      break
    }
    return rise*t*t*(3-2*t)
  }
  // Ignore low furniture below the eye. Keep both the car and camera out
  // of the backs of the shops, without shortening the chase over a kerb.
  function clear(x,z) {
    if (x<bounds.x0 || x>bounds.x1 || z<bounds.z0 || z>bounds.z1) return false
    for (const {box:b,post:p} of world.near(x,z)) {
      if (b && !b.low && x>=b.x0-.16 && x<=b.x1+.16 && z>=b.z0-.16 && z<=b.z1+.16) return false
      if (p && !p.low && (x-p.x)**2+(z-p.z)**2<(p.r+.16)**2) return false
    }
    return true
  }
  return {install,paving,pave,box,post}
}

export function createSuspension(s,spec,manifest,lift) {
  const hubs = Object.entries(manifest.hubs)
  const ride = { lift:0,pitch:0,roll:0,wheels:{},update }
  function update(reset,quiet) {
    const u = Math.sin(s.yaw), v = Math.cos(s.yaw)
    let climb = 0
    for (const [name,[x,,z]] of hubs) {
      const h = lift(s.x+v*x+u*z,s.z-u*x+v*z)
      if (!reset) climb += Math.max(0,h-ride.wheels[name])
      ride.wheels[name] = h
    }
    const {wheel_FL:fl,wheel_FR:fr,wheel_RL:rl,wheel_RR:rr} = ride.wheels
    const ease = reset || quiet ? 1 : .2
    ride.lift += ((fl+fr+rl+rr)/4-ride.lift)*ease
    ride.pitch += (Math.atan((rl+rr-fl-fr)/(2*spec.wheelbase))-ride.pitch)*ease
    ride.roll += (Math.atan((fl+rl-fr-rr)/(manifest.trackFront+manifest.trackRear))-ride.roll)*ease
    if (reset) return
    // Lose a little momentum per wheel climbing the lip, plus gentle
    // rolling resistance on the walk. Never fire a wall contact or bounce.
    const scrub = Math.exp(-.14*climb-.65*ride.lift*STEP)
    s.vx *= scrub; s.vy *= scrub
    s.speed = Math.hypot(s.vx,s.vy)
  }
  return ride
}
