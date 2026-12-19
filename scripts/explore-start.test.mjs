import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { arrivalAt, brakeTime, cue, holdAt, pickupTimeline, shoreLife } from '../lib/anime-city/coast-home.mjs'

// Explore's press: the car arrives on the beach drawings alone; the turn's
// packs load after the arrival and the opening holds at the launch until
// they are in (coast.advance). See scripts/explore-start-browser.mjs.
const load = dir => JSON.parse(readFileSync(new URL('../public/' + dir + '/manifest.json', import.meta.url), 'utf8'))
const [graphite, dog, sea, traversal, up, down, expression] = ['sprite-world/graphite', 'sprite-world/dog', 'sprite-world/coastal', 'sprite-world/traversal', 'sprite-world/mantle-up', 'sprite-world/mantle-down', 'sprite-world/expression'].map(load)
const sheets = { graphite, dog, sea, traversal, up, down, expression }
const M = load('graphite-between-worlds/departure-v0.6'), T = pickupTimeline(M)
const live = { alpine: false, base: () => 0, ben: { dir: -1 }, andy: { x: -140, dir: 1, elapsed: .4, state: 'idle' } }

test('the held opening clock stops at the hold, keeps every second as idle and resumes continuously', () => {
  const hold = 7.3, dt = 1 / 60
  let time = 0, idle = 0, steps = 0
  for (; steps < 900; steps++) {
    const next = holdAt(time, dt, hold)
    assert.ok(next.time >= time, 'never runs backwards')
    assert.ok(next.time <= hold, 'never passes the hold')
    assert.ok(next.idle >= 0)
    time = next.time; idle += next.idle
  }
  assert.equal(time, hold)
  assert.ok(Math.abs(time + idle - steps * dt) < 1e-9, 'held seconds are all kept for the ambient clock')
  // Released (packs ready): the clock continues from the hold, no jump.
  assert.equal(holdAt(time, dt, Infinity).time, hold + dt)
  // A seek already past the hold is not pulled back.
  const past = holdAt(9, dt, hold)
  assert.equal(past.time, 9); assert.ok(Math.abs(past.idle - dt) < 1e-9)
})

test('the car has pulled up and Ben is in, engine running, before any hold', () => {
  for (const width of [320, 390, 1440]) {
    const life = shoreLife(sheets, width, live, false)
    const take = cue(life, 0, width, M, T), hold = take.start - .05
    // arrivalAt settles at 2.53 s on the 2.32 s brake clock.
    const stopped = 2.53 * brakeTime / 2.32
    assert.deepEqual(arrivalAt(take.arrival, stopped), { gap: 0, distance: take.arrival, pitch: 0, heave: 0 })
    assert.ok(stopped < take.approach, `${width}: the car stops before Ben walks to it`)
    assert.ok(hold > take.ignition, `${width}: the engine has caught before the hold`)
  }
})
