import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { DYNAMICS, FIXED_STEP, initialDrive } from '../lib/garage/vehicle-dynamics.mjs'
import { departureTimeline, departureFrame, departureFiles, driveTrace, driveIndex } from '../lib/between-worlds/departure.mjs'
import { createRoute, createWorld, PX_PER_M } from '../lib/between-worlds/world.mjs'
import { createCamera, relativeHeading } from '../lib/between-worlds/camera.mjs'
import { buildTimeline } from '../lib/between-worlds/director.mjs'
import { turnView } from '../lib/between-worlds/turn.mjs'
import { decodePNG } from './browser/png.mjs'

// Graphite — Between Worlds transition lab (development only): the approved
// v0.6 departure is served byte-for-byte and replayed on its own timeline, and
// the bridge hands the car over once, continuously, into a settled rear chase.
const root = new URL('../', import.meta.url)
const read = p => readFileSync(new URL(p, root))
const DIR = 'public/graphite-between-worlds/departure-v0.6/'
const M = JSON.parse(read(DIR + 'manifest.json'))
const pack = JSON.parse(read('public/graphite-3d/930-turbo/manifest.json'))

test('departure v0.6 assets are served exactly as the approved manifest records', () => {
  assert.deepEqual(readdirSync(new URL(DIR, root)).sort(), ['assets', 'manifest.json'])
  const files = readdirSync(new URL(DIR + 'assets/', root)).sort()
  assert.deepEqual(files, Object.keys(M.sha256).sort())
  assert.equal(files.length, 91)
  for (const [f, h] of Object.entries(M.sha256)) assert.equal(createHash('sha256').update(read(DIR + 'assets/' + f)).digest('hex'), h, f)
  // The archive's manifest itself, unchanged (graphite-departure-v0.6.zip).
  assert.equal(createHash('sha256').update(read(DIR + 'manifest.json')).digest('hex'), 'bf8cf32c5faa31e01e04825eee6a4eebb462e077c660fa63798d74e2371779dc')
  for (const f of departureFiles(M)) assert.ok(f in M.sha256, 'drawn file is in the manifest: ' + f)
  // The parked car and suspension mask are the Garage's 993 bytes.
  for (const f of ['parked.png', 'suspension-mask.png']) assert.deepEqual(read(DIR + 'assets/' + f), read('public/garage/993-turbo/' + f), f)
})

test('departure timeline reproduces the v0.6 lab: walk, 31 frames, ignition, 6.4 s drive', () => {
  const T = departureTimeline(M)
  assert.equal(M.interactionFrames.length, 31)
  assert.equal(T.walkMs, 1500)
  assert.equal(T.ignitionStart, 1500 + M.interactionFrames.reduce((a, f) => a + f.durationMs, 0))
  assert.equal(T.driveStart - T.ignitionStart, 1900)
  assert.equal(T.end - T.driveStart, 6400)
  // Frame choice (lab.html activeFrame / walk index) at representative instants.
  assert.deepEqual(departureFrame(M, T, 0), { kind: 'walk', car: 'parked.png', person: 'approach_walk0.png', at: [93 + 135.68, -86] })
  const enter = departureFrame(M, T, T.enter + 1)
  assert.equal(enter.person, 'visible_key_lower.png'); assert.deepEqual(enter.at, [71, -108]); assert.equal(enter.car, 'door_09.png')
  const shut = departureFrame(M, T, T.ignitionStart - 1)
  assert.equal(shut.person, 'visible_key_driver_d00.png'); assert.equal(shut.car, 'parked.png')
  const drive = departureFrame(M, T, T.ignitionStart + 10, 0)
  assert.equal(drive.wheel, 'parked.png'); assert.equal(drive.person, 'visible_key_driver_d00.png')
  assert.equal(departureFrame(M, T, T.end, 2 * Math.PI * 23 / 24 * 5.5).wheel, 'wheel_05.png')
})

test('the drive trace is the Garage 993 dynamics under the approved throttle schedule', () => {
  const T = departureTimeline(M), trace = driveTrace(M, 8.3, T.idleS)
  const s = initialDrive(); s.phase = 'cranking'
  for (let i = 0; i < trace.length; i++) {
    assert.deepEqual(trace[i], { ...s })
    const a = Math.max(0, Math.min(1, (i * FIXED_STEP - 1.9) / 1)), throttle = .9 * a * a * (3 - 2 * a)
    DYNAMICS['993-turbo'].advance(s, FIXED_STEP, { throttle, brake: 0 })
  }
  assert.equal(trace[driveIndex(T.ignitionStart + 649, T.ignitionStart)].phase, 'cranking')
  assert.equal(trace[driveIndex(T.driveStart, T.ignitionStart)].phase, 'running')
})

test('route: approved straight, one right-hand bend, then straight away from the viewer', () => {
  const r = createRoute()
  assert.deepEqual(r.poseAt(0), { x: 0, z: 0, heading: 180, curvature: 0 })
  const mid = r.poseAt(r.sB + r.arc / 2), end = r.poseAt(r.sB + r.arc), far = r.poseAt(r.sB + r.arc + 1000)
  assert.ok(Math.abs(mid.heading - 225) < 1e-9 && mid.z < 0 && mid.x < -r.sB)
  assert.ok(Math.abs(end.heading - 270) < 1e-9 && Math.abs(end.x - r.laneX) < 1e-6)
  assert.ok(Math.abs(far.x - r.laneX) < 1e-6 && far.z < end.z)
  // Position is continuous along the route (no gaps at segment joins).
  for (let s = 0; s < r.sB + r.arc + 500; s += 7) { const a = r.poseAt(s), b = r.poseAt(s + 7); assert.ok(Math.hypot(b.x - a.x, b.z - a.z) <= 7 + 1e-6) }
  assert.ok(Math.abs(PX_PER_M - 186 / 2.272) < 1e-12)
  const w = createWorld(r)
  assert.ok(w.boxes.length > 10 && w.ground.length >= 4 && w.marks.length > 10)
  // Nothing stands behind the parked car on its own street (the flat stage view stays open).
  assert.ok(!w.boxes.some(b => b.x0 > r.laneX && b.z1 > -20 * PX_PER_M), 'street A behind the car is open')
})

test('camera: very distant is orthographic at the stage scale; relative heading picks the side view', () => {
  const cam = createCamera({ tx: 0, tz: 0, dist: 2.5e5, scale: 1, cx: 500, cy: 300 })
  const a = cam.project(0, 0, 0), b = cam.project(100, 0, 0), c = cam.project(0, 0, -100)
  assert.ok(Math.abs(a.x - 500) < 1e-6 && Math.abs(a.y - 300) < 1e-6)
  assert.ok(Math.abs(b.x - 600) < .05 && Math.abs(b.y - 300) < .05, 'x maps 1:1')
  assert.ok(Math.abs((a.y - c.y) - 100 * Math.sin(10 * Math.PI / 180)) < .05, 'depth rises by sin(10°), as the pack draws it')
  assert.equal(relativeHeading(180, cam.rayHeading(0, 0)), 180)
  assert.equal(relativeHeading(270, 270), 270)
  assert.equal(cam.polygon([[0, 0, 1e6], [1, 0, 1e6], [1, 0, 1e6 + 1]]), null, 'behind the camera is clipped')
})

test('bridge: one hand-over at the junction, continuous pose and speed, settled rear chase', () => {
  const r = createRoute(), zA = (134 - 121.93) / Math.sin(10 * Math.PI / 180)
  const tl = buildTimeline(M, r, { width: 1180, height: 558, stageScale: 1 }, { anchorOffset: zA })
  const T = tl.T, d = tl.data
  assert.ok(tl.J > T.driveStart && tl.J < T.end, 'junction inside the approved drive')
  const trace = driveTrace(M, (tl.J - T.ignitionStart) / 1000 + .1, T.idleS)
  let maxStep = 0, maxDv = 0
  for (let i = 1; i < tl.n; i++) {
    const ms = i * FIXED_STEP * 1000
    for (const f of Object.keys(d)) assert.ok(Number.isFinite(d[f][i]), f + ' finite at ' + ms)
    if (ms >= T.ignitionStart && ms < tl.J) assert.ok(d.x[i] === -trace[driveIndex(ms, T.ignitionStart)].distance, 'approved pose before J at ' + ms)
    if (ms < T.ignitionStart) assert.ok(d.x[i] === 0)
    maxStep = Math.max(maxStep, Math.hypot(d.x[i] - d.x[i - 1], d.z[i] - d.z[i - 1]) - d.speed[i] * FIXED_STEP)
    if (ms > T.ignitionStart) maxDv = Math.max(maxDv, Math.abs(d.speed[i] - d.speed[i - 1]))
  }
  assert.ok(maxStep < .5, 'no positional jump: ' + maxStep)
  assert.ok(maxDv < 2.5, 'no speed jump (px/s per step): ' + maxDv)
  const end = tl.at(tl.end)
  assert.equal(end.heading, 270)
  assert.ok(end.speed / PX_PER_M > 8.5, 'cruising into the street')
  assert.ok(Math.abs(end.dist - tl.chaseDist) < 1e-6 && end.scale < 1)
  for (const k of ['junction', 'turn', 'chase']) assert.ok(tl.markers[k] > T.driveStart, k)
  assert.ok(tl.markers.turn > tl.J && tl.markers.chase > tl.markers.turn)
  // Camera distance only ever closes in: orthographic → chase, no pop back out.
  for (let i = 1; i < tl.n; i++) assert.ok(d.dist[i] <= d.dist[i - 1] + 1e-6)
  assert.equal(pack.camera.elevationDeg, 10, 'the chase pitch is the pack render elevation')
})

test('turn: a rendered view carried to its neighbour\'s heading matches that render', () => {
  // Validates the heading/sign convention on the real 993 pack: each view turned
  // by +/-10 deg overlaps the actual neighbouring render far better than unturned.
  const dir = 'public/graphite-3d/993-carrera-s/', m = JSON.parse(read(dir + 'manifest.json'))
  const body = decodePNG(read(dir + 'body.png')), views = decodePNG(read(dir + 'views.png'))
  const cut = (img, [x0, y0, W, H]) => { const o = new Uint8ClampedArray(W * H * 4); for (let y = 0; y < H; y++) o.set(img.data.subarray(((y0 + y) * img.width + x0) * 4, ((y0 + y) * img.width + x0 + W) * 4), y * W * 4); return o }
  const view = h => m.views.list.find(v => v.heading === h), ground = v => v.ground ?? v.anchor
  const ppu = m.body.nativePxPerUnit, opt = { kl: m.body.longHalf * ppu / 127.5, kt: m.body.latHalf * ppu / 127.5, sinEl: Math.sin(m.camera.elevationDeg * Math.PI / 180), pad: 14 }
  const iou = (a, ga, b, gb) => {
    let i = 0, u = 0
    const on = (im, g, x, y) => { const X = x + Math.round(g[0]), Y = y + Math.round(g[1]); return X >= 0 && Y >= 0 && X < im.w && Y < im.h && im.d[(Y * im.w + X) * 4 + 3] > 127 }
    for (let y = -150; y < 150; y++) for (let x = -300; x < 300; x++) { const p = on(a, ga, x, y), q = on(b, gb, x, y); if (p && q) i++; if (p || q) u++ }
    return i / u
  }
  for (const [h0, dh] of [[180, 10], [220, 10], [260, 10], [210, -10]]) {
    const A = view(h0), B = view(h0 + dh), [, , W, H] = A.rect, src = cut(views, A.rect)
    const t = turnView(src, cut(body, A.rect), W, H, h0, h0 + dh, opt), target = { d: cut(views, B.rect), w: B.rect[2], h: B.rect[3] }
    const before = iou({ d: src, w: W, h: H }, ground(A), target, ground(B))
    const after = iou({ d: t.data, w: t.width, h: t.height }, ground(A).map(c => c + t.pad), target, ground(B))
    assert.ok(after > .93 && after > before + .03, `${h0} -> ${h0 + dh}: IoU ${before.toFixed(3)} untouched, ${after.toFixed(3)} turned`)
  }
  // No turn is the identity, padded.
  const A = view(200), [, , W, H] = A.rect, src = cut(views, A.rect), t = turnView(src, cut(body, A.rect), W, H, 200, 200, opt)
  let same = true
  for (let y = 0; y < H && same; y++) for (let x = 0; x < W; x++) { const a = (y * W + x) * 4, b = ((y + t.pad) * t.width + x + t.pad) * 4; if (src[a + 3] !== t.data[b + 3] || (src[a + 3] && Math.abs(src[a] - t.data[b]) > 1)) { same = false; break } }
  assert.ok(same, 'a zero turn reproduces the view')
})

test('hand-over: tone matching and pencil contours', async () => {
  const { lumaHistogram, matchLut, applyLut, inkLines } = await import('../lib/between-worlds/handover.mjs')
  const grey = (vals, a = 255) => { const d = new Uint8ClampedArray(vals.length * 4); vals.forEach((v, i) => { d.set([v, v, v, a], i * 4) }); return d }
  // Same distribution: identity. A distribution shifted by +20 maps each value onto its partner.
  const base = Array.from({ length: 200 }, (_, i) => 40 + i % 150)
  const id = matchLut(lumaHistogram(grey(base)), lumaHistogram(grey(base)))
  for (const v of [40, 100, 189]) assert.equal(id[v], v)
  const up = matchLut(lumaHistogram(grey(base)), lumaHistogram(grey(base.map(v => v + 20))))
  for (const v of [40, 100, 189]) assert.ok(Math.abs(up[v] - (v + 20)) <= 1, `${v} -> ${up[v]}`)
  for (let i = 1; i < 256; i++) assert.ok(up[i] >= up[i - 1], 'monotone')
  // Partial application moves part of the way; clear pixels and alpha are untouched.
  const px = grey([100, 100]); px[7] = 0
  applyLut(px, up, .5)
  assert.deepEqual([...px.slice(0, 4)], [110, 110, 110, 255]); assert.equal(px[4], 100)
  assert.deepEqual([...applyLut(grey([100]), up, 0)], [100, 100, 100, 255])
  // A vertical step edge becomes a single one-pixel line; flat areas stay clear.
  const W = 20, H = 10, d = new Uint8ClampedArray(W * H * 4)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) d.set(x < 10 ? [60, 60, 60, 255] : [200, 200, 200, 255], (y * W + x) * 4)
  const ink = inkLines(d, W, H)
  for (let y = 2; y < H - 2; y++) {
    const row = [...ink.subarray(y * W, y * W + W)], on = row.map((v, x) => v > .5 ? x : -1).filter(x => x >= 0)
    assert.ok(on.length >= 1 && on.length <= 2 && on.every(x => x === 9 || x === 10), `row ${y}: ${on}`)
  }
  assert.equal(ink[5 * W + 3], 0)
})
