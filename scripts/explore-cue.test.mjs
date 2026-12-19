import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { gunzipSync } from 'node:zlib'
import { claimCue, parkedPickup, parking } from '../lib/explore/cue-review.mjs'
import { writeOpaque } from '../lib/graphite-3d/compose.mjs'
import { parkedFrame } from './explore-cue-sprite.mjs'

test('each comparison gets one visit across both scenes, with one bounded storage value', () => {
  const data = new Map()
  const store = { getItem: key => data.get(key), setItem: (key, value) => data.set(key, value) }
  assert.equal(claimCue('invalid', store), false)
  assert.equal(data.size, 0)
  for (const mode of ['car','hint','all','label']) {
    assert.equal(claimCue(mode, store), true)
    assert.equal(claimCue(mode, store), false)
  }
  assert.deepEqual([...data.values()], ['15'])
  assert.equal(claimCue('hint', { getItem() { throw Error('blocked') } }), false)
  assert.equal(claimCue('hint', { getItem() {}, setItem() { throw Error('blocked') } }), false)
})

test('Home sends only one native SACK profile and the exact headlight patch', () => {
  const pack = JSON.parse(readFileSync('public/graphite-3d/993-turbo-sack-el0/manifest.json'))
  for (const [scene, heading] of [['coastal',180],['alpine',0]]) {
    const { layout, data } = parkedFrame(scene)
    const view = pack.views.list.find(v => v.heading === heading)
    assert.deepEqual(layout.size, view.rect.slice(2))
    assert.deepEqual(layout.ground, view.ground)
    const { size: [w,h], lamp: [x,y,lw,lh] } = layout
    const rgba = gunzipSync(data)
    assert.equal(rgba.length, (w*h+lw*lh)*4)
    assert.ok(data.length < 64*1024)
    const body = rgba.subarray(0, w*h*4)
    writeOpaque(body, w, { data: rgba.subarray(w*h*4), width: lw }, { src: [0,0,lw,lh], dst: [x,y] })
    assert.equal(createHash('sha256').update(body).digest('hex'), pack.lamps.states.head[heading].rgbaSha256)
    for (const width of [320,390,640,1440]) {
      const slot = parking(width, scene === 'alpine')
      assert.ok(slot.x > slot.scale * view.ground[0])
      assert.ok(slot.x + slot.scale * (w - view.ground[0]) < width)
      assert.equal(slot.x < width/2, scene === 'alpine')
    }
  }
})

test('the parked approach starts at the curb and lands on the original door during the camera pan', () => {
  for (const width of [320,390,1440]) for (const side of [-1,1]) {
    const slot = parking(width, side === -1)
    for (const ben of [30, width/2, width-30]) {
      const stop = ben + side*102.68
      const pan = width/2 - ben
      for (const u of [0,.25,.5,.75,1]) {
        const car = parkedPickup(slot, stop, side, u, .5)
        const centre = stop + pan*u + side*car.gap
        assert.ok(Math.abs(centre - (slot.x*(1-u) + (stop+pan)*u)) < 1e-6)
        assert.ok(Math.abs(car.gap + car.distance - side*(slot.x-stop)) < 1e-6)
        if (u === 0) assert.equal(car.size, slot.scale)
        if (u === 1) assert.equal(car.size, .5)
      }
    }
  }
})
