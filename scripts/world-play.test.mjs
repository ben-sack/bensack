import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { worldPlayEnabled, WORLD_PLAY_PRODUCTION } from '../lib/world/play-gate.mjs'

const source = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('world play ships on Home with a one-flag rollback', () => {
  assert.equal(WORLD_PLAY_PRODUCTION, true)
  assert.equal(worldPlayEnabled('', 'production'), true, 'every visitor, no query')
  assert.equal(worldPlayEnabled('', 'development'), true)
  // Rollback (constant false): production never admits it, even by query;
  // development still previews it with ?play=1.
  assert.equal(worldPlayEnabled('?play=1', 'production', false), false)
  assert.equal(worldPlayEnabled('', 'development', false), false)
  assert.equal(worldPlayEnabled('?play=1', 'development', false), true)
})

test('world play keeps Home lean and the scene format unchanged', () => {
  const home = source('components/WorldHome.tsx'), runtime = source('lib/world/runtime.mjs')
  // The "+" and its tools are a separate chunk, never a static Home import.
  assert.doesNotMatch(home, /import WorldPlay|from '\.\/WorldPlay'/)
  assert.match(home, /const loadPlay = \(\) => import\('\.\/WorldPlay'\)/)
  // Saves go through the one existing scene key; the reveal flag is separate.
  assert.equal([...runtime.matchAll(/setItem\(SETTINGS_KEY/g)].length, 1)
  assert.doesNotMatch(runtime, /WORLD_PLAY_KEY/)
  // Props in use stay put; Ben and Andy are not scenery items.
  assert.match(runtime, /function inUse\(item\)/)
  assert.match(runtime, /world\.platform\?\.id===id\|\|seating\.target===id/)
})

test('play opens the whole viewport sky without changing the shipped limits', async () => {
  const { dragPlacement } = await import('../lib/world/scenery-edit.mjs')
  const { projection } = await import('../lib/world/projection.mjs')
  const view = projection(1440, 900), h = 53, skyTop = Math.min(245, h + 6 - view.y)
  assert.equal(dragPlacement(view, { x: 450, y: 150 }, { x: 0, y: -10000 }, { cloud: true, height: h }).y, h, 'play off: the world sky')
  const high = dragPlacement(view, { x: 450, y: 150 }, { x: 0, y: -10000 }, { cloud: true, height: h, skyTop })
  assert.equal(view.screen(0, high.y).y - h, 6, 'play: up to the viewport top')
  const { SKY_TOP } = await import('../lib/world/scene-config.mjs')
  assert.ok(SKY_TOP < -900)
})
