// City edges: the exit's soft stop (lib/anime-city/edges.mjs, drive.mjs).
// Driving into the entrance road's east end brakes the car to rest short of
// the bound with no rebound, the drive pauses while "head home?" shows,
// "keep exploring" releases it in place, and every other bound stays solid.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { createOffer, door, exitGap, exitStop, stopSpeed } from '../lib/anime-city/edges.mjs'
import { bounds } from '../lib/anime-city/network.mjs'
import { createDrive, kerbs } from '../lib/anime-city/drive.mjs'
import { buildMap } from '../lib/anime-city/map.mjs'
import { batch, details, extensions } from '../lib/anime-city/districts.mjs'
import { laneZ } from '../lib/anime-city/coast-route.mjs'
import { VEHICLES } from '../lib/graphite-city/vehicles.mjs'
import { streetPlan } from '../lib/anime-city/sidewalks.mjs'

const manifest = JSON.parse(readFileSync(new URL('../public' + VEHICLES['993-turbo'].asset + 'manifest.json', import.meta.url), 'utf8'))
const plan = streetPlan()
buildMap(true, plan)
extensions(true, plan)
const world = kerbs(plan)
for (const { draw } of details) batch(draw, plan)
const east = Math.PI / 2, deg = Math.PI / 180

// As view.mjs runs it: the drive, then the offer, which holds the car.
function session() {
  const car = createDrive(manifest, world, { exit: true }), offer = createOffer()
  let away = ''
  const tick = dt => { car.step(dt, true); away = offer.step(car.s, dt); car.hold(away === 'door'); return away }
  return { car, offer, tick, get away() { return away }, stay() { offer.dismiss(); away = ''; car.hold(false) } }
}

// Full throttle along the quay into the door, at a given frame step (on the
// quay's clear centre line, from past the plaza: the car reaches ~21 m/s).
function driveIn(dt, from = -60) {
  const run = session(), { car } = run
  car.reset(0, { x: from, z: door.z, yaw: east, speed: 0, steer: 0, wheelSpin: 0 })
  car.press('gas', 'KeyW')
  const trace = []
  for (let t = 0; t < 25 && run.away !== 'door'; t += dt) {
    run.tick(dt)
    trace.push({ t, x: car.s.x, vx: car.s.vx, speed: car.s.speed, contact: car.s.contact, gap: exitGap(car.s, car.spec) })
  }
  return { run, trace }
}

function brakeStats(trace) {
  const top = trace.reduce((a, b) => b.speed > a.speed ? b : a)
  // The brake starts where the car stops gaining speed under full throttle.
  const start = trace.findIndex(p => p === top)
  const rest = trace.findIndex((p, i) => i > start && p.speed < .05)
  assert.ok(rest > 0, 'comes to rest')
  return { top: top.speed, distance: trace[rest].x - top.x, seconds: trace[rest].t - top.t, end: trace[rest].x }
}

test('full throttle into the exit: a smooth, short stop with no contact and no rebound', () => {
  const { run, trace } = driveIn(1 / 120)
  assert.equal(run.away, 'door', 'the offer shows at rest')
  const { top, distance, seconds, end } = brakeStats(trace)
  console.log(`${top.toFixed(1)} m/s to rest over ${distance.toFixed(1)} m in ${seconds.toFixed(2)} s`)
  assert.ok(top > 15, `arrives at speed (${top.toFixed(1)} m/s)`)
  // A firm road-car stop: within what the brake curve allows, never a crawl.
  const ideal = top ** 2 / (2 * exitStop.decel)
  assert.ok(distance < ideal + 6 && seconds < top / exitStop.decel + 1.2, `stop over ${distance.toFixed(1)} m in ${seconds.toFixed(2)} s`)
  for (let i = 1; i < trace.length; i++) {
    const p = trace[i], q = trace[i - 1]
    assert.equal(p.contact, 0, `never meets the bound (${p.x.toFixed(2)})`)
    assert.ok(p.x >= q.x - 1e-9, `no rebound at ${p.t.toFixed(2)} s`)
    assert.ok(p.vx >= -1e-9, 'never rolls back')
    // No jolt: deceleration within the brake's peak (allow one step of rounding).
    assert.ok((q.speed - p.speed) / (p.t - q.t) < exitStop.decel * 1.15 + .5, `decel at ${p.t.toFixed(2)} s`)
  }
  assert.ok(end < bounds.x1, 'stops inside the city')
  assert.ok(Math.abs(exitGap(run.car.s, run.car.spec)) < .05, 'at the stop line')
})

test('the stop is frame-rate independent (30, 60, 120, 144 Hz and a stutter)', () => {
  const ends = [1 / 30, 1 / 60, 1 / 120, 1 / 144, .1].map(dt => {
    const { run } = driveIn(dt)
    assert.equal(run.away, 'door', `offered at ${Math.round(1 / dt)} Hz`)
    return run.car.s.x
  })
  for (const x of ends) assert.ok(Math.abs(x - ends[0]) < .02, `rests at the same line (${ends.map(v => v.toFixed(3)).join(', ')})`)
})

test('the brake curve: no faster than stops at the line, zero at it', () => {
  assert.equal(stopSpeed(0), 0)
  assert.equal(stopSpeed(-1), 0)
  let prev = 0
  for (let g = .05; g < 60; g += .05) { const v = stopSpeed(g); assert.ok(v > prev); prev = v }
  // Peak deceleration v·dv/dg stays within `decel`.
  for (let g = .01; g < 60; g += .1) {
    const v = stopSpeed(g), dv = (stopSpeed(g + 1e-4) - v) / 1e-4
    assert.ok(v * dv <= exitStop.decel + 1e-6)
  }
})

test('paused: the car holds exactly still with the throttle held, and input is ignored', () => {
  const { run } = driveIn(1 / 60)
  const { car } = run, at = { x: car.s.x, z: car.s.z, yaw: car.s.yaw }
  assert.ok(car.held)
  for (const key of ['gas', 'brake', 'left', 'right', 'handbrake']) car.press(key, 'k-' + key)
  car.press('stick', 'touch', { throttle: 1, brake: 0, handbrake: 0, steer: 1 })
  for (let t = 0; t < 8; t += 1 / 60) assert.equal(run.tick(1 / 60), 'door', 'the card stays until a choice')
  assert.deepEqual({ x: car.s.x, z: car.s.z, yaw: car.s.yaw }, at, 'not a millimetre')
  assert.equal(car.s.speed, 0)
})

test('"keep exploring" releases the car in place, at rest and drivable', () => {
  const { run } = driveIn(1 / 60)
  const { car } = run
  car.release('gas', 'KeyW')
  const at = { x: car.s.x, z: car.s.z, yaw: car.s.yaw }
  run.stay()
  assert.equal(car.held, false)
  run.tick(1 / 60)
  assert.deepEqual({ x: car.s.x, z: car.s.z, yaw: car.s.yaw }, at, 'no snap or reposition')
  assert.equal(car.s.speed, 0)
  // Drivable: reverse away.
  car.press('brake', 'KeyS')
  for (let t = 0; t < 1.5; t += 1 / 60) run.tick(1 / 60)
  assert.ok(car.s.x < at.x - 1, `reverses (${(at.x - car.s.x).toFixed(2)} m)`)
})

test('no instant re-offer: holding forward stays put without the card; offered again only after leaving and returning', () => {
  const { run } = driveIn(1 / 60)
  const { car } = run, at = { x: car.s.x }
  run.stay()
  // Still holding (and re-pressing, as key repeat does) the throttle at the line.
  for (let t = 0; t < 4; t += 1 / 60) { car.press('gas', 'KeyW'); assert.equal(run.tick(1 / 60), '', 'no re-offer while pressing on') }
  assert.ok(Math.abs(car.s.x - at.x) < 1e-3 && car.s.contact === 0 && car.s.speed < .05, `held at the line, not through it (${(car.s.x - at.x).toFixed(4)} m)`)
  car.release('gas', 'KeyW')
  for (let t = 0; t < 2; t += 1 / 60) assert.equal(run.tick(1 / 60), '', 'no re-offer once at rest either')
  // Reverse out of the door's mouth, then drive back in.
  car.press('brake', 'KeyS')
  for (let t = 0; t < 4 && run.offer.muted; t += 1 / 60) run.tick(1 / 60)
  car.release('brake', 'KeyS')
  for (let t = 0; t < 1; t += 1 / 60) run.tick(1 / 60)
  assert.equal(run.offer.muted, false, `left the door (x ${car.s.x.toFixed(1)})`)
  car.press('gas', 'KeyW')
  let away = ''
  for (let t = 0; t < 10 && away !== 'door'; t += 1 / 60) away = run.tick(1 / 60)
  assert.equal(away, 'door', 'offered again after coming back')
})

test('every other bound stays solid: the exit brake never acts away from the door', () => {
  const runs = [
    ['bluff stairs', -116, -8, -90], ['tracks', -60, 64, 0], ['east avenue', 15, 30, 90],
    ['east avenue, slant', 15, 20, 60], ['north east corner', 15, 64, 45], ['seawall', -60, door.z + 1, 180],
    ['reversing into the door', 16, laneZ, -90],
  ]
  for (const [name, x, z, yaw] of runs) {
    const car = createDrive(manifest, world, { exit: true })
    const back = name.startsWith('reversing')
    car.reset(0, { x, z, yaw: yaw * deg, speed: back ? 0 : 14, steer: 0, wheelSpin: 0 })
    car.press(back ? 'brake' : 'gas', 'test')
    let hit = 0, braked = 0
    for (let i = 0; i < 6 * 120; i++) {
      car.step(1 / 120, true)
      if (car.s.contact) hit++
      if (car.braking) braked++
    }
    assert.ok(hit > 0, `${name}: still meets the boundary`)
    assert.equal(braked, 0, `${name}: no exit brake`)
  }
  // Without the gate (rollback) the door is the old solid bound.
  const car = createDrive(manifest, world)
  car.reset(0, { x: 10, z: laneZ, yaw: east, speed: 14, steer: 0, wheelSpin: 0 })
  car.press('gas', 'test')
  let hit = 0
  for (let i = 0; i < 3 * 120; i++) { car.step(1 / 120, true); if (car.s.contact) hit++ }
  assert.ok(hit > 0)
})
