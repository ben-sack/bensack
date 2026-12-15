import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'
import { STILL_FRAMES } from '../lib/genart/still.mjs'
import { MOTION_ACTIONS, MOTION_STUDIES, MOTION_GROUPS } from '../lib/world/motion-catalog.mjs'
import { SANDBOX_PRESETS, SANDBOX_HINT_KEY } from '../lib/world/sandbox-presets.mjs'
import { createModules } from '../lib/world/modules.mjs'
import { createSceneEditor } from '../lib/world/scene-config.mjs'
import { scheduler } from '../lib/world/scheduler.mjs'

test('every original motion action belongs to exactly one quiet group', () => {
  for (const who of ['ben', 'andy']) {
    const grouped = Object.values(MOTION_GROUPS[who]).flat()
    assert.equal(new Set(grouped).size, MOTION_ACTIONS[who].length)
    assert.deepEqual([...grouped].sort(), MOTION_ACTIONS[who].map(a => a.id).sort())
  }
  assert.equal(MOTION_ACTIONS.ben.length, 12); assert.equal(MOTION_ACTIONS.andy.length, 8)
  assert.equal(new Set(MOTION_STUDIES.map(s => s.id)).size, 4)
})

test('one fixed-step time scale slows the complete update clock, not just sprite selection', () => {
  const elapsed = []
  for (const rate of [1, .5, .25]) {
    let callback, total = 0
    const loop = scheduler({ request: fn => { callback = fn; return 1 }, cancel() {}, update: dt => { total += dt }, draw() {}, timeScale: () => rate })
    loop.start()
    for (let i = 0; i <= 120 / rate; i++) callback(i * 1000 / 60)
    loop.dispose(); elapsed.push(total)
  }
  assert.ok(Math.max(...elapsed) - Math.min(...elapsed) <= 1 / 120 + 1e-8)
  for (const duration of elapsed) assert.ok(Math.abs(duration - 2) <= 1 / 120 + 1e-8)
})

const source = readFileSync(new URL('../components/GenArt.tsx', import.meta.url), 'utf8')
function handle(still) {
  const stopped = new Set(), times = [], canvas = { style: {}, dataset: {}, width: 10, height: 10, closest: () => null, remove() {} }
  const js = ts.transpile(source.slice(source.indexOf('class Handle {'), source.indexOf('function configKey(')), { target: ts.ScriptTarget.ES2022 })
  const Handle = runInNewContext(js + ';Handle', { scheduler: { stop: j => stopped.add(j) } })
  let resumes = 0
  const h = new Handle('test', 1, true, canvas, { frame: n => times.push(n), resume: () => resumes++, dispose() {}, bytes: 0 }, still, 3)
  return { h, stopped, times, canvas, resumes: () => resumes }
}
test('bounded still uses deterministic virtual time, reveals once and retires its job', () => {
  const f = handle(true)
  assert.equal(f.canvas.style.visibility, 'hidden')
  f.h.job.resume()
  for (const now of [100, 555, 999]) f.h.job.frame(now)
  assert.deepEqual(f.times, [1000 / 60, 2000 / 60, 3000 / 60])
  assert.equal(f.resumes(), 0)
  assert.equal(f.h.developed, true); assert.equal(f.canvas.dataset.still, 'ready')
  assert.equal(f.canvas.style.visibility, ''); assert.equal(f.stopped.has(f.h.job), true)
  assert.ok(Object.values(STILL_FRAMES).every(n => Number.isInteger(n) && n > 0 && n <= 180))
})
test('normal-motion adapter passes native timestamps and resume through unchanged', () => {
  const f = handle(false)
  f.h.job.resume()
  for (const n of [75, 99.3, 320]) f.h.job.frame(n)
  assert.deepEqual(f.times, [75, 99.3, 320]); assert.equal(f.resumes(), 1)
  assert.equal(f.stopped.size, 0)
})
test('sandbox compositions validate through the real v1 adapter without new scenery', () => {
  const M = createModules()
  const coast = JSON.parse(readFileSync(new URL('../public/sprite-world/coastal/manifest.json', import.meta.url)))
  const editor = createSceneEditor(M.SpriteSceneEditor, coast)
  const base = editor.validate({ version: 1, scenes: Object.fromEntries(['meadow', 'alpine'].map(s => [s, { ...M.SpriteNature.SCENES[s], rocks: [], clouds: [], birds: [] }])), settings: { scene: 'coastal' } })
  for (const preset of SANDBOX_PRESETS) {
    const draft = structuredClone(base)
    draft.scenes[preset.scene].rocks = preset.rocks
    assert.deepEqual(editor.validate(draft).scenes[preset.scene].rocks, preset.rocks)
  }
  assert.ok(SANDBOX_HINT_KEY.startsWith('sack.playground.'))
})
