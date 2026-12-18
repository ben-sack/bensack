import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { STEP, vehicleSpec, createVehicleState, stepVehicle, createCollisionWorld, bodyCircles } from '../lib/graphite-city/vehicle.mjs'
import { VEHICLES, VEHICLE_ORDER, DEFAULT_VEHICLE, specFor, cameraScale } from '../lib/graphite-city/vehicles.mjs'
import { createCity, cityObstacles, heightAt, placeAt, roadLine, KERB } from '../lib/graphite-city/city.mjs'

// Graphite City (development only): a real-time drive with the 993 Turbo. The car mesh is
// served exactly as exported, the handling is deterministic and calm at the limit, and the
// district never traps or swallows the car.
const root = new URL('../', import.meta.url)
const read = p => readFileSync(new URL(p, root))
const DIR = 'public/graphite-city/993-turbo/'
const M = JSON.parse(read(DIR + 'manifest.json'))
const spec = specFor(VEHICLES['993-turbo'], M)
const run = (s, seconds, input, world) => { for (let i = 0; i < Math.round(seconds / STEP); i++) stepVehicle(s, spec, input, world); return s }
const beta = s => Math.atan2(s.vy, Math.abs(s.vx))

test('the 993 mesh is the recorded export of Ben\'s build', () => {
  assert.deepEqual(readdirSync(new URL('public/graphite-city/', root)).sort(), ['993-turbo', '993-turbo-sack', 'env'], 'the City serves the 993 and its SACK-plate twin for Explore (and the real style\'s skies)')
  assert.deepEqual(readdirSync(new URL(DIR, root)).sort(), ['car.glb', 'manifest.json'])
  const glb = read(DIR + 'car.glb')
  assert.equal(glb.toString('ascii', 0, 4), 'glTF')
  assert.equal(createHash('sha256').update(glb).digest('hex'), M.sha256)
  assert.equal(M.vehicleId, '993-turbo')
  // Car-space geometry the runtime relies on: four hubs, a real 911 footprint.
  assert.deepEqual(Object.keys(M.hubs).sort(), ['wheel_FL', 'wheel_FR', 'wheel_RL', 'wheel_RR'])
  assert.ok(Math.abs(M.wheelbase - 2.272) < .03, 'wheelbase')
  assert.ok(M.extents.width < 2 && M.extents.length > 4 && M.extents.length < 4.4, 'extents')
  for (const [k, h] of Object.entries(M.hubs)) assert.equal(Math.sign(h[0]), k.endsWith('L') ? 1 : -1, k) // car left is +x
  assert.equal(spec.tyreRadius, M.tyreRadius)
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

// Street level: furniture stands on the pavement, clear of buildings, never blocks the lanes, and
// is colourable and budgeted.
import { buildStreetItem } from '../lib/graphite-city/street.mjs'

test('street furniture stands on the pavement, clear of buildings and the lanes, within budget', () => {
  const city = createCity(), { items } = city.street
  for (const it of items) {
    assert.equal(heightAt(city, it.x, it.z), KERB, `${it.type} at ${it.x.toFixed(1)},${it.z.toFixed(1)}`)
    assert.ok(!city.buildings.some(b => it.x > b.x0 - .3 && it.x < b.x1 + .3 && it.z > b.z0 - .3 && it.z < b.z1 + .3), `${it.type} inside a building`)
  }
  const boxes = city.street.boxes
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], b = boxes[j]
    assert.ok(a.x1 <= b.x0 || b.x1 <= a.x0 || a.z1 <= b.z0 || b.z1 <= a.z0, `street solids ${i} and ${j} overlap`)
  }
  // The spawn lane runs clear for a straight drive of several blocks.
  const world = createCollisionWorld(cityObstacles(city)), s = createVehicleState(city.spawn)
  for (let i = 0; i < 6 / STEP; i++) { stepVehicle(s, spec, { throttle: .6, steer: 0 }, world); for (const c of bodyCircles(s, spec)) assert.equal(world.contact(c), null, `t ${(i * STEP).toFixed(2)}`) }
  const m = createMeshBuilder()
  for (const it of items) buildStreetItem(m, it, KERB)
  const d = m.finish(), ids = new Set(Object.values(MAT))
  assert.ok(d.index.length / 3 < 80000, `${d.index.length / 3} street triangles`)
  for (let i = 0; i < d.surf.length; i += 3) if (!ids.has(d.surf[i]) || !(d.surf[i + 1] > 0)) assert.fail(`vertex ${i / 3} surf`)
  assert.deepEqual(createCity().street, city.street)
})

// Time of day: day keeps the approved look; golden and dusk change only light, sky and exposure.
import { TIMES, TIME_ORDER } from '../lib/graphite-city/daylight.mjs'
import { PAPER } from '../lib/graphite-city/graphite.mjs'

test('times of day share one shape, and day is the approved look', () => {
  const keys = Object.keys(TIMES.day).sort()
  assert.deepEqual(TIME_ORDER, ['day', 'golden', 'dusk'])
  for (const name of TIME_ORDER) {
    const t = TIMES[name]
    assert.deepEqual(Object.keys(t).sort(), keys, name)
    assert.ok(Math.abs(Math.hypot(...t.sunDir) - 1) < 1e-9 && t.sunDir[1] > 0, `${name} sun above the horizon`)
    assert.ok(t.exposure > .4 && t.exposure <= 1 && t.night >= 0 && t.night <= 1, name)
  }
  const d = TIMES.day
  assert.equal(d.exposure, 1); assert.equal(d.night, 0); assert.equal(d.sun, 2.15); assert.equal(d.hemi, 1.5)
  for (const k of ['skyGTop', 'skyGHor', 'skyCTop', 'skyCHor']) assert.deepEqual(d[k], PAPER, k)
  assert.deepEqual(d.sunTintG, [1, 1, 1])
  assert.ok(TIMES.dusk.night === 1 && TIMES.golden.sunDir[1] < d.sunDir[1])
})

// The car list and what makes the 993 a 993.
test('the car list: one car, the 993 Turbo, with its measurements in range', () => {
  assert.equal(DEFAULT_VEHICLE, '993-turbo')
  assert.deepEqual(VEHICLE_ORDER, Object.keys(VEHICLES))
  for (const [id, v] of Object.entries(VEHICLES)) {
    assert.equal(v.id, id); assert.equal(v.asset, `/graphite-city/${id}/`)
    for (const k of Object.keys(v.tuning)) assert.ok(k in vehicleSpec(), `${id}: unknown tuning key ${k}`)
    const [hx, hy, hz, hr] = v.headlamp
    assert.ok(v.bodyWidth > 1.6 && v.bodyWidth < 1.9, id)
    assert.ok(hx > .3 && hx < v.bodyWidth / 2 && hy > .4 && hy < 1 && hz > 1.4 && hz < v.nominal.extents.front && hr > .05 && hr < .2, `${id} headlamp`)
  }
  const c = cameraScale(M)
  assert.ok(Math.abs(c.length - 1) < .05 && Math.abs(c.height - 1) < .06, 'framing stays close to the tuned 911')
})

test('the 993 lights like the real car: headlamps and tail lamps, not indicators, fog lamps or the centre strip', () => {
  const v = VEHICLES['993-turbo'], b = v.lampBands, [hx, hy, hz] = v.headlamp
  assert.ok(v.litLens)
  assert.ok(hz > b.headZ && hy > b.headY, 'the headlamp lens is in the head band')
  assert.ok(b.headY > .44, 'bumper indicators and fog lamps (y ≤ .44) stay dark')
  assert.ok(b.brakeX >= .45 && b.brakeX < .6, 'the centre strip (|x| < .46) stays dark; the tail lamps (|x| .45–.74) light')
})

test('the 993: 300 kW, 1500 kg, all-wheel drive; 0–100 km/h in under 7 s to the City governor', () => {
  assert.equal(spec.mass, 1500); assert.equal(spec.power, 300000)
  assert.ok(spec.driveFront > .05 && spec.driveFront <= .4, 'viscous AWD sends 5–40 % forward')
  const s = createVehicleState(); let t = 0
  while (s.speed < 100 / 3.6 && t < 20) { stepVehicle(s, spec, { throttle: 1 }); t += STEP }
  assert.ok(t > 4.5 && t < 7, `0–100 km/h: ${t.toFixed(2)} s`)
})

test('full lock under full power stays calm', () => {
  for (const v of [12, 18, 25]) {
    const c = createVehicleState(); c.vx = v
    let worst = 0
    for (let i = 0; i < 3 / STEP; i++) { stepVehicle(c, spec, { steer: 1, throttle: 1 }); worst = Math.max(worst, Math.abs(beta(c))) }
    assert.ok(worst < .25, `full lock and throttle at ${v} m/s: sideslip ${worst.toFixed(2)} rad`)
  }
})

// Looks (development exploration): paints and render styles. The approved graphite drawing is the
// default and must not drift: its shader sources are pinned (hashes taken from the approved
// commit), and the default paint is the approved body treatment.
import { SOURCES, STYLES, classTone, graphiteMaterial, createShared, READING_U } from '../lib/graphite-city/graphite.mjs'
import { COMPOSITE_SOURCE, POST_STYLES } from '../lib/graphite-city/post.mjs'
import { paintFor } from '../lib/graphite-city/vehicles.mjs'
const sha = x => createHash('sha256').update(x).digest('hex')

test('the graphite look is the default and its shaders are the approved ones', () => {
  // Re-pinned once, 2026-12-17, at Ben's request: sign lettering reads to the reader's right on every
  // face (READING_U; it read mirrored on faces looking +x or −z). Only signs changed (frames compared).
  assert.equal(sha(SOURCES.VERT_PARS + SOURCES.VERT_MAIN + SOURCES.FRAG_PARS + SOURCES.FRAG_MAIN), 'b02cd4cfdae62cdec4f01a5dc5fdc864f20e16c009f3bfd9980674f7a027d5ff')
  assert.equal(sha(COMPOSITE_SOURCE), 'ff1d5e040d781886d84b2d2e101365ad5b86dbda7d690d59afeb7a66d20feedb')
  assert.equal(STYLES[0], 'graphite'); assert.deepEqual(POST_STYLES, STYLES)
  // Compiling for graphite injects the treatment verbatim, keeps three.js fog and the old cache key.
  const stub = () => ({ uniforms: {}, vertexShader: '#include <common>\n#include <project_vertex>',
    fragmentShader: '#include <common>\n#include <color_fragment>\n#include <opaque_fragment>\n#include <fog_fragment>\n#include <tonemapping_fragment>\n#include <colorspace_fragment>' })
  const shared = createShared(), m = graphiteMaterial(shared, 'body'), sh = stub()
  assert.equal(shared.look.style, 'graphite'); assert.ok(!Object.keys(shared).includes('look'), 'the look holder never becomes a uniform')
  m.onBeforeCompile(sh)
  assert.ok(sh.fragmentShader.includes(SOURCES.FRAG_MAIN) && sh.fragmentShader.includes('#include <fog_fragment>'))
  assert.equal(m.customProgramCacheKey(), 'graphite-v2')
  // Another style compiles its own program and leaves the treatment's last line to the style.
  shared.look.style = 'ink'; const si = stub(); m.onBeforeCompile(si)
  assert.equal(m.customProgramCacheKey(), 'graphite-v2-ink')
  assert.ok(!si.fragmentShader.includes('gl_FragColor = vec4(gCol, diffuseColor.a);') && !si.fragmentShader.includes('#include <fog_fragment>'))
})

test('every paint has a real colour and a graphite reading; Arctic Silver is the default (Ben, 2026-12-17)', () => {
  const v = VEHICLES['993-turbo'], body = classTone('body')
  assert.equal(v.paint, 'arctic-silver'); assert.deepEqual({ ...paintFor(v, 'guards-red').tone }, {}, 'Guards Red is still the approved v13 body exactly')
  assert.equal(paintFor(v, 'nope').id, 'arctic-silver')
  assert.equal(new Set(v.paints.map(p => p.id)).size, v.paints.length)
  for (const id of ['arctic-silver', 'polar-silver', 'guards-red', 'black', 'midnight-blue', 'speed-yellow', 'grand-prix-white']) assert.ok(paintFor(v, id).id === id, id)
  const tone = id => ({ ...body, ...paintFor(v, id).tone })
  for (const p of v.paints) {
    assert.equal(p.color.length, 3); for (const c of p.color) assert.ok(c >= 0 && c <= 1, p.id)
    for (const k of Object.keys(p.tone)) assert.ok(k in body, `${p.id}: unknown tone key ${k}`)
    const t = tone(p.id)
    assert.ok(t.base > 0 && t.base <= 1 && t.spec > 0 && t.shininess >= 20, p.id)
  }
  // Read correctly through the drawing: silver lighter than red with a tighter, stronger highlight;
  // black the darkest and glossiest; white the lightest.
  const s = tone('arctic-silver'), r = tone('guards-red'), k = tone('black'), w = tone('grand-prix-white')
  assert.ok(s.base > r.base && s.spec > r.spec && s.shininess > r.shininess && s.form > r.form)
  assert.ok(v.paints.every(p => tone(p.id).base >= k.base && tone(p.id).base <= w.base) && k.spec >= Math.max(...v.paints.map(p => tone(p.id).spec)))
})

test('the paint and style pickers are development-only; the page stays a production 404', () => {
  const src = read('components/GraphiteCity.tsx').toString(), page = read('pages/craft/playground/city.tsx').toString()
  assert.match(src, /const DEV = process\.env\.NODE_ENV !== 'production'/)
  assert.match(src, /const paint = DEV \?/); assert.match(src, /const style = DEV \?/)
  const pickers = src.match(/\{DEV && ready && [^\n]+\n[^]*?<\/select>/g) ?? []
  assert.equal(pickers.length, 2, 'two pickers, each behind DEV')
  assert.ok(pickers.some(p => p.includes('setPaint')) && pickers.some(p => p.includes('setStyle')))
  assert.equal(src.match(/setPaint\(|setStyle\(/g).length, 2, 'no other way in from the page')
  assert.match(page, /process\.env\.NODE_ENV === 'production' \? \{ notFound: true \}/)
})

// Style blending, the progression demo and the real style (development explorations). Blends are
// a pure function of their parameters (the progression of time alone); the real style and its
// skies load only when chosen; the approved drawing stays untouched (pinned above).
import { progressionTimeline, morphRadius, PROGRESSION } from '../lib/graphite-city/progression.mjs'
import { restyle, surfaceMaterial } from '../lib/graphite-city/graphite.mjs'
import { prepareSky, meterExposure, REAL_TIMES, DETAIL, ENV_BASE } from '../lib/graphite-city/real.mjs'

test('style variants share the original\'s uniforms and leave the approved material as it was', () => {
  const stub = () => ({ uniforms: {}, vertexShader: '#include <common>\n#include <project_vertex>',
    fragmentShader: '#include <common>\n#include <color_fragment>\n#include <opaque_fragment>\n#include <fog_fragment>\n#include <tonemapping_fragment>\n#include <colorspace_fragment>' })
  const shared = createShared(), world = surfaceMaterial(shared), body = graphiteMaterial(shared, 'body')
  for (const [base, key] of [[world, 'graphite-v2-surf'], [body, 'graphite-v2']]) {
    const clay = restyle(base, 'clay'), b = stub(), c = stub()
    base.onBeforeCompile(b); clay.onBeforeCompile(c)
    assert.equal(base.customProgramCacheKey(), key); assert.equal(clay.customProgramCacheKey(), key + '-clay')
    assert.ok(b.fragmentShader.includes(SOURCES.FRAG_MAIN) && !c.fragmentShader.includes(SOURCES.FRAG_MAIN))
    assert.equal(clay.userData.gBase, base)
    for (const k of Object.keys(base.userData.graphite)) assert.equal(c.uniforms[k], b.uniforms[k], `${k} is the same uniform object`)
    assert.equal(c.uniforms.uColor, shared.uColor)
  }
  assert.equal(body.userData.gClass, 'body')
  assert.equal(shared.look.style, 'graphite', 'variants never move the shared look')
})

test('the progression is a pure function of time: blueprint → clay → watercolour → real', () => {
  assert.deepEqual([...PROGRESSION], ['blueprint', 'clay', 'watercolour', 'real'])
  for (const start of ['blueprint', 'graphite']) {
    const tl = progressionTimeline({ start }), again = progressionTimeline({ start })
    assert.deepEqual([...tl.stages], start === 'graphite' ? ['graphite', ...PROGRESSION] : [...PROGRESSION])
    assert.deepEqual(tl.at(0), { from: tl.stages[0], to: tl.stages[0], amount: 0, radius: 0, stage: 0, step: null })
    const end = tl.at(tl.duration), last = tl.stages.at(-1)
    assert.equal(end.from, last); assert.equal(end.amount, 0); assert.deepEqual(tl.at(tl.duration + 5), end)
    let prev = null, seen = []
    for (let t = 0; t <= tl.duration; t += 1 / 120) {
      const s = tl.at(t)
      assert.deepEqual(s, again.at(t), 'same time, same blend'); assert.deepEqual(s, tl.at(t))
      if (s.amount > 0) {
        assert.equal(tl.stages.indexOf(s.to), tl.stages.indexOf(s.from) + 1, 'only neighbours blend')
        if (prev?.amount > 0 && prev.step === s.step) assert.ok(s.radius >= prev.radius && s.radius - prev.radius < 25, 'the sphere grows smoothly')
      }
      const shown = s.amount > 0 && s.radius > 1e3 ? s.to : s.from
      if (seen.at(-1) !== shown) seen.push(shown)
      prev = s
    }
    assert.deepEqual(seen, [...tl.stages], 'every stage shows, in order')
  }
  assert.equal(morphRadius(0), 0); assert.equal(morphRadius(1), 1600)
  for (let p = 0; p < 1; p += .01) assert.ok(morphRadius(p + .01) > morphRadius(p))
  assert.ok(morphRadius(.25) < 12 && morphRadius(.5) > 30 && morphRadius(.5) < 120, 'the car first, then the street, then the district')
})

test('the real style loads only when chosen, and its skies are small CC0 images', () => {
  const game = read('lib/graphite-city/game.mjs').toString()
  assert.ok(!/^import .*real\.mjs/m.test(game), 'no static import of the real style')
  assert.equal(game.match(/import\('\.\/real\.mjs'\)/g)?.length, 1)
  assert.match(game, /function ensureReal\(\) \{[^]*?import\('\.\/real\.mjs'\)/)
  assert.match(game, /const needs = \(\.\.\.names\) => \{ if \(names\.includes\('real'\)\) ensureReal\(\) \}/)
  assert.equal(game.match(/ensureReal\(\)/g).length, 2, 'declared once, called only from needs()')
  for (const f of ['graphite.mjs', 'post.mjs', 'scene.mjs', 'daylight.mjs']) assert.ok(!/import[^\n]*real\.mjs/.test(read('lib/graphite-city/' + f).toString()), f)
  assert.ok(!read('components/GraphiteCity.tsx').toString().includes('.hdr'))
  const files = readdirSync(new URL('public/' + ENV_BASE.slice(1), root)).sort()
  assert.deepEqual(files, Object.values(REAL_TIMES).map(t => t.sky).sort())
  let total = 0
  for (const f of files) {
    const b = read('public' + ENV_BASE + f); total += b.length
    const head = b.toString('ascii', 0, 200), dim = head.match(/-Y (\d+) \+X (\d+)/)
    assert.ok(head.startsWith('#?RADIANCE') && dim && +dim[2] <= 2048 && +dim[2] === 2 * +dim[1], f)
  }
  assert.ok(total < 5e6, `skies ${total} bytes`)
  // The surface reading is the approved treatment's own, verbatim.
  assert.ok(SOURCES.FRAG_MAIN.includes(DETAIL) && DETAIL.length > 4000)
})

test('a sky is prepared deterministically: sun clipped and measured, turned to the scene\'s sun, ground below', () => {
  const W = 64, H = 32, data = new Float32Array(W * H * 4)
  for (let i = 0; i < W * H; i++) data.set([.4, .5, .7, 1], i * 4)
  const sx = 10, sy = 8; data.set([5000, 4800, 4200, 1], (sy * W + sx) * 4)
  const sunDir = [-.55, .78, .32].map((v, _, a) => v / Math.hypot(...a))
  const a = prepareSky(data, W, H, { sunDir }), b = prepareSky(data, W, H, { sunDir })
  assert.deepEqual(a, b); assert.equal(data[(sy * W + sx) * 4], 5000, 'input untouched')
  assert.deepEqual(a.sunAt, { x: sx, y: sy, elevation: 90 - (sy + .5) / H * 180 })
  const u = Math.atan2(sunDir[2], sunDir[0]) / (2 * Math.PI) + .5, col = (sx + a.shift) % W
  assert.ok(Math.abs((col + .5) / W - u) <= 1 / W, 'the sun now stands at the scene sun\'s azimuth')
  let peak = 0; for (let i = 0; i < W * H / 2; i++) peak = Math.max(peak, a.data[i * 4 + 1])
  assert.ok(peak < 50 && a.sunE > 0, 'the sun is out of the image and its energy measured')
  const th = (sy + .5) / H * Math.PI, dO = Math.sin(th) * Math.PI / H * 2 * Math.PI / W
  assert.ok(Math.abs(a.sunE / dO - (.2126 * 5000 + .7152 * 4800 + .0722 * 4200 - 20)) < 1, 'irradiance = excess radiance × solid angle')
  const g = a.data[((H - 1) * W) * 4]; assert.ok(Math.abs(g - a.groundL) < 1e-6, 'the lower hemisphere is the ground\'s bounce')
  assert.ok(meterExposure(a.skyE, a.sunE, sunDir[1], 0) > meterExposure(a.skyE, a.sunE, sunDir[1], -1), 'EV bias darkens')
})

test('blending and the progression are development-only controls', () => {
  const src = read('components/GraphiteCity.tsx').toString()
  assert.match(src, /const progression = DEV \? q\.get\('progression'\) : null/)
  assert.match(src, /\{DEV && ready && <Progression /)
  assert.equal(src.match(/<Progression /g).length, 1)
  assert.equal(src.match(/playProgression\(|seekProgression\(|stopProgression\(/g).length, 4, 'the demo controls and ?progression, nothing else')
})

test('watercolour is the first one, verbatim (Ben preferred it, 2026-12-17); v2 is kept beside it', () => {
  const block = (s, a, z) => s.slice(s.indexOf(a), s.indexOf(z))
  const g = read('lib/graphite-city/graphite.mjs').toString(), p = read('lib/graphite-city/post.mjs').toString()
  // Hashes of the watercolour material and composite as committed in 69fdc0d.
  assert.equal(sha(block(g, '  // Watercolour: transparent washes over the paper', '  // Watercolour v2')), 'd130db1002f6ea14b3de69fd96979fe58e8903516f1e5e5d9b720995763c990c')
  assert.equal(sha(block(p, '  // Watercolour: washes bleed past a faint pencil underdrawing', '  // Watercolour v2')), '595ad762c51b86b6942ea300b364d2c9342684afb68f10f1f970d6fdd3759024')
  assert.ok(STYLES.includes('watercolour') && STYLES.includes('watercolour-v2') && POST_STYLES.includes('watercolour-v2'))
  assert.ok(PROGRESSION.includes('watercolour') && !PROGRESSION.includes('watercolour-v2'))
})

test('sign lettering reads to the right of whoever faces the sign, on every facing and in every style', () => {
  // Evaluate the shader's own reading coordinate (READING_U, GLSL) for a wall facing each way: a
  // reader standing in front of it, looking at it, must see the coordinate grow to their right.
  const js = READING_U.replace('float gRead =', 'return').replace(/sign\(/g, 'Math.sign(')
  const gRead = new Function('gAbs', 'gN', 'vGWorld', js)
  for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [.8, .2], [-.3, -.9]]) {
    const n = { x: nx, y: 0, z: nz }, abs = { x: Math.abs(nx), y: 0, z: Math.abs(nz) }
    // Looking at the wall (along −n), the reader's right is look × up = (−n) × (0, 1, 0) = (n.z, 0, −n.x).
    // Snap to the face's dominant axis, as the shader does (it reads the major component only).
    const major = abs.x > abs.z ? { x: Math.sign(nx), z: 0 } : { x: 0, z: Math.sign(nz) }, r = { x: major.z, z: -major.x }
    const step = gRead(abs, n, { x: 10 + r.x, y: 2, z: 20 + r.z }) - gRead(abs, n, { x: 10, y: 2, z: 20 })
    assert.ok(step > .99, `facing (${nx}, ${nz}): the reading coordinate grows to the reader's right (${step})`)
  }
  // Lettering is drawn along it in the treatment, which every style (and the real style's verbatim copy) shares.
  assert.ok(SOURCES.FRAG_MAIN.includes(READING_U) && /cu = gRead \/ 0\.27/.test(SOURCES.FRAG_MAIN), 'the lettering runs along gRead')
  assert.ok(!/cu = gU \//.test(SOURCES.FRAG_MAIN), 'nothing letters along the raw wall coordinate')
})
