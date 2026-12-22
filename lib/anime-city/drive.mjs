import { createVehicleState, createCollisionWorld, STEP, stepVehicle, bodyCircles } from '../graphite-city/vehicle.mjs'
import { specFor, VEHICLES } from '../graphite-city/vehicles.mjs'
import { chaseFraming } from '../graphite-city/chase.mjs'
import { bounds, ground, roads } from './network.mjs'
import { start, tourPose, clamp } from './tour.mjs'
import { parked, traffic } from './life.mjs'
import { createSuspension } from './sidewalks.mjs'
import { thumbInput } from '../graphite-city/thumbstick.mjs'
import { exitBrake } from './edges.mjs'

export { ground }

// Subtract the paved union in vertical strips, including the outer bends.
// Views without a street plan keep their road-only limits.
export function kerbs(plan = null) {
  const paving = plan ? [...roads,...plan.paving] : roads
  const xs = [...new Set(paving.flatMap(([x0,x1])=>[x0,x1]))].sort((a,b)=>a-b)
  const boxes = []
  for (let i=1;i<xs.length;i++) {
    const x0 = xs[i-1], x1 = xs[i]
    const strips = paving.filter(([l,r])=>x0>=l && x1<=r).sort((a,b)=>a[2]-b[2])
    let z0 = bounds.z0
    for (const [,,a,b] of strips) {
      if (a>z0) boxes.push({x0,x1,z0,z1:a})
      z0 = Math.max(z0,b)
    }
    if (z0<bounds.z1) boxes.push({x0,x1,z0,z1:bounds.z1})
  }
  for (const {x,z,yaw} of parked) {
    const dx = Math.abs(Math.sin(yaw))>.5 ? 1.74 : .81, dz = dx===.81 ? 1.74 : .81
    boxes.push({x0:x-dx,x1:x+dx,z0:z-dz,z1:z+dz,low:true})
  }
  const world = createCollisionWorld({boxes,bounds,cell:plan ? 6 : undefined})
  return plan ? plan.install(world) : world
}

export function attitude({x,z}) {
  const a = ground(x,z-1.136), b = ground(x,z+1.136)
  return { pitch:-Math.atan((b-a)/2.272), y:(a+b)/2 }
}

const roadClear = (x,z) => roads.some(([a,b,c,d])=>x>=a-.2 && x<=b+.2 && z>=c-.2 && z<=d+.2)
export function follow(s,reduced,from = null,seconds = 0,clear = roadClear) {
  const { dist,height,fov } = chaseFraming(s.speed,0,reduced)
  const u = Math.sin(s.yaw), v = Math.cos(s.yaw)
  const length = 5.94+dist
  let d = length
  // Pull the eye in and up before backing it into a shop.
  for (let t=1.5;t<length;t+=.16) if (!clear(s.x-u*t,s.z-v*t)) { d=t-.16; break }
  const x = s.x-u*d, z = s.z-v*d, lift = clamp((length-d)/3.5)
  const aimY = ground(s.x,s.z)+1+(ground(s.x+u*2,s.z+v*2)-ground(s.x,s.z))*.67
  const rig = { eye:[x,ground(x,z)+2.57+height+lift*1.84,z],aim:[s.x+u*(2-lift),aimY,s.z+v*(2-lift)],fov:54+fov+lift*14 }
  if (!from || reduced) return rig
  // Controls are live immediately. Orbit from the composed shot into the
  // chase, using a shorter move when the driver takes over at speed.
  const duration = 1.08-.64*clamp(from.car.speed/7.9)
  if (seconds>=duration) return rig
  const t = clamp(seconds/duration), k = t*t*(3-2*t)
  const mix = (a,b)=>a+(b-a)*k
  const {eye,aim} = from.rig
  const dx = eye[0]-from.car.x, dz = eye[2]-from.car.z
  const a = Math.atan2(dx,dz), delta = Math.atan2(x-s.x,z-s.z)-a
  const angle = a+k*Math.atan2(Math.sin(delta),Math.cos(delta))
  const radius = mix(Math.hypot(dx,dz),d)
  const offset = [s.x-from.car.x,ground(s.x,s.z)-from.car.y,s.z-from.car.z]
  return {
    eye:[s.x+Math.sin(angle)*radius,mix(eye[1]+offset[1],rig.eye[1]),s.z+Math.cos(angle)*radius],
    aim:aim.map((v,i)=>mix(v+offset[i],rig.aim[i])),
    fov:mix(from.rig.fov,rig.fov)+16*k*(1-k),
  }
}

// Leave room for the full-load 1→2 shift, then ease the pedal into
// cruise before the shared vehicle's hard governor. The gearbox and
// tyres see the same throttle, including the load needed to hold speed.
function throttleAt(vx) {
  const t = clamp((vx-16)/9)
  return 1-t*t*(3-2*t)
}

// `exit` (city edges): the entrance road's east end brakes the car to a
// stop instead of meeting the bound (edges.mjs), and `hold()` pauses the
// car in place, input ignored, while "head home?" is up.
export function createDrive(manifest,world = kerbs(),{ exit = false } = {}) {
  const spec = specFor(VEHICLES['993-turbo'],manifest)
  const s = createVehicleState(tourPose(start))
  let remainder = 0, held = null, braking = false
  const pressed = new Map()
  const solid = exit ? { collide(s,P) { braking = exitBrake(s,P); world.collide(s,P) } } : world
  const ride = world.lift ? createSuspension(s,spec,manifest,world.lift) : null
  // Use one cell covering all three swept routes. City keeps references to
  // these nine posts, so the collision grid never grows as traffic moves.
  const posts = Array.from({length:9},(_,i)=>({x:0,z:0,r:i<3?1:.81}))
  const moving = createCollisionWorld({posts,cell:256})
  const times = [0,0,0]
  function trafficStep(dt) {
    const hull = bodyCircles(s,spec)
    for (const [i,path] of traffic.entries()) {
      const next = path(times[i]+dt)
      const dx = Math.sin(next.yaw)*(i===0?1.48:.96), dz = Math.cos(next.yaw)*(i===0?1.48:.96)
      const first = i*3
      const closing = hull.some(c => {
        const gap = (x,z)=>Math.hypot(c.x-x,c.z-z)
        for (let j=-1;j<=1;j++) {
          const p = posts[first+1+j], d = gap(next.x+dx*j,next.z+dz*j)
          if (d<c.r+p.r+.32 && d<gap(p.x,p.z)) return true
        }
        return false
      })
      if (closing && dt>0) continue
      times[i] += dt
      for (let j=-1;j<=1;j++) {
        const p = posts[first+1+j]
        p.x = next.x+dx*j; p.z = next.z+dz*j
      }
    }
  }
  function reset(time,pose = tourPose(start)) {
    Object.assign(s,createVehicleState(pose),{ throttle:0,brake:0,handbrake:0,
      vx:pose.speed,speed:pose.speed,steer:pose.steer,wheelSpin:pose.wheelSpin })
    pressed.clear()
    remainder = 0
    held = null
    braking = false
    if (Array.isArray(time)) times.splice(0,times.length,...time)
    else if (time!==undefined) times.fill(time)
    trafficStep(0)
    ride?.update(true)
  }
  function step(dt,quiet) {
    const keys = new Set(pressed.values())
    const input = thumbInput({ throttle:+keys.has('gas'),brake:+keys.has('brake'),handbrake:+keys.has('handbrake'),
      steer:+keys.has('left')-keys.has('right') },pressed)
    const gas = input.throttle
    remainder += Math.min(.1,dt)
    while (remainder>=STEP) {
      if (!quiet) trafficStep(STEP)
      if (held) {
        // Paused: the body settles on its springs; the car stays exactly put.
        stepVehicle(s,spec,{throttle:0,brake:0,handbrake:0,steer:0},null)
        Object.assign(s,held,{vx:0,vy:0,r:0,speed:0,slip:0,throttle:0,brake:0,handbrake:0})
        ride?.update(false,quiet)
        remainder -= STEP
        continue
      }
      input.throttle = gas*throttleAt(s.vx)
      stepVehicle(s,spec,input,solid)
      moving.collide(s,spec)
      ride?.update(false,quiet)
      s.throttle = braking ? 0 : input.throttle
      s.brake = braking ? 1 : input.brake
      s.handbrake = input.handbrake
      remainder -= STEP
    }
  }
  reset(0)
  function hold(on) {
    if (!on) { held = null; return }
    if (held) return
    pressed.clear()
    held = { x:s.x,z:s.z,yaw:s.yaw,steer:s.steer,wheelSpin:s.wheelSpin,reversing:s.reversing }
  }
  return { s, spec, times, reset, step, ride, hold, get held() { return !!held }, get braking() { return braking },
    cameraClear:world.cameraClear, clear:()=>pressed.clear(),
    press:(action,id,value)=>{ if (!held) pressed.set(id,action==='stick' ? value : action) }, release:(_,id)=>pressed.delete(id) }
}

// Read the live gearbox, including its shift holds and downshift hysteresis.
export function telemetry(s,engine) {
  return { x:s.x,z:s.z,yaw:s.yaw,speed:s.speed,throttle:s.throttle,slip:s.slip,
    gear:engine?.gear ?? null,rpm:engine ? Math.round(engine.rpm) : null }
}
