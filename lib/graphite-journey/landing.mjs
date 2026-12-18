// Join the City drive to the hill in a car-relative coordinate system.
// The two candidates differ only in when the last style opens over real.
import { createVehicleState, stepVehicle, STEP } from '../graphite-city/vehicle.mjs'
import { createDrive } from './match.mjs'
import { entrance, entranceDistance, endTime, legs, tourAt } from '../anime-city/tour.mjs'

const ease = t => { const u = Math.min(1,Math.max(0,t)); return u*u*(3-2*u) }
export const hillTop = tourAt(entrance.depart,false,true)
export const lens = aspect => 360/Math.PI*Math.atan(Math.tan(54*Math.PI/360)*Math.max(1,1.63/aspect))
export const rearRig = aspect => ({ pos:[0,2.51,-5.85], look:[0,1.06,2.67], fov:lens(aspect) })

// Preflight the scripted input at the same fixed step. Its turn can land at
// different junctions depending on launch duration. Only retain the two
// endpoints and turn time. The live City remains the sole physics owner.
export function planLanding(base, initial, spec, reduced, variant) {
  const at = ms => (ms-base.cut)/1000
  const drive = createDrive({launchAt:at(base.launch),landAt:at(base.land),reduced})
  const s = Object.assign(createVehicleState(initial),initial,{speed:Math.hypot(initial.vx,initial.vy)})
  let turn = null, fast
  for (let t=0;t+STEP<=at(base.control)+1e-9;t+=STEP) {
    const input = drive(s,t)
    if (turn===null && t>at(base.land) && input.steer<-.5) turn = base.cut+t*1000
    if (input.governor && !fast) fast = { ...spec,governor:input.governor }
    stepVehicle(s,input.governor ? fast : spec,input)
  }
  const delta = Math.PI-s.yaw, c = Math.cos(delta), sn = Math.sin(delta)
  const spinOffset = s.wheelSpin-hillTop.car.wheelSpin
  const slide = variant==='slide' && turn!==null && !reduced
  const anime = slide ? turn-130 : base.control
  const unveiled = anime+(slide ? 1350 : 1450)
  const tour = Math.max(unveiled,base.control)
  const origin = tour-entrance.depart*1000
  const control = origin+endTime*1000
  const markers = { ...base.markers, anime, tour, control }
  // A single rigid transform of the entire turn. The last stopped point
  // maps to the head of the extended first leg, facing down the hill.
  function mapCar(car) {
    const dx = car.x-s.x, dz = car.z-s.z
    return { ...car, x:hillTop.car.x+c*dx+sn*dz, y:hillTop.car.y,
      z:hillTop.car.z-sn*dx+c*dz, yaw:car.yaw+delta }
  }
  function route(time,live) {
    if (time<tour) {
      const car = mapCar(live)
      const xyz = (y,d) => [car.x+d*Math.sin(car.yaw),car.y+y,car.z+d*Math.cos(car.yaw)]
      return { ...hillTop, car, time:(time-origin)/1000,
        rig:{ eye:xyz(2.51,-5.85),aim:xyz(1.06,2.67),fov:54 } }
    }
    const shot = tourAt(time>=control ? endTime : (time-origin)/1000,false,true)
    shot.car.wheelSpin += spinOffset
    // Centre the front tyres as the car rolls away.
    shot.car.steer += s.steer*(1-ease((shot.distance-entranceDistance)/1.4))
    return shot
  }
  return {
    ...base, anime, turn, unveiled, tour, origin, control, end:control, markers, route,
    stopped:base.control, mapCar, spinOffset, stops:legs.map(l=>origin+l.arrive*1000),
    rigBlend:time=>1-ease((time-anime+1050)/1050),
    reveal:time=>ease((time-anime)/(unveiled-anime)),
  }
}
