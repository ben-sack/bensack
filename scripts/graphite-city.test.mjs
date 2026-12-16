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

// Architecture: every surface can be drawn in graphite and in colour, buildings are deterministic,
// stay within budget, and their street details never reach past the pavement.
import { createMeshBuilder } from '../lib/graphite-city/mesh.mjs'
import { buildBuilding, fitHeight, TYPES } from '../lib/graphite-city/architecture.mjs'
import { SURFACES, MAT, PALETTES } from '../lib/graphite-city/surfaces.mjs'

test('every surface has a material, a graphite tone and a colour', () => {
  const ids = new Set(Object.values(MAT))
  for (const [k, s] of Object.entries(SURFACES)) {
    assert.ok(ids.has(s.mat), k)
    assert.ok(s.tone > .2 && s.tone <= 1, `${k} tone`)
    assert.equal(s.color.length, 3); for (const c of s.color) assert.ok(c >= 0 && c <= 1, `${k} colour`)
  }
  for (const [k, list] of Object.entries(PALETTES)) for (const n of list) assert.ok(SURFACES[n], `${k}: ${n}`)
})

test('buildings are deterministic, fitted to whole floors and within the triangle budget', () => {
  const city = createCity()
  const build = () => { const m = createMeshBuilder(); for (const b of city.buildings) buildBuilding(m, b); return m.finish() }
  const a = build(), b = build()
  assert.deepEqual(a.position, b.position); assert.deepEqual(a.color, b.color); assert.deepEqual(a.surf, b.surf)
  const tris = a.index.length / 3
  assert.ok(tris < 420000, `${tris} triangles`)
  const ids = new Set(Object.values(MAT))
  for (let i = 0; i < a.surf.length; i += 3) { if (!ids.has(a.surf[i]) || !(a.surf[i + 1] > 0)) assert.fail(`vertex ${i / 3} surf`) }
  for (const bl of city.buildings) {
    assert.ok(TYPES[bl.type], bl.type)
    if (bl.type !== 'rowhouse') assert.equal(bl.h, fitHeight(bl.type, bl.h, bl.y0 ?? 0).top, `${bl.type} height`)
  }
})

test('facade details stay on the pavement, clear of the roads', () => {
  const city = createCity(), { sidewalk } = city.size
  for (const bl of city.buildings) {
    const m = createMeshBuilder(); buildBuilding(m, bl); const { position: p } = m.finish()
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, y1 = -Infinity
    for (let i = 0; i < p.length; i += 3) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y1 = Math.max(y1, p[i + 1]); z0 = Math.min(z0, p[i + 2]); z1 = Math.max(z1, p[i + 2]) }
    const reach = bl.edge ? 7 : sidewalk + 1.0 // portico steps may cross the pavement, never the kerb line + 1 m
    assert.ok(x0 >= bl.x0 - reach && x1 <= bl.x1 + reach && z0 >= bl.z0 - reach && z1 <= bl.z1 + reach, `${bl.type} ${bl.x0},${bl.z0} reaches ${[x0 - bl.x0, bl.x1 - x1, z0 - bl.z0, bl.z1 - z1].map(v => v.toFixed(2))}`)
    assert.ok(y1 <= bl.h + 15, `${bl.type} height ${y1} vs ${bl.h}`)
  }
})

// Street level: parked cars sit in the kerb lane facing their traffic and leave the driving lane
// open; furniture stands on the pavement, clear of buildings; everything is colourable and budgeted.
import { CAR_TYPES, buildCarShape, buildStreetItem } from '../lib/graphite-city/street.mjs'

test('parked cars keep to the kerb lane, face their traffic and leave the lane clear', () => {
  const city = createCity(), { road, n, pitch, half } = city.size, { parked } = city.street
  assert.ok(parked.length > 300, `${parked.length} parked`)
  const lines = Array.from({ length: n + 1 }, (_, k) => roadLine(k))
  for (const c of parked) {
    const T = CAR_TYPES[c.type], alongZ = Math.abs(Math.sin(c.yaw)) < .5
    const perp = alongZ ? c.x : c.z, along = alongZ ? c.z : c.x
    const L = lines.reduce((a, b) => Math.abs(perp - b) < Math.abs(perp - a) ? b : a)
    const d = Math.abs(perp - L)
    assert.ok(d + T.W / 2 <= road / 2 - .2 && d - T.W / 2 >= road / 4 + 1.0, `car ${c.x.toFixed(1)},${c.z.toFixed(1)} lane offset ${d.toFixed(2)}`)
    const u = ((along + half) % pitch + pitch) % pitch // clear of the junction box and its crossings
    assert.ok(u - T.L / 2 > road / 2 + 3.7 && u + T.L / 2 < pitch - road / 2 - 3.7, `car in a junction at ${along.toFixed(1)}`)
    const heading = [Math.sin(c.yaw), Math.cos(c.yaw)], right = [-heading[1], heading[0]] // keep right: the kerb is on the right
    assert.ok((alongZ ? right[0] * (c.x - L) : right[1] * (c.z - L)) > 0, 'faces its traffic')
    assert.equal(heightAt(city, c.x, c.z), 0)
  }
  const boxes = city.street.boxes
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], b = boxes[j]
    assert.ok(a.x1 <= b.x0 || b.x1 <= a.x0 || a.z1 <= b.z0 || b.z1 <= a.z0, `street solids ${i} and ${j} overlap`)
  }
  // The spawn lane runs clear for a straight drive of several blocks.
  const world = createCollisionWorld(cityObstacles(city)), s = createVehicleState(city.spawn)
  for (let i = 0; i < 6 / STEP; i++) { stepVehicle(s, spec, { throttle: .6, steer: 0 }, world); for (const c of bodyCircles(s, spec)) assert.equal(world.contact(c), null, `t ${(i * STEP).toFixed(2)}`) }
})

test('street furniture stands on the pavement, clear of buildings, and street level is budgeted', () => {
  const city = createCity(), { items } = city.street
  for (const it of items) {
    assert.equal(heightAt(city, it.x, it.z), KERB, `${it.type} at ${it.x.toFixed(1)},${it.z.toFixed(1)}`)
    assert.ok(!city.buildings.some(b => it.x > b.x0 - .3 && it.x < b.x1 + .3 && it.z > b.z0 - .3 && it.z < b.z1 + .3), `${it.type} inside a building`)
  }
  const m = createMeshBuilder()
  for (const it of items) buildStreetItem(m, it, KERB)
  const shapes = Object.fromEntries(Object.keys(CAR_TYPES).map(k => { const b = createMeshBuilder(); buildCarShape(b, b, k); return [k, b.finish()] }))
  for (const c of city.street.parked) m.place(shapes[c.type], c.x, 0, c.z, c.yaw, { mat: MAT.paint, color: [1, 0, 0] })
  const d = m.finish(), ids = new Set(Object.values(MAT))
  assert.ok(d.index.length / 3 < 220000, `${d.index.length / 3} street triangles`)
  for (let i = 0; i < d.surf.length; i += 3) if (!ids.has(d.surf[i]) || !(d.surf[i + 1] > 0)) assert.fail(`vertex ${i / 3} surf`)
  const st = createCity().street
  assert.deepEqual(st, city.street)
})
