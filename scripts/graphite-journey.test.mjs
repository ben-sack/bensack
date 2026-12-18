import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { PX_PER_M } from '../lib/between-worlds/world.mjs'
import { createCamera } from '../lib/between-worlds/camera.mjs'
import { buildTimeline } from '../lib/between-worlds/director.mjs'
import { STEP, createVehicleState, stepVehicle, createCollisionWorld } from '../lib/graphite-city/vehicle.mjs'
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a))
import { VEHICLES, specFor } from '../lib/graphite-city/vehicles.mjs'
import { createCity, cityObstacles, heightAt, roadLine, ROAD, N } from '../lib/graphite-city/city.mjs'
import { progressionTimeline, progressionPace } from '../lib/graphite-city/progression.mjs'
import { planLanding, rearRig } from '../lib/graphite-journey/landing.mjs'
import { animeAudio } from '../lib/anime-city/audio.mjs'
import { createFrame, createCarModel, createMix, mixFor } from '../lib/graphite-sound/model.mjs'
import { AVENUE, DRIVE, createDrive, launchTime, cityOffset, toCity, carState, matchCamera, REAR_FACE, toCarFrame, fromCarFrame, createAutopilot, journeyTimeline, HANDOVERS, JOURNEY } from '../lib/graphite-journey/match.mjs'

// The Graphite journey (development only): Between Worlds hands over to Graphite City. The
// hand-over is exact where it can be (car state, camera pose, the pixel the car stands on) and
// the City drive that follows is deterministic, stays in its lane and stops before the far end.
const root = new URL('../', import.meta.url)
const read = p => readFileSync(new URL(p, root))
const M = JSON.parse(read('public/graphite-between-worlds/departure-v0.6/manifest.json'))
const pack = JSON.parse(read('public/graphite-3d/993-turbo/manifest.json'))
const glb = JSON.parse(read('public/graphite-city/993-turbo/manifest.json'))
const spec = specFor(VEHICLES['993-turbo'], glb)
const side = pack.views.list.find(v => v.heading === 180)
const anchorOffset = (side.anchor[1] - side.ground[1]) / Math.sin(pack.camera.elevationDeg * Math.PI / 180)
// The lab's stage at the two review viewports (BetweenWorldsLab: 1180×558 desktop, phones 390×420).
const VIEWS = [[1180, 558], [366, 420]].map(([width, height]) => ({ width, height, stageScale: Math.min(1, width * .84 / 432) }))
const timeline = view => buildTimeline(M, view, { anchorOffset, elevLow: 0, elevHigh: 10 })

test('the cut lands on the City avenue the City starts on, straight and at speed', () => {
  for (const view of VIEWS) {
    const tl = timeline(view), j = journeyTimeline(tl.markers)
    assert.ok(j.cut > tl.markers.chase && j.cut + j.H < tl.end, 'the cut and its hand-over fall inside the lab\'s settled chase')
    const s = tl.at(j.cut), o = cityOffset(s), c = carState(s, tl.at(j.cut + 1000 / 120), o)
    assert.ok(Math.abs(c.x - AVENUE.laneX) < 1e-9, 'on the avenue\'s right-hand lane')
    assert.ok(Math.abs(c.z - AVENUE.startZ) < 1e-9 && c.z < AVENUE.junctionZ - ROAD / 2 - 4, 'just past the southern junction')
    // The opening lands on an empty stretch: the crossing behind (zebra and stop line, to 3.7 m inside
    // the block) is below the frame's bottom edge, and the next crossing is well ahead.
    const m = matchCamera(s, view.height, o, REAR_FACE), cam = new THREE.PerspectiveCamera(m.fov, view.width / view.height, .1, 4000)
    cam.position.set(...m.pos); cam.lookAt(new THREE.Vector3(...m.look)); cam.updateMatrixWorld(); cam.updateProjectionMatrix()
    const ray = new THREE.Vector3(0, -1, .5).unproject(cam).sub(cam.position).normalize(), bottom = cam.position.clone().addScaledVector(ray, -cam.position.y / ray.y)
    const stopLine = AVENUE.junctionZ - ROAD / 2 - 3.7, nextCrossing = roadLine(N - 1) + ROAD / 2 + 2.9
    assert.ok(bottom.z < stopLine - 1, `the frame's bottom edge meets the road ${(stopLine - bottom.z).toFixed(1)} m past the stop line behind`)
    assert.ok(c.z - nextCrossing > 45, `the next crossing is ${(c.z - nextCrossing).toFixed(0)} m ahead`)
    assert.ok(Math.abs(Math.abs(c.yaw) - Math.PI) < 1e-3, 'heading −z, toward the highway')
    assert.ok(c.vx > 15 && c.vx < 17.5 && Math.abs(c.vy) < .01 && Math.abs(c.r) < .01, 'settled, at the lab\'s cruise')
    assert.ok(Math.abs(s.elev - 10) < 1e-9 && s.dist / PX_PER_M > 15, 'the lab camera is at the pack\'s 10° chase')
  }
})

test('the City camera at the cut sees the car exactly where the lab drew it', () => {
  for (const view of VIEWS) {
    const tl = timeline(view), j = journeyTimeline(tl.markers), s = tl.at(j.cut), o = cityOffset(s)
    const lab = createCamera({ tx: s.tx, tz: s.tz, dist: s.dist, scale: s.scale, cx: view.width / 2, cy: view.height * s.frameY, pitch: s.elev })
    const m = matchCamera(s, view.height, o)
    const cam = new THREE.PerspectiveCamera(m.fov, view.width / view.height, .1, 4000)
    cam.position.set(...m.pos); cam.lookAt(new THREE.Vector3(...m.look)); cam.updateMatrixWorld(); cam.updateProjectionMatrix()
    const three = (x, y, z) => { const v = new THREE.Vector3(...toCity(o, x, y, z)).project(cam); return [(v.x + 1) / 2 * view.width, (1 - v.y) / 2 * view.height] }
    // The car's footprint and roof (a 4.3 × 1.8 × 1.3 m box around its ground point) and the lab's target.
    let worst = 0
    for (const [dx, dy, dz] of [[0, 0, 0], [-.9, 0, -2.15], [.9, 0, -2.15], [-.9, 0, 2.15], [.9, 0, 2.15], [-.8, 1.3, 1], [.8, 1.3, 1], [0, 0, -3]]) {
      const P = [s.x + dx * PX_PER_M, dy * PX_PER_M, s.z + dz * PX_PER_M], a = lab.project(...P), b = three(...P)
      worst = Math.max(worst, Math.hypot(a.x - b[0], a.y - b[1]))
    }
    // A tilt stands in for the lab's lens shift: exact at the aimed point, and off by a perspective
    // residue elsewhere on the car's box (largest at the rear bumper's lower corners, ~0.5 px across).
    // Re-specified from ¾ px when the cut moved to the settled chase (round 4), where the car sits
    // lower in the frame: no aim brings it under 0.75 px there (measured 0.76–0.94 px).
    assert.ok(worst < 1, `car within 1 px of the lab's projection (${worst.toFixed(3)} px at ${view.width}×${view.height})`)
    // The car's body centre lands on the lab's pixel exactly (the aim is chosen for it); the lab's
    // target, 3 m ahead, within a pixel or two (a tilt stands in for the lab's lens shift).
    const cc = lab.project(s.x, .6 * PX_PER_M, s.z), c3 = three(s.x, .6 * PX_PER_M, s.z), T = three(s.tx, 0, s.tz)
    assert.ok(Math.hypot(cc.x - c3[0], cc.y - c3[1]) < 1e-3, `the car lands on the lab's pixel (${(cc.x - c3[0]).toFixed(4)}, ${(cc.y - c3[1]).toFixed(4)})`)
    assert.ok(Math.abs(T[0] - view.width / 2) < 1e-6 && Math.abs(T[1] - view.height * s.frameY) < 2, `the target within 2 px (${(T[1] - view.height * s.frameY).toFixed(2)})`)
    // Far away the tilt (vs the lab's lens shift) shows a little: a point on the horizon-ward street.
    const far = [s.x, 0, s.z - 150 * PX_PER_M], fa = lab.project(...far), fb = three(...far)
    assert.ok(Math.hypot(fa.x - fb[0], fa.y - fb[1]) < 2.5, `150 m down the street within 2.5 px (${Math.hypot(fa.x - fb[0], fa.y - fb[1]).toFixed(2)})`)
    // Backed off along its ray to size the car's rear like the render: the target keeps its pixel,
    // the car its place, and the car's rear section reads at the size the lab drew it at the centre.
    const mb = matchCamera(s, view.height, o, REAR_FACE)
    const cb = new THREE.PerspectiveCamera(mb.fov, view.width / view.height, .1, 4000)
    cb.position.set(...mb.pos); cb.lookAt(new THREE.Vector3(...mb.look)); cb.updateMatrixWorld(); cb.updateProjectionMatrix()
    const pb = (x, y, z) => { const v = new THREE.Vector3(...toCity(o, x, y, z)).project(cb); return [(v.x + 1) / 2 * view.width, (1 - v.y) / 2 * view.height] }

    // ...and the centre of that rear section lands where the pack's orthographic sprite draws it.
    const g0 = lab.project(s.x, 0, s.z), rc = pb(s.x, .6 * PX_PER_M, s.z + REAR_FACE * PX_PER_M)
    const el = s.elev * Math.PI / 180, spriteY = g0.y + (REAR_FACE * Math.sin(el) - .6 * Math.cos(el)) * PX_PER_M * g0.k
    assert.ok(Math.abs(rc[0] - g0.x) < 1e-3 && Math.abs(rc[1] - spriteY) < 1e-3, 'backed off: the rear section centred on the drawn car')
    const w = (P, z) => { const a = P(s.x - .9 * PX_PER_M, 0, z), b = P(s.x + .9 * PX_PER_M, 0, z); return Math.hypot(a[0] - b[0], a[1] - b[1]) }
    const labW = w((x, y, z) => { const q = lab.project(x, y, z); return [q.x, q.y] }, s.z), rearW = w(pb, s.z + REAR_FACE * PX_PER_M)
    assert.ok(Math.abs(rearW / labW - 1) < .01, `the rear section at the drawn size (${(rearW / labW).toFixed(3)})`)
    // The rig in the car's frame and back is the same pose.
    const c = carState(s, null, o), back = fromCarFrame(toCarFrame(m, c), c)
    for (const k of ['pos', 'look']) for (let i = 0; i < 3; i++) assert.ok(Math.abs(back[k][i] - m[k][i]) < 1e-9)
  }
})

test('the City car continues the lab car\'s path through the hand-over', () => {
  // The lab's drift runs Graphite City's vehicle model (its default spec); the City drives the 993's
  // spec under the autopilot. Over the hand-over window the two cars may not part visibly.
  const view = VIEWS[0], tl = timeline(view), j = journeyTimeline(tl.markers), s = tl.at(j.cut), o = cityOffset(s)
  const car = Object.assign(createVehicleState(carState(s, tl.at(j.cut + 1000 / 120), o)), (({ vx, vy, r }) => ({ vx, vy, r }))(carState(s, tl.at(j.cut + 1000 / 120), o)))
  car.speed = Math.hypot(car.vx, car.vy)
  const ap = createAutopilot()
  // The journey's camera follows the City car through the window (the car never moves on screen), so
  // the parting shows only as the street behind the opening sliding by that much.
  let early = 0, worst = 0
  for (let i = 1; i * STEP * 1000 <= Math.max(...Object.values(HANDOVERS)); i++) {
    stepVehicle(car, spec, ap(car, (i - 1) * STEP), null)
    const lab = tl.at(j.cut + i * STEP * 1000), [x, , z] = toCity(o, lab.x, 0, lab.z), d = Math.hypot(car.x - x, car.z - z)
    worst = Math.max(worst, d); if (i * STEP <= .3) early = Math.max(early, d)
    assert.ok(Math.abs(car.x - x) < .005, 'side by side in the lane')
  }
  // Screen px per metre at the car's distance from the lab camera (focal length over depth).
  const pxPerM = s.scale * s.dist / (s.dist - 3 * PX_PER_M) * PX_PER_M
  assert.ok(early * pxPerM < 1, `under 1 px of the street at the car while the opening passes over it (${(early * pxPerM).toFixed(2)} px)`)
  assert.ok(worst < .15, `within 15 cm by the end of the longest hand-over (${(worst * 100).toFixed(2)} cm)`)
})

test('the autopilot keeps its lane, calms, and stops before the far junction', () => {
  const city = createCity(), world = createCollisionWorld(cityObstacles(city))
  const view = VIEWS[0], tl = timeline(view), j = journeyTimeline(tl.markers), s = tl.at(j.cut), o = cityOffset(s)
  const c = carState(s, null, o), car = Object.assign(createVehicleState(c), { vx: c.vx, vy: c.vy, r: c.r })
  car.speed = car.vx
  const ap = createAutopilot()
  let lane = 0, t = 0
  for (; t < 60; t += STEP) { stepVehicle(car, spec, ap(car, t), world); lane = Math.max(lane, Math.abs(car.x - AVENUE.laneX)); assert.equal(car.contact > 0, false, 'never touches anything') }
  assert.ok(lane < .05, `holds the lane (${lane.toFixed(3)} m)`)
  assert.ok(car.speed < .05 && car.z > AVENUE.stopZ - 1 && car.z < AVENUE.stopZ + 8, `stopped before the far junction (z ${car.z.toFixed(1)}, ${car.speed.toFixed(2)} m/s)`)
  assert.ok(Math.abs(heightAt(city, car.x, car.z)) < 1e-9, 'on the road')
  // (The journey's own drive, launch to landing, is tested below: createAutopilot is its cruise and the seam.)
  assert.ok(roadLine(0) < AVENUE.stopZ)
})

test('the journey beats are ordered and the hand-over styles differ only in length', () => {
  const tl = timeline(VIEWS[0]), prog = progressionTimeline({ start: 'graphite' }).duration
  for (const handover of Object.keys(HANDOVERS)) {
    const j = journeyTimeline(tl.markers, { handover, progression: prog }), m = j.markers
    assert.ok(m.handover < m.cut, 'the review jump lands before the cut')
    const order = ['drive', 'swap', 'drift', 'chase', 'cut', 'city', 'progression', 'control']
    for (let i = 1; i < order.length; i++) assert.ok(m[order[i]] >= m[order[i - 1]], `${order[i - 1]} ≤ ${order[i]} (${handover})`)
    assert.equal(j.handed - j.cut, HANDOVERS[handover])
    assert.equal(j.rigK(j.rigFrom), 0); assert.equal(j.rigK(j.rigTo), 1)
    assert.ok(j.progressionAt >= j.rigTo - 1000, 'the progression starts as the camera arrives')
    assert.equal(j.end, j.land + DRIVE.landing * 1000); assert.equal(j.land, j.progressionAt + prog * 1000)
    // The launch: just before the progression, but never more than launchMax before landing (long progressions launch later).
    assert.ok(Math.abs(j.launch - Math.max(j.progressionAt - DRIVE.launchLead * 1000, j.land - DRIVE.launchMax * 1000)) < 1e-6, 'launch time')
  }
})

test('the progression pace: 1× is the City demo exactly, the 3× candidate is 7–9 s, every style held long enough to read', () => {
  assert.deepEqual(progressionPace(1), { hold: 1.4, morph: 3.6 })
  assert.equal(progressionTimeline({ start: 'graphite', ...progressionPace(1) }).duration, progressionTimeline({ start: 'graphite' }).duration)
  const d = k => progressionTimeline({ start: JOURNEY.progressionStart, ...progressionPace(k) }).duration
  assert.equal(JOURNEY.progressionSpeed, 3)
  assert.ok(d(3) >= 7 && d(3) <= 9, `3×: ${d(3).toFixed(1)} s`)
  for (const k of JOURNEY.progressionSpeeds) {
    const p = progressionPace(k), tl = progressionTimeline({ start: 'graphite', ...p })
    assert.ok(p.hold >= .7, `${k}×: each style holds ${p.hold.toFixed(2)} s`)
    // Every style is on screen alone, unblended, for its hold.
    for (let s = 0; s < tl.stages.length; s++) {
      const mid = s === 0 ? p.hold / 2 : p.hold + (s - 1) * (p.hold + p.morph) + p.morph + p.hold / 2
      const at = tl.at(mid); assert.equal(at.amount, 0); assert.equal(at.from, tl.stages[s])
    }
    if (k > 1) assert.ok(d(k) < d(k - 1), 'faster is shorter')
  }
})

test('the cut is where the lab camera has settled: the car does not move on screen through the hand-over', () => {
  for (const view of VIEWS) {
    const tl = timeline(view)
    for (const handover of Object.keys(HANDOVERS)) {
      const j = journeyTimeline(tl.markers, { handover, labEnd: tl.end })
      assert.ok(j.handed < tl.end, 'the hand-over ends inside the lab')
      const at = ms => { const s = tl.at(ms), c = createCamera({ tx: s.tx, tz: s.tz, dist: s.dist, scale: s.scale, cx: view.width / 2, cy: view.height * s.frameY, pitch: s.elev }); return c.project(s.x, 0, s.z) }
      const a = at(j.cut), b = at(j.handed + 1000 / 120)
      assert.ok(Math.hypot(b.x - a.x, b.y - a.y) < 1.5 && Math.abs(b.k / a.k - 1) < .005, `${view.width}, ${handover}: ${Math.hypot(b.x - a.x, b.y - a.y).toFixed(2)} px, ${((b.k / a.k - 1) * 100).toFixed(2)}%`)
    }
  }
})

test('the cascade: every later style races out at once, nested, staggered, landing on real in its length', async () => {
  const { CASCADE_LAG, CASCADE_DURATIONS } = await import('../lib/graphite-city/progression.mjs')
  for (const cascade of CASCADE_DURATIONS) {
    const p = progressionPace(JOURNEY.progressionSpeed), tl = progressionTimeline({ start: 'graphite', ...p, mode: 'cascade', cascade })
    assert.equal(tl.duration, 2 * p.hold + cascade)
    assert.equal(tl.at(p.hold - 1e-3).from, 'graphite'); assert.equal(tl.at(p.hold - 1e-3).amount, 0)
    const end = tl.at(p.hold + cascade); assert.equal(end.from, 'real'); assert.equal(end.amount, 0)
    let overlap = 0
    for (let t = p.hold; t < p.hold + cascade; t += 1 / 240) {
      const s = tl.at(t); assert.deepEqual(s.stack.map(l => l.style), ['blueprint', 'clay', 'watercolour', 'real'])
      for (let i = 1; i < s.stack.length; i++) assert.ok(s.stack[i].radius <= s.stack[i - 1].radius, 'nested: each sphere inside the one before')
      if (s.stack.filter(l => l.radius > 0 && l.radius < 1599).length >= 3) overlap++
    }
    assert.ok(overlap / (cascade * 240) > .4, `several rings on screen at once for much of it (${(overlap / (cascade * 240) * 100).toFixed(0)}%)`)
    // Each sphere starts a few frames after the one before.
    const starts = ['blueprint', 'clay', 'watercolour', 'real'].map((_, i) => { for (let t = p.hold; ; t += 1 / 1000) if (tl.at(t).stack[i].radius > 0) return t })
    for (let i = 1; i < 4; i++) assert.ok(Math.abs(starts[i] - starts[i - 1] - CASCADE_LAG * cascade) < 2e-3, 'staggered by CASCADE_LAG of its length')
  }
})

test('the chain: the morphs back to back, no holds, no overlap; 2.5× is the default; every style registers', async () => {
  const { progressionChain, CHAIN_SPEEDS, CHAIN_LAST } = await import('../lib/graphite-city/progression.mjs')
  assert.equal(JOURNEY.progressionMode, 'chain'); assert.equal(JOURNEY.chainSpeed, 2.5)
  assert.deepEqual([...CHAIN_SPEEDS], [1.25, 1.5, 2, 2.5, 3, 4])
  for (const k of CHAIN_SPEEDS) {
    const c = progressionChain(k), tl = progressionTimeline({ start: 'graphite', ...c })
    assert.ok(Math.abs(tl.duration - (3 + CHAIN_LAST) * 3.6 / k) < 1e-9, `${k}×: ${tl.duration} s (three morphs and the eased last)`)
    // Always morphing (no holds), one pair at a time (no overlap), each morph starting where the last ended.
    let prev = null; const holds = {}, dt = 1 / 1000
    for (let t = 1e-4; t < tl.duration; t += dt) {
      const s = tl.at(t); assert.equal(s.amount, 1, `morphing at ${t.toFixed(3)}`); assert.ok(!s.stack)
      if (prev && s.step !== prev.step) { assert.equal(s.step, prev.step + 1); assert.equal(s.from, prev.to) }
      // A style holds the street while its sphere is past 100 m and the next has not left the car (6 m).
      if (s.radius < 6) holds[s.from] = (holds[s.from] || 0) + dt; else if (s.radius >= 100) holds[s.to] = (holds[s.to] || 0) + dt
      prev = s
    }
    assert.equal(tl.at(tl.duration).from, 'real'); assert.equal(tl.at(tl.duration).amount, 0)
    if (k === 2.5 || k === 3) for (const st of ['blueprint', 'clay', 'watercolour']) assert.ok(holds[st] >= .75, `${k}×: ${st} holds the street ${holds[st].toFixed(2)} s`)
    // Only the last morph (to real) is eased out: it spans morph × CHAIN_LAST, the others morph.
    const lastStart = tl.duration - c.morph * CHAIN_LAST
    assert.equal(tl.at(lastStart + 1e-6).step, 3); assert.equal(tl.at(lastStart - 1e-6).step, 2)
    assert.equal(tl.at(c.morph - 1e-6).step, 0); assert.equal(tl.at(c.morph + 1e-6).step, 1)
  }
})

test('the drive: flat out through the progression, then a 90° handbrake slide to a stop, for every mode', async () => {
  const { progressionChain, CHAIN_SPEEDS } = await import('../lib/graphite-city/progression.mjs')
  const city = createCity(), world = createCollisionWorld(cityObstacles(city)), posts = city.street.posts
  const specs = new Map(), specOf = g => g ? (specs.get(g) ?? specs.set(g, { ...spec, governor: g }).get(g)) : spec
  const tl = timeline(VIEWS[0])
  const modes = [...CHAIN_SPEEDS.map(k => progressionChain(k)), ...[1, 3].map(k => progressionPace(k)), ...[.4, 1].map(c => ({ ...progressionPace(3), mode: 'cascade', cascade: c }))]
  for (const reduced of [false, true]) for (const pace of modes) {
    const prog = progressionTimeline({ start: 'graphite', ...pace }).duration, j = journeyTimeline(tl.markers, { progression: prog, labEnd: tl.end })
    const at = ms => (ms - j.cut) / 1000, s = tl.at(j.cut), o = cityOffset(s), c = carState(s, tl.at(j.cut + 1000 / 120), o)
    const car = Object.assign(createVehicleState(c), { vx: c.vx, vy: c.vy, r: c.r }); car.speed = car.vx
    const drive = createDrive({ launchAt: at(j.launch), landAt: at(j.land), reduced })
    let top = 0, slip = 0, stopped = null, clear = Infinity, gov = 0
    for (let i = 0, t = 0; t <= at(j.control); i++, t = i * STEP) {
      const inp = drive(car, t); stepVehicle(car, specOf(inp.governor), inp, world)
      assert.equal(car.contact, 0, 'never touches anything'); assert.ok(Math.abs(heightAt(city, car.x, car.z)) < 1e-9, 'always on the road')
      top = Math.max(top, car.speed); if (car.speed > 3) slip = Math.max(slip, Math.abs(Math.atan2(car.vy, car.vx)))
      if (t > at(j.land)) for (const p of posts) clear = Math.min(clear, Math.hypot(p.x - car.x, p.z - car.z) - p.r)
      if (stopped === null && t > at(j.land) && car.speed < .02) stopped = t
      if (inp.governor) gov = Math.max(gov, inp.governor)
    }
    const name = `${pace.mode ?? 'steps'} ${prog.toFixed(1)} s${reduced ? ' (reduced)' : ''}`
    assert.ok(stopped !== null && at(j.control) - stopped >= .5, `${name}: at rest ≥ 0.5 s before the wheel (stopped ${stopped?.toFixed(2)})`)
    assert.ok(Math.abs(wrap(car.yaw - Math.PI / 2)) < .35, `${name}: square to the cross street (${(car.yaw * 57.3).toFixed(0)}°)`)
    assert.ok(slip > .7 && slip < 1.4, `${name}: a real slide (${(slip * 57.3).toFixed(0)}°), not a spin`)
    assert.ok(clear > 1.5, `${name}: ≥ 1.5 m from every post in the slide (${clear.toFixed(2)} m)`)
    if (reduced) assert.ok(top < DRIVE.reduced.governor + .5, `${name}: a gentler launch (${(top * 3.6).toFixed(0)} km/h)`)
    else assert.ok(gov === DRIVE.governor, 'the governor is lifted for the scripted run')
    if (!reduced && pace.mode === 'chain' && pace.morph === 3.6 / JOURNEY.chainSpeed) assert.ok(top * 3.6 > 160, `the default: flat out to ${(top * 3.6).toFixed(0)} km/h`)
  }
})

test('at top speed the car stays a solid presence: ≥ 70% of its cruise size on screen', async () => {
  const { chaseFraming } = await import('../lib/graphite-city/chase.mjs')
  // The City's chase (game.mjs CAMERAS.chase: 6.4 m back, 2 m up, looking 1 m up, 56° base field of view);
  // the car's apparent size goes as 1 / (its distance from the camera × tan(fov / 2)).
  const size = (speed, drama) => { const f = chaseFraming(speed, drama), d = Math.hypot(6.4 + f.dist, 1 + f.height); return 1 / (d * Math.tan((56 + f.fov) * Math.PI / 360)) }
  const cruise = size(60 / 3.6, 1)
  for (const kmh of [120, 150, 169, 200]) {
    const r = size(kmh / 3.6, 1) / cruise
    assert.ok(r >= .7, `${kmh} km/h, full drama: ${(r * 100).toFixed(0)}% of the cruise size`)
    assert.ok(r < 1, 'it does pull back with speed')
  }
})

test('the last style preserves all four hubs in screen space and rolls into the six-stop tour', async () => {
  const { progressionChain } = await import('../lib/graphite-city/progression.mjs')
  for (const view of VIEWS) for (const variant of ['stop','slide']) {
    const tl = timeline(view), aspect = view.width/view.height
    const progression = progressionTimeline({start:'graphite',...progressionChain(2.5)}).duration
    const base = journeyTimeline(tl.markers,{progression,labEnd:tl.end})
    const at = t => (t-base.cut)/1000
    const s = tl.at(base.cut)
    const initial = carState(s,tl.at(base.cut+1000*STEP),cityOffset(s))
    const j = planLanding(base,initial,spec,false,variant)
    assert.ok(j.land<j.anime && j.anime<j.unveiled && j.unveiled<=j.tour)
    assert.equal(j.anime<j.turn,variant==='slide')
    const drive = createDrive({launchAt:at(j.launch),landAt:at(j.land)})
    const car = Object.assign(createVehicleState(initial),initial,{speed:Math.hypot(initial.vx,initial.vy)})
    function pixels(p,rig) {
      const camera = new THREE.PerspectiveCamera(rig.fov,aspect,.1,175)
      camera.position.set(...rig.pos)
      camera.lookAt(...rig.look)
      camera.updateMatrixWorld()
      return Object.values(glb.hubs).map(h=>new THREE.Vector3(...h)
        .applyAxisAngle(new THREE.Vector3(0,1,0),p.yaw).add(new THREE.Vector3(p.x,p.y??0,p.z)).project(camera))
    }
    let samples = 0
    for (let t=0;t+STEP<=at(j.tour)+1e-9;t+=STEP) {
      if (t+STEP<=at(j.stopped)+1e-9) {
        const input = drive(car,t)
        stepVehicle(car,input.governor?{...spec,governor:input.governor}:spec,input)
      }
      const ms = base.cut+(t+STEP)*1000
      if (ms<j.anime || ms>=j.unveiled) continue
      const a = j.route(ms,car)
      const real = pixels(car,fromCarFrame(rearRig(aspect),car))
      const toon = pixels(a.car,{pos:a.rig.eye,look:a.rig.aim,
        fov:Math.atan(Math.tan(a.rig.fov*Math.PI/360)*Math.max(1,1.63/aspect))*360/Math.PI})
      for (let i=0;i<4;i++) assert.ok(toon[i].distanceTo(real[i])<1e-6)
      samples++
    }
    assert.ok(samples>140)
    const before = j.route(j.tour-.0001,car), after = j.route(j.tour)
    for (const k of ['x','y','z','wheelSpin','steer']) assert.ok(Math.abs(before.car[k]-after.car[k])<1e-6,k)
    assert.ok(Math.abs(wrap(before.car.yaw-after.car.yaw))<1e-6)
    for (const k of ['eye','aim']) for (let i=0;i<3;i++) assert.ok(Math.abs(before.rig[k][i]-after.rig[k][i])<1e-6)
    assert.equal(after.timeOfDay,0)
    for (const [i,ms] of j.stops.slice(0,-1).entries()) {
      const frame = j.route(ms+.01)
      assert.equal(frame.index,i)
      assert.ok(frame.holding && frame.car.speed===0)
    }
    assert.ok(j.route(j.end).done && j.route(j.end).timeOfDay===1)
  }
})

test('Anime City sound stays full range, with bounded synthetic air and real braking', () => {
  const f = createFrame(), model = createCarModel(), mix = createMix()
  const tl = timeline(VIEWS[0]), base = journeyTimeline(tl.markers,{progression:6.264,labEnd:tl.end})
  const s = tl.at(base.cut)
  const j = planLanding(base,carState(s,null,cityOffset(s)),spec,true,'slide')
  assert.equal(j.anime,base.control)
  let brake = 0, coast = 0, lane = 0, throttle = 0
  for (let ms=j.tour;ms<j.end;ms+=50) {
    const {car,rig} = j.route(ms)
    animeAudio(f,car,rig,1.9,ms,true,false)
    assert.equal(f.speed,car.speed)
    assert.ok(f.air>0 && f.air<.036 && f.near>0 && Math.abs(f.pan)<=1)
    if (car.z< -24) coast = Math.max(coast,f.air)
    if (car.x===-60 && car.z>0) lane = Math.max(lane,f.air)
    throttle = Math.max(throttle,f.throttle); brake = Math.max(brake,f.brake)
    if (ms===j.tour) model.reset(f)
    else model.advance(f,.05)
    mixFor(model.state,f,mix)
    assert.equal(mix.cutoff,18000)
    assert.ok(mix.wind>=f.air)
  }
  assert.ok(coast>lane*3 && lane>0 && brake>.4 && throttle>.4)
})
