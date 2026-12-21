// The east extension of the quay starts in Home's side elevation. x points
// right from inland. The alpine run looks back from the other side, so the
// same westbound car travels right until the camera swings behind it.
import { road, low } from './route.mjs'
import { clamp, quayEntry } from './tour.mjs'

export const origin = 144, laneZ = quayEntry.z
export const ease = x => { const u = clamp(x); return u*u*(3-2*u) }
export const blend = (a,b,k) => a+(b-a)*k
export const between = (t,a,b) => ease((t-a)/(b-a))
const turn = Math.PI/2
const colourAt = origin-quayEntry.x
const ramp = u => u*u*u*(1-u*.5)
// A launch pulls hardest early (first and second gear) and tapers as the
// gears lengthen: speed 1-(1-u)³(1+3u), acceleration 12u(1-u)², peak at u=⅓.
// Zero acceleration at both ends, so the squat builds and settles smoothly.
const launchSpeed = u => 1-(1-u)**3*(1+3*u)
const launchRamp = u => u-.4+(1-u)**4-.6*(1-u)**5

// Each leg integrates a smooth change in speed, with exact endpoints.
function drive() {
  let cursor = 0, distance = 0, v = 0
  const parts = []
  function leg(metres,speed,launch = false) {
    const duration = metres/(launch ? v+.6*(speed-v) : (v+speed)/2)
    parts.push({ duration, start:cursor, at:distance, v, speed, launch })
    cursor += duration; distance += metres; v = speed
  }
  // The approved spin-out, unchanged.
  leg(16,10)
  // The rear tyres hook up and the car straightens on the quay. Then a hard
  // launch: rear squat, wheelspin, the engine pulling through the gears. The
  // colour-in overlaps the pull and the car reaches the grid at speed.
  leg(13.5,10)
  leg(44.7,quayEntry.speed,true)
  leg(colourAt-distance,quayEntry.speed)
  return { parts, end:cursor, length:distance }
}
const run = drive()
export const travelTime = run.end
const launch = run.parts.find(p=>p.launch)
export const launchAt = launch.start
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
// On the alpine route the tyres are already rolling on arrival at t=0.
// Integrate v = V (2u - u²) from the forest pickup all the way to cruise.
// Match the position, speed and acceleration of the original first leg
// at its far end. Extra metres remain in the odometer and both axle phases.
export function runIn(lead) {
  const first = run.parts[0]
  return lead ? (lead+first.duration)*first.speed*2/3-run.parts[1].at : 0
}
function velocity(t,lead,extra) {
  const first = run.parts[0]
  if (lead && t<first.duration) {
    const duration = lead+first.duration, u = clamp((t+lead)/duration)
    return {distance:first.speed*duration*u*u*(1-u/3),
      speed:first.speed*u*(2-u),ax:u>0 ? 2*first.speed*(1-u)/duration : 0}
  }
  const leg = run.parts.find(p=>p.start+p.duration>t)
  if (!leg) return { distance:run.length+extra, speed:quayEntry.speed, ax:0 }
  const { v, speed, start, duration, at } = leg
  const u = clamp((t-start)/duration)
  if (leg.launch) return { distance:at+extra+duration*(v*u+(speed-v)*launchRamp(u)),
    speed:blend(v,speed,launchSpeed(u)), ax:12*(speed-v)*u*(1-u)**2/duration }
  return { distance:at+extra+duration*(v*u+(speed-v)*ramp(u)),
    speed:blend(v,speed,ease(u)), ax:6*(speed-v)*u*(1-u)/duration }
}

const pulse = (t,centre,width) => Math.exp(-(((t-centre)/width)**2))

// All distances in metres, all angles in radians. Positive heave lifts the
// sprung shell. The hubs remain on the sand. Two short losses of traction
// each add one full revolution to the rear axle.
function suspension(t,ax,sand,slip,lead) {
  const start = between(t,0,.22), settle = between(t,swap+.22,swap+.49)
  const u = t-swap
  const launch = lead ? 0 : start*pulse(t,.24,.24)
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
  if (lead && t<.22) {
    const rolling = between(t+lead,0,.28)*(1-start)
    return {heave:heave+rolling*(.006*Math.sin(13*t)+.003*Math.sin(22*t)),
      pitch:pitch-.005*ax*rolling,roll,steer}
  }
  return { heave:heave*(1-settle), pitch:blend(pitch,-ax*.005,settle),
    roll:blend(roll,.027*slip,settle), steer:steer+.34*between(t,swap,3.14)*slip }
}

export function coastAt(t,lead=0) {
  const extra = runIn(lead)
  const {distance,speed,ax} = velocity(t,lead,extra)
  const p = { x:origin+extra-distance,z:laneZ,yaw:-turn }
  const sand = slide(t)
  if (t<4.09) {
    // Approach from the inland lane for the right-facing slide. Clear the
    // seawall at maximum depth, then ease back onto the usual chase line.
    p.z += lead ? 4*(1-between(t,swap,4.09))-5.6*sand.depth : 5.6*sand.depth
    p.yaw = lead ? -Math.PI-sand.yaw : sand.yaw
  }
  const slip = between(t,1.36,2.14)*(1-between(t,2.38,3.29))
  const wheelSpin = distance/.322
  // The launch breaks the rear tyres loose for two extra turns.
  const spinOut = 2*Math.PI*(between(t,.19,1.32)+between(t,1.48,2.87)+2*between(t,launchAt+.05,launchAt+1.05))
  const squat = lead ? 0 : between(t,launchAt,launchAt+.35)*(1-between(t,launchAt+.9,launchAt+2))
  // Same hub radii as the 993 GLB. Once traction returns the extra spin
  // is an exact number of revolutions, so the normal rolling pose resumes.
  const car = { ...p, y:road(p.z), speed, ax, wheelSpin,
    rearSpin:wheelSpin*.3213/.3241+spinOut,
    roll:0, pitch:-ax*.005-.012*squat, heave:-.016*squat,
    steer:0,
    throttle:speed>.1 && ax>=0 ? Math.min(1,.17+.49*clamp(ax/3)+.5*clamp(ax/5)) : 0, brake:clamp(-ax/2),
    handbrake:.62*slip, slip:.46*slip }
  if (t<4.09) {
    Object.assign(car,suspension(t,ax,sand,slip,lead))
    if (lead) { car.roll *= -1; car.steer *= -1 }
  }
  // The lens orbits the car first. By the end of the swing it is a
  // conventional chase camera, looking down the quay.
  const swing = between(t,1.12,7.58)*sand.orbit
  const yaw = -turn*(lead ? swing : 2-swing)
  const wide = between(t,3.68,6.96)*(1-between(distance-extra,81,124))
  const back = blend(8.4,6.64,swing)+2.25*wide
  const eyeZ = p.z-back*Math.cos(yaw)
  const raise = back*Math.tan(sand.lift*rad)
  const eye = [p.x-back*Math.sin(yaw),blend(low+.62+raise,road(eyeZ)+2.46+.43*wide,swing),eyeZ]
  const aim = [p.x-3.05*swing,blend(low+.62,low+1.14,swing),blend(p.z,laneZ,swing)]
  const rig = { eye,aim,fov:50+6*swing }
  return { distance,car,rig,sand,swing,colour:between(distance-extra,52,colourAt) }
}

// The way out (city edges candidate). The entrance's lens, lift, colour and
// pencil play backwards over the same stretch of road, keyed by the opening
// clock `t` at which the car passed this distance, for a car that faces
// east and drives forwards: the rig is the entrance's mirrored about the
// car, and there is no spin-out (the car stays square to the lane).
// `story` is the distance the entrance's transitions are read at (colour,
// lens width); it may lag the car's own `distance` (a colour beat first).
export function exitShot(t,distance,speed,ax,spin,story = distance) {
  const sand = { ...slide(t),heading:180,depth:0,yaw:turn,zoom:1,sway:0,bob:0,impact:0 }
  const p = { x:origin-distance,z:laneZ,yaw:turn }
  const swing = between(t,1.12,7.58)*sand.orbit
  const yaw = turn*(2-swing)
  const wide = between(t,3.68,6.96)*(1-between(story,81,124))
  const back = blend(8.4,6.64,swing)+2.25*wide
  const eyeZ = p.z-back*Math.cos(yaw)
  const raise = back*Math.tan(sand.lift*rad)
  const eye = [p.x-back*Math.sin(yaw),blend(low+.62+raise,road(eyeZ)+2.46+.43*wide,swing),eyeZ]
  const aim = [p.x+3.05*swing,blend(low+.62,low+1.14,swing),p.z]
  const car = { ...p,y:road(p.z),speed,ax,wheelSpin:spin,rearSpin:spin*.3213/.3241,
    roll:0,pitch:-ax*.005,heave:0,steer:0,
    throttle:speed>.1 && ax>=0 ? Math.min(1,.17+.49*clamp(ax/3)) : 0,brake:clamp(-ax/2),handbrake:0,slip:0 }
  return { distance,car,rig:{ eye,aim,fov:50+6*swing },sand,swing,colour:between(story,52,colourAt) }
}

// The opening clock at which the entrance passed `distance` metres from the
// beach (coastal route), by bisection on its monotonic odometer.
export function openingTime(distance) {
  if (distance<=0) return 0
  let a = 0, b = travelTime
  if (distance>=velocity(b,0,0).distance) return b
  for (let i=0;i<40;i++) {
    const m = (a+b)/2
    if (velocity(m,0,0).distance<distance) a = m; else b = m
  }
  return (a+b)/2
}
