// The way out (city edges candidate): "head home?" at the entrance road.
// The car drives forwards (east) down the quay to the beach while the
// entrance's lens, colour and pencil play backwards (coast-route exitShot),
// pulls up at the spot it left from, and the closing beat on the beach
// (coast.mjs) hands back to Home. Plan metres and seconds, precomputed at
// 120 Hz so every seek is exact.
import { blend, ease, exitShot, laneZ, openingTime, origin } from './coast-route.mjs'

const STEP = 1/120
const turn = Math.PI/2

/**
 * The drive from the car's pose at the door to a stop at the beach origin.
 * Pulls away gently, cruises, and brakes to an exact stop (the arrival's
 * brake, mirrored). Returns { duration, length, at(u) } with exit shots.
 */
export function exitDrive(from,{ cruise = 12.5,accel = 2.4,brake = 3.2,spin = 0 } = {}) {
  const length = Math.max(1,origin-from.x)
  const samples = []
  let s = 0, v = Math.max(0,from.speed ?? 0), t = 0
  for (;;) {
    const stop = Math.sqrt(2*brake*Math.max(0,length-s))
    const next = Math.min(cruise,v+accel*STEP,stop)
    const a = (next-v)/STEP
    samples.push({ t,s,v,a })
    if (length-s<.002 && v<.05) break
    s = Math.min(length,s+(v+next)/2*STEP)
    v = next
    t += STEP
    if (t>60) break
  }
  samples.at(-1).v = 0
  const duration = samples.at(-1).t
  const dz = (from.z ?? laneZ)-laneZ
  const dyaw = Math.atan2(Math.sin((from.yaw ?? turn)-turn),Math.cos((from.yaw ?? turn)-turn))
  function at(u) {
    const i = u>=duration ? samples.length-1 : Math.max(0,Math.min(samples.length-1,Math.floor(u/STEP)))
    const a = samples[i], b = samples[Math.min(samples.length-1,i+1)]
    const k = Math.max(0,Math.min(1,(u-a.t)/STEP))
    const travelled = blend(a.s,b.s,k), speed = blend(a.v,b.v,k), ax = a.a
    const distance = length-travelled
    const shot = exitShot(openingTime(distance),distance,speed,ax,spin+travelled/.322)
    // Ease off the driver's line onto the lane within the first few metres.
    const settle = ease(travelled/14)
    shot.car.z = laneZ+dz*(1-settle)
    shot.car.yaw = turn+dyaw*(1-ease(travelled/9))
    shot.opening = openingTime(distance)
    return shot
  }
  return { duration,length,at }
}

// The closing beat's clock, in seconds after the car stops. The lens settles
// back to Home's framing; Ben climbs out (the approved door frames in
// reverse), Andy hops down; they walk back to where they stood while the
// parked 993 is put away (pencil, then paper) and Home's copy returns.
export const closing = {
  pan:[0,1.5],
  door:[.9,null], // ends with the reversed door frames (coast.mjs)
  rate:1.35, // reversed door frames play a little faster than the way in
}

// Blend the driver's camera into the scripted one over the first second.
export function blendRig(from,to,k) {
  if (!from || k>=1) return to
  const e = ease(k)
  return { eye:to.eye.map((v,i)=>blend(from.eye[i],v,e)),aim:to.aim.map((v,i)=>blend(from.aim[i],v,e)),fov:blend(from.fov,to.fov,e) }
}
