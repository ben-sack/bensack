// Graphite — Between Worlds: the transition director (Phase 1 lab).
//
// Owns one deterministic timeline, sampled at the Garage's FIXED_STEP from the
// start of the approach walk to the end of the chase hold, so the lab can
// play, scrub and capture any instant exactly:
//
//   departure  the approved v0.6 sequence, verbatim: pose.x = -distance from
//              DYNAMICS['993-turbo'] under the approved throttle schedule.
//   junction   (J) inside the approved drive. Pose ownership transfers once,
//              here, from the departure dynamics to the route: position,
//              speed and acceleration carry over; nothing is reset.
//   bridge     the route controller drives the car kinematically along the
//              authored route under a speed envelope (the Garage 993 model is
//              a side-stage model that tops out near 130 px/s ≈ 1.6 m/s at
//              the calibrated scale, too slow to carry a street). The engine
//              keeps running in the dynamics, which still supplies the body's
//              running shake; pitch follows acceleration with the same
//              response the 993 model uses. This is staging, not a second
//              vehicle simulation; the vehicle workstream owns real physics.
//   swap       the approved 2D car is painted while the pack view nearest the
//              car's relative heading is the side view (180); from the first
//              rendered step past it, the Blender pack is painted. One car is
//              ever drawn.
//   camera     one rig, one writer: target follows the car (x briskly, z with
//              a lag so the car visibly recedes, then catches up); distance
//              eases from orthographic to a chase distance at constant
//              apparent scale; yaw stays 270 and pitch stays at the pack's 10°
//              elevation, so the rear chase sees the car exactly as rendered.

import { DYNAMICS, FIXED_STEP } from '../garage/vehicle-dynamics.mjs'
import { departureTimeline, driveTrace, driveIndex } from './departure.mjs'
import { PX_PER_M } from './world.mjs'

const dyn = DYNAMICS['993-turbo']
const clamp = (n, a, b) => Math.max(a, Math.min(b, n))
const smooth = (a, b, t) => { const x = clamp((t - a) / (b - a), 0, 1); return x * x * x * (x * (x * 6 - 15) + 10) }
const lerp = (a, b, t) => a + (b - a) * t

// Tuning values for review (seconds after J unless noted; speeds in m/s).
export const BRIDGE_DEFAULTS = Object.freeze({
  junction: 3.2,            // s after the approved drive starts (of its 6.4 s)
  turnSpeed: 4.6,           // through the bend (≈ 17 km/h)
  cruiseSpeed: 9.0,         // into the street (≈ 32 km/h)
  accel: 1.7,               // m/s², envelope limit
  decel: 1.2,
  jerk: 1.6,                // 1/s, smoothing of the envelope's acceleration
  hold: 6.5,                // s of chase after the camera settles
  // camera
  panStart: .15, panRate: 2.0,          // x follow (critically damped, rad/s)
  depthLagRate: .55, depthCatchRate: 1.35, depthCatchAt: 4.6, // z follow: lag, then catch up
  dollyFrom: .9, dollyTo: 6.8,          // orthographic → chase distance
  orthoDist: 2.5e5,                     // px; effectively orthographic
  chaseFov: 21.6,                       // vertical degrees at the chase distance (same framing on any aspect)
  frameMargin: 14,                      // px: while the view is flat, the whole side-view car stays this far inside the frame
  chaseScale: .8,                       // × stage scale, apparent size at the target in the chase
  scaleFrom: 1.6, scaleTo: 7.2,
  frameY: .64, chaseFrameY: .7,         // target's screen height (fraction)
  leadM: 3.0,                           // chase target leads the car's ground point (m)
})

// Body roll from lateral acceleration (as the Graphite 3D lab: gain, limit, rate).
const ROLL_GAIN = .017, ROLL_MAX = 2, ROLL_RATE = 6
// The 993 model's pitch response: target = clamp(accel / 100, ±1.5), rate 8.
const PITCH_RESPONSE = 8
// Half the side-view car's painted length (native px; the 993 sprite and the pack's 180 view are ~370–385 px).
const SIDE_HALF_LENGTH = 192

const FIELDS = ['x', 'z', 'heading', 'speed', 'accel', 's', 'distance', 'heave', 'pitch', 'roll', 'steer', 'tx', 'tz', 'dist', 'scale', 'frameY', 'reveal']

/**
 * Build the full timeline.
 * @param {object} M       departure manifest (v0.6)
 * @param {object} route   createRoute()
 * @param {object} view    { width, height, stageScale } viewport in CSS px
 * @param {object} o       BRIDGE_DEFAULTS overrides
 */
export function buildTimeline(M, route, view, o = {}) {
  const P = { ...BRIDGE_DEFAULTS, ...o }
  const T = departureTimeline(M)
  const J = T.driveStart + P.junction * 1000
  if (J >= T.end) throw Error('junction must fall inside the approved drive')
  const v = { turn: P.turnSpeed * PX_PER_M, cruise: P.cruiseSpeed * PX_PER_M, acc: P.accel * PX_PER_M, dec: P.decel * PX_PER_M }

  // Approved drive trace (and the engine beyond J, for its running shake).
  const tailS = 30
  const trace = driveTrace(M, (J - T.ignitionStart) / 1000 + tailS, T.idleS)
  const jState = trace[driveIndex(J, T.ignitionStart)]

  // The bridge's duration: drive the envelope until the camera has settled and held.
  const settle = P.dollyTo, endTau = settle + P.hold
  const end = J + endTau * 1000
  const n = Math.ceil(end / 1000 / FIXED_STEP) + 1
  const out = Object.fromEntries(FIELDS.map(f => [f, new Float64Array(n)]))
  const stageScale = view.stageScale
  const chaseScale = stageScale * P.chaseScale
  const chaseDist = (view.height / 2) / Math.tan(P.chaseFov * Math.PI / 360) / chaseScale
  const zA = o.anchorOffset ?? 0 // world z from the car's centre line to its near tyre contact (the 2D ground anchor)

  let s = 0, speed = 0, accel = 0, pitch = 0, roll = 0, steer = 0, owner = 'departure'
  let tx = 0, tz = zA, vx = 0, vz = 0, turnAt = null, settledAt = null
  const markers = {}
  for (let i = 0; i < n; i++) {
    const ms = i * FIXED_STEP * 1000, tau = (ms - J) / 1000
    let heave = 0, distance
    if (ms < T.ignitionStart) { distance = 0; speed = 0; accel = 0 }
    else {
      const k = Math.min(trace.length - 1, driveIndex(ms, T.ignitionStart)), q = trace[k]
      heave = q.heave
      if (ms < J) { distance = q.distance; speed = q.speed; accel = q.acceleration; pitch = q.pitch; s = distance }
      else {
        if (owner === 'departure') {
          // The hand-over step: the route starts exactly where the approved drive is at J (no extra step).
          owner = 'route'; s = jState.distance; speed = jState.speed; accel = jState.acceleration; pitch = jState.pitch; markers.junction = ms
        } else {
          // Speed envelope: the turn speed until the bend is behind (braking ahead of it), then cruise.
          const toBendEnd = route.sB + route.arc - s, toBend = route.sB - s
          let target = toBendEnd > 0 ? v.turn : v.cruise
          if (toBend > 0 && speed > v.turn) target = Math.min(target, Math.sqrt(v.turn * v.turn + 2 * v.dec * toBend))
          if (toBend > 0 && speed <= v.turn) target = v.turn
          const want = clamp((target - speed) * 1.6, -v.dec, v.acc)
          accel += (want - accel) * (1 - Math.exp(-FIXED_STEP * P.jerk * 4))
          speed = Math.max(0, speed + accel * FIXED_STEP)
          s += speed * FIXED_STEP
          const pt = clamp(accel / 100, -1.5, 1.5)
          pitch += (pt - pitch) * (1 - Math.exp(-FIXED_STEP * PITCH_RESPONSE))
        }
        distance = s
      }
    }
    const pose = route.poseAt(s)
    if (turnAt === null && pose.heading > 180) { turnAt = ms; markers.turn = ms }
    // Steering from the path's curvature a little ahead; + steers toward the car's left (a right turn is negative).
    const ahead = route.poseAt(s + 0.35 * speed)
    const steerTarget = -Math.atan(186 * ahead.curvature) * 180 / Math.PI
    steer += (steerTarget - steer) * (1 - Math.exp(-FIXED_STEP * 6))
    // Body roll from lateral acceleration (right turn: the car's left side goes down → negative).
    const lateral = -speed * speed * pose.curvature
    roll += (clamp(lateral * ROLL_GAIN, -ROLL_MAX, ROLL_MAX) - roll) * (1 - Math.exp(-FIXED_STEP * ROLL_RATE))

    // ── camera rig ──
    const fade = smooth(P.dollyFrom, P.dollyTo, tau)
    const lead = smooth(P.dollyFrom + 1, P.dollyTo, tau) * P.leadM * PX_PER_M
    const hr = pose.heading * Math.PI / 180
    const goalX = pose.x + Math.cos(hr) * lead, goalZ = pose.z + Math.sin(hr) * lead + zA * (1 - fade)
    if (tau >= P.panStart) {
      const w = P.panRate * smooth(P.panStart, P.panStart + 1.2, tau)
      const a = w * w * (goalX - tx) - 2 * w * vx; vx += a * FIXED_STEP; tx += vx * FIXED_STEP
      // Framing: in the flat stage view the follow may not let the car leave the frame (narrow screens).
      const flat = 1 - smooth(P.dollyFrom, P.dollyTo, tau), sc = lerp(stageScale, chaseScale, smooth(P.scaleFrom, P.scaleTo, tau))
      const room = Math.max(0, view.width / 2 - SIDE_HALF_LENGTH * sc - P.frameMargin) / sc
      if (flat > .01 && Math.abs(pose.x - tx) > room) {
        const off = pose.x - tx, carVx = speed * Math.cos(hr)
        tx += (pose.x - Math.sign(off) * room - tx) * flat * smooth(P.panStart, P.panStart + 1.2, tau) * (1 - Math.exp(-FIXED_STEP * 5)) // eased in, then firm
        if (Math.sign(carVx) === Math.sign(off)) vx = lerp(vx, carVx, flat) // carry the car's pace, no snap-back
      }
      const wz = lerp(P.depthLagRate, P.depthCatchRate, smooth(P.depthCatchAt - 1, P.depthCatchAt + 1.5, tau)) * smooth(P.panStart, P.panStart + 1.5, tau)
      const az = wz * wz * (goalZ - tz) - 2 * wz * vz; vz += az * FIXED_STEP; tz += vz * FIXED_STEP
    }
    const logD = lerp(Math.log(P.orthoDist), Math.log(chaseDist), smooth(P.dollyFrom, P.dollyTo, tau))
    const scale = lerp(stageScale, chaseScale, smooth(P.scaleFrom, P.scaleTo, tau))
    const frameY = lerp(P.frameY, P.chaseFrameY, smooth(P.scaleFrom, P.scaleTo, tau))
    if (settledAt === null && tau >= P.dollyTo) { settledAt = ms; markers.chase = ms }

    const rec = { x: pose.x, z: pose.z, heading: pose.heading, speed, accel, s, distance: distance ?? 0, heave, pitch, roll, steer, tx, tz, dist: Math.exp(logD), scale, frameY, reveal: tau }
    for (const f of FIELDS) out[f][i] = rec[f]
  }
  markers.approach = 0; markers.enter = T.enter; markers.close = T.close; markers.ignition = T.ignitionStart; markers.drive = T.driveStart
  markers.junction ??= J
  return { T, J, end, n, step: FIXED_STEP, data: out, markers, params: P, chaseDist,
    /** Sample at a time (ms): nearest fixed step at or before it. */
    at(ms) {
      const i = clamp(Math.floor(ms / 1000 / FIXED_STEP + 1e-8), 0, n - 1), r = { i, ms }
      for (const f of FIELDS) r[f] = out[f][i]
      return r
    },
  }
}

export const wheelPhase2D = distance => dyn.wheelPhase(distance)
