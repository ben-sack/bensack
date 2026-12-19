import { loopPoint, loopLength, road, laneHeight, low, high, lane, bay, city, radius } from './route.mjs'
import { stops, coastPanels } from './tour-content.mjs'

const turn = Math.PI/2
const bend = radius*turn
const quayStart = 6-bay-radius+bend, marketStart = quayStart-lane-2*radius+bend
const cityStart = marketStart+city-bay-2*radius+bend
const wall = road(2.55)
const locations = {
  'hill-wall': {
    type: 'signboard', centre: [5.33,wall+1.21,-4.04], yaw: -turn, width: 3.75, height: 2.04,
    distance: 9.06, eye: [-3.85,1.05,-1.47], aim: [2.71,.48,-3.52], fov: 45,
  },
  'pier-shed': {
    type: 'signboard', centre: [-21.54,low+3.71,bay+7.34], yaw: Math.PI, width: 6.45, height: 2.16,
    distance: quayStart+14, eye: [-18.85,low+1.55,bay-5.73], aim: [-21.55,low+1.61,bay+2.19], fov: 40,
  },
  'bay-rail': {
    type: 'banner', centre: [-36,low+3.04,bay-6.69], yaw: 0, width: 6.52, height: 3.02,
    distance: quayStart+30.15, eye: [-39.71,low+1.37,bay+5.5], aim: [-36.58,low+1.66,bay-1.65], fov: 39,
  },
  shop: {
    type: 'marquee', centre: [lane,laneHeight(-9.45)+4.52,-9.45], yaw: Math.PI, width: 6.96, height: 1.74,
    distance: marketStart+10.55, eye: [lane-.12,laneHeight(-9)+1.15,-14.92],
    aim: [lane+.04,laneHeight(-9)+2.86,-7.39], fov: 66,
  },
  viaduct: {
    type: 'banner', centre: [-44.07,high+6.44,city], yaw: -turn, width: 9.49, height: 4.12,
    distance: cityStart+4.32, eye: [-56.32,high+2.05,city+.88], aim: [-47,high+3.14,city-.17], fov: 54,
  },
  cinema: {
    type: 'billboard', centre: [-15.29,high+7.08,city+6.81], yaw: Math.PI, width: 8.83, height: 4.85,
    distance: cityStart+36.2, eye: [-19.39,high+1.92,city-6.52], aim: [-16.31,high+3.32,city+2.37], fov: 60,
  },
}
export const anchors = stops.map(({anchor,district}) => ({id:anchor,district,...locations[anchor]}))
export const start = -8
export const finish = start+loopLength
export const clamp = x => Math.min(1,Math.max(0,x))
const ease = t => { const x = clamp(t); return x*x*(3-2*x) }
const mix = (a,b,t) => a+(b-a)*t

// End each leg at rest. Integrating smoothstep acceleration gives a flat
// cruise in the middle, zero acceleration at both ends and an exact stop.
const ramp = .265, cruise = 7.9
const integral = x => x*x*x*(1-x*.5)
function traveled(t) {
  if (t>1-ramp) return 1-traveled(1-t)
  return (t<ramp ? ramp*integral(t/ramp) : t-ramp/2)/(1-ramp)
}

function timeline(destinations,from,dwell,rolling = false,rush = null) {
  let depart = 0
  return destinations.map(({distance},i) => {
    const length = distance-from
    const moving = rolling && i===0
    const duration = moving && rush ? rush.duration : Math.max(4.4,length/(cruise*(1-(moving ? ramp/2 : ramp))))
    const arrive = depart+duration
    const leg = {i,from,length,depart,duration,arrive,leave:arrive+(distance===finish ? 0 : dwell),moving,
      ...(moving && rush ? {rush} : {})}
    depart = leg.leave; from = distance
    return leg
  })
}
export const legs = timeline([...anchors,{distance:finish}],start,4.8)
export const endTime = legs.at(-1).arrive

// At full colour the entire car is inside the grid. Keep rolling along
// the quay past the pier and bay signs, then turn uphill into the market.
export const quayEntry = { x:17,z:bay-1.35,speed:22 }
const entryDistance = quayStart-radius-quayEntry.x
const featured = anchors.filter((_,i)=>coastPanels[i].highlight)

// The first highlight arrives at speed from the coast's launch: hold it down
// the quay, brake hard into the market bend, drift through it (oversteer,
// countersteer, settle) and stop at the sign. Plan metres along the loop.
export const bendIn = marketStart-bend, bendOut = marketStart
function rushPlan(from,to,v) {
  const parts = []
  let at = 0, start = 0, speed = v
  const leg = (metres,next) => {
    const duration = 2*metres/(speed+next)
    parts.push({at,start,duration,v:speed,speed:next})
    at += metres; start += duration; speed = next
  }
  const entry = 10, brake = 1.9*(v+entry)/2
  leg(bendIn-brake-from,v)
  leg(brake,entry)
  leg(bend,9)
  leg(to-bendOut,0)
  return { duration:start, length:at, at(time) {
    const p = parts.find(q=>q.start+q.duration>time) ?? parts.at(-1)
    const u = clamp((time-p.start)/p.duration)
    return { distance:p.at+p.duration*(p.v*u+(p.speed-p.v)*integral(u)),
      speed:mix(p.v,p.speed,ease(u)), ax:6*(p.speed-p.v)*u*(1-u)/p.duration }
  } }
}
// Body slip angle over the bend: the tail steps out as the car turns in,
// holds through the apex and is caught on the way up the lane.
export function drift(distance) {
  const out = ease((distance-bendIn+1.5)/4)*(1-ease((distance-bendOut+1)/6.5))
  const w = clamp((distance-bendOut-4)/5), settle = w<1 ? Math.sin(Math.PI*w)*ease((distance-bendOut-4)/1.5) : 0
  return .42*out-.05*settle
}
const rush = rushPlan(entryDistance,featured[0].distance,quayEntry.speed)
export const highlightLegs = timeline(featured,entryDistance,3.65,true,rush)
export const highlightEnd = highlightLegs.at(-1).leave

// Continue from the vehicles held clear of the coast arrival. The quay van
// waits at the far west end of the quay, past the market bend, until the car
// has stopped at the first sign: the launch and the drift never meet it.
// Then it turns and runs back along the quay.
const vanClock = 20.12, vanHold = highlightLegs[0].arrive
export const trafficTime = (i,time)=>i===0 ? 6.43+time
  : i===1 ? vanClock+Math.max(0,time-vanHold) : 12+time

export function nearbyPanel(car) {
  let nearest = -1, range = 11
  for (const [i,{centre:[x,,z]}] of anchors.entries()) {
    const distance = Math.hypot(x-car.x,z-car.z)
    if (distance<range) { nearest=i; range=distance }
  }
  return nearest
}

// The journey enters from the uphill intersection. Extend just the first leg
// backwards in time. All six stops, traffic cues and subsequent times stay put.
export const entranceDistance = -27.7
const lengthIn = anchors[0].distance-entranceDistance
const durationIn = lengthIn/(7.9*(1-ramp))
export const entrance = { ...legs[0], from:entranceDistance, length:lengthIn,
  duration:durationIn, depart:legs[0].arrive-durationIn }

export function positionAt(distance, entering = false, quay = false) {
  if (quay && distance<quayStart+14) {
    const along = distance-entryDistance
    return { x:quayEntry.x-along, y:low, z:mix(quayEntry.z,bay,ease((along-4)/24)) }
  }
  if (entering && distance<start) return { x:1.65, y:road(6-distance), z:6-distance }
  const p = loopPoint(distance)
  // Share the steep street with the cable car. Ease back to centre before the bend.
  if (p.x===0) p.x = 1.65*ease((p.z+19.5)/6)*ease((30-p.z)/7)
  return p
}

export function tourPose(distance, entering = false, quay = false) {
  const at = shift=>positionAt(distance+shift,entering,quay)
  const p = at(0), a = at(-.32), b = at(.32)
  const yaw = Math.atan2(b.x-a.x,b.z-a.z)
  const c = at(1.8), d = at(-1.8)
  const steer = Math.atan2((c.x-p.x)*(p.z-d.z)-(c.z-p.z)*(p.x-d.x),
    (c.x-p.x)*(p.x-d.x)+(c.z-p.z)*(p.z-d.z)) * 1.22
  return { ...p, yaw, steer, wheelSpin: (distance-start)/.32, speed:0, slip:0, throttle:0 }
}

export function tourAt(seconds, reduced = false, journey = false) {
  const time = Math.max(journey ? entrance.depart : 0,Math.min(endTime,seconds))
  const entering = journey && time<entrance.leave
  const leg = entering ? entrance : legs.find(l => l.leave>time) ?? legs.at(-1)
  const shot = sampleLeg(time,leg,reduced,entering,anchors[leg.i-1],anchors[leg.i])
  return { ...shot,timeOfDay:ease((shot.distance-start)/loopLength),
    index:Math.min(leg.i,stops.length-1),done:time>=endTime }
}

export function highlightsAt(seconds,reduced = false) {
  const time = Math.max(0,Math.min(highlightEnd,seconds))
  const leg = highlightLegs.find(l=>l.leave>time) ?? highlightLegs.at(-1)
  const shot = sampleLeg(time,leg,reduced,false,featured[leg.i-1],featured[leg.i])
  const daylight = featured.length===1 ? ease(time/leg.arrive)
    : leg.i===0 ? 0 : (leg.i-1+ease((time-leg.depart)/leg.duration))/(featured.length-1)
  // Lead the panel in and out with the same camera move, including seeks.
  // On the first leg there is no outgoing story at the coast end.
  const edge = leg.i===0 ? leg.arrive-time : Math.min(time-leg.depart,leg.arrive-time)
  const framing = reduced ? 1 : ease(1-edge/1.65)
  return {...shot,timeOfDay:daylight,index:leg.i,done:time>=highlightEnd,framing}
}

function sampleLeg(time,leg,reduced,entering,from,to) {
  const t = time>=leg.arrive ? 1 : clamp((time-leg.depart)/leg.duration)
  const u = clamp((leg.moving ? 1-t : Math.min(t,1-t))/ramp)
  const peak = leg.length/(leg.duration*(1-(leg.moving ? ramp/2 : ramp)))
  const run = leg.rush?.at(Math.min(time,leg.arrive)-leg.depart)
  const progress = leg.moving ? (t<=1-ramp ? t : 1-ramp/2-ramp*integral(u))/(1-ramp/2) : traveled(t)
  const distance = run ? leg.from+(t===1 ? leg.length : run.distance) : leg.from + leg.length*progress
  const car = tourPose(distance,entering,leg.moving)
  car.speed = run ? (t===1 ? 0 : run.speed) : peak*ease(u)
  car.ax = run ? (t===1 ? 0 : run.ax) : (leg.moving ? -1 : Math.sign(.5-t))*6*u*(1-u)*peak/(leg.duration*ramp)
  car.throttle = car.ax<0 ? 0 : run ? (car.speed>.1 ? .3+.42*clamp(car.ax/5) : 0) : .16*ease(u)+.42*clamp(car.ax/5)
  car.brake = clamp(-car.ax/9)
  // Reduced motion: the calm path, no slide.
  const slide = run && !reduced ? drift(distance) : 0
  if (slide) {
    const k = slide/.42, kick = Math.exp(-(((distance-bendIn)/2.2)**2))
    car.yaw += slide
    car.steer = Math.max(-.5,Math.min(.5,car.steer-1.25*slide))
    car.roll = .05*k
    car.vx = car.speed*Math.cos(slide); car.vy = car.speed*Math.sin(slide)
    car.slip = Math.abs(slide)
    car.handbrake = .55*kick
    // Power on through the apex keeps the tail out.
    if (car.ax>-2.5) car.throttle = Math.max(car.throttle,.75*clamp(k*1.4))
  }
  const coast = leg.moving ? 1-ease(time/1.5) : 0
  const prev = positionAt(distance-5.85-.79*coast,entering,leg.moving)
  const next = positionAt(distance+2.67+.38*coast,entering,leg.moving)
  const rig = {eye:[prev.x,prev.y+2.51-.05*coast,prev.z],aim:[next.x,next.y+1.06+.08*coast,next.z],fov:54+2*coast}
  // Move from the trailing camera into a composed two-shot, then back out
  // before the next corner. All transforms are seekable with no camera lag.
  const shot = t<.5 ? from : to
  if (shot) {
    // Interpolate *around* the moving car. A straight chord from the
    // chase eye to the facade would cut right through the cabin.
    // After the drift, compose the stop once the car is out of the bend.
    const blend = reduced ? 1 : ease(1-Math.min(t,1-t)*leg.duration/Math.min(leg.rush ? 2.1 : 2.62,leg.duration*.49))
    const base = positionAt(shot.distance)
    const offset = [car.x-base.x,car.y-base.y,car.z-base.z]
    for (const key of ['eye','aim']) rig[key] = rig[key].map((v,i)=>mix(v,shot[key][i]+offset[i],blend))
    const radius = mix(Math.hypot(prev.x-car.x,prev.z-car.z),
      Math.hypot(shot.eye[0]-base.x,shot.eye[2]-base.z),blend)
    const scale = radius/Math.hypot(rig.eye[0]-car.x,rig.eye[2]-car.z)
    rig.eye[0] = car.x+(rig.eye[0]-car.x)*scale
    rig.eye[2] = car.z+(rig.eye[2]-car.z)*scale
    rig.fov = mix(rig.fov,shot.fov,blend)+16*blend*(1-blend)
  }
  return { car, rig, distance, time, holding:t===1 }
}
