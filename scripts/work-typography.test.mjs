import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createCoreModules } from '../lib/world/core.mjs'
import { createPhysicsWorld } from '../lib/world/physics-adapter.mjs'
import { safeIntervals, clearPose } from '../lib/world/document-geometry.mjs'
import { planWorkEntrance, createWorkEntrance, WORK_ENTRANCE } from '../lib/world/work-entrance.mjs'
import { TYPOGRAPHY, WORK_TYPOGRAPHY_PRODUCTION, workTypographyEnabled, selectTerrain, extentBox, extentParts, supportBlockers, routePoseClear,
  perchX, hiddenWithinLetters, entranceCandidates, upwardFeasibility, certifyTitleStep, stepOffFor } from '../lib/world/typography-terrain.mjs'

const source = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const physics = JSON.parse(readFileSync(new URL('../public/sprite-world/manifest.json', import.meta.url)))
const bounds = {x:0, y:0, w:354, h:2000}

test('compact typography is approved for production with a one-flag rollback', () => {
  assert.equal(WORK_TYPOGRAPHY_PRODUCTION, true, 'approved promotion')
  assert.equal(workTypographyEnabled('production'), true)
  assert.equal(workTypographyEnabled('development'), true)
  assert.equal(workTypographyEnabled('production', false), false, 'rollback restores compact suppression')
  const shell = source('components/DocumentWorld.tsx'), runtime = source('lib/world/document-world.mjs')
  assert.match(shell, /typography: variant === 'work' && workTypographyEnabled\(\)/)
  // Shipped policy is untouched when the gate is off; Craft never opts in.
  assert.match(runtime, /typographyPolicy\?innerHeight>=TYPOGRAPHY\.minHeight:!compact\.matches&&innerHeight>=400/)
  assert.match(runtime, /typographyPolicy=typographyPolicy&&!quiet/)
  assert.match(runtime, /if\(!typographyPolicy\)\{terrain='divider';terrainReason='shipped divider policy';return measureDocument\(container,\{quiet\}\)\}/)
})

test('terrain selection is geometry-driven with hysteresis and no dead zone', () => {
  const pick = (dividerWidth, current = null, extra = {}) => selectTerrain({height:874, dividerWidth, typography:5, current, ...extra}).terrain
  assert.equal(pick(328), 'divider'); assert.equal(pick(160), 'divider'); assert.equal(pick(159), 'typography'); assert.equal(pick(10), 'typography')
  // Returning to dividers from typography needs the extra hysteresis width.
  assert.equal(pick(170, 'typography'), 'typography'); assert.equal(pick(192, 'typography'), 'divider')
  assert.equal(pick(170, 'divider'), 'divider'); assert.equal(pick(159, 'divider'), 'typography')
  // Oscillating around the threshold switches at most once in each direction.
  let current = null, switches = 0
  for (const w of [150, 158, 161, 165, 158, 170, 185, 190, 186, 193, 189, 175, 161, 159, 165]) {
    const next = pick(w, current); if (current && next !== current) switches++; current = next
  }
  assert.ok(switches <= 3, `bounded switching (${switches})`)
  assert.equal(selectTerrain({height:399, dividerWidth:900, typography:5}).terrain, 'none', 'short viewports stay suppressed')
  assert.equal(selectTerrain({height:874, dividerWidth:10, typography:0}).terrain, 'none', 'no settled titles: no actor')
  assert.equal(pick(328, null, {force:'typography'}), 'typography'); assert.equal(pick(10, null, {force:'divider'}), 'divider')
  assert.equal(selectTerrain({height:874, dividerWidth:10, typography:0, force:'typography'}).terrain, 'none')
})

test('exact extents give facing-specific boxes and occupied slab profiles', () => {
  const e = {l:-15, r:36, t:-72, b:36, slabs:[{l:-10, r:12, t:-72, b:-64}, {l:-15, r:36, t:0, b:36}]}
  assert.deepEqual(extentBox(e, .5, {facing:1, pad:0}), {x:-7.5, y:-36, w:25.5, h:54})
  assert.deepEqual(extentBox(e, .5, {facing:-1, pad:0}), {x:-18, y:-36, w:25.5, h:54})
  assert.deepEqual(extentBox(e, .5, {pad:0}), {x:-18, y:-36, w:36, h:54}, 'both facings')
  const parts = extentParts(e, .5, {facing:1, pad:0})
  assert.equal(parts.length, 2); assert.deepEqual(parts[0], {x:-5, y:-36, w:11, h:4})
  assert.deepEqual(extentParts({l:-1, r:1, t:-2, b:0}, 1, {pad:0}), [{x:-1, y:-2, w:2, h:2}], 'no profile: whole box')
})

test('support contact exempts only the supporting title line; other glyphs keep clearance', () => {
  const blockers = [{x:76, y:121.7, w:167, h:11.9, surface:'title:databricks-2025:0'}, {x:0, y:121.1, w:68, h:10.1}, {x:76, y:164.7, w:164, h:11.9, surface:'title:disney-streaming-2024:0'}]
  assert.deepEqual(supportBlockers(blockers, 'title:databricks-2025:0').map(b => b.surface ?? 'company'), ['company', 'title:disney-streaming-2024:0'])
  // A seat on its own title is clear; the same seat on the row below must clear the title above.
  const seat = {x:-6.6, y:-28, w:20, h:42}
  assert.ok(clearPose(seat, 230, 124.5, supportBlockers(blockers, 'title:databricks-2025:0'), bounds))
  assert.equal(clearPose(seat, 230, 124.5, blockers, bounds), false)
  assert.equal(clearPose({x:-7, y:-43, w:14, h:43}, 230, 167.5, supportBlockers(blockers, 'title:disney-streaming-2024:0'), bounds), false, 'standing on a lower title would cover the row above')
})

test('route contact allows feet/legs on contact titles, never the torso or adjacent text', () => {
  const ink = {x:100, y:197, w:150, h:12, surface:'title:a:0'}, date = {x:300, y:197, w:80, h:10}
  const legs = {x:240, y:190, w:10, h:12}, torso = {x:238, y:160, w:14, h:28} // union bottom 202, leg band from 184
  assert.ok(routePoseClear([torso, legs], [ink], bounds, ['title:a:0'], 18).ok, 'feet/shins in the band')
  assert.equal(routePoseClear([{...torso, y:180}, legs], [ink], bounds, ['title:a:0'], 18).ok, false, 'torso on glyphs')
  assert.equal(routePoseClear([torso, legs], [ink], bounds, [], 18).ok, false, 'not a contact surface')
  assert.match(routePoseClear([{x:292, y:180, w:10, h:20}], [date], bounds).reason, /adjacent text/)
  assert.match(routePoseClear([{x:-5, y:50, w:10, h:10}], [], bounds).reason, /bounds/)
  // Review-only step-off: overlap is limited to the departed line's final glyph.
  const stepOff = stepOffFor({id:'title:a:0', x:100, w:150}, 1, .375)
  assert.equal(stepOff.edge, 250); assert.equal(stepOff.margin, TYPOGRAPHY.stepOffMargin * .375)
  assert.ok(routePoseClear([{x:245, y:180, w:14, h:20}], [ink], bounds, [], 0, stepOff).ok)
  assert.equal(routePoseClear([{x:230, y:180, w:14, h:20}], [ink], bounds, [], 0, stepOff).ok, false, 'mid-word stays protected')
})

test('preferred perch hides the climb behind the last word; nearby fallbacks stay within the letters', () => {
  const line = {id:'title:databricks-2025:0', x:75.7, y:124.5, w:166.9, word:{x:190.8, w:51.8}}, hidden = {x:-11, y:0, w:22, h:1}
  const x = perchX(line, hidden, 1)
  assert.ok(Math.abs(x + hidden.x + hidden.w - (line.word.x + line.word.w - 1)) < 1e-9, 'right-aligned with the last glyph')
  assert.ok(hiddenWithinLetters(line, hidden, x)); assert.equal(hiddenWithinLetters(line, hidden, line.x + line.w), false)
  const xs = entranceCandidates(line, hidden, [[100, 220]], x)
  assert.ok(xs.length > 10); assert.ok(xs.every(v => v >= 100 && v <= 220 && hiddenWithinLetters(line, hidden, v)))
  assert.deepEqual(xs.slice(0, 3).map(v => Math.abs(v - x) <= Math.abs(xs.at(-1) - x)), [true, true, true], 'nearest first')
  assert.deepEqual(entranceCandidates(line, hidden, [], x), [])
})

test('title admission reuses the divider planner with title wording; divider wording is unchanged', () => {
  const box = {x:-12, y:-44, w:24, h:60}, view = {left:24, top:40, width:402, height:874}
  const p = {id:'title:databricks-2025:0', kind:'title', x:75.7, y:124.5, w:166.9}
  const ok = planWorkEntrance({platform:p, preferredX:230, ranges:[[98, 234]], box, view, surface:'title'})
  assert.equal(ok.ok, true); assert.equal(ok.x, 230)
  assert.equal(planWorkEntrance({platform:{...p, kind:'work'}, preferredX:230, ranges:[[98, 234]], box, view, surface:'title'}).reason, 'initial support is not an Experience title')
  assert.equal(planWorkEntrance({platform:{...p, w:40}, preferredX:230, ranges:[[98, 234]], box, view, surface:'title'}).reason, 'title too narrow for the climb')
  assert.equal(planWorkEntrance({platform:p, preferredX:230, ranges:[], box, view, surface:'title'}).reason, 'no clear climb corridor on this title')
  assert.equal(planWorkEntrance({platform:null, box, view}).reason, 'no settled divider')
  assert.equal(planWorkEntrance({platform:{...p, kind:'title'}, preferredX:230, ranges:[[98, 234]], box, view}).reason, 'initial support is not an Experience divider')
})

test('entrance reveal follows a scale getter fixed before the climb', () => {
  let scale = .375
  const e = createWorkEntrance({scale:() => scale, beginSitDown() {}, tickSitDown: () => false, release() {}})
  e.start({ok:true}); assert.equal(e.pose().offsetY, WORK_ENTRANCE.revealRows * .375)
  const fixed = createWorkEntrance({scale:.5, beginSitDown() {}, tickSitDown: () => false, release() {}})
  fixed.start({ok:true}); assert.equal(fixed.pose().offsetY, WORK_ENTRANCE.revealRows * .5, 'numeric scale still works')
})

test('upward climbs are rejected when the approved hang is longer than the row pitch', () => {
  // grip0 hangs 135 atlas rows below the hands; standing is 113 rows; rows are 43 CSS px apart.
  for (const scale of TYPOGRAPHY.scales) {
    const r = upwardFeasibility({lower:{y:167.5}, upper:{y:124.5}, hang:135 * scale, stand:113 * scale, scale})
    assert.equal(r.ok, false); assert.match(r.reason, /feet .* through the lower title/)
  }
  assert.match(upwardFeasibility({lower:{y:200}, upper:{y:100}, hang:40, stand:42, scale:.3}).reason, /review candidate only/)
})

function stepFixture({scale = .375} = {}) {
  const M = createCoreModules(), world = createPhysicsWorld(M.SpritePhysics, physics, {document:true}); world.scale = scale
  const support = {id:'title:a:0', x:100, y:200, w:150}, target = {id:'title:b:0', x:150, y:243, w:200}
  Object.assign(world, {x:242, y:200, vx:0, vy:0, facing:1, platform:support, platforms:[support, target]})
  // Two-slab profile: feet/shins (48 rows) and the upper body, as measured on `stand`.
  const poseBox = t => [{x:t.x - 18 * scale - 1, y:t.y - 113 * scale - 1, w:35 * scale + 2, h:(113 - 48) * scale + 2},
    {x:t.x - 9 * scale - 1, y:t.y - 48 * scale - 1, w:18 * scale + 2, h:48 * scale + 2}]
  const blockers = [{x:100, y:197.4, w:150, h:11.9, surface:support.id}, {x:150, y:240.4, w:200, h:11.9, surface:target.id}]
  return {world, support, target, poseBox, blockers, args:{world, support, target, dir:1, poseBox, blockers, bounds, legBand:TYPOGRAPHY.legBand * scale}}
}
test('title steps use the original physics and fail closed under the strict policy', () => {
  const f = stepFixture(), before = {x:f.world.x, y:f.world.y, state:f.world.state}
  const strict = certifyTitleStep(f.args)
  assert.equal(strict.ok, false); assert.match(strict.reason, /crosses title a/, 'torso passes the departed glyphs')
  assert.deepEqual({x:f.world.x, y:f.world.y, state:f.world.state}, before, 'trial never moves the live actor')
  const relaxed = certifyTitleStep({...f.args, stepOff:stepOffFor(f.support, 1, .375)})
  assert.equal(relaxed.ok, true); assert.ok(relaxed.landingX > f.support.x + f.support.w, 'lands beyond the departed word')
  assert.ok(relaxed.path.length > 10)
  assert.match(certifyTitleStep({...f.args, stepOff:stepOffFor(f.support, 1, .375), blockers:[...f.blockers, {x:255, y:190, w:40, h:10}]}).reason, /adjacent text/)
  assert.match(certifyTitleStep({...f.args, stepOff:stepOffFor(f.support, 1, .375), landing:() => false}).reason, /cannot hold a seated pose/)
  assert.match(certifyTitleStep({...f.args, stepOff:stepOffFor(f.support, 1, .375), target:{...f.target, x:320, w:30}}).reason, /misses the lower title|leaves/)
})

test('runtime keeps one owner/scheduler; relaxed routes and diagnostics stay out of autonomy and production', () => {
  const s = source('lib/world/document-world.mjs')
  assert.equal((s.match(/scheduler\(/g) || []).length, 1); assert.equal((s.match(/requestAnimationFrame/g) || []).length, 1)
  // Autonomy calls approachStep with no relaxed request; only review sets `relaxed`.
  assert.match(s, /if\(name==='drop'\)\{const forced=forcedStep;forcedStep=null;return typographic\(\)\?approachStep\(forced\):approachDrop\(\)\}/)
  assert.match(s, /const candidate=process\.env\.NODE_ENV!=='production'&&!result\.ok\?certifyStep\(from,target,dir,x,true\):null/)
  assert.match(s, /walk=\{x:pick\.x,step:\{[^}]*relaxed:relaxed&&!pick\.ok\}\}/)
  assert.doesNotMatch(s.slice(s.indexOf('function chooseTypography'), s.indexOf('function startWalk')), /relaxed|candidate|'hang'/)
  assert.match(s, /if\(process\.env\.NODE_ENV!=='production'&&diagnostics&&geometry\)drawDiagnostics\(\)/)
  assert.match(s, /const pad=12\+\(process\.env\.NODE_ENV!=='production'&&diagnostics\?220:0\)/, 'diagnostics widen the layer in development only')
  assert.match(s, /const skyVisible=\(\)=>!quiet&&!typographic\(\)/, 'no birds on typography terrain')
  // Scale only changes while unplaced, never during an animation.
  assert.match(s, /if\(!placed\)applyTerrain\(choice\.terrain\)/)
  // Reading/sketching reuse the shared cadence controllers on typography terrain
  // and on Craft (quiet); Work's divider world keeps its looping clips.
  assert.match(s, /cadence=typographic\(\)\|\|quiet\?\{kind:name,controller:new CADENCES\[name\]\(\)\}:null/)
})

test('compact safe intervals: lower titles can seat but not stand at the proposed scale', () => {
  // Real 402px measurements (CSS px, container-relative): 43px row pitch.
  const row1 = {id:'title:databricks-2025:0', x:75.7, y:124.5, w:166.9}, row2 = {id:'title:disney-streaming-2024:0', x:119.2, y:167.5, w:164.3}
  const ink = [{x:0, y:121.1, w:67.7, h:10.1}, {...row1, y:121.7, h:11.9, surface:row1.id}, {x:268.4, y:121.7, w:85.6, h:9.4},
    {x:0, y:164.1, w:111.2, h:10.1}, {...row2, y:164.7, h:11.9, surface:row2.id}, {x:299.5, y:164.7, w:70, h:9.4}]
  const s = .375, seat = extentBox({l:-15, r:38, t:-72, b:36}, s), stand = extentBox({l:-28, r:36, t:-113, b:0}, s)
  assert.ok(safeIntervals(row2, seat, supportBlockers(ink, row2.id), bounds).length, 'seat between rows')
  assert.deepEqual(safeIntervals(row2, stand, supportBlockers(ink, row2.id), bounds), [], 'standing would cover the title above')
  assert.ok(safeIntervals(row1, stand, supportBlockers(ink, row1.id), bounds).length, 'the top title has headroom')
  const seatAt = scale => safeIntervals(row2, extentBox({l:-15, r:38, t:-72, b:36}, scale), supportBlockers(ink, row2.id), bounds)
  assert.ok(seatAt(.375)[0][1] - seatAt(.375)[0][0] > 100, '0.375 seats along most of the lower title')
  assert.ok(seatAt(.42).every(([a, b]) => b - a < 16), '0.42 leaves only a sliver under the gap before the date')
  assert.deepEqual(seatAt(.5), [], '0.5 seat does not fit between rows')
})
