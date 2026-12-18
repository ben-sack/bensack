// Graphite journey: the pure half of the hand-over from Between Worlds to Graphite City.
//
// Between Worlds (lib/between-worlds) ends in a rear chase: the rendered car drives away down a
// greybox street into depth, under Graphite City's own vehicle model, watched by a pinhole camera
// at the pack's 10° elevation. This module maps that moment into the City:
//
//   place     the greybox street into depth becomes the City avenue the City itself starts on
//             (roadLine(4), right-hand lane, heading −z toward the highway), the car just past the
//             southern junction: the opening lands on the calmest stretch the grid has, the junction
//             behind already below the frame and the next one 49 m ahead; ~530 m of straight follow.
//   car       the sample's position, heading, speed and yaw rate become a City vehicle state: the
//             same model, units and axes (x right, z toward the viewer, yaw = 90° − heading).
//   camera    the lab's camera (target T, distance, pitch, focal length in CSS px, T placed at
//             frameY of the height) becomes a three.js perspective camera: same position, same
//             vertical field of view, aimed so T lands on the same pixel. The lab shifts its lens
//             instead of tilting; at this long lens (21.6°) the difference is under ~2 px at the
//             horizon and zero at the car (tested).
//   autopilot the lab's own exit controller (heading hold + cruise throttle), plus lane keeping,
//             a calmer cruise once the camera has moved in, and a stop before the far junction.
//   timeline  named beats in the journey's own milliseconds (the lab's time up to the cut).
//
// Everything here is a pure function of its inputs (tested in scripts/graphite-journey.test.mjs).

import { PX_PER_M } from '../between-worlds/world.mjs'
import { roadLine, ROAD, N } from '../graphite-city/city.mjs'

const clamp = (n, a, b) => Math.max(a, Math.min(b, n))
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a))
const smoother = (a, b, t) => { const x = clamp((t - a) / (b - a), 0, 1); return x * x * x * (x * (x * 6 - 15) + 10) }
const rad = d => d * Math.PI / 180

/**
 * The City avenue the journey continues on: right-hand lane of roadLine(4), heading −z (yaw π). The
 * car is placed 14 m into the block north of the southern road (`startZ`): the crossing behind it
 * (zebra to 2.9 m, stop line to 3.7 m inside the block) is then below the frame's bottom edge at the
 * matched camera at desktop and phone framings (tested), and the next crossing is 49 m ahead. On the City's 80 m grid the car,
 * at the lab's 16–17 m/s, crosses that junction ~3 s after the cut, during the camera move; a longer
 * empty stretch would need a slower cruise or a longer block (decisions for Ben).
 */
export const AVENUE = Object.freeze({ laneX: roadLine(4) + ROAD / 4, junctionZ: roadLine(N), startZ: roadLine(N) - ROAD / 2 - 14, stopZ: roadLine(0) + ROAD / 2 + 4, yaw: Math.PI })

/** The offset (metres) from Between Worlds world metres to City metres: the cut's car onto the avenue's start. */
export function cityOffset(s) {
  return { x: AVENUE.laneX - s.x / PX_PER_M, z: AVENUE.startZ - s.z / PX_PER_M }
}
export const toCity = (o, xPx, yPx, zPx) => [xPx / PX_PER_M + o.x, yPx / PX_PER_M, zPx / PX_PER_M + o.z]

/** City vehicle state for a Between Worlds sample `s` (and the next fixed step `n`, for the yaw rate). */
export function carState(s, n, o, step = 1 / 120) {
  const yaw = wrap(rad(90 - s.heading)), [x, , z] = toCity(o, s.x, 0, s.z)
  const v = s.speed / PX_PER_M, slip = wrap(rad(s.course - s.heading))
  const r = n ? wrap(rad(90 - n.heading) - yaw) / step : 0
  // Body-frame velocity: vx along the nose, vy to the left (City convention); course leads heading by slip.
  return { x, z, yaw, vx: v * Math.cos(slip), vy: -v * Math.sin(slip), r, steer: rad(s.steer || 0) }
}

// The pack is an orthographic render, scaled as a whole at the car's ground point (the wheelbase
// centre); the City's car is true perspective, so the rear of the car, nearer the camera in a rear
// chase, reads ~8% larger at the lab's distance (measured at 1280×900). Backing the camera off along
// its own ray (the target keeps its pixel) by the depth of the car's widest rear section, the arches
// and bumper corners 1.4 m behind the centre (measured: the bumper's 2.16 m overshoots to −5%), sizes
// the rear the chase sees like the render. Neither car is reshaped; the street behind shifts slightly,
// and it is the changing world at this moment anyway.
export const REAR_FACE = 1.4

/**
 * The lab's camera for sample `s` as a three.js camera in City metres: { pos, look, fov } (vertical
 * degrees), for a canvas `height` CSS px tall. `look` is a point on the aim line, chosen so the car
 * lands exactly where the lab drew it (the lab uses a lens shift; we tilt). `back`
 * (metres) moves the camera back along its ray: the journey passes REAR_FACE.
 */
export function matchCamera(s, height, o, back = 0) {
  const pitch = rad(s.elev), yaw = rad(270), F = s.scale * s.dist, D = s.dist + back * PX_PER_M
  const f = [Math.cos(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.sin(yaw) * Math.cos(pitch)]
  const C = [s.tx - f[0] * D, -f[1] * D, s.tz - f[2] * D]
  // The lab shifts its lens; three.js (and the City's post pass) want a centred frustum, so we tilt,
  // and a tilt matches one point exactly: we choose the car's, not the lab's target 3 m ahead of it.
  // Unmoved (`back` 0): the car's body centre, 0.6 m above its ground point, on the lab's pixel for it.
  // Backed off: the centre of the rear section the back-off sizes (`back` m nearer), on the pixel where
  // the pack's sprite draws it: an orthographic view from the pack's elevation, scaled as a whole at
  // the ground point, so a point `dy` up and `dz` nearer sits (dz·sin − dy·cos)·scale below it.
  const L = [s.tx - f[0] * s.dist, -f[1] * s.dist, s.tz - f[2] * s.dist], up = [0, Math.cos(pitch), -Math.sin(pitch)]
  const labY = Q => { const v = [Q[0] - L[0], Q[1] - L[1], Q[2] - L[2]], d = v[0] * f[0] + v[1] * f[1] + v[2] * f[2]; return [s.frameY * height - F * (v[0] * up[0] + v[1] * up[1] + v[2] * up[2]) / d, F / d] }
  const [groundY, k] = labY([s.x, 0, s.z])
  const P = back ? [s.x, .6 * PX_PER_M, s.z + back * PX_PER_M] : [s.x, .6 * PX_PER_M, s.z]
  const yLab = back ? groundY + (back * Math.sin(pitch) - .6 * Math.cos(pitch)) * PX_PER_M * k : labY(P)[0]
  const phi = Math.atan2(C[1] - P[1], Math.hypot(P[0] - C[0], P[2] - C[2])) // the car below the horizon, from our camera
  const aim = phi - Math.atan((yLab - height / 2) / F)
  const dir = [Math.cos(yaw) * Math.cos(aim), -Math.sin(aim), Math.sin(yaw) * Math.cos(aim)]
  const pos = toCity(o, ...C), look = [pos[0] + dir[0] * 10, pos[1] + dir[1] * 10, pos[2] + dir[2] * 10]
  return { pos, look, fov: 2 * Math.atan(height / 2 / F) * 180 / Math.PI }
}

/** A camera pose relative to a car (its position and yaw), and back: the rig follows the car once the lab is gone. */
export function toCarFrame(cam, car) {
  const c = Math.cos(car.yaw), s = Math.sin(car.yaw)
  const rel = p => { const dx = p[0] - car.x, dz = p[2] - car.z; return [dx * c - dz * s, p[1], dx * s + dz * c] }
  return { pos: rel(cam.pos), look: rel(cam.look), fov: cam.fov }
}
export function fromCarFrame(rel, car) {
  const c = Math.cos(car.yaw), s = Math.sin(car.yaw)
  const abs = p => [car.x + p[0] * c + p[2] * s, p[1], car.z - p[0] * s + p[2] * c]
  return { pos: abs(rel.pos), look: abs(rel.look), fov: rel.fov }
}

export const AUTOPILOT = Object.freeze({
  cruise: 17, calm: 13, calmFrom: 4, calmTo: 9, // m/s; the lab's cruise, easing to a calmer pace (s after the cut)
  kp: 2.5, kd: .6, lane: .12, laneMax: .15,     // heading hold (the lab's exit controller) and lane keeping
  decel: 2.2, stopMargin: 3,                    // m/s² planned when stopping before the far junction, and a margin
})

/**
 * The autopilot: (car, t) → City input, t in seconds since the cut. Straight down the avenue at the
 * lab's cruise, calmer once the camera has moved in, and to a stop before the far junction, where
 * it holds the handbrake (a held brake at rest would reverse). The seam for a navigating autopilot.
 */
export function createAutopilot(o = {}) {
  const P = { ...AUTOPILOT, ...o }, lane = o.laneX ?? AVENUE.laneX, stopZ = o.stopZ ?? AVENUE.stopZ
  return (car, t) => {
    const remaining = Math.max(0, car.z - stopZ - P.stopMargin) // heading −z; the margin absorbs the brakes' lag
    const want = Math.min(P.cruise + (P.calm - P.cruise) * smoother(P.calmFrom, P.calmTo, t), Math.sqrt(2 * P.decel * remaining))
    const target = AVENUE.yaw - clamp(P.lane * (lane - car.x), -P.laneMax, P.laneMax)
    const steer = clamp(P.kp * wrap(target - car.yaw) - P.kd * car.r, -1, 1)
    if (want < .3 && car.speed < .6) return { throttle: 0, brake: 0, steer, handbrake: 1 }
    const throttle = clamp(.8 * (want - car.speed) / 3, 0, .8), brake = clamp((car.speed - want - .3) / 3, 0, 1)
    return { throttle, brake, steer, handbrake: 0 }
  }
}

// Hand-over styles (ms each): `reveal` (recommended): the City draws itself in from the car outward,
// a ragged pencil-edged opening in the drawing; `dissolve`: a short cross-dissolve while the car
// holds still on screen; `cut`: a hard match-cut on the matched frame.
export const HANDOVERS = Object.freeze({ reveal: 1300, dissolve: 700, cut: 0 })

export const JOURNEY = Object.freeze({
  // ms after the lab's `chase` marker. The marker is where its dolly ends, but its camera keeps catching
  // up with the car for ~2.5 s more (the car slides ~23 px down the frame and grows ~8%). Cutting at
  // +600 left that motion inside the hand-over; at +2600 the camera has settled (< 1.5 px and 0.4% to
  // the lab's end, tested) and the longest hand-over still ends before the lab does.
  cutAfterChase: 2600,
  carFade: [100, 1100], // ms after the cut: the pack's car (drawn over the opening) gives way to the live 993
  rigFrom: .4,         // s after the hand-over ends: the camera starts moving into the City's chase ...
  rigTo: 4.4,          // ... and arrives
  progressionAt: 5.2,  // s after the cut: graphite → blueprint → clay → watercolour → real
  progressionStart: 'graphite',
  // The progression's default: the chain (morphs back to back) at 2.5× the demo's morph speed, 6.26 s
  // with the last morph eased out (Ben, round 7; 1.5× in round 6 read a little slow). The stepped pace
  // (`progressionSpeed`, 3×: 8.8 s with 0.8 s holds) and the cascade stay as development options.
  progressionMode: 'chain', chainSpeed: 2.5,
  progressionSpeed: 3,
  progressionSpeeds: [1, 2, 3, 4],
})

/**
 * The journey's beats (ms on its own clock; the lab's clock up to the cut). `labMarkers` are the
 * lab's, `labEnd` its last instant (the hand-over must end before it), `progression` the City's
 * progression duration (s).
 */
export function journeyTimeline(labMarkers, { handover = 'reveal', progression = 21.4, labEnd = Infinity, landing = DRIVE.landing } = {}) {
  const H = HANDOVERS[handover] ?? HANDOVERS.reveal
  const cut = Math.min(labMarkers.chase + JOURNEY.cutAfterChase, labEnd - H - 100), handed = cut + H
  const rigFrom = handed + JOURNEY.rigFrom * 1000, rigTo = handed + JOURNEY.rigTo * 1000
  const progressionAt = Math.max(rigTo - 1000, cut + JOURNEY.progressionAt * 1000)
  // The drive (createDrive): the launch just before the progression (never more than launchMax before
  // its end), the landing once real has fully arrived, the wheel once the car has stopped.
  const land = progressionAt + progression * 1000, launch = cut + launchTime((progressionAt - cut) / 1000, (land - cut) / 1000) * 1000
  const control = land + landing * 1000
  return {
    handover, H, cut, handed, rigFrom, rigTo, progressionAt, launch, land, control, end: control,
    markers: { ...labMarkers, handover: cut - 1000, cut, city: handed, launch, progression: progressionAt, land, control },
    /** The rig's blend toward the City chase at journey time t (0 = matched to the lab's camera). */
    rigK: t => smoother(rigFrom, rigTo, t),
  }
}

// ── The dramatic drive (round 8) ─────────────────────────────────────────────
// Just before the progression the 993 floors it, flat out through the whole progression with the
// City's calm governor (~115 km/h) lifted for this scripted run only; once real has fully arrived it
// brakes hard on a planned profile and handbrake-slides 90° right into a cross street (the bookend
// to Between Worlds' drift: turn in, the locked rear swings the tail round, caught square to the street)
// on the junction into that street, braking to a stop, and holds the handbrake. Pure and deterministic: a function
// of the car and the simulated time, re-planned from scratch whenever time runs backwards (seeks).
export const DRIVE = Object.freeze({
  launchLead: .3,         // s before the progression starts: the car floors it
  governor: 70,           // m/s: the scripted run's cap (well above what it reaches; the visitor's stays ~32)
  brakeDecel: 8.5,        // m/s² planned for the stop from speed (the 993 can do ~9.5 at full brake)
  landing: 7.6,           // s from the end of the progression to the wheel: braking, the slide, the stop (tested
                          // for every progression mode and speed, with ≥ 0.5 s at rest before the wheel)
  launchMax: 6.6,         // s: the launch never lasts longer (it covers the whole default chain progression;
                          // longer progressions launch later, so the run always fits the avenue)
  launchZ: 180,           // where the launch should start on the avenue; the cruise before it slows (to calmMin)
  calmMin: 6,             // m/s when a long progression would otherwise carry the car too far first
  entrySpeed: 13,         // m/s at the turn-in
  entryLead: 12,          // m before the cross street's centre line where the turn-in starts
  // turnIn s at steerIn (right), then the handbrake slide until within slideOff (rad) of east (at most
  // slideMax s), then brake (stopBrake) to a stop; kp/kd: the heading controller (the lab's).
  drift: Object.freeze({ turnIn: .2, steerIn: .7, slideOff: .3, lead: .7, slideMax: 2.5, stopBrake: .65, kp: 2.4, kd: .55 }),
  reduced: Object.freeze({ throttle: .5, governor: 34 }), // prefers-reduced-motion: a gentler launch
})

/** When the launch starts (s after the cut) for a progression from `progressionAt` to `landAt`. */
export const launchTime = (progressionAt, landAt) => Math.max(progressionAt - DRIVE.launchLead, landAt - DRIVE.launchMax)

export function createDrive({ launchAt, landAt, reduced = false, tune = {} } = {}) {
  const D = { ...DRIVE, ...tune, drift: { ...DRIVE.drift, ...tune.drift } }
  // The cruise before the launch: the usual one, calmer when the launch comes late, so the car is near
  // launchZ when it floors it (the first ~4 s run at the lab's 17 m/s either way).
  const calm = clamp((AVENUE.startZ - D.launchZ - 17 * 4) / Math.max(1, launchAt - 4), D.calmMin, AUTOPILOT.calm)
  const cruise = createAutopilot({ calm })
  const throttleMax = reduced ? D.reduced.throttle : 1, governor = reduced ? D.reduced.governor : D.governor
  let plan = null, lastT = -Infinity
  const laneKeepX = (car, lane, yawT) => clamp(D.drift.kp * wrap(yawT - clamp(.12 * (lane - car.x), -.15, .15) - car.yaw) - D.drift.kd * car.r, -1, 1)
  return (car, t) => {
    if (t < lastT) plan = null
    lastT = t
    if (t < launchAt) return cruise(car, t)
    if (t < landAt) {
      const steer = laneKeepX(car, AVENUE.laneX, AVENUE.yaw)
      return { throttle: throttleMax, brake: 0, steer, handbrake: 0, governor }
    }
    if (!plan) {
      // The first cross street ahead the car can reach at the entry speed, braking at brakeDecel.
      const need = (car.speed ** 2 - D.entrySpeed ** 2) / (2 * D.brakeDecel) + D.entryLead
      let k = 0
      for (let j = N; j >= 0; j--) if (roadLine(j) <= car.z - need) { k = j; break }
      const zj = roadLine(k)
      plan = { zj, entryZ: zj + D.entryLead, phase: 'brake', t0: t }
    }
    const P = plan, d = D.drift
    if (P.phase === 'brake') {
      // Follow the planned speed profile to the entry point, keeping the avenue's lane.
      const left = Math.max(0, car.z - P.entryZ), want = Math.sqrt(D.entrySpeed ** 2 + 2 * D.brakeDecel * left)
      const steer = laneKeepX(car, AVENUE.laneX, AVENUE.yaw)
      if (left > 0) return { throttle: car.speed < want - 1 ? .3 : 0, brake: clamp((car.speed - want) / 2 + .35, 0, 1), steer, handbrake: 0, governor }
      P.phase = 'drift'; P.t0 = t
    }
    const u = t - P.t0, target = Math.PI / 2 // heading east (+x): a right turn from heading −z
    const err = wrap(target - car.yaw), pd = clamp(d.kp * err - d.kd * car.r, -1, 1)
    if (P.phase === 'drift') {
      // Turn in, then the locked rear (the City's handbrake) swings the tail round while the front
      // steers for east; released within slideOff of east, the slide is caught and braked to a stop.
      if (u < d.turnIn) return { brake: .2, steer: -d.steerIn, governor }
      // Released by where the heading will be `lead` s on (the tail swings fast: waiting for the heading
      // itself over-rotated into a spin).
      const ahead = wrap(target - (car.yaw + car.r * d.lead))
      if (Math.abs(ahead) > d.slideOff && Math.sign(ahead) === Math.sign(err) && u < d.turnIn + d.slideMax) return { handbrake: 1, steer: pd, governor }
      P.phase = 'stop'; P.t0 = t
    }
    // Caught: square up to east and brake to a stop (firmly, to just above walking pace: a brake below
    // 0.4 m/s would engage reverse), then hold the handbrake.
    if (car.speed < .45) return { throttle: 0, brake: 0, steer: pd, handbrake: 1 }
    return { throttle: 0, brake: car.vx > .45 ? d.stopBrake : 0, steer: pd, handbrake: 0, governor }
  }
}
