import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createCoreModules } from '../lib/world/core.mjs'
import { createPhysicsWorld } from '../lib/world/physics-adapter.mjs'
import { safeIntervals } from '../lib/world/document-geometry.mjs'
import { WORK_CLIMB, WORK_ENTRANCE, WORK_SIT_DOWN, clipAbove, entranceEnvelope, planWorkEntrance, createWorkEntrance, workEntranceEnabled, climbDuration, clippedFrames, openFrames } from '../lib/world/work-entrance.mjs'

const json = path => JSON.parse(readFileSync(new URL('../public/sprite-world/' + path, import.meta.url)))
const graphite = json('graphite/manifest.json'), relaxation = json('relaxation/manifest.json'), physics = json('manifest.json')
const source = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

function harness({dt = 1 / 120} = {}) {
  const M = createCoreModules(), world = createPhysicsWorld(M.SpritePhysics, physics, {document: true})
  const activity = new M.SpriteRelaxation.Relaxation(relaxation)
  world.x = 300; world.y = 200; world.platform = {id: 'document-0', x: 150, y: 200, w: 320}; world.platforms = [world.platform]
  const released = [], phases = [], frames = []
  const entrance = createWorkEntrance({scale: world.scale, onPhase: p => phases.push(p),
    beginSitDown() { activity.play([...WORK_SIT_DOWN]) },
    tickSitDown(step) { activity.tick(step, world); return activity.name === WORK_SIT_DOWN[0] },
    release: why => released.push({why, activity: activity.name})})
  const run = (seconds, each = () => {}) => { for (let t = 0; t < seconds - 1e-9; t += dt) { entrance.tick(dt); each() } }
  return {world, activity, entrance, released, phases, frames, run}
}

test('production gate is approved and reversible; review UI stays development-only', () => {
  assert.equal(workEntranceEnabled('production'), true, 'approved production promotion')
  assert.equal(workEntranceEnabled('production', false), false, 'one-flag rollback to the instant seat')
  assert.equal(workEntranceEnabled('development', false), true)
  // The runtime defaults to the shipped placement; only the gated Work shell opts in.
  assert.match(source('lib/world/document-world.mjs'), /entrance:entranceOption='instant'/)
  assert.match(source('components/DocumentWorld.tsx'), /variant === 'work' && workEntranceEnabled\(\) \? 'climb' : 'instant'/)
  assert.match(source('components/DocumentWorld.tsx'), /process\.env\.NODE_ENV !== 'production'\s*\n?\s*\? dynamic/)
  assert.doesNotMatch(source('lib/world/work-entrance.mjs'), /sessionStorage|localStorage|INTRO_KEY|claimEntrance/, 'no Home session claim')
})

test('climb uses approved Graphite frames registered to one divider root', () => {
  for (const [, id] of WORK_CLIMB) assert.ok(graphite.frames[id], id)
  for (const id of clippedFrames()) {
    const f = graphite.frames[id]
    assert.equal(f.anchorType, 'platform', id); assert.equal(f.anchor.x, 144); assert.equal(f.anchor.y, 128)
  }
  // climbStand is the final platform-anchored frame; stand uses the feet anchor
  // at the same root. Both have identical alpha extents (measured in review).
  assert.equal(graphite.frames.climbStand.anchor.y, 128); assert.equal(graphite.frames.stand.anchor.y, 210)
  assert.deepEqual(openFrames(), ['climbStand', 'stand'])
  // Native sit-down begins on the entrance's final frame, so handoff cannot flash.
  assert.equal(graphite.animations.ledgeSitDown.frames[0], WORK_CLIMB.at(-1)[1])
  assert.deepEqual(WORK_SIT_DOWN, ['ledgeSitDown', 'ledgeDangle'])
  for (const name of WORK_SIT_DOWN) { assert.ok(graphite.animations[name]); assert.ok(relaxation.animations[name]) }
  assert.ok(Math.abs(climbDuration() - 2.62) < 1e-9)
})

test('complete phase sequence, fixed root, native sit-down and exactly one handoff', () => {
  for (const dt of [1 / 120, 1 / 60, .05]) {
    const h = harness({dt}), {world, entrance} = h, root = {x: world.x, y: world.y}
    entrance.start({ok: true, x: world.x, y: 200})
    let maxReveal = 0
    h.run(4, () => {
      assert.deepEqual({x: world.x, y: world.y}, root, 'root never moves')
      assert.equal(world.vx, 0); assert.equal(world.vy, 0)
      const pose = entrance.pose(); if (pose) maxReveal = Math.max(maxReveal, pose.offsetY)
    })
    assert.deepEqual(h.phases, [...WORK_CLIMB.map(c => c[0]), 'sitDown', 'autonomous'])
    assert.deepEqual(h.released, [{why: 'completed', activity: 'ledgeDangle'}], 'releases once into the dangling seat')
    assert.equal(entrance.handoffs, 1); assert.equal(entrance.active, false)
    assert.equal(maxReveal, WORK_ENTRANCE.revealRows * world.scale)
    const history = entrance.snapshot().history
    // Phase boundaries keep partial steps; sit-down follows native 3 frames at 5fps.
    for (const [i, [name, , seconds]] of WORK_CLIMB.entries()) assert.ok(Math.abs(history[i + 1].t - history[i].t - seconds) < 2e-4, name)
    assert.ok(Math.abs(history.at(-1).t - history.at(-2).t - .6) <= dt + 2e-4)
    h.run(1); assert.equal(h.released.length, 1, 'later ticks never hand off again')
  }
})

test('hidden start, clipped emergence and coherent clip removal', () => {
  const h = harness(), s = h.world.scale
  h.entrance.start({ok: true})
  const first = h.entrance.pose()
  assert.equal(first.frame, 'grip0'); assert.equal(first.clip, true)
  // grip0's highest alpha row is six atlas rows above the anchor: fully hidden.
  assert.equal(first.offsetY, WORK_ENTRANCE.revealRows * s)
  assert.equal(clipAbove({x: -13, y: (-6 * s) + first.offsetY, w: 26, h: 70}), null)
  const seen = new Map()
  h.run(2.7, () => { const p = h.entrance.pose(); if (p) seen.set(h.entrance.phase, p) })
  assert.ok(seen.get('gripReveal').offsetY < first.offsetY)
  assert.equal(seen.get('grip').offsetY, 0)
  for (const phase of ['hidden', 'gripReveal', 'grip', 'peek', 'pull', 'hoist', 'recover']) assert.equal(seen.get(phase).clip, true, phase)
  for (const phase of ['climbEndpoint', 'settle']) assert.equal(seen.get(phase).clip, false, phase)
  assert.equal(h.entrance.pose(), null, 'sit-down uses native Relaxation and Graphite rendering')
})

test('entrance envelope counts only visible climb pixels but keeps full seat and sit-down', () => {
  const grip = {x: -15, y: -5, w: 30, h: 72}, peek = {x: -14, y: -17, w: 28, h: 56}, stand = {x: -11, y: -59, w: 22, h: 60}
  assert.deepEqual(clipAbove(grip), {x: -15, y: -5, w: 30, h: 5})
  assert.equal(clipAbove({x: 0, y: 2, w: 4, h: 4}), null)
  const box = entranceEnvelope({clipped: [grip, peek], open: [stand]})
  assert.equal(box.y, -59); assert.equal(box.y + box.h, 1, 'hidden body below the line is excluded')
  // A safe seated interval is not proof that the whole climb is safe.
  const sit = {x: -23, y: -41, w: 46, h: 64}, climb = {x: -23, y: -60, w: 46, h: 83}
  const p = {id: 'document-0', x: 100, y: 100, w: 300, kind: 'work'}, bounds = {x: 0, y: 0, w: 672, h: 1200}
  const headroom = [{x: 120, y: 40, w: 260, h: 12}]
  assert.ok(safeIntervals(p, sit, headroom, bounds).length)
  assert.deepEqual(safeIntervals(p, climb, headroom, bounds), [])
})

test('admission certifies width, corridor, viewport and navigation chrome', () => {
  const box = {x: -23, y: -60, w: 46, h: 83}, view = {left: 384, top: 120, width: 1440, height: 1000}
  const p = {id: 'document-0', x: 250, y: 97, w: 320, kind: 'work'}
  const ok = planWorkEntrance({platform: p, preferredX: 414, ranges: [[270, 550]], box, view})
  assert.equal(ok.ok, true); assert.equal(ok.x, 414)
  assert.deepEqual(ok.screen, {x: 384 + 414 - 23, y: 120 + 97 - 60, w: 46, h: 83})
  assert.equal(planWorkEntrance({platform: p, preferredX: 600, ranges: [[270, 550]], box, view}).x, 550, 'nearest safe point on the same divider')
  const reasons = [
    planWorkEntrance({platform: null, box, view}),
    planWorkEntrance({platform: {...p, kind: 'project'}, preferredX: 414, ranges: [[270, 550]], box, view}),
    planWorkEntrance({platform: {...p, w: 80}, preferredX: 414, ranges: [[270, 550]], box, view}),
    planWorkEntrance({platform: p, preferredX: 414, ranges: [], box, view}),
    planWorkEntrance({platform: p, preferredX: 414, ranges: [[270, 550]], box, view: {...view, top: -110}}),
    planWorkEntrance({platform: p, preferredX: 414, ranges: [[270, 550]], box, view: {...view, height: 230}}),
    planWorkEntrance({platform: p, preferredX: 414, ranges: [[270, 550]], box, view, chrome: [{x: 700, y: 150, w: 200, h: 40}]}),
  ].map(r => (assert.equal(r.ok, false), r.reason))
  assert.deepEqual(reasons, ['no settled divider', 'initial support is not an Experience divider', 'divider too narrow for the climb',
    'no clear climb corridor on this divider', 'climb would leave the viewport', 'climb would leave the viewport', 'climb would pass behind navigation'])
})

test('cancellation in every phase releases once and never resurrects', () => {
  const phases = [...WORK_CLIMB.map(c => c[0]), 'sitDown']
  for (const target of phases) for (const why of ['geometry changed', 'reduced motion changed', 'disposed', 'skipped']) {
    const h = harness()
    h.entrance.start({ok: true})
    for (let i = 0; i < 1000 && h.entrance.phase !== target; i++) h.entrance.tick(1 / 120)
    assert.equal(h.entrance.phase, target)
    assert.equal(h.entrance.cancel(why), true)
    assert.equal(h.entrance.cancel(why), false, 'second cancellation is inert')
    const activity = h.activity.name
    assert.equal(h.entrance.tick(1 / 120), false); h.run(4)
    assert.equal(h.activity.name, activity, 'no stale sit-down after cancellation')
    assert.equal(h.entrance.pose(), null)
    assert.deepEqual(h.released.map(r => r.why), [why]); assert.equal(h.entrance.handoffs, 1)
  }
  // A new runtime start supersedes the previous owner exactly once.
  const h = harness(); h.entrance.start({ok: true}); h.run(.5); h.entrance.start({ok: true})
  assert.deepEqual(h.released.map(r => r.why), ['superseded']); assert.equal(h.entrance.phase, 'hidden')
  assert.equal(h.entrance.snapshot().starts, 2)
})

test('document runtime wires the entrance through one owner and the shared scheduler', () => {
  const s = source('lib/world/document-world.mjs')
  assert.equal((s.match(/scheduler\(/g) || []).length, 1, 'one scheduler')
  assert.equal((s.match(/requestAnimationFrame/g) || []).length, 1)
  assert.match(s, /if\(stage==='entrance'\) \{\n\s*\/\/ Exclusive owner[^\n]*\n\s*climb\.tick\(dt\)/)
  // Admission is evaluated only for the initial placement; routine remeasure keeps it consumed.
  assert.match(s, /if\(entranceConsumed\|\|entranceMode!=='climb'\)return place\(p,x\)/)
  assert.match(s, /entranceConsumed=true;admission=plan\.ok/)
  // Climb drawing uses the approved atlas, a local clip and no filled shapes.
  const draw = s.slice(s.indexOf('function drawClimb'), s.indexOf('const animation='))
  assert.doesNotMatch(draw, /fill|stroke|globalAlpha|filter/)
  assert.match(draw, /ctx\.clip\(\)/)
})
