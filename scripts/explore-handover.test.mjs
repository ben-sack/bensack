import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { cue, homeX, liveAnchor, logX, pickupTimeline, shoreLayout, shoreLife } from '../lib/anime-city/coast-home.mjs'
import { projection } from '../lib/world/projection.mjs'

// Explore on Home: the coast continues from Home's live hand-over (Ben on
// his feet on the ground, Andy in whatever she was doing, Home's scenery).
const load = dir => JSON.parse(readFileSync(new URL('../public/' + dir + '/manifest.json', import.meta.url), 'utf8'))
const [graphite, dog, sea, traversal, up, down, expression] = ['sprite-world/graphite', 'sprite-world/dog', 'sprite-world/coastal', 'sprite-world/traversal', 'sprite-world/mantle-up', 'sprite-world/mantle-down', 'sprite-world/expression'].map(load)
const sheets = { graphite, dog, sea, traversal, up, down, expression }
const M = load('graphite-between-worlds/departure-v0.6'), T = pickupTimeline(M)
const live = (andy, alpine = false, facing = -1) => ({ alpine, base: () => 0, ben: { dir: (alpine ? -1 : 1) * facing },
  andy: { x: -140, dir: 1, elapsed: .4, ...andy } })

test('Ben stands at the approved spot, as Home left him, until Explore takes him', () => {
  for (const width of [320, 390, 1280]) {
    const life = shoreLife(sheets, width, live({ state: 'idle' }), false)
    for (const t of [0, 3, 40]) {
      const b = life.ben(t)
      assert.equal(b.kind, 'standing'); assert.equal(b.x, homeX(width, false)); assert.equal(b.y, 0); assert.equal(b.dir, -1)
    }
    // From standing: notice, stretch, then walk to the door (the approved lab path).
    const exit = life.leave(0), kinds = exit.parts.map(p => p.kind)
    assert.equal(kinds[0], 'standing'); assert.ok(kinds.indexOf('stretch') > 0)
    assert.equal(kinds.at(-2), 'walking')
    assert.ok(exit.at(exit.end).x > homeX(width, false))
    const take = cue(life, 0, width, M, T)
    assert.ok(Number.isFinite(take.start) && take.start > take.approach)
  }
})

test('Andy continues her own state: rests rise through the approved clips, motion settles to a stand', () => {
  const rise = { sleep: 'wake', lieDown: 'wake', sit: 'standUp', sitDown: 'standUp' }
  for (const state of ['idle', 'walk', 'trot', 'wag', 'sit', 'sitDown', 'lieDown', 'sleep', 'wake']) {
    const life = shoreLife(sheets, 1280, live({ state }), false)
    const a = life.andy(0)
    assert.equal(a.x, -140); assert.equal(a.sheet, 'dog')
    const expected = ['walk', 'trot', 'wag', 'idle'].includes(state) ? 'idle' : state
    assert.equal(a.kind, expected, state)
    const take = cue(life, 0, 1280, M, T), kinds = take.ride.parts.map(p => p.kind)
    if (rise[state]) assert.ok(kinds.includes(rise[state]), state + ' rises with ' + rise[state])
    assert.equal(kinds.at(-1), 'leap'); assert.ok(kinds.includes('trot'))
  }
})

test('the live stage puts Ben at the approved composition once braking ends', () => {
  for (const [width, height] of [[1280, 900], [390, 844], [320, 568]]) {
    const view = projection(width, height)
    const home = { ben: { x: 200 }, ground: [['coast-grass', 40, 490, 38, .87, 0]], rocks: [['driftwood', 600, 490, 39, .92, 1]] }
    const anchor = liveAnchor(width, home, view.x)
    assert.equal(anchor + homeX(width, false), view.x + 200, 'Ben keeps his Home position before the pan')
    const layout = shoreLayout(view, home)
    assert.deepEqual(layout.props, [...home.ground, ...home.rocks], 'Home\'s own scenery, unchanged')
    assert.equal(layout.x, anchor); assert.equal(layout.x + layout.pan, logX(width))
    const alpine = liveAnchor(width, { ...home, alpine: true }, view.x)
    assert.equal(alpine - homeX(width, true), view.x + 200, 'mirrored forest stage')
  }
})
