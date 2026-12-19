import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { worldPlayEnabled, WORLD_PLAY_PRODUCTION } from '../lib/world/play-gate.mjs'

const source = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('world play is off in production and opt-in in development', () => {
  assert.equal(WORLD_PLAY_PRODUCTION, false)
  assert.equal(worldPlayEnabled('?play=1', 'production'), false, 'the query never reaches production')
  assert.equal(worldPlayEnabled('', 'development'), false)
  assert.equal(worldPlayEnabled('?play=1', 'development'), true)
  assert.equal(worldPlayEnabled('', 'production', true), true, 'the release constant admits everyone')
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
