import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

const require = createRequire(import.meta.url)
const { exploreReview } = require('../lib/explore/review.cjs')
const root = fileURLToPath(new URL('../', import.meta.url))

test('the local review switch can never be on in a Netlify build', () => {
  assert.equal(exploreReview({}), '')
  assert.equal(exploreReview({ EXPLORE_REVIEW: '1' }), '1')
  assert.equal(exploreReview({ EXPLORE_REVIEW: 'true' }), '')
  for (const netlify of [{ NETLIFY: 'true' }, { CONTEXT: 'production' }, { NETLIFY: 'true', CONTEXT: 'deploy-preview' }])
    assert.equal(exploreReview({ EXPLORE_REVIEW: '1', ...netlify }), '', JSON.stringify(netlify))
})

test('next.config inlines the review switch, empty under Netlify', () => {
  const read = env => spawnSync(process.execPath, ['-e', "process.stdout.write(JSON.stringify(require('./next.config.js').env))"],
    { cwd: root, env: { PATH: process.env.PATH, ...env }, encoding: 'utf8' })
  assert.deepEqual(JSON.parse(read({}).stdout), { EXPLORE_REVIEW: '' })
  assert.deepEqual(JSON.parse(read({ EXPLORE_REVIEW: '1' }).stdout), { EXPLORE_REVIEW: '1' })
  assert.deepEqual(JSON.parse(read({ EXPLORE_REVIEW: '1', NETLIFY: 'true', CONTEXT: 'production' }).stdout), { EXPLORE_REVIEW: '' })
})

test('Explore is off in production unless shipped or locally reviewed; always on in development', () => {
  for (const [NODE_ENV, EXPLORE_REVIEW, expected] of [['production', '', false], ['production', '1', true], ['development', '', true]]) {
    const script = `import {exploreEnabled,EXPLORE_PRODUCTION} from './lib/explore/gate.mjs'
      if (EXPLORE_PRODUCTION !== false) throw new Error('gate must ship off')
      if (exploreEnabled() !== ${expected}) throw new Error('enabled: ' + exploreEnabled())
      if (exploreEnabled(undefined, true) !== true) throw new Error('flip must enable')`
    const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], { cwd: root, env: { ...process.env, NODE_ENV, EXPLORE_REVIEW }, encoding: 'utf8' })
    assert.equal(result.status, 0, NODE_ENV + '/' + EXPLORE_REVIEW + ': ' + result.stderr)
  }
})
