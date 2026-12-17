// Graphite — Between Worlds: the transition director (Phase 1 lab).
//
// Owns one deterministic timeline, sampled at the Garage's FIXED_STEP from the
// start of the approach walk to the end of the chase hold, so the lab can
// play, scrub and capture any instant exactly:
//
//   departure  the approved v0.6 sequence, verbatim: pose.x = -distance from
//              DYNAMICS['993-turbo'] under the approved throttle schedule.
//   junction   (J) inside the approved drive. Pose ownership transfers once,
//              here, from the departure dynamics to the bridge: position,
//              speed and acceleration carry over; nothing is reset.
//   launch     dead straight along the approved street, the speed grows
//              exponentially (a logistic: e^(rate·t) until it nears the top
//              speed), acceleration eased in so the hand-over is seamless.
//   swap       an explicit instant on the straight, at speed: the lab's
//              hand-over (line first, then tone) is centred on it, so the car
//              becomes the render while still exactly side-on.
//   drift      after the hand-over, a handbrake turn right into the street
//              that runs into depth, driven by Graphite City's vehicle model
//              (lib/graphite-city/vehicle.mjs, the same handbrake the game
//              uses) under a scripted input schedule: brake, turn in, a flick
//              of handbrake, then countersteer and power out. Simulated once,
//              at the same fixed step, so it is as deterministic as the rest.
//              The car's heading is the body's yaw (it leads the course while
//              sliding); the street is placed where the drift settles.
//   camera     one rig, one writer: x tracks the car with velocity feed-forward
//              (the car pulls ahead under acceleration, then re-centres); z lags
//              so the car visibly recedes out of the drift, then catches up;
//              distance eases from orthographic to a chase distance at constant
//              apparent scale; yaw stays 270. Pitch (`elev`) is level with the
//              approved side drawing (`elevLow`, when the car has an eye-level
//              pack) until the drift, then climbs to the pack's 10° as the camera
//              dollies in, opening the stage's ground line into the street; the
//              rear chase sees the car exactly as rendered.

import { DYNAMICS, FIXED_STEP } from '../garage/vehicle-dynamics.mjs'
import { vehicleSpec, createVehicleState, stepVehicle, STEP as SIM_STEP } from '../graphite-city/vehicle.mjs'
import { departureTimeline, driveTrace, driveIndex } from './departure.mjs'
import { PX_PER_M, createRoute } from './world.mjs'

const dyn = DYNAMICS['993-turbo']
const clamp = (n, a, b) => Math.max(a, Math.min(b, n))
const smooth = (a, b, t) => { const x = clamp((t - a) / (b - a), 0, 1); return x * x * x * (x * (x * 6 - 15) + 10) }
const lerp = (a, b, t) => a + (b - a) * t
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a))
const DEG = 180 / Math.PI

// Tuning values for review (seconds after J unless noted; speeds in m/s).
export const BRIDGE_DEFAULTS = Object.freeze({
  junction: 3.2,            // s after the approved drive starts (of its 6.4 s)
  launchRate: 1.1,          // 1/s: speed grows as e^(rate·t), visibly, for ~3 s ...
  topSpeed: 16,             // ... until it levels off here (58 km/h)
  launchJerk: 5,            // 1/s: how quickly the launch's acceleration comes in
  swap: 4.6,                // the hand-over's centre (the lab plays it from −1.7 s to +1.1 s)
  driftAt: 6.2,             // brakes for the handbrake turn
  // The handbrake turn: durations (s), steering (−1..1), exit controller and cruise.
  drift: Object.freeze({ brake: .25, turnIn: .3, handbrake: .25, steerIn: .6, kp: 2.5, kd: .6, exitThrottle: .8, cruise: 17 }),
  hold: 4.0,                // s of chase after the camera settles
  // camera (times relative to driftAt where named *Rel)
  panStart: .1, panRate: 3.2,           // x tracking (critically damped, rad/s, with feed-forward)
  depthLagRate: .9, depthCatchRate: 2.2, depthCatchRel: 2.2, // z follow: lag out of the drift, then catch up
  dollyFromRel: -.2, dollyToRel: 4.2,   // orthographic → chase distance
  elevFromRel: -.1, elevToRel: 2.6,     // camera pitch: elevLow → elevHigh (the packs' elevations, degrees)
  orthoDist: 2.5e5,                     // px; effectively orthographic
  chaseFov: 21.6,                       // vertical degrees at the chase distance (same framing on any aspect)
  frameMargin: 14,                      // px: while the view is flat, the whole side-view car stays this far inside the frame
  chaseScale: .8,                       // × stage scale, apparent size at the target in the chase
  scaleFromRel: .3, scaleToRel: 4.6,
  frameY: .64, chaseFrameY: .7,         // target's screen height (fraction)
  leadM: 3.0,                           // chase target leads the car's ground point (m)
  revealLead: .35, revealRate: 1.5,     // the street starts drawing itself in this long before the drift, this much faster than the clock
})

// Body roll from lateral acceleration (as the Graphite 3D lab: gain, limit, rate).
const ROLL_MAX = 2
// The 993 model's pitch response: target = clamp(accel / 100, ±1.5), rate 8.
const PITCH_RESPONSE = 8
// Half the side-view car's painted length (native px; the 993 sprite and the pack's 180 view are ~370–385 px).
const SIDE_HALF_LENGTH = 192

const FIELDS = ['x', 'z', 'heading', 'course', 'speed', 'accel', 's', 'distance', 'heave', 'pitch', 'roll', 'steer', 'slip', 'tx', 'tz', 'dist', 'scale', 'frameY', 'reveal', 'elev']

/**
 * The handbrake turn's input at `u` seconds after the drift starts (City vehicle inputs:
 * steer + = left, so a right turn is negative).
 */
function driftInput(d, u, s, target) {
  if (u < d.brake) return { brake: .7 }
  if (u < d.brake + d.turnIn) return { brake: .2, steer: -d.steerIn }
  if (u < d.brake + d.turnIn + d.handbrake) return { handbrake: 1, steer: -1 }
  const steer = clamp(d.kp * wrap(target - s.yaw) - d.kd * s.r, -1, 1)
  // Power out of the slide, then hold a cruise.
  const throttle = u < d.brake + d.turnIn + d.handbrake + 1.6 ? d.exitThrottle : clamp(d.exitThrottle * (d.cruise - s.speed) / 3, 0, d.exitThrottle)
  return { throttle, steer }
}

/**
 * Build the full timeline.
 * @param {object} M       departure manifest (v0.6)
 * @param {object} view    { width, height, stageScale } viewport in CSS px
 * @param {object} o       BRIDGE_DEFAULTS overrides (and anchorOffset; elevLow, elevHigh: camera pitch range)
 */
export function buildTimeline(M, view, o = {}) {
  const P = { ...BRIDGE_DEFAULTS, ...o, drift: { ...BRIDGE_DEFAULTS.drift, ...o.drift } }
  if (SIM_STEP !== FIXED_STEP) throw Error('the drift must step with the timeline')
  const T = departureTimeline(M)
  const J = T.driveStart + P.junction * 1000
  if (J >= T.end) throw Error('junction must fall inside the approved drive')
  const D = P.driftAt, top = P.topSpeed * PX_PER_M

  // Approved drive trace (and the engine beyond J, for its running shake).
  const tailS = 30
  const trace = driveTrace(M, (J - T.ignitionStart) / 1000 + tailS, T.idleS)
  const jState = trace[driveIndex(J, T.ignitionStart)]

  const settle = D + P.dollyToRel, endTau = settle + P.hold
  const end = J + endTau * 1000
  const n = Math.ceil(end / 1000 / FIXED_STEP) + 1
  const out = Object.fromEntries(FIELDS.map(f => [f, new Float64Array(n)]))
  const stageScale = view.stageScale
  const chaseScale = stageScale * P.chaseScale
  const chaseDist = (view.height / 2) / Math.tan(P.chaseFov * Math.PI / 360) / chaseScale
  const zA = o.anchorOffset ?? 0 // world z from the car's centre line to its near tyre contact (the 2D ground anchor)
  const elevHigh = o.elevHigh ?? 10, elevLow = Math.min(elevHigh, o.elevLow ?? elevHigh) // camera pitch, degrees
  const dollyFrom = D + P.dollyFromRel, dollyTo = D + P.dollyToRel, scaleFrom = D + P.scaleFromRel, scaleTo = D + P.scaleToRel

  const spec = vehicleSpec(), target = -Math.PI // City yaw for heading 270 (yaw = 90° − heading)
  let x = 0, z = 0, heading = 180, course = 180, s = 0, speed = 0, accel = 0, pitch = 0, roll = 0, steer = 0, slip = 0, owner = 'departure'
  let tx = 0, tz = zA, vx = 0, vz = 0, settledAt = null, car = null, driftX = null
  const markers = {}, path = []
  for (let i = 0; i < n; i++) {
    const ms = i * FIXED_STEP * 1000, tau = (ms - J) / 1000
    let heave = 0
    if (ms < T.ignitionStart) { s = 0; speed = 0; accel = 0; x = 0 }
    else {
      const k = Math.min(trace.length - 1, driveIndex(ms, T.ignitionStart)), q = trace[k]
      heave = q.heave
      if (ms < J) { s = q.distance; speed = q.speed; accel = q.acceleration; pitch = q.pitch; x = -s }
      else if (owner === 'departure') {
        // The hand-over step: the bridge starts exactly where the approved drive is at J (no extra step).
        owner = 'launch'; s = jState.distance; speed = jState.speed; accel = jState.acceleration; pitch = jState.pitch; x = -s; markers.junction = ms
      } else if (tau < D) {
        // Launch: exponential growth, levelling off at the top speed; its acceleration eased in.
        const want = P.launchRate * speed * (1 - Math.pow(speed / top, 3))
        accel += (want - accel) * (1 - Math.exp(-FIXED_STEP * P.launchJerk))
        speed = Math.max(0, speed + accel * FIXED_STEP); s += speed * FIXED_STEP; x = -s
      } else {
        // The handbrake turn and the street beyond: Graphite City's vehicle model (SI units).
        if (!car) {
          owner = 'drift'; markers.drift = ms; driftX = x
          car = createVehicleState({ x: x / PX_PER_M, z: z / PX_PER_M, yaw: -Math.PI / 2 }); car.vx = speed / PX_PER_M; car.speed = car.vx
        }
        const prev = car.speed
        stepVehicle(car, spec, driftInput(P.drift, tau - D, car, target), null, FIXED_STEP)
        x = car.x * PX_PER_M; z = car.z * PX_PER_M
        heading = ((90 - car.yaw * DEG) % 360 + 360) % 360
        const vxW = car.vx * Math.sin(car.yaw) + car.vy * Math.cos(car.yaw), vzW = car.vx * Math.cos(car.yaw) - car.vy * Math.sin(car.yaw)
        if (car.speed > .5) course = ((Math.atan2(vzW, vxW) * DEG) % 360 + 360) % 360
        speed = car.speed * PX_PER_M; accel = (car.speed - prev) / FIXED_STEP * PX_PER_M
        s += speed * FIXED_STEP
        steer = car.steer * DEG; slip = car.slip
        roll = clamp(car.roll / .065 * ROLL_MAX, -ROLL_MAX, ROLL_MAX)
      }
      if (ms >= J) {
        const pt = clamp(accel / 100, -1.5, 1.5)
        pitch += (pt - pitch) * (1 - Math.exp(-FIXED_STEP * PITCH_RESPONSE))
      }
    }
    if (ms >= J && i % 6 === 0) path.push([x, z])
    if (markers.swap === undefined && tau >= P.swap) markers.swap = ms

    // ── camera rig ──
    const fade = smooth(dollyFrom, dollyTo, tau)
    const lead = smooth(dollyFrom + 1, dollyTo, tau) * P.leadM * PX_PER_M
    const hr = course * Math.PI / 180
    const carVx = speed * Math.cos(hr), carVz = speed * Math.sin(hr)
    const goalX = x + Math.cos(hr) * lead, goalZ = z + Math.sin(hr) * lead + zA * (1 - fade)
    if (tau >= P.panStart) {
      const on = smooth(P.panStart, P.panStart + .8, tau), w = P.panRate * on
      const a = w * w * (goalX - tx) + 2 * w * (carVx * on - vx); vx += a * FIXED_STEP; tx += vx * FIXED_STEP
      // Framing: in the flat stage view the follow may not let the car leave the frame (narrow screens).
      const flat = 1 - fade, sc = lerp(stageScale, chaseScale, smooth(scaleFrom, scaleTo, tau))
      const room = Math.max(0, view.width / 2 - SIDE_HALF_LENGTH * sc - P.frameMargin) / sc
      if (flat > .01 && Math.abs(x - tx) > room) {
        const off = x - tx
        tx += (x - Math.sign(off) * room - tx) * flat * on * (1 - Math.exp(-FIXED_STEP * 5)) // eased in, then firm
        if (Math.sign(carVx) === Math.sign(off)) vx = lerp(vx, carVx, flat) // carry the car's pace, no snap-back
      }
      const catchUp = smooth(D + P.depthCatchRel - 1, D + P.depthCatchRel + 1.5, tau)
      const wz = lerp(P.depthLagRate, P.depthCatchRate, catchUp) * smooth(P.panStart, P.panStart + 1.5, tau)
      const az = wz * wz * (goalZ - tz) + 2 * wz * (carVz * catchUp - vz); vz += az * FIXED_STEP; tz += vz * FIXED_STEP
    }
    const logD = lerp(Math.log(P.orthoDist), Math.log(chaseDist), fade)
    const scale = lerp(stageScale, chaseScale, smooth(scaleFrom, scaleTo, tau))
    const frameY = lerp(P.frameY, P.chaseFrameY, smooth(scaleFrom, scaleTo, tau))
    if (settledAt === null && tau >= dollyTo) { settledAt = ms; markers.chase = ms }

    const elev = lerp(elevLow, elevHigh, smooth(D + P.elevFromRel, D + P.elevToRel, tau))
    const rec = { x, z, heading, course, speed, accel, s, distance: s, heave, pitch, roll, steer, slip, tx, tz, dist: Math.exp(logD), scale, frameY, reveal: (tau - (D - P.revealLead)) * P.revealRate, elev }
    for (const f of FIELDS) out[f][i] = rec[f]
  }
  markers.approach = 0; markers.enter = T.enter; markers.close = T.close; markers.ignition = T.ignitionStart; markers.drive = T.driveStart
  markers.junction ??= J
  const route = createRoute(path, { driftX })
  return { T, J, end, n, step: FIXED_STEP, data: out, markers, params: P, chaseDist, route,
    /** Sample at a time (ms): nearest fixed step at or before it. */
    at(ms) {
      const i = clamp(Math.floor(ms / 1000 / FIXED_STEP + 1e-8), 0, n - 1), r = { i, ms }
      for (const f of FIELDS) r[f] = out[f][i]
      return r
    },
  }
}

export const wheelPhase2D = distance => dyn.wheelPhase(distance)
