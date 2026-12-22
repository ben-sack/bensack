// City edges (lib/anime-city/edges-gate.mjs): the door home at the entrance
// road. Gate, solid bounds, no fade anywhere, offer dwell/hysteresis and the way out's timeline (continuity, the mirrored
// entrance lens, exact stop).
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { CITY_EDGES_PRODUCTION, cityEdgesEnabled } from '../lib/anime-city/edges-gate.mjs'
import { readFileSync } from 'node:fs'
import { createOffer, door } from '../lib/anime-city/edges.mjs'
import { exitDrive } from '../lib/anime-city/coast-exit.mjs'
import { coastAt, exitShot, laneZ, openingTime, origin, swap, travelTime } from '../lib/anime-city/coast-route.mjs'
import { bounds } from '../lib/anime-city/network.mjs'
import { createDrive, kerbs } from '../lib/anime-city/drive.mjs'
import { buildMap } from '../lib/anime-city/map.mjs'
import { batch, details, extensions } from '../lib/anime-city/districts.mjs'
import { bay } from '../lib/anime-city/route.mjs'
import { VEHICLES } from '../lib/graphite-city/vehicles.mjs'
import { streetPlan } from '../lib/anime-city/sidewalks.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const manifest = JSON.parse(readFileSync(new URL('../public' + VEHICLES['993-turbo'].asset + 'manifest.json', import.meta.url), 'utf8'))

test('ships on (approved 2026-12-21); rollback restores the shipped city', () => {
  assert.equal(CITY_EDGES_PRODUCTION, true)
  assert.equal(cityEdgesEnabled(''), true, 'on in every build')
  assert.equal(cityEdgesEnabled('', 'production'), true)
  assert.equal(cityEdgesEnabled('', 'development'), true)
  // Rollback (the constant back to false): off in production, review only.
  assert.equal(cityEdgesEnabled('', 'production', false), false)
  assert.equal(cityEdgesEnabled('?edges=1', 'production', false), false, 'a query never reaches production')
  assert.equal(cityEdgesEnabled('', 'development', false), false)
  assert.equal(cityEdgesEnabled('?edges=1', 'development', false), true)
  assert.equal(cityEdgesEnabled('', 'production', true), true, 'the local review build')
  const read = env => JSON.parse(spawnSync(process.execPath, ['-e', "process.stdout.write(JSON.stringify(require('./next.config.js').env))"],
    { cwd: root, env: { PATH: process.env.PATH, ...env }, encoding: 'utf8' }).stdout).CITY_EDGES_REVIEW
  assert.equal(read({ CITY_EDGES_REVIEW: '1' }), '1')
  assert.equal(read({ CITY_EDGES_REVIEW: '1', NETLIFY: 'true' }), '', 'never on Netlify')
  assert.equal(read({ CITY_EDGES_REVIEW: '1', CONTEXT: 'production' }), '')
})

// As Explore builds it: the street plan (mountable sidewalks), the map, its
// extensions and every detail batch, then the shared vehicle.
const plan = streetPlan()
buildMap(true, plan)
extensions(true, plan)
const world = kerbs(plan)
for (const { draw } of details) batch(draw, plan)
const car = createDrive(manifest, world, { exit: true })

test('the car cannot leave the city: every bound is solid, head-on or glancing', () => {
  const deg = Math.PI / 180
  // Full throttle into each side (the bluff's stair and its railing, the
  // rail row by the tracks, the east avenue, the seawall), straight on and at
  // a slant that slides it along the wall. The entrance road's east end is
  // the one soft stop (exit-stop.test.mjs); it never lets the car out either.
  const runs = [
    ['bluff stairs', -116, -8, -90], ['bluff stairs, slant', -116, -12, -60], ['bluff north', -116, 40, -90],
    ['tracks', -60, 64, 0], ['tracks, slant', -40, 64, 30], ['north west corner', -114, 66, -45],
    ['east avenue', 15, 30, 90], ['east avenue, slant', 15, 20, 60], ['north east corner', 15, 64, 45],
    ['seawall', -60, bay + 1, 180], ['seawall, slant', -40, bay + 1, 150],
  ]
  const slack = .05
  for (const [name, x, z, yaw] of runs) {
    car.reset(0, { x, z, yaw: yaw * deg, speed: 14, steer: 0, wheelSpin: 0 })
    car.press('gas', 'test')
    let hit = 0
    for (let i = 0; i < 6 * 120; i++) {
      car.step(1 / 120, true)
      const s = car.s
      assert.ok(s.x > bounds.x0 - slack && s.x < bounds.x1 + slack && s.z > bounds.z0 - slack && s.z < bounds.z1 + slack,
        `${name}: car left the city at ${s.x.toFixed(2)}, ${s.z.toFixed(2)}`)
      if (s.contact) hit++
    }
    car.clear()
    assert.ok(hit > 0, `${name}: it met the boundary`)
  }
  // A glancing hit slides along the wall instead of stopping dead.
  car.reset(0, { x: 19, z: 0, yaw: 25 * deg, speed: 16, steer: 0, wheelSpin: 0 })
  car.press('gas', 'test')
  const z0 = car.s.z
  for (let i = 0; i < 3 * 120; i++) car.step(1 / 120, true)
  car.clear()
  assert.ok(car.s.z - z0 > 8 && car.s.x < bounds.x1, `slides along the east avenue (${(car.s.z - z0).toFixed(1)} m)`)
})

test('no fade anywhere, the entrance road included: the city has no pencil or paper edge', () => {
  // Nothing in the city view or the coast shader draws a fade toward a
  // bound; the way out's own graphite transition is the only one (its
  // uniforms: wash, pencil, depthMix). The browser check (explore-exit-browser)
  // measures the entrance road itself for white at every distance.
  const edges = readFileSync(new URL('../lib/anime-city/edges.mjs', import.meta.url), 'utf8')
  const view = readFileSync(new URL('../lib/anime-city/view.mjs', import.meta.url), 'utf8')
  const coast = readFileSync(new URL('../lib/anime-city/coast.mjs', import.meta.url), 'utf8')
  const ink = readFileSync(new URL('../lib/anime-city/ink.mjs', import.meta.url), 'utf8')
  for (const [name, src] of [['edges', edges], ['view', view], ['coast', coast], ['ink', ink]])
    assert.doesNotMatch(src, /edge(Fade|Line|Cut|K\b)|doorFade|runout/, `${name}: no edge fade`)
})

function drive(offer, s, seconds, dt = 1 / 60) {
  let shown = ''
  for (let t = 0; t < seconds; t += dt) {
    s.x += Math.sin(s.yaw) * s.speed * dt; s.z += Math.cos(s.yaw) * s.speed * dt
    shown = offer.step(s, dt)
  }
  return shown
}

test('"head home?" needs the car at rest at the door; a pass, a slide or a crawl never shows it', () => {
  const east = Math.PI / 2
  assert.equal(drive(createOffer(), { x: door.x - 20, z: laneZ, yaw: east, speed: 14, slip: 0 }, 2), '', 'a pass at speed')
  assert.equal(drive(createOffer(), { x: door.x - 4, z: laneZ, yaw: east, speed: 4, slip: .45 }, 1), '', 'mid-drift')
  // Still rolling: the exit's brake brings it to rest at the line first.
  assert.equal(drive(createOffer(), { x: door.x - 5.5, z: laneZ, yaw: east, speed: 2, slip: 0 }, .9), '', 'a crawl')
  assert.equal(drive(createOffer(), { x: door.x - 4, z: laneZ, yaw: east, speed: 0, slip: 0 }, .2), '', 'not before the dwell')
  const offer = createOffer(), s = { x: door.x - 4, z: laneZ, yaw: east, speed: 0, slip: 0 }
  assert.equal(drive(offer, s, .5), 'door')
  // The view holds the car while it shows; if it is moved on (a reset, a
  // seek) it hides.
  s.yaw = -east; s.speed = 10; assert.equal(drive(offer, s, 1), '')
})

test('only the entrance road offers the way home; never at any other edge', () => {
  const east = Math.PI / 2, north = 0
  // Stopped (or crawling) at the other corners, on the line or out past it:
  // the tracks under the elevated platform, the west end, the north east
  // corner and the east avenue north of the quay.
  const places = [
    { x: -60, z: bounds.z1 + 6, yaw: north }, { x: 19, z: 68, yaw: east }, { x: bounds.x1 + 8, z: 68, yaw: east },
    { x: -119, z: bounds.z1 + 3, yaw: north }, { x: bounds.x0 - 8, z: 0, yaw: -east }, { x: bounds.x0 - 20, z: 37, yaw: -east },
    { x: bounds.x1 + 6, z: 6, yaw: east }, { x: bounds.x1 + 6, z: 37, yaw: east }, { x: bounds.x1 - 2, z: door.z + 12, yaw: east },
  ]
  for (const p of places) for (const speed of [0, 1, 3])
    assert.equal(drive(createOffer(), { ...p, speed, slip: 0 }, 3, 1 / 60), '', `no offer at ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`)
  // The quay's east end facing out, at rest, is the one place it shows.
  assert.equal(drive(createOffer(), { x: door.x - 2, z: laneZ, yaw: east, speed: 0, slip: 0 }, 1), 'door')
  assert.equal(drive(createOffer(), { x: door.x - 2, z: laneZ, yaw: -east, speed: 0, slip: 0 }, 1), '', 'not facing into the city')
})

test('"keep exploring" holds until the car leaves the door and comes back', () => {
  const east = Math.PI / 2, offer = createOffer(), s = { x: door.x - 4, z: laneZ, yaw: east, speed: 0, slip: 0 }
  assert.equal(drive(offer, s, .8), 'door')
  offer.dismiss()
  assert.equal(drive(offer, s, 3), '', 'no nagging while it waits there')
  // Drive back into the city, then return to the mouth: offered again.
  Object.assign(s, { x: door.x - 12, speed: 0 }); assert.equal(drive(offer, s, .2), '')
  Object.assign(s, { x: door.x - 4, speed: 0 }); assert.equal(drive(offer, s, .8), 'door')
})

test('the way out drives forwards to an exact stop at the beach', () => {
  const plan = exitDrive({ x: door.x - 3, z: laneZ + 1.2, yaw: Math.PI / 2 + .2, speed: 3 })
  assert.ok(plan.duration > 6 && plan.duration < 20, plan.duration)
  let prev = plan.at(0)
  assert.ok(Math.abs(prev.car.z - (laneZ + 1.2)) < 1e-6 && Math.abs(prev.car.yaw - (Math.PI / 2 + .2)) < 1e-6, 'starts where the driver stopped')
  for (let u = 1 / 120; u <= plan.duration; u += 1 / 120) {
    const shot = plan.at(u)
    for (const v of [shot.car.x, shot.car.z, shot.car.speed, ...shot.rig.eye, ...shot.rig.aim, shot.rig.fov]) assert.ok(Number.isFinite(v))
    assert.ok(shot.car.x >= prev.car.x - 1e-9, 'never reverses')
    assert.ok(shot.car.x - prev.car.x < .2, 'no jump in position')
    assert.ok(Math.hypot(...shot.rig.eye.map((v, i) => v - prev.rig.eye[i])) < .35, `no jump in the lens at ${u.toFixed(2)}`)
    assert.ok(shot.colour <= prev.colour + 1e-9, 'colour only drains')
    prev = shot
  }
  // A colour beat first: the city stays in full colour, lens on the chase,
  // for the first stretch of road; then the transitions ease in.
  for (let u = 0; ; u += 1 / 30) {
    const shot = plan.at(u), travelled = shot.car.x - plan.at(0).car.x
    if (travelled > 26) break
    assert.equal(shot.colour, 1, `full colour ${travelled.toFixed(1)} m in`)
    assert.equal(shot.swing, 1)
  }
  assert.ok(plan.at(plan.duration * .6).colour < .5, 'graphite by the beach')
  const end = plan.at(plan.duration)
  assert.ok(Math.abs(end.car.x - origin) < .01 && end.car.speed === 0 && Math.abs(end.car.z - laneZ) < 1e-6)
  assert.equal(end.opening, 0)
})

test("the way out is the entrance's lens mirrored about the car (east-facing, no spin-out)", () => {
  // From the end of the entrance's spin-out (4.09 s) its lens has no slide in it.
  for (const t of [4.5, 6, 7.5, travelTime - .5]) {
    const way = coastAt(t), back = exitShot(openingTime(way.distance), way.distance, way.car.speed, 0, 0)
    assert.ok(Math.abs(back.swing - way.swing) < 1e-6, 'same swing over the same road')
    assert.ok(Math.abs(back.colour - way.colour) < 1e-9)
    const mirror = 2 * back.car.x - back.rig.eye[0]
    assert.ok(Math.abs(mirror - way.rig.eye[0]) < 1e-6, `eye mirrored at ${t}`)
    assert.ok(Math.abs(back.rig.eye[1] - way.rig.eye[1]) < 1e-6)
    assert.equal(back.car.yaw, Math.PI / 2)
    assert.equal(back.sand.heading, 180)
  }
  assert.equal(openingTime(0), 0)
  assert.ok(Math.abs(coastAt(openingTime(40)).distance - 40) < 1e-6)
})
