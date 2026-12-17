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
 * degrees), for a canvas `height` CSS px tall. `look` is a point on the aim line, chosen so the
 * lab's target T lands at frameY·height exactly (the lab uses a lens shift; we tilt). `back`
 * (metres) moves the camera back along its ray: the journey passes REAR_FACE.
 */
export function matchCamera(s, height, o, back = 0) {
  const pitch = rad(s.elev), yaw = rad(270), F = s.scale * s.dist, D = s.dist + back * PX_PER_M
  const f = [Math.cos(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.sin(yaw) * Math.cos(pitch)]
  const C = [s.tx - f[0] * D, -f[1] * D, s.tz - f[2] * D]
  const alpha = Math.atan((s.frameY * height - height / 2) / F) // T below the centre of the frame (the same ray when backed off)
  const aim = pitch - alpha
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
  cutAfterChase: 600,  // ms after the lab's chase settles: the car straight, the camera still
  carFade: [100, 1100], // ms after the cut: the pack's car (drawn over the opening) gives way to the live 993
  rigFrom: .4,         // s after the hand-over ends: the camera starts moving into the City's chase ...
  rigTo: 4.4,          // ... and arrives
  progressionAt: 5.2,  // s after the cut: graphite → blueprint → clay → watercolour → real
  progressionStart: 'graphite',
  progressionSpeed: 3, // × the City demo's pace (21.4 s at 1×): 8.8 s, every style held ~0.8 s (round 3 candidate)
  progressionSpeeds: [1, 2, 3, 4],
})

/**
 * The journey's beats (ms on its own clock; the lab's clock up to the cut). `labMarkers` are the
 * lab's, `progression` the City's progression duration (s).
 */
export function journeyTimeline(labMarkers, { handover = 'reveal', progression = 21.4 } = {}) {
  const H = HANDOVERS[handover] ?? HANDOVERS.reveal
  const cut = labMarkers.chase + JOURNEY.cutAfterChase, handed = cut + H
  const rigFrom = handed + JOURNEY.rigFrom * 1000, rigTo = handed + JOURNEY.rigTo * 1000
  const progressionAt = Math.max(rigTo - 1000, cut + JOURNEY.progressionAt * 1000)
  const control = progressionAt + progression * 1000
  return {
    handover, H, cut, handed, rigFrom, rigTo, progressionAt, control, end: control,
    markers: { ...labMarkers, handover: cut - 1000, cut, city: handed, progression: progressionAt, control },
    /** The rig's blend toward the City chase at journey time t (0 = matched to the lab's camera). */
    rigK: t => smoother(rigFrom, rigTo, t),
  }
}
