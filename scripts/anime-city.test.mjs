import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { buildCorner, road, parking } from '../lib/anime-city/corner.mjs'
import { SURFACES, CAR_COLORS } from '../lib/graphite-city/surfaces.mjs'
import { VEHICLES, paintFor } from '../lib/graphite-city/vehicles.mjs'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('the corner stays unlinked from the public exhibit and lazy on a production 404', () => {
  const page = read('pages/craft/playground/anime-city.tsx')
  assert.match(page, /process\.env\.NODE_ENV === 'production' \? \{ notFound: true \}/)
  assert.match(page, /import\('.*anime-city\/view\.mjs'\)/)
  assert.doesNotMatch(read('pages/craft/playground/between-worlds.tsx'), /anime-city/)
})

test('one repeatable batch with City surfaces and finite geometry for every face', () => {
  const first = buildCorner()
  assert.deepEqual(first, buildCorner())
  const { position, normal, color, surf, index, uv } = first
  const vertices = position.length / 3
  assert.ok(index.length > 0 && index.length / 3 < 60000)
  assert.ok(index.every(i => i < vertices))
  assert.ok(position.every(Number.isFinite))
  assert.equal(normal.length, position.length)
  assert.equal(color.length, position.length)
  assert.equal(surf.length, position.length)
  assert.equal(uv.length, vertices * 2)
  assert.ok(uv.every(u => u >= 0 && u <= 1) && uv.some(u => u > 0))
  const allowed = new Set(Object.values(SURFACES).map(s =>
    [s.mat, Math.fround(s.tone), ...s.color.map(c => Math.round(c * 255))].join()))
  for (let k = 0; k < position.length; k += 3) {
    const key = [surf[k], surf[k+1], color[k], color[k+1], color[k+2]].join()
    assert.ok(allowed.has(key), 'unknown City surface ' + key)
    assert.ok(Math.abs(Math.hypot(normal[k], normal[k+1], normal[k+2]) - 1) < 1e-5)
  }
})

test('the 993 sits on the grade at all four hubs, clear of the kerb and crossing', () => {
  const entry = VEHICLES['993-turbo']
  const car = JSON.parse(read('public' + entry.asset + 'manifest.json'))
  assert.ok(car.materials.every(m => Object.hasOwn(CAR_COLORS, m)))
  assert.equal(paintFor(entry, 'arctic-silver').id, 'arctic-silver')
  const { x, z, pitch } = parking
  const c = Math.cos(pitch), s = Math.sin(pitch)
  for (const [, radius, axle] of Object.values(car.hubs)) {
    const y = road(z) + c * radius - s * axle
    const along = z + s * radius + c * axle
    assert.ok(Math.abs((y - road(along)) * c - radius) < 1e-6)
  }
  assert.ok(x + car.extents.width / 2 < 3.68)
  assert.ok(z + c * car.extents.front - s * car.extents.height < 3)
  assert.equal(road(3), road(9))
  assert.ok(road(-10) < road(0) - 1.5)
})
