// City edges candidate (lib/anime-city/edges-gate.mjs): the door home and
// the paper edges. Gate, gentle stop, offer dwell/hysteresis and the way
// out's timeline (continuity, the mirrored entrance lens, exact stop).
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { CITY_EDGES_PRODUCTION, cityEdgesEnabled } from '../lib/anime-city/edges-gate.mjs'
import { createOffer, door, edgeFade, nearestEdge, runout, runoutBounds } from '../lib/anime-city/edges.mjs'
import { exitDrive } from '../lib/anime-city/coast-exit.mjs'
import { coastAt, exitShot, laneZ, openingTime, origin, swap, travelTime } from '../lib/anime-city/coast-route.mjs'
import { bounds } from '../lib/anime-city/network.mjs'
import { kerbs } from '../lib/anime-city/drive.mjs'
import { streetPlan } from '../lib/anime-city/sidewalks.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))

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

test('the seawall stays; the other bounds open only with the candidate', () => {
  assert.equal(runoutBounds.z0, bounds.z0)
  assert.ok(runoutBounds.x0 < bounds.x0 && runoutBounds.x1 > bounds.x1 && runoutBounds.z1 > bounds.z1)
  // As Explore builds it: with the street plan (mountable sidewalks).
  const shipped = kerbs(streetPlan()), open = kerbs(streetPlan(), runoutBounds)
  const at = (world, x, z) => world.contact({ x, z, r: .9 })
  assert.ok(at(shipped, bounds.x0 - .2, -26.5), 'shipped: a wall at the west end')
  assert.equal(at(open, bounds.x0 - .2, -26.5), null, 'candidate: open past the west end')
  assert.ok(at(open, 0, bounds.z0 - .2), 'candidate: the seawall is still solid')
  assert.ok(at(kerbs(null, runoutBounds), 0, bounds.z0 - .2), 'road-only views too')
  // Past every open bound, along the rows and avenues that reach it, nothing
  // solid: not even the kerb strips beside walks paved past the outer roads.
  for (const z of [-26.5, 6, 37, 68]) for (const dx of [.6, 3, 8, 20])
    assert.equal(at(open, bounds.x0 - dx, z), null, `open ${dx} m past the west end at z ${z}`)
  for (const x of [-119, -86, -28, 19]) for (const dz of [.6, 3, 8])
    assert.equal(at(open, x, bounds.z1 + dz), null, `open ${dz} m past the north end at x ${x}`)
})

// A minimal car for the runout: position and body-frame velocity, coasting
// with a modest rolling resistance (0.4 m/s², the shared vehicle's order).
function roll(x, z, yaw, speed, seconds, dt = 1 / 120) {
  const s = { x, z, yaw, vx: speed, vy: 0 }
  for (let t = 0; t < seconds; t += dt) {
    const edge = runout(s), x0 = s.x, z0 = s.z
    s.x += Math.sin(s.yaw) * s.vx * dt; s.z += Math.cos(s.yaw) * s.vx * dt
    edge.after(x0, z0, dt)
    s.vx = Math.max(0, s.vx - .4 * dt)
  }
  return s
}

test('past a bound the car eases to a stop on paper, never at a wall', () => {
  for (const speed of [3, 10, 22, 32]) {
    const s = roll(bounds.x0 + 2, -26.5, -Math.PI / 2, speed, 30)
    const depth = nearestEdge(s.x, s.z).depth
    // The bleed takes it down to a walking crawl (which lets a driver facing
    // out turn round); rolling resistance does the rest. Never a wall.
    assert.ok(s.vx < .05, `stopped from ${speed} m/s (${s.vx.toFixed(2)})`)
    assert.ok(depth > 0 && depth < runoutBounds.x1 - bounds.x1 - 5, `${speed} m/s stops ${depth.toFixed(1)} m out, short of the backstop`)
  }
  // Gentle at walking pace: under 2.5 m/s² for the first second past the line.
  const s = { x: bounds.x0 - .01, z: 0, yaw: -Math.PI / 2, vx: 5, vy: 0 }
  const v0 = s.vx
  for (let t = 0; t < 1; t += 1 / 120) { const e = runout(s), x0 = s.x; s.x -= s.vx / 120; e.after(x0, s.z, 1 / 120) }
  assert.ok((v0 - s.vx) / 1 < 4.5)
  // Inward motion is never resisted, and the throttle fades only outside.
  const back = { x: bounds.x0 - 10, z: 0, yaw: Math.PI / 2, vx: 6, vy: 0 }
  const e = runout(back), x0 = back.x; back.x += 6 / 120; e.after(x0, 0, 1 / 120)
  assert.equal(back.vx, 6)
  assert.equal(runout({ x: 0, z: 0 }).throttle(1), 1)
  assert.ok(runout({ x: bounds.x0 - 8, z: 0, yaw: -Math.PI / 2 }).throttle(1) <= .35 + 1e-9, 'a crawl heading out')
  assert.equal(runout({ x: bounds.x0 - 20, z: 0, yaw: Math.PI / 2 }).throttle(1), 1, 'facing home, full throttle')
})

test('the paper fade shows only near an edge and keeps the way home drawn', () => {
  assert.equal(edgeFade(-50, 20).k, 0, 'mid-city: nothing fades')
  assert.equal(edgeFade(bounds.x0 + 1, 20).k, 1)
  const atDoor = edgeFade(door.x - 2, door.z)
  assert.equal(atDoor.door, true)
  assert.equal(atDoor.sky, 0, 'the sky over the road home stays')
  // The streets along the bounds stay drawn under the car: on any street,
  // even at the kerb on the line, the pencil only starts past the line.
  const along = [[-119, 20, 'west'], [19, 40, 'east'], [-60, 68, 'north'], [-119, 68, 'north west'], [19, 68, 'north east'],
    [bounds.x0, 0, 'west kerb'], [-60, bounds.z1, 'north kerb']]
  for (const [x, z, name] of along) {
    const f = edgeFade(x, z)
    assert.ok(f.k > 0 && f.lead - 2 >= 0, `${name}: pencil starts past the line (${f.lead})`)
  }
  // Off the road past the line the drawing runs out around the car (its
  // geometry gone at lead+16), so nothing the city drew out there closes
  // round the car or its camera; it recedes faster than the car advances.
  let cut = Infinity
  for (const out of [.5, 1, 2, 3, 4, 5, 6, 8, 30, 55]) {
    const f = edgeFade(bounds.x0 - out, 0)
    assert.ok(f.lead + 16 - out < cut, `${out} m out: the paper closes in`); cut = f.lead + 16 - out
    if (out >= 5) assert.ok(f.lead + 16 <= out, `${out} m out: the car stands on paper`)
  }
})

function drive(offer, s, seconds, dt = 1 / 60) {
  let shown = ''
  for (let t = 0; t < seconds; t += dt) {
    s.x += Math.sin(s.yaw) * s.speed * dt; s.z += Math.cos(s.yaw) * s.speed * dt
    shown = offer.step(s, dt)
  }
  return shown
}

test('"head home?" needs a settled car at the door; a pass or a slide never shows it', () => {
  const east = Math.PI / 2
  assert.equal(drive(createOffer(), { x: door.x - 20, z: laneZ, yaw: east, speed: 14, slip: 0 }, 2), '', 'a pass at speed')
  assert.equal(drive(createOffer(), { x: door.x - 4, z: laneZ, yaw: east, speed: 4, slip: .45 }, 1), '', 'mid-drift')
  assert.equal(drive(createOffer(), { x: door.x - 4, z: laneZ, yaw: east, speed: 3, slip: 0 }, .4), '', 'not before the dwell')
  const offer = createOffer(), s = { x: door.x - 4, z: laneZ, yaw: east, speed: 3, slip: 0 }
  assert.equal(drive(offer, s, .8), 'door')
  // Hysteresis: a brief slip or a little speed keeps it; driving off hides it.
  s.slip = .3; assert.equal(drive(offer, s, .2), 'door'); s.slip = 0
  s.speed = 7; assert.equal(drive(offer, s, .1), 'door')
  s.yaw = -east; s.speed = 10; assert.equal(drive(offer, s, 1), '')
})

test('only the entrance road offers the way home; every other edge just fades', () => {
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
  // The quay's east end facing out, at a crawl, is the one place it shows.
  assert.equal(drive(createOffer(), { x: door.x - 2, z: laneZ, yaw: east, speed: 1, slip: 0 }, 1), 'door')
  assert.equal(drive(createOffer(), { x: door.x - 2, z: laneZ, yaw: -east, speed: 1, slip: 0 }, 1), '', 'not facing into the city')
})

test('"keep exploring" holds until the car leaves the door and comes back', () => {
  const east = Math.PI / 2, offer = createOffer(), s = { x: door.x - 4, z: laneZ, yaw: east, speed: 2, slip: 0 }
  assert.equal(drive(offer, s, .8), 'door')
  offer.dismiss()
  assert.equal(drive(offer, s, 3), '', 'no nagging while it waits there')
  // Drive back into the city, then return to the mouth: offered again.
  Object.assign(s, { x: door.x - 12, speed: 0 }); assert.equal(drive(offer, s, .2), '')
  Object.assign(s, { x: door.x - 4, speed: 2 }); assert.equal(drive(offer, s, .8), 'door')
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
