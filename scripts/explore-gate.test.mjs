import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

const require = createRequire(import.meta.url)
const { exploreReview, exploreBuild, shipped } = require('../lib/explore/review.cjs')
const root = fileURLToPath(new URL('../', import.meta.url))
const source = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('the local review switch can never be on in a Netlify build', () => {
  assert.equal(exploreReview({}), '')
  assert.equal(exploreReview({ EXPLORE_REVIEW: '1' }), '1')
  assert.equal(exploreReview({ EXPLORE_REVIEW: 'true' }), '')
  for (const netlify of [{ NETLIFY: 'true' }, { CONTEXT: 'production' }, { NETLIFY: 'true', CONTEXT: 'deploy-preview' }])
    assert.equal(exploreReview({ EXPLORE_REVIEW: '1', ...netlify }), '', JSON.stringify(netlify))
})

test('the build value follows the one EXPLORE_PRODUCTION line, which ships on (approved 2026-12-18)', () => {
  assert.equal(shipped(), true, 'gate ships on')
  const off = source('lib/explore/gate.mjs').replace('EXPLORE_PRODUCTION = true', 'EXPLORE_PRODUCTION = false')
  assert.equal(exploreBuild({}, off), '', 'rollback: flipping it back removes Explore')
  assert.equal(exploreBuild({ EXPLORE_REVIEW: '1', NETLIFY: 'true' }, off), '', 'rollback holds on Netlify')
  const on = source('lib/explore/gate.mjs')
  assert.equal(exploreBuild({}, on), '1', 'flipping the constant ships Explore')
  assert.equal(exploreBuild({ NETLIFY: 'true' }, on), '1', 'including on Netlify')
  assert.equal(exploreBuild({}), '1')
  assert.throws(() => shipped('export const EXPLORE_PRODUCTION = maybe'))
})

test('next.config inlines EXPLORE_BUILD', () => {
  const read = env => spawnSync(process.execPath, ['-e', "process.stdout.write(JSON.stringify(require('./next.config.js').env))"],
    { cwd: root, env: { PATH: process.env.PATH, ...env }, encoding: 'utf8' })
  // Shipped on: every build, Netlify included, inlines '1'.
  assert.deepEqual(JSON.parse(read({}).stdout), { EXPLORE_BUILD: '1', WORLD_PLAY_REVIEW: '', CITY_EDGES_REVIEW: '' })
  assert.deepEqual(JSON.parse(read({ NETLIFY: 'true', CONTEXT: 'production' }).stdout), { EXPLORE_BUILD: '1', WORLD_PLAY_REVIEW: '', CITY_EDGES_REVIEW: '' })
  // World play's local production review never switches on in a Netlify build.
  assert.equal(JSON.parse(read({ WORLD_PLAY_REVIEW: '1' }).stdout).WORLD_PLAY_REVIEW, '1')
  assert.equal(JSON.parse(read({ WORLD_PLAY_REVIEW: '1', NETLIFY: 'true', CONTEXT: 'production' }).stdout).WORLD_PLAY_REVIEW, '')
})

test('Home and the runtime test the same inlined literal (so it folds), development always on', () => {
  const literal = /process\.env\.NODE_ENV\s*!==\s*'production'\s*\|\|\s*process\.env\.EXPLORE_BUILD\s*===\s*'1'/
  assert.match(source('components/WorldHome.tsx'), literal)
  assert.match(source('lib/world/runtime.mjs'), literal)
  for (const [NODE_ENV, EXPLORE_REVIEW, expected] of [['production', '', true], ['production', '1', true], ['development', '', true]]) {
    const script = `import {exploreEnabled,EXPLORE_PRODUCTION} from './lib/explore/gate.mjs'
      if (EXPLORE_PRODUCTION !== true) throw new Error('gate ships on')
      if (exploreEnabled(undefined, false) !== (process.env.NODE_ENV !== 'production')) throw new Error('rollback must disable production only')
      if (exploreEnabled() !== ${expected}) throw new Error('enabled: ' + exploreEnabled())
      if (exploreEnabled(undefined, true) !== true) throw new Error('flip must enable')`
    const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], { cwd: root, env: { ...process.env, NODE_ENV, EXPLORE_REVIEW }, encoding: 'utf8' })
    assert.equal(result.status, 0, NODE_ENV + '/' + EXPLORE_REVIEW + ': ' + result.stderr)
  }
})
