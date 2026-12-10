import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { projection, canvasSize, groundGeometry } from '../lib/world/projection.mjs'
import { claimEntrance, INTRO_KEY, safePerch, createEntrance } from '../lib/world/entrance.mjs'
import { createModules, seatableRelaxation } from '../lib/world/modules.mjs'
import { scheduler } from '../lib/world/scheduler.mjs'
import { createSeating, rockSeatX } from '../lib/world/seating.mjs'
import { adaptAmbient } from '../lib/world/ambient-adapter.mjs'
import { composeScenery } from '../lib/world/composition.mjs'

const manifest = path => JSON.parse(readFileSync(new URL('../public/sprite-world/' + path, import.meta.url)))
const physics = manifest('manifest.json'), relaxation = manifest('relaxation/manifest.json')

test('viewport projection roundtrips at desktop, portrait, short and ultrawide sizes; actor size is invariant', () => {
  for (const [width, height] of [[1440, 900], [1280, 720], [390, 844], [667, 400], [2560, 1080]]) {
    const v = projection(width, height)
    const p = v.screen(450, 490)
    assert.deepEqual(v.world(p.x, p.y), { x: 450, y: 490 })
    assert.equal(p.y, height * .88)
    assert.equal(v.screen(450, 490).y - v.screen(450, 434).y, 56)
    assert.ok(v.screen(v.minX, 490).x >= 20)
    assert.ok(v.screen(v.maxX, 490).x <= width - 20)
  }
  assert.deepEqual(canvasSize(390, 844, 3), { width: 780, height: 1688, ratio: 2 })
})

test('Home geometry contains only ground and natural, visible, seatable rocks', () => {
  const M = createModules(), v = projection(390, 844)
  const g = groundGeometry(v, M.SpriteSceneEditor.rockGeometry([['boulder', 500, 490, 24, .87], ['boulder', 769, 490, 24, .87]]))
  assert.deepEqual(g.platforms.map(p => p.id), ['ground', 'natural-rock-0'])
  assert.ok(g.platforms[1].solid && g.platforms[1].seatable)
  assert.equal(g.ground.y, 490)
})

test('responsive scenery keeps compact layouts and fills wide gaps without changing saved scene data', () => {
  const M = createModules()
  for (const name of ['meadow', 'alpine']) {
    const source = M.SpriteNature.SCENES[name], original = structuredClone(source)
    const compact = composeScenery(source, name, projection(620, 986))
    for (const layer of ['ridge', 'trees', 'ground']) assert.equal(compact[layer].length, source[layer].length)
    assert.equal(compact.ridge[0][3], source.ridge[0][3], 'preserves preferred compact ridge size')
    const wide = composeScenery(source, name, projection(1710, 986))
    assert.equal(wide.ridge.length, source.ridge.length, 'no extra overlapping mountain or hill layers')
    assert.equal(wide.trees.length, source.trees.length + 2)
    assert.equal(wide.ground.length, source.ground.length + 3)
    assert.ok(wide.trees[2][3] > compact.trees[2][3], 'wide scenery has more presence')
    assert.deepEqual(source, original, 'responsive placement is not persisted into source configuration')
    assert.deepEqual(composeScenery(source, name, projection(1710, 986)), wide, 'resize never accumulates props')
    assert.deepEqual(Object.keys(wide), ['ridge', 'trees', 'ground'], 'does not create physics geometry')
  }
})

test('wide meadow foothills frame the edges low down instead of crossing the central mountains', () => {
  const M = createModules(), source = M.SpriteNature.SCENES.meadow
  const view = projection(1710, 986), wide = composeScenery(source, 'meadow', view)
  const hills = wide.ridge.filter(a => a[0] === 'hills')
  const mountains = wide.ridge.find(a => a[0] === 'mountains')
  assert.ok(mountains[2] >= 380 && mountains[2] < hills[0][2], 'range meets the terrain behind the low foothills')
  const ratio = manifest('nature/manifest.json').assets.hills.width / manifest('nature/manifest.json').assets.hills.height
  for (const hill of hills) {
    const p = view.screen(hill[1], hill[2]), half = hill[3] * ratio / 2
    assert.ok(p.y > view.height * .80, 'hill sits near the ground')
    assert.ok(p.x + half < view.width * .35 || p.x - half > view.width * .65, 'keeps the middle distance open')
  }
  for (const [i, ridge] of wide.ridge.entries()) assert.ok(ridge[3] <= source.ridge[i][3] * 1.15 + 1e-8, 'limits low-resolution ridge enlargement')
  for (const [i, tree] of wide.trees.slice(0, source.trees.length).entries()) {
    const original = source.trees[i], edge = original[1] < 160 || original[1] > 790 ? 1.18 : 1
    assert.ok(tree[3] <= original[3] * 1.35 * edge + 1e-8, 'reduces foreground enlargement too')
  }
})

test('responsive scenery leaves a quiet copy area in wide, narrow, and short viewports', () => {
  const M = createModules()
  for (const [width, height] of [[1710, 986], [2560, 1080], [1440, 900], [1280, 720], [620, 986], [390, 844], [667, 400]]) {
    const view = projection(width, height)
    for (const name of ['meadow', 'alpine']) {
      const scene = composeScenery(M.SpriteNature.SCENES[name], name, view)
      for (const a of scene.ridge) assert.ok(view.screen(a[1], a[2] - a[3]).y >= height * .36 - 1e-8)
      for (const a of scene.trees) assert.ok(view.screen(a[1], a[2] - a[3]).y >= height * .40 - 1e-8)
      for (const a of Object.values(scene).flat()) assert.ok(a.slice(1, 5).every(Number.isFinite))
    }
  }
})

test('each runtime registry owns its scenery and does not write browser globals', () => {
  const a = createModules(), b = createModules()
  a.SpriteNature.SCENES.meadow.trees[0][1] = 999
  assert.equal(b.SpriteNature.SCENES.meadow.trees[0][1], 75)
  assert.equal(globalThis.SpritePhysics, undefined)
  assert.equal(globalThis.SpriteNature, undefined)
})

test('ambient actors wrap outside the visible viewport and edge clouds drag without snapping into the old bounds', () => {
  const M = createModules(), view = projection(1440, 900)
  const model = adaptAmbient(new M.SpriteAmbient.AmbientWorld(), () => view)
  const c = model.scenes.meadow.clouds[0]
  c.x = 1000; model.tick(1 / 120, 'meadow', { sky: true, birds: true })
  assert.ok(c.x > 1000, 'not wrapped prematurely at baseline edge')
  c.x = view.width - view.x + 101
  model.tick(1 / 120, 'meadow', { sky: true })
  assert.equal(c.x, -view.x - 100)
  model.moveCloud('meadow', c.id, -50, 100)
  assert.equal(c.x, -50, 'left edge supports negative world coordinates')
  model.active = false
  model.tick(1 / 120, 'meadow', { sky: true })
  assert.equal(c.x, -50)
})

test('safe typography perch uses DOM bounds and skips mobile, short, or unsafe positions', () => {
  const v = projection(1440, 900), rect = { top: 170, right: 800 }
  assert.deepEqual(safePerch(rect, v, 6), v.world(793, 175))
  assert.equal(safePerch(rect, projection(390, 844)), null)
  assert.equal(safePerch(rect, projection(667, 400)), null)
  assert.equal(safePerch({ top: 2, right: 800 }, v), null)
  assert.equal(safePerch(null, v), null)
  assert.equal(safePerch(rect, v, 6, [{ top: 135, bottom: 164, left: 700, right: 850 }]), null)
})

test('session entrance is claimed once, separately from settings, including denied storage', () => {
  const values = new Map(), storage = { getItem: k => values.get(k), setItem: (k, v) => values.set(k, v) }
  assert.equal(claimEntrance(storage), true)
  assert.equal(values.get(INTRO_KEY), '1')
  assert.equal(claimEntrance(storage), false)
  assert.equal(claimEntrance({ getItem() { throw Error('denied') } }), false)
})

test('perch drops using one physics actor, lands naturally, then hands off once', () => {
  const M = createModules(), w = new M.SpritePhysics.World(physics)
  w.platforms = [M.SpritePhysics.PLATFORMS[0]]; w.autoGrab = false
  const a = new M.SpriteRelaxation.Relaxation(relaxation), phases = []
  const intro = createEntrance(w, a, { x: 450, y: -150 }, { onPhase: p => phases.push(p) })
  intro.start(true)
  assert.equal(a.name, 'ledgeDangle')
  assert.equal(w.platform.id, 'intro-text')
  assert.ok(!w.platforms.some(p => p.id === 'intro-text'))
  for (let i = 0; i < 500; i++) intro.tick(1 / 120)
  assert.equal(intro.phase, 'perched')
  intro.reflow({ x: 460, y: -130 })
  assert.equal(w.x, 460)
  intro.interrupt()
  assert.equal(intro.phase, 'dropping')
  assert.equal(w.y, -112) // 36 atlas px at the approved .5 scale
  let previous = w.y
  for (let i = 0; i < 300 && intro.phase !== 'autonomous'; i++) {
    intro.tick(1 / 120)
    assert.ok(w.y >= previous)
    previous = w.y
  }
  assert.equal(w.platform.id, 'ground')
  assert.equal(w.y, 490)
  assert.deepEqual(phases, ['perched', 'dropping', 'landed', 'autonomous'])
  intro.reflow({ x: 900, y: -200 }); intro.interrupt()
  assert.equal(w.y, 490)
})

test('reduced motion / skipped entrance leaves a grounded still actor without an activity', () => {
  const M = createModules(), w = new M.SpritePhysics.World(physics), a = new M.SpriteRelaxation.Relaxation(relaxation)
  const intro = createEntrance(w, a, null)
  intro.start(false)
  assert.equal(intro.phase, 'autonomous')
  assert.equal(a.active, false)
  assert.equal(w.y, 490)
  const changing = createEntrance(w, a, { x: 450, y: -150 })
  changing.start(true); changing.skip()
  assert.equal(changing.phase, 'autonomous')
  assert.equal(w.platform.id, 'ground')
  assert.equal(w.y, 490)
  assert.equal(a.active, false)
})

test('Scene Studio seating patch preserves solid collider and approved dangle activity', () => {
  const M = createModules(), w = new M.SpritePhysics.World(physics)
  const a = seatableRelaxation(new M.SpriteRelaxation.Relaxation(relaxation))
  const rock = { id: 'rock', x: 420, y: 466, w: 44, bottom: 490, solid: true, seatable: true }
  w.platform = rock; w.y = rock.y
  assert.equal(a.request('ledge', w), true)
  for (let i = 0; i < 100; i++) a.tick(1 / 120, w)
  assert.equal(a.name, 'ledgeDangle')
  assert.equal(w.platform, rock)
  assert.equal(rock.solid, true)
  rock.seatable = false; a.tick(1 / 120, w)
  assert.equal(a.active, false)
})

test('adapted rock orchestration actually approaches, jumps, lands and sits using baseline physics', () => {
  const M = createModules(), w = new M.SpritePhysics.World(physics)
  const rock = { id: 'natural-rock-0', x: 550, y: 466, w: 44, bottom: 490, solid: true, seatable: true }
  w.obstacles = [rock]; w.platforms = [M.SpritePhysics.PLATFORMS[0], rock]
  const nav = new M.SpriteNavigation.Navigator(w), a = seatableRelaxation(new M.SpriteRelaxation.Relaxation(relaxation))
  const seat = createSeating(w, nav, a, null, { cancel() {} })
  assert.equal(seat.select(rock), true)
  for (let i = 0; i < 3600 && a.name !== 'ledgeDangle'; i++) {
    const input = seat.tick(1 / 120, false)
    seat.step(1 / 120, a.active ? {} : input ?? nav.tick(1 / 120))
    if (a.active) a.tick(1 / 120, w)
  }
  assert.equal(w.platform.id, rock.id)
  assert.equal(a.name, 'ledgeDangle')
  assert.ok(Math.abs(w.x - rockSeatX(rock)) <= .8)
})

test('rock hops clear each height by a small margin and settle on the crown from either side', () => {
  const M = createModules(), dt = 1 / 120
  for (const height of [18, 24, 55]) for (const side of [-1, 1]) {
    const w = new M.SpritePhysics.World(physics)
    const rock = { id: 'natural-rock-0', x: 500, y: 490 - height, w: height * 1.8, bottom: 490, solid: true, seatable: true }
    w.x = side < 0 ? rock.x - 80 : rock.x + rock.w + 80
    w.obstacles = [rock]; w.platforms = [M.SpritePhysics.PLATFORMS[0], rock]
    const nav = new M.SpriteNavigation.Navigator(w), a = seatableRelaxation(new M.SpriteRelaxation.Relaxation(relaxation))
    const seat = createSeating(w, nav, a, null, { cancel() {} })
    assert.equal(seat.select(rock), true)
    let minY = 490, observedAscent = false, observedLanding = false, maxStep = 0
    for (let i = 0; i < 2400 && a.name !== 'ledgeDangle'; i++) {
      const input = seat.tick(dt, false), oldX = w.x
      seat.step(dt, a.active ? {} : input ?? nav.tick(dt))
      minY = Math.min(minY, w.y); maxStep = Math.max(maxStep, Math.abs(w.x - oldX))
      if (w.state === 'land') observedLanding = true
      if (w.state === 'jump' && !observedAscent) {
        assert.ok(Math.abs(seat.renderWorld().vy + 410) < 1e-8, 'approved ascent starts at its first pose')
        observedAscent = true
      }
      if (a.active) a.tick(dt, w)
    }
    const label = `${height}px rock, approach ${side}`
    assert.ok(observedAscent, label)
    assert.ok(observedLanding, label + ': approved landing recovery plays')
    assert.ok(490 - minY >= height + 5 && 490 - minY <= height + 8, label + ': modest clearance')
    assert.equal(w.platform, rock, label)
    assert.equal(w.y, rock.y, label)
    assert.equal(a.name, 'ledgeDangle', label)
    assert.ok(Math.abs(w.x - rockSeatX(rock)) <= .8, label + ': hips supported by crown')
    assert.ok(maxStep <= w.clipSpeed('run') * dt + 1e-8, label + ': no position snap')
  }
})

test('ordinary jumps keep their approved impulse when no rock seating hop is active', () => {
  const M = createModules(), w = new M.SpritePhysics.World(physics)
  const nav = new M.SpriteNavigation.Navigator(w), a = new M.SpriteRelaxation.Relaxation(relaxation)
  const seat = createSeating(w, nav, a, null, { cancel() {} })
  seat.step(1 / 120, { jump: true })
  assert.equal(w.vy, -410)
  assert.equal(seat.renderWorld(), w)
  w.reset()
  const rock = { id: 'natural-rock-0', x: 550, y: 466, w: 44, bottom: 490, solid: true, seatable: true }
  w.obstacles = [rock]; w.platforms = [M.SpritePhysics.PLATFORMS[0], rock]
  assert.equal(seat.select(rock), true)
  seat.step(1 / 120, { jump: true })
  assert.equal(w.vy, -410, 'unrelated jumps during the approach keep the normal impulse')
  assert.equal(seat.renderWorld(), w, 'unrelated jumps keep normal pose timing')
})

test('navigation crosses natural rocks with a small hop, landing, walk across and step down', () => {
  const M = createModules(), dt = 1 / 120
  for (const height of [18, 24, 55]) for (const dir of [-1, 1]) for (const gap of [7, 22, 80]) {
    const w = new M.SpritePhysics.World(physics)
    const rock = { id: 'natural-rock-0', x: 500, y: 490 - height, w: height * 1.8, bottom: 490, solid: true, seatable: true }
    w.x = dir > 0 ? rock.x - gap : rock.x + rock.w + gap
    w.obstacles = [rock]; w.platforms = [M.SpritePhysics.PLATFORMS[0], rock]
    const nav = new M.SpriteNavigation.Navigator(w), a = new M.SpriteRelaxation.Relaxation(relaxation)
    const seat = createSeating(w, nav, a, null, { cancel() {} })
    const goal = dir > 0 ? rock.x + rock.w + 80 : rock.x - 80
    nav.setGoal('ground', goal)
    let apex = 490, touchedRock = false, recovered = false, walkedAcross = false, steppedDown = false, lastState = w.state, jumps = 0
    for (let i = 0; i < 1200 && nav.goal; i++) {
      const oldX = w.x
      seat.step(dt, nav.tick(dt))
      apex = Math.min(apex, w.y)
      touchedRock ||= w.platform === rock
      recovered ||= w.platform === rock && w.state === 'land'
      walkedAcross ||= w.platform === rock && w.state === 'walk'
      steppedDown ||= touchedRock && w.state === 'fall' && w.fallOrigin === 'edge'
      if (w.state === 'jump' && lastState !== 'jump') {
        jumps++
        assert.ok(Math.abs(seat.renderWorld().vy + 410) < 1e-8, 'crossing uses the full approved pose sequence')
      }
      lastState = w.state
      assert.ok(Math.abs(w.x - oldX) <= w.clipSpeed('run') * dt + 1e-8, 'no position snaps')
      assert.ok(w.y <= 490, 'ground collision remains solid')
    }
    const label = `${height}px rock, direction ${dir}, gap ${gap}`
    assert.ok(490 - apex >= height + 5 && 490 - apex <= height + 8, label + ': height-specific clearance')
    assert.ok(touchedRock && recovered && walkedAcross && steppedDown, label + ': complete physical crossing')
    assert.equal(jumps, 1, label + ': no repeated jump loop')
    assert.equal(nav.goal, null, label + ': destination reached')
    assert.equal(w.platform.id, 'ground', label)
    assert.ok(Math.abs(w.x - goal) < 1.3, label)
    seat.step(dt, { jump: true })
    assert.equal(w.vy, -410, 'crossing profile clears after landing')
    assert.equal(seat.renderWorld(), w)
  }
})

test('sitting, stepping off, turning and recrossing does not restore the high obstacle leap', () => {
  const M = createModules(), dt = 1 / 120
  for (const dir of [-1, 1]) {
    const w = new M.SpritePhysics.World(physics)
    const rock = { id: 'natural-rock-0', x: 500, y: 466, w: 43.2, bottom: 490, solid: true, seatable: true }
    w.x = dir > 0 ? 420 : 625; w.obstacles = [rock]; w.platforms = [M.SpritePhysics.PLATFORMS[0], rock]
    const nav = new M.SpriteNavigation.Navigator(w), a = seatableRelaxation(new M.SpriteRelaxation.Relaxation(relaxation))
    nav.chooseGoal = () => {}
    const seat = createSeating(w, nav, a, null, { cancel() {} })
    assert.equal(seat.select(rock, true), true)
    let sat = false, left = false
    for (let i = 0; i < 3600 && !left; i++) {
      const intent = seat.tick(dt, false)
      seat.step(dt, a.active ? {} : intent ?? nav.tick(dt))
      if (a.active) a.tick(dt, w)
      sat ||= a.name === 'ledgeDangle'
      left = sat && w.platform?.id === 'ground' && w.state === 'idle'
    }
    assert.ok(sat && left, 'completed the actual sit and exit choreography')
    nav.setMode('target')
    const goal = dir > 0 ? rock.x - 80 : rock.x + rock.w + 80
    nav.setGoal('ground', goal)
    let minY = 490, touchedRock = false
    for (let i = 0; i < 1200 && nav.goal; i++) {
      const intent = seat.tick(dt, false)
      seat.step(dt, intent ?? nav.tick(dt))
      minY = Math.min(minY, w.y)
      touchedRock ||= w.platform === rock
    }
    assert.ok(touchedRock, 'returned across the rock')
    assert.ok(490 - minY < 33, 'turnaround uses the small 24px-rock hop')
    assert.equal(nav.goal, null)
    assert.ok(Math.abs(w.x - goal) < 1.3)
  }
})

test('single animation loop stops, resumes without hidden-time catchup and disposes permanently', () => {
  const frames = new Map(); let next = 0, updates = 0, draws = 0
  const s = scheduler({ request: f => { frames.set(++next, f); return next }, cancel: id => frames.delete(id), update: () => updates++, draw: () => draws++ })
  const frame = now => { const [id, callback] = frames.entries().next().value; frames.delete(id); callback(now) }
  s.start(); s.start(); assert.equal(frames.size, 1)
  frame(0); frame(25); assert.equal(updates, 3)
  s.stop(); assert.equal(frames.size, 0)
  s.start(); frame(999999); assert.equal(updates, 3)
  assert.equal(draws, 3)
  s.dispose(); s.start(); assert.equal(frames.size, 0)
})

test('all 70 public files match the approved asset inventory byte-for-byte', () => {
  const inventory = JSON.parse(readFileSync(new URL('../docs/world-preview/ASSET-INVENTORY.json', import.meta.url)))
  const files = readdirSync(new URL('../public/sprite-world/', import.meta.url), { recursive: true, withFileTypes: true }).filter(f => f.isFile())
  assert.equal(files.filter(f => !['coastal','expression','manipulation','handling','fetch','bow','traversal'].some(name=>(f.parentPath || f.path).endsWith('/'+name))).length, 70)
  for (const file of inventory.files) {
    const data = readFileSync(new URL('../public/sprite-world/' + file.path.replace(/^public\//, ''), import.meta.url))
    assert.equal(data.length, file.bytes, file.path)
    assert.equal(createHash('sha256').update(data).digest('hex'), file.sha256, file.path)
  }
})

test('vendor source bodies retain baseline hashes after reversing only the module-boundary identifier renames', () => {
  const inventory = JSON.parse(readFileSync(new URL('../docs/world-preview/SOURCE-INVENTORY.json', import.meta.url)))
  for (const file of inventory.files) {
    const wrapped = readFileSync(new URL('../lib/world/vendor/' + file.path.replace('.js', '.mjs'), import.meta.url), 'utf8')
    const start = wrapped.indexOf('\n', wrapped.indexOf('const legacyModule')) + 1
    const body = wrapped.slice(start, wrapped.lastIndexOf('\n}\n')).replace(/\blegacyModule\b/g, 'module').replace(/\blegacyRequire\b/g, 'require')
    assert.equal(createHash('sha256').update(body).digest('hex'), file.sha256, file.path)
  }
})
