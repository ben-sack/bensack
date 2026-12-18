// The east extension of the quay starts in Home's side elevation. x points
// right, so the approved left-facing Porsche travels west, toward the map.
import { road, bay, low } from './route.mjs'
import { clamp, anchors, legs, tourAt } from './tour.mjs'

export const origin = 144, laneZ = bay-1.35
export const ease = x => { const u = clamp(x); return u*u*(3-2*u) }
export const blend = (a,b,k) => a+(b-a)*k
export const between = (t,a,b) => ease((t-a)/(b-a))
const turn = Math.PI/2
const bend = 7.8, approach = -2.26, offset = approach+bend
const upper = 3.95, out = 2.26, loop = 2.82
const stop = tourAt(legs[0].arrive).rig
const finish = 6-anchors[0].distance
const ramp = u => u*u*u*(1-u*.5)

// Each leg integrates a smooth change in speed, with exact endpoints.
function drive() {
  let cursor = 0, distance = 0, v = 0
  const parts = []
  function leg(metres,speed) {
    const duration = 2*metres/(v+speed)
    parts.push({ duration, start:cursor, at:distance, v, speed })
    cursor += duration; distance += metres; v = speed
  }
  leg(16,10)
  leg(72,12)
  leg(origin-offset-distance,7)
  leg(bend*turn,6.8)
  leg(upper-laneZ-bend,4.8)
  leg(loop*Math.PI,4.1)
  leg(upper-finish,0)
  return { parts, end:cursor, length:distance }
}
const run = drive()
export const travelTime = run.end+.85
// Seconds after the wheels move. The rear tyres catch a ridge as the
// car reaches the last drawing's heading. Compression spans both renders.
export const swap = 2.475
const rad = Math.PI/180
function slide(t) {
  const heading = 180-50*between(t,.32,1.39)+90*between(t,1.4,swap-.06)
    -40*between(t,swap+.045,4.09)
  // Turn the nose first. Speed towards the viewer peaks later as the
  // rear axle breaks loose and the car rotates across its direction of travel.
  const u = clamp((t-.53)/(swap-.53))
  const depth = ease(u)-2.7*u*u*(1-u)*(1-u)-between(t,swap,4.09)
  // Start the turn with the momentum of the skid. A nonzero starting
  // slope puts the shore in motion on the first frame past the swap.
  const open = clamp((t-swap)/(4.65-swap)), beach = clamp((t-swap)/1.17)
  const orbit = ease(open)+.36*open*(1-open)**3
  const reframe = ease(beach)+.65*beach*(1-beach)**2
  const lift = 10*between(t,.19,1.43)*(1-orbit)
  return { heading, depth, lift, yaw:(90-heading)*rad, orbit, reframe,
    zoom:1+.54*depth, perspective:between(t,1.12,6.76)*orbit }
}
function velocity(t) {
  const leg = run.parts.find(p=>p.start+p.duration>t)
  if (!leg) return { distance:run.length, speed:0, ax:0 }
  const { v, speed, start, duration, at } = leg
  const u = clamp((t-start)/duration)
  return { distance:at+duration*(v*u+(speed-v)*ramp(u)),
    speed:blend(v,speed,ease(u)), ax:6*(speed-v)*u*(1-u)/duration }
}

const pulse = (t,centre,width) => Math.exp(-(((t-centre)/width)**2))

// All distances in metres, all angles in radians. Positive heave lifts the
// sprung shell. The hubs remain on the sand. Two short losses of traction
// each add one full revolution to the rear axle.
function suspension(t,ax,sand,slip) {
  const start = between(t,0,.22), settle = between(t,swap+.22,swap+.49)
  const u = t-swap
  const launch = start*pulse(t,.24,.24)
  const catchTyre = pulse(u,.026,.058)
  const ridge = pulse(u,-.113,.079)
  const rebound = Math.exp(-Math.max(0,u)*6.5)*Math.sin(24*u)*between(u,0,.062)
  const ripple = start*(1-between(t,2.05,2.26))
  const heave = -.018*launch + ripple*(.009*Math.sin(21*t)+.006*Math.sin(32*t))
    + .036*ridge - .043*catchTyre - .032*rebound
  const pitch = -.022*launch-.009*start+.009*ripple*Math.sin(17*t)
    -.012*ridge+.025*catchTyre+.012*rebound
  const roll = -.037*between(t,.35,.92)+.076*between(t,1.35,1.95)-.019*catchTyre+.014*rebound
  const steer = .26*between(t,.32,.68)-.52*between(t,1.16,1.65)+.26*between(t,2.04,2.37)
  const shock = launch*Math.sin(44*t)+.76*slip*Math.sin(24*t)
    + 2.3*catchTyre + 3*rebound
  sand.sway = 9*sand.depth-.52*shock
  sand.bob = -4*slip+shock
  sand.impact = .88*ridge+catchTyre
  return { heave:heave*(1-settle), pitch:blend(pitch,-ax*.005,settle),
    roll:blend(roll,.027*slip,settle), steer:steer+.34*between(t,swap,3.14)*slip }
}

function path(distance) {
  let d = distance-(origin-offset)
  if (d<0) return { x:offset-d, z:laneZ, yaw:-turn }
  if (d<bend*turn) {
    const a = d/bend
    return { x:offset-bend*Math.sin(a), z:laneZ+bend*(1-Math.cos(a)), yaw:a-turn }
  }
  d -= bend*turn
  const up = upper-laneZ-bend
  if (d<up) return { x:approach, z:laneZ+bend+d, yaw:0 }
  d -= up
  if (d<loop*Math.PI) {
    const a = d/loop
    return { x:-out*Math.cos(a), z:upper+loop*Math.sin(a), yaw:Math.atan2(out*Math.sin(a),loop*Math.cos(a)) }
  }
  d -= loop*Math.PI
  return { x:blend(out,1.65,between(d,0,5.2)), z:upper-d, yaw:Math.PI+.17*Math.sin(Math.PI*clamp(d/5.2)) }
}

export function coastAt(t) {
  const {distance,speed,ax} = velocity(t)
  const p = path(distance), next = path(distance+.75), prev = path(distance-.75)
  const sand = slide(t)
  if (t<4.09) {
    p.z += 5.6*sand.depth
    p.yaw = sand.yaw
  }
  const arc = run.parts[5]
  const skid = Math.sin(Math.PI*clamp((t-arc.start)/arc.duration))**2
  const slip = between(t,1.36,2.14)*(1-between(t,2.38,3.29))
  const wheelSpin = distance/.322
  const spinOut = 2*Math.PI*(between(t,.19,1.32)+between(t,1.48,2.87))
  // Same hub radii as the 993 GLB. Once traction returns the extra spin
  // is an exact number of revolutions, so the normal rolling pose resumes.
  const car = { ...p, y:road(p.z), speed, ax, wheelSpin,
    rearSpin:wheelSpin*.3213/.3241+spinOut,
    yaw:p.yaw+.31*skid, roll:-.048*skid, pitch:-ax*.005,
    steer:Math.atan((next.yaw-prev.yaw)*2.272/1.5)-.54*skid,
    throttle:speed>.1 && ax>=0 ? .17+.49*clamp(ax/3) : 0, brake:clamp(-ax/2),
    handbrake:.84*skid+.62*slip, slip:.5*skid+.46*slip }
  if (t<4.09) Object.assign(car,suspension(t,ax,sand,slip))
  // The lens orbits the car first. By the end of the swing it is a
  // conventional chase camera, looking into the bend before the driver.
  const swing = between(t,1.12,7.58)*sand.orbit
  const yaw = -turn*(1-swing)+path(distance-2.75).yaw
  const wide = between(t,3.68,6.96)*(1-between(distance,81,124))
  const back = blend(8.4,6.64,swing)+2.25*wide
  const eyeZ = p.z-back*Math.cos(yaw)
  const raise = back*Math.tan(sand.lift*rad)
  const eye = [p.x-back*Math.sin(yaw),blend(low+.62+raise,road(eyeZ)+2.46+.43*wide,swing),eyeZ]
  const target = path(distance+3.05)
  const aim = [blend(p.x,target.x,swing),blend(low+.62,road(target.z)+1.14,swing),target.z]
  // During the orbit the target stays on the axle line, then eases ahead.
  aim[2] = blend(p.z,target.z,swing)
  const fov = 50+6*swing
  // Get alongside as the car comes uphill. Keep the lens inside the open
  // crossing for the handbrake turn, outside the swept path of the body.
  const pan = between(t,arc.start-.65,arc.start+1.6)
  const park = between(t,arc.start+arc.duration-.3,run.end)
  const look = between(t,arc.start-1.1,arc.start+.35)
  const track = [p.x,car.y+.72,p.z]
  const mix3 = (a,b,u) => a.map((v,i)=>blend(v,b[i],u))
  const rig = {
    eye:mix3(mix3(eye,[-7.3,road(6)+2.18,5.46],pan),stop.eye,park),
    aim:mix3(mix3(aim,track,look),stop.aim,park),
    fov:blend(blend(fov,62,pan),stop.fov,park),
  }
  if (pan>0 && park===0) {
    const side = between(t,arc.start+.15,arc.start+1.55)
    rig.eye = [blend(approach,-7.3,side),blend(rig.eye[1],road(6)+2.18,pan)+1.9*Math.sin(pan*Math.PI),
      blend(eye[2],blend(upper+4.8*(t-arc.start)-back,5.46,pan),between(pan,0,.28))]
  }
  // Pass inside the striped pole before looking back down the hill.
  if (park>0) {
    const k = between(park,0,.56)
    rig.eye[0] = blend(blend(-7.3,-2.85,k),stop.eye[0],between(park,.73,1))
    rig.eye[2] = blend(5.46,stop.eye[2],between(park,.32,1))
  }
  return { distance,car,rig,sand,swing,colour:between(distance,52,origin+26) }
}
