// Graphite City: the car's driving model (pure; no DOM, three.js, clock or randomness).
//
// A dynamic bicycle model at a fixed step, tuned for a calm, readable rear-engined 911:
//   longitudinal  power-limited drive on the rear axle (or split to the front for all-wheel
//                 drive, `driveFront`), brakes split 60/40, aero drag and
//                 rolling resistance, a soft speed governor; reverse from rest
//   lateral       linear tyres saturating at μ·Fz per axle, with longitudinal weight
//                 transfer and a friction circle on the driven rear axle (power oversteer),
//                 handbrake that unloads the rear; blended to a kinematic model at walking
//                 pace so parking and starts are stable
//   steering      speed-sensitive lock with a rate-limited rack and self-centring
//   body          pitch and roll as damped springs driven by the accelerations (visual only)
//   collisions    the car as three circles along its length against axis-aligned boxes and
//                 circles (posts); push-out, damped bounce and scrub
//
// World frame (three.js): y up, ground on xz. Heading `yaw` turns +z (local nose) toward +x;
// forward = (sin yaw, cos yaw), left = (cos yaw, -sin yaw). Body frame: vx forward, vy left,
// r = yaw rate (+ = turning left). Body attitude: pitch about the car's +x (left) axis, negative = nose
// up; roll about its +z (nose) axis, positive = left side up. SI units throughout.

export const STEP = 1 / 120
const G = 9.81
const clamp = (n, a, b) => Math.max(a, Math.min(b, n))
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }

/** Vehicle parameters from the exported geometry (manifest) and a tuning profile. */
export function vehicleSpec(geometry = {}, tuning = {}) {
  const L = geometry.wheelbase ?? 2.272, rearBias = tuning.rearBias ?? .6
  return Object.freeze({
    mass: 1300, wheelbase: L, a: L * rearBias, b: L * (1 - rearBias), // a: CG→front axle (rear-engined: the CG sits aft)
    cgHeight: .45, yawInertia: 1650, tyreRadius: geometry.tyreRadius ?? .31,
    corneringFront: 62000, corneringRear: 78000, grip: 1.05, frontGrip: .92, rearGrip: 1.1, slideGrip: .62, assist: .4,
    power: 125000, maxDrive: 5200, driveFront: 0, brake: 11500, reverseMax: 6, governor: 32,
    dragArea: .42, rolling: 180,
    maxSteer: .56, steerFalloff: 11, steerRate: 2.6, centreRate: 3.4,
    length: geometry.extents?.length ?? 4.26, width: 1.78, front: geometry.extents?.front ?? 2.04, rear: geometry.extents?.rear ?? 2.22,
    ...tuning,
  })
}

export function createVehicleState({ x = 0, z = 0, yaw = 0 } = {}) {
  return { x, z, yaw, vx: 0, vy: 0, r: 0, steer: 0, ax: 0, ay: 0, pitch: 0, pitchV: 0, roll: 0, rollV: 0,
    wheelSpin: 0, reversing: false, slip: 0, contact: 0, speed: 0 }
}

/**
 * Advance one fixed step. input: { throttle 0..1, brake 0..1, steer -1..1 (+ = left), handbrake 0/1 }.
 * `world.collide(state, spec)` (optional) resolves contacts after integration.
 */
export function stepVehicle(s, spec, input, world, dt = STEP) {
  const P = spec, m = P.mass, L = P.wheelbase
  const v = Math.hypot(s.vx, s.vy)

  // Steering: speed-sensitive lock, rate-limited rack, self-centring, and a gentle countersteer
  // assist that follows the slide (off under the handbrake, so drifts can be started on purpose).
  const lock = P.maxSteer / (1 + Math.abs(s.vx) / P.steerFalloff)
  const beta = s.vx > 4 ? Math.atan2(s.vy, s.vx) : 0
  const want = clamp(clamp(input.steer ?? 0, -1, 1) * lock + (input.handbrake ? 0 : P.assist * beta), -P.maxSteer, P.maxSteer)
  const rate = (Math.abs(want) < Math.abs(s.steer) || Math.sign(want) !== Math.sign(s.steer) ? P.centreRate : P.steerRate) * dt
  s.steer += clamp(want - s.steer, -rate, rate)
  const d = s.steer, cd = Math.cos(d), sd = Math.sin(d)

  // Gear: brake from (near) rest engages reverse; throttle returns to drive.
  const throttle = clamp(input.throttle ?? 0, 0, 1), brakeIn = clamp(input.brake ?? 0, 0, 1)
  if (!s.reversing && brakeIn > 0 && s.vx < .4 && !throttle) s.reversing = true
  if (s.reversing && throttle > 0 && s.vx > -.4) s.reversing = false
  const driveIn = s.reversing ? brakeIn : throttle, braking = s.reversing ? throttle : brakeIn
  const dir = s.reversing ? -1 : 1

  // Longitudinal forces (body x).
  const speedAlong = Math.abs(s.vx)
  let drive = driveIn * Math.min(P.maxDrive, P.power / Math.max(speedAlong, 1))
  if (s.reversing) drive *= 1 - smooth(P.reverseMax * .7, P.reverseMax, -s.vx)
  else drive *= 1 - smooth(P.governor - 3, P.governor, s.vx)
  const sgn = Math.sign(s.vx) || 0
  const brakeF = braking * P.brake
  const drag = P.dragArea * s.vx * Math.abs(s.vx) + P.rolling * sgn * smooth(0, .5, speedAlong)
  const df = P.driveFront ?? 0 // share of drive to the front axle (0 = rear drive)
  let fxRear = dir * drive * (1 - df) - sgn * brakeF * .4 * smooth(0, .3, speedAlong)
  let fxFront = -sgn * brakeF * .6 * smooth(0, .3, speedAlong)
  if (df) fxFront += dir * drive * df

  // Normal loads with longitudinal transfer (from last step's acceleration).
  const fzF = Math.max(0, m * G * P.b / L - m * s.ax * P.cgHeight / L)
  const fzR = Math.max(0, m * G * P.a / L + m * s.ax * P.cgHeight / L)

  // Lateral tyre forces: linear, saturated per axle; the rear shares its friction circle with
  // drive and brake. Front drive (AWD) and braking are limited by the front circle.
  const u = Math.max(Math.abs(s.vx), 1.5)
  const aF = Math.atan2(s.vy + P.a * s.r, u) - d * Math.sign(s.vx || 1)
  const aR = Math.atan2(s.vy - P.b * s.r, u)
  const capF = P.grip * P.frontGrip * fzF, capR = P.grip * P.rearGrip * fzR // a calm, understeering balance at the limit
  fxFront = clamp(fxFront, -capF * .95, capF * .95)
  const fyFmax = Math.sqrt(Math.max(0, capF ** 2 - fxFront ** 2))
  const fyF = clamp(-P.corneringFront * aF, -fyFmax, fyFmax)
  let fyR
  if (input.handbrake && speedAlong > .5) {
    // Locked rear wheels slide: the force opposes the contact patch's velocity.
    const cvx = s.vx, cvy = s.vy - P.b * s.r, cv = Math.hypot(cvx, cvy) || 1, cap = capR * P.slideGrip
    fxRear = -cap * cvx / cv; fyR = -cap * cvy / cv
  } else {
    fxRear = clamp(fxRear, -capR * .98, capR * .98)
    const fyRmax = Math.sqrt(Math.max(0, capR ** 2 - fxRear ** 2))
    fyR = clamp(-P.corneringRear * aR, -fyRmax, fyRmax)
  }
  s.slip = (input.handbrake ? 1 : Math.max(Math.abs(fyF) / (fyFmax || 1), Math.abs(fyR) / (Math.sqrt(Math.max(1, capR ** 2 - fxRear ** 2))))) * smooth(2, 6, v)

  // Dynamics in the body frame.
  const fx = fxRear + fxFront * cd - fyF * sd - drag
  const fy = fyR + fyF * cd + fxFront * sd
  const ax = fx / m, ay = fy / m
  const rDot = (P.a * (fyF * cd + fxFront * sd) - P.b * fyR) / P.yawInertia
  let vx = s.vx + (ax + s.vy * s.r) * dt
  let vy = s.vy + (ay - s.vx * s.r) * dt
  let r = s.r + rDot * dt
  // Stopping: brakes and rolling resistance hold the car rather than reversing it.
  if (Math.sign(vx) !== Math.sign(s.vx) && s.vx !== 0 && !driveIn && Math.abs(vy) < 1) vx = 0

  // Walking pace: blend toward the kinematic bicycle (no tyre singularities, no creep).
  const k = smooth(1.2, 4, Math.hypot(vx, vy))
  const rKin = vx * Math.tan(d) / L
  r = r * k + rKin * (1 - k)
  vy = vy * k + rKin * P.b * (1 - k) // rear axle rolls without side-slip at walking pace
  if (!driveIn && Math.abs(vx) < .05 && Math.abs(vy) < .05) { vx = 0; vy = 0; r = 0 }

  s.ax = clamp((vx - s.vx) / dt - s.vy * s.r, -15, 15); s.ay = clamp((vy - s.vy) / dt + s.vx * s.r, -15, 15)
  s.vx = vx; s.vy = vy; s.r = r
  s.yaw += r * dt
  const sy = Math.sin(s.yaw), cy = Math.cos(s.yaw)
  s.x += (vx * sy + vy * cy) * dt
  s.z += (vx * cy - vy * sy) * dt
  s.wheelSpin += vx / P.tyreRadius * dt
  s.speed = Math.hypot(vx, vy)

  // Body: damped springs toward the inertial attitude (radians; visual only).
  const pitchT = clamp(-s.ax * .006, -.05, .05), rollT = clamp(s.ay * .0085, -.065, .065)
  s.pitchV += ((pitchT - s.pitch) * 90 - s.pitchV * 11) * dt; s.pitch += s.pitchV * dt
  s.rollV += ((rollT - s.roll) * 80 - s.rollV * 10) * dt; s.roll += s.rollV * dt

  s.contact = 0
  if (world?.collide) world.collide(s, P)
  return s
}

/** Three circle centres along the car's length (world xz) with their radius. */
export function bodyCircles(s, P) {
  const fwx = Math.sin(s.yaw), fwz = Math.cos(s.yaw), rad = P.width / 2
  const mid = (P.front - P.rear) / 2, half = (P.front + P.rear) / 2 - rad
  return [-half, 0, half].map(o => ({ x: s.x + fwx * (mid + o), z: s.z + fwz * (mid + o), r: rad, o: mid + o }))
}

/**
 * A collision world over static axis-aligned boxes {x0,x1,z0,z1} and posts {x,z,r}.
 * Boxes and posts are bucketed on a coarse grid so a step checks only nearby obstacles.
 */
export function createCollisionWorld({ boxes = [], posts = [], bounds = null, cell = 24 } = {}) {
  const grid = new Map(), key = (i, j) => i * 73856093 ^ j * 19349663
  const add = (o, x0, x1, z0, z1) => {
    for (let i = Math.floor(x0 / cell); i <= Math.floor(x1 / cell); i++) for (let j = Math.floor(z0 / cell); j <= Math.floor(z1 / cell); j++) {
      const k = key(i, j); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(o)
    }
  }
  // Static street furniture can join its cell when its batch is admitted.
  const addBox = b => add({ box: b }, b.x0, b.x1, b.z0, b.z1)
  const addPost = p => add({ post: p }, p.x - p.r, p.x + p.r, p.z - p.r, p.z + p.r)
  boxes.forEach(addBox)
  posts.forEach(addPost)
  const near = (x, z) => grid.get(key(Math.floor(x / cell), Math.floor(z / cell))) ?? []

  /** Deepest contact of a circle: { nx, nz, depth } or null. */
  function contact(c) {
    let best = null
    const seen = new Set()
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (const o of near(c.x + dx * cell * .5, c.z + dz * cell * .5)) {
      if (seen.has(o)) continue; seen.add(o)
      let nx, nz, depth
      if (o.box) {
        const b = o.box, px = clamp(c.x, b.x0, b.x1), pz = clamp(c.z, b.z0, b.z1)
        let ex = c.x - px, ez = c.z - pz, dist = Math.hypot(ex, ez)
        if (dist === 0) { // centre inside: leave by the nearest face
          const opts = [[c.x - b.x0, -1, 0], [b.x1 - c.x, 1, 0], [c.z - b.z0, 0, -1], [b.z1 - c.z, 0, 1]].sort((p, q) => p[0] - q[0])[0]
          nx = opts[1]; nz = opts[2]; depth = opts[0] + c.r
        } else { if (dist >= c.r) continue; nx = ex / dist; nz = ez / dist; depth = c.r - dist }
      } else {
        const p = o.post, ex = c.x - p.x, ez = c.z - p.z, dist = Math.hypot(ex, ez)
        if (dist >= c.r + p.r || dist === 0) continue
        nx = ex / dist; nz = ez / dist; depth = c.r + p.r - dist
      }
      if (!best || depth > best.depth) best = { nx, nz, depth }
    }
    if (bounds) {
      const walls = [[c.x - c.r - bounds.x0, 1, 0], [bounds.x1 - c.x - c.r, -1, 0], [c.z - c.r - bounds.z0, 0, 1], [bounds.z1 - c.z - c.r, 0, -1]]
      for (const [gap, nx, nz] of walls) if (gap < 0 && (!best || -gap > best.depth)) best = { nx, nz, depth: -gap }
    }
    return best
  }

  function collide(s, P) {
    for (let iter = 0; iter < 3; iter++) {
      let hit = false
      for (const c of bodyCircles(s, P)) {
        const h = contact(c)
        if (!h) continue
        hit = true
        s.x += h.nx * h.depth; s.z += h.nz * h.depth
        // World velocity at the contact; remove the inward part with a soft bounce, scrub the rest.
        const sy = Math.sin(s.yaw), cy = Math.cos(s.yaw)
        let wx = s.vx * sy + s.vy * cy, wz = s.vx * cy - s.vy * sy
        const vn = wx * h.nx + wz * h.nz
        if (vn < 0) {
          wx -= 1.25 * vn * h.nx; wz -= 1.25 * vn * h.nz
          wx *= .82; wz *= .82
          s.contact = Math.max(s.contact, -vn)
          // An off-centre hit turns the car a little (lever arm along its length).
          s.r += clamp(-vn * c.o * (h.nx * cy - h.nz * sy) * .12, -1.2, 1.2)
        }
        s.vx = wx * sy + wz * cy; s.vy = wx * cy - wz * sy
      }
      if (!hit) break
    }
  }
  return { collide, contact, near, addBox, addPost }
}
