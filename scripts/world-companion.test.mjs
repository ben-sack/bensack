import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createModules } from '../lib/world/modules.mjs'
import { groundedCompanion } from '../lib/world/companion-adapter.mjs'
import { projection } from '../lib/world/projection.mjs'

const manifest = JSON.parse(readFileSync(new URL('../public/sprite-world/dog/manifest.json', import.meta.url)))
const dry = { enabled: true, exposure: () => ({ rain: 0, snow: 0 }), shelters: () => [], rawAt: () => ({ rain: 0, snow: 0 }) }
const opts = { sky: true, trees: true }
const dt = 1 / 120
function setup(width = 1440) {
  const M = createModules()
  let view = projection(width, 900)
  const dog = groundedCompanion(new M.SpriteCompanion.Companion(manifest), () => view)
  return { dog, view, resize(width) { view = projection(width, 900); return view } }
}

test('the Labrador follows across boulder and driftwood positions from either side without jumping or snapping', () => {
  for (const scene of ['meadow', 'alpine', 'coastal']) for (const direction of [-1, 1]) {
    const { dog } = setup()
    const human = { x: direction > 0 ? 700 : 190, y: 490, facing: direction,
      obstacles: [{ kind: scene === 'coastal' ? 'driftwood' : 'boulder', x: 430, y: 460, w: 65, bottom: 490 }] }
    dog.reset(direction > 0 ? 220 : 680); dog.call()
    let crossed = false
    for (let i = 0; i < 1800; i++) {
      const previous = dog.x
      dog.tick(dt, human, dry, scene, opts)
      assert.equal(dog.y, 490); assert.equal(dog.hop, null); assert.notEqual(dog.state, 'leap')
      assert.ok(Math.abs(dog.x - previous) <= dog.speed('trot') * dt + 1e-8, 'gait speed limits movement')
      crossed ||= direction > 0 ? dog.x > 520 : dog.x < 405
    }
    assert.ok(crossed, scene + ': follows through the foreground past the prop')
    assert.ok(Math.abs(human.x - dog.x) < 65)
    assert.equal(human.obstacles.length, 1, 'human collision geometry remains intact')
  }
})

test('grounded roaming, resting, petting and weather shelter retain their approved behavior', () => {
  const { dog } = setup(), human = { x: 450, y: 490, facing: 1 }
  dog.reset(220); dog.random = () => .8; dog.setMode('roam')
  for (let i = 0; i < 1800; i++) {
    dog.tick(dt, human, dry, 'coastal', opts)
    assert.equal(dog.y, 490); assert.equal(dog.hop, null); assert.notEqual(dog.state, 'leap')
  }
  assert.ok(dog.x > 500, 'still explores on foot')
  dog.setMode('stay')
  for (let i = 0; i < 2400; i++) dog.tick(dt, human, dry, 'coastal', opts)
  assert.equal(dog.state, 'sleep')
  dog.pet()
  for (let i = 0; i < 150; i++) dog.tick(dt, human, dry, 'coastal', opts)
  assert.equal(dog.state, 'wag')
  dog.reset(200)
  const weather = { enabled: true, rawAt: () => ({ rain: .8, snow: 0 }),
    exposure: (scene, x) => ({ rain: x > 570 ? 0 : .8, snow: 0 }),
    shelters: () => [{ name: 'pine', x: 620 }] }
  for (let i = 0; i < 1200; i++) {
    dog.tick(dt, human, weather, 'alpine', opts)
    assert.equal(dog.y, 490); assert.equal(dog.hop, null)
  }
  assert.ok(dog.x > 570, 'reaches dry shelter without jumping')
})

test('grounded companion keeps viewport bounds across resizing and waits below an elevated human', () => {
  const f = setup(390), { dog } = f
  dog.reset(-100)
  assert.ok(dog.x >= f.view.minX + 27)
  let view = f.resize(320)
  assert.equal(dog.safe(1000), view.maxX - 27)
  dog.reset(450)
  const human = { x: 450, y: 300, facing: 1 }
  for (let i = 0; i < 1800; i++) {
    dog.tick(dt, human, dry, 'alpine', opts)
    assert.equal(dog.x, 450); assert.equal(dog.y, 490); assert.equal(dog.hop, null)
  }
  assert.equal(dog.state, 'sleep')
})
