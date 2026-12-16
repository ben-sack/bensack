import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { STEP, vehicleSpec, createVehicleState, stepVehicle, createCollisionWorld, bodyCircles } from '../lib/graphite-city/vehicle.mjs'
import { createCity, cityObstacles, heightAt, placeAt, roadLine, KERB } from '../lib/graphite-city/city.mjs'

// Graphite City (development only): a real-time drive with the CC0 930 stand-in. The car mesh is
// served exactly as exported, the handling is deterministic and calm at the limit, and the
// district never traps or swallows the car.
const root = new URL('../', import.meta.url)
const read = p => readFileSync(new URL(p, root))
const DIR = 'public/graphite-city/930-turbo/'
const M = JSON.parse(read(DIR + 'manifest.json'))
const spec = vehicleSpec(M)
const run = (s, seconds, input, world) => { for (let i = 0; i < Math.round(seconds / STEP); i++) stepVehicle(s, spec, input, world); return s }
const beta = s => Math.atan2(s.vy, Math.abs(s.vx))

test('the 930 mesh is the recorded CC0 export', () => {
  assert.deepEqual(readdirSync(new URL(DIR, root)).sort(), ['car.glb', 'manifest.json'])
  const glb = read(DIR + 'car.glb')
  assert.equal(glb.toString('ascii', 0, 4), 'glTF')
  assert.equal(createHash('sha256').update(glb).digest('hex'), M.sha256)
  assert.match(M.source.model, /CC0/)
  assert.equal(M.vehicleId, '930-turbo')
  // Car-space geometry the runtime relies on: four hubs, a real 911 footprint.
  assert.deepEqual(Object.keys(M.hubs).sort(), ['wheel_FL', 'wheel_FR', 'wheel_RL', 'wheel_RR'])
  assert.ok(Math.abs(M.wheelbase - 2.272) < .03, 'wheelbase')
  assert.ok(M.extents.width < 2 && M.extents.length > 4 && M.extents.length < 4.4, 'extents')
  for (const [k, h] of Object.entries(M.hubs)) assert.equal(Math.sign(h[0]), k.endsWith('L') ? 1 : -1, k) // car left is +x
})

test('driving straight stays straight; power, governor and brakes are in a calm range', () => {
  const s = run(createVehicleState(), 8, { throttle: 1 })
  assert.equal(s.x, 0); assert.ok(s.z > 100)
  assert.ok(s.speed * 3.6 > 95 && s.speed * 3.6 < 115, `8 s: ${s.speed * 3.6} km/h`)
  run(s, 20, { throttle: 1 }); assert.ok(s.speed < spec.governor + .1, 'governor')
  const z0 = s.z, v0 = s.speed
  let t = 0; while (s.vx > .3) { stepVehicle(s, spec, { brake: 1 }); t += STEP }
  const decel = v0 / t
  assert.ok(decel > 7 && decel < 11, `braking ${decel.toFixed(1)} m/s²`)
  assert.ok(s.z - z0 < v0 * v0 / (2 * 7), 'stopping distance')
})

test('steering turns the expected way, settles, and the limit understeers', () => {
  const s = createVehicleState(); s.vx = 10
  run(s, 1, { steer: .5, throttle: .3 })
  assert.ok(s.yaw > .3 && s.x > 0, 'left is toward +x')
  run(s, 3, { throttle: .3 })
  assert.ok(Math.abs(s.r) < .01 && Math.abs(s.vy) < .05, 'returns to straight')
  // Full lock held at speed: no spin, sideslip stays small.
  for (const v of [12, 18, 25]) {
    const c = createVehicleState(); c.vx = v
    let worst = 0
    for (let i = 0; i < 3 / STEP; i++) { stepVehicle(c, spec, { steer: 1 }); worst = Math.max(worst, Math.abs(beta(c))) }
    assert.ok(worst < .25, `full lock at ${v} m/s: sideslip ${worst.toFixed(2)} rad`)
  }
})

test('the handbrake rotates the car; reverse engages from rest', () => {
  const a = createVehicleState(), b = createVehicleState(); a.vx = b.vx = 15
  run(a, .7, { steer: .6, handbrake: 1 }); run(b, .7, { steer: .6 })
  assert.ok(a.yaw > b.yaw + .3, `handbrake ${a.yaw.toFixed(2)} vs ${b.yaw.toFixed(2)} rad`)
  const r = run(createVehicleState(), 3, { brake: 1 })
  assert.ok(r.reversing && r.vx < -3 && r.vx >= -spec.reverseMax - .1)
  run(r, 2, { throttle: 1 }); assert.ok(!r.reversing)
})

test('the simulation is deterministic', () => {
  const script = s => { run(s, 2, { throttle: 1 }); run(s, 1, { steer: .7, throttle: .5 }); run(s, .5, { steer: -1, handbrake: 1 }); return s }
  assert.deepEqual(script(createVehicleState({ x: 3, z: 4, yaw: 1 })), script(createVehicleState({ x: 3, z: 4, yaw: 1 })))
})

test('walls stop the car without letting it through', () => {
  const w = createCollisionWorld({ boxes: [{ x0: -10, x1: 10, z0: 30, z1: 32 }], posts: [{ x: 0, z: -20, r: .3 }] })
  const s = createVehicleState()
  for (let i = 0; i < 6 / STEP; i++) { stepVehicle(s, spec, { throttle: 1 }, w); for (const c of bodyCircles(s, spec)) assert.ok(c.z + c.r <= 30.01) }
  assert.ok(s.speed < 1)
  const p = createVehicleState({ yaw: Math.PI })
  for (let i = 0; i < 4 / STEP; i++) { stepVehicle(p, spec, { throttle: 1 }, w); for (const c of bodyCircles(p, spec)) assert.ok(Math.hypot(c.x, c.z + 20) >= c.r + .3 - .01) }
})

test('the district is fixed by its seed and the car starts clear on the road', () => {
  const a = createCity(), b = createCity()
  assert.deepEqual(a, b)
  assert.notDeepEqual(createCity({ seed: 1 }).buildings, a.buildings)
  const world = createCollisionWorld(cityObstacles(a))
  const s = createVehicleState(a.spawn)
  for (const c of bodyCircles(s, spec)) assert.equal(world.contact(c), null)
  assert.equal(heightAt(a, s.x, s.z), 0)
  // Buildings stand inside their blocks (roads and their kerbs stay open), places are reachable.
  const { road, sidewalk, n } = a.size
  for (const bl of a.buildings.filter(x => !x.edge)) {
    const cx = (bl.x0 + bl.x1) / 2, cz = (bl.z0 + bl.z1) / 2
    assert.equal(heightAt(a, cx, cz), KERB)
    for (let k = 0; k <= n; k++) {
      const L = roadLine(k)
      assert.ok(bl.x1 <= L - road / 2 - sidewalk + 1e-6 || bl.x0 >= L + road / 2 + sidewalk - 1e-6 || bl.z0 < roadLine(0) - road || bl.z1 > roadLine(n) + road, `building x ${bl.x0}..${bl.x1} on street ${k}`)
      assert.ok(bl.z1 <= L - road / 2 - sidewalk + 1e-6 || bl.z0 >= L + road / 2 + sidewalk - 1e-6, `building z ${bl.z0}..${bl.z1} on street ${k}`)
    }
  }
  for (const p of a.places) {
    assert.equal(placeAt(a, p.x, p.z), p)
    assert.ok(!a.buildings.some(bl => p.x > bl.x0 && p.x < bl.x1 && p.z > bl.z0 && p.z < bl.z1), `${p.id} is not inside a building`)
  }
})

test('a long scripted drive through the district never leaves its bounds', () => {
  const city = createCity(), world = createCollisionWorld(cityObstacles(city)), { bounds } = cityObstacles(city)
  const s = createVehicleState(city.spawn)
  for (let i = 0; i < 90 / STEP; i++) {
    const t = i * STEP
    stepVehicle(s, spec, { throttle: .8, steer: Math.sin(t * .7) * .8, handbrake: t % 13 < .4 ? 1 : 0 }, world)
    assert.ok(s.x > bounds.x0 - .01 && s.x < bounds.x1 + .01 && s.z > bounds.z0 - .01 && s.z < bounds.z1 + .01, `t ${t.toFixed(1)}`)
    assert.ok(Number.isFinite(s.x + s.z + s.yaw + s.vx + s.vy + s.r))
  }
})
