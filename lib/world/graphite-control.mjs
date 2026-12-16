import { createCoreModules } from './core.mjs'
import companion from './vendor/companion.mjs'
import { WorldAssets, atlasRenderer, imageMapRenderer } from './assets.mjs'
import { createTraversal, traversalAssets } from './traversal-world.mjs'
import { SpriteHitMaps } from './scenery-edit.mjs'
import { fitSupportedContact, SUPPORTED_ASCENT_RATE } from './supported-traversal.mjs'
import { createPhysicsWorld } from './physics-adapter.mjs'
import { scheduler as fixedStep } from './scheduler.mjs'
import { createQuietActivities } from './quiet-activities.mjs'
import { seededRandom } from './living-planner.mjs'
import { createHeldInput } from '../playground/held-input.mjs'
import { CONTROL_PRESETS, PRESET_IDS, GROUND_Y, WORLD_X, BOUNDS, KEY_BINDINGS, EDGE_INTENTS, SEATED, manualStep, expireEdges, heldDirection, controlRocks, controlCamera } from './control-presets.mjs'

// Graphite Control (/craft/playground/control): the visitor moves Ben.
//
// Not a second character engine. The approved physics World owns root motion
// (walk, run, jump, fall, land, grab, hang, traverse, climb), createTraversal
// owns certified steps and supported traversal, Relaxation owns sit/stand/pet transitions,
// createQuietActivities the seated reading/sketching cadences, and the
// approved renderers choose every pose. The only new piece is the manual
// policy (control-presets.mjs), which turns held intent into World input. It is
// the single movement owner: there is no autonomous planner here at all.
//
// One fixed-step scheduler, one canvas, per-instance assets, packs admitted by
// preset, late loads fenced by a revision, and full disposal.

const ROOT = '/sprite-world/'
const PET_RANGE = 90, PET_CONTACT = 28, WAG_RANGE = 70

/**
 * @param {{canvas:HTMLCanvasElement, region?:()=>Element|null, onStatus?:(s:object)=>void, preset?:string}} options
 */
export function createGraphiteControl({ canvas, region = () => null, onStatus = () => {}, preset: initial = 'ground' }) {
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Error('Canvas is unavailable')
  const abort = new AbortController()
  const assets = new WorldAssets({ signal: abort.signal })
  const M = createCoreModules(); companion(M)
  const hitMaps = new SpriteHitMaps()
  const motion = matchMedia('(prefers-reduced-motion: reduce)')

  let disposed = false, ready = false, paused = false, loading = '', error = '', notice = '', revision = 0
  let preset = PRESET_IDS.includes(initial) ? initial : 'ground'
  let view = { width: 0, height: 0, dpr: 1, k: 1, left: 0, top: 0, w: 1, h: 1 }
  let camera = null, now = 0, latest = 1, runLatch = false
  let world = null, activity = null, graphite = null, quiet = null
  let dog = null, dogRenderer = null, terrainRenderer = null, terrain = null, rocks = []
  let approach = null, exiting = false, studyRequest = 0
  const edges = {}
  const packs = new Map()
  let baseLoad = null, lastStatus = ''

  const activeDog = () => ready && CONTROL_PRESETS[preset].andy && dog?.enabled ? dog : null
  const clearEdges = () => { for (const key of Object.keys(edges)) delete edges[key] }
  const input = createHeldInput({ bindings: KEY_BINDINGS, edges: EDGE_INTENTS, region, onEdge,
    onChange: () => wake(), onClear: () => { clearEdges(); studyRequest++ }, onCancel: intent => { delete edges[intent] } })

  // ── Assets ────────────────────────────────────────────────────────────────
  async function loadBen() {
    const [physics, g, r] = await Promise.all(['manifest.json', 'graphite/manifest.json', 'relaxation/manifest.json'].map(p => assets.manifest(ROOT + p)))
    // The native lab movement: obstacles block, the stage bounds hold.
    world = createPhysicsWorld(M.SpritePhysics, physics, { horizontalBounds: () => BOUNDS })
    activity = new M.SpriteRelaxation.Relaxation(r)
    graphite = atlasRenderer(M.GraphiteRenderer, g, [ROOT + 'graphite/atlas.webp', ROOT + 'graphite/atlas-dark.webp'], assets)
    await graphite.ready
    quiet = createQuietActivities({ assets, Renderer: M.GraphiteRenderer, activity, world, dog: null, lightOnly: true,
      random: seededRandom(7), seated: () => ['ledgeDangle', 'ledgeSit', 'read', 'sketch'].includes(activity.name) })
  }
  function pack(name) {
    if (!packs.has(name)) packs.set(name, (async () => {
      if (name === 'terrain') {
        const [nature, editor] = await Promise.all([import('./vendor/nature.mjs'), import('./vendor/scene-editor.mjs')])
        nature.default(M); editor.default(M)
        const m = await assets.manifest(ROOT + 'nature/manifest.json')
        terrainRenderer = imageMapRenderer(M.SpriteNature.NatureRenderer, m,
          Object.fromEntries(Object.values(m.assets).map(a => [a.light, ROOT + 'nature/' + a.light])), assets)
        let art
        try {
          art = await traversalAssets(ROOT, assets)
          await terrainRenderer.ensure(['boulder'], 'light')
        } catch (error) {
          if (art) assets.release(art)
          assets.release(terrainRenderer)
          throw error
        }
        terrain = createTraversal(world, {
          enabled: true, supported: true, automaticSupported: false, ascentRate: SUPPORTED_ASCENT_RATE,
          allowed: () => !paused,
          contactFit: (rock, plan) => fitSupportedContact(rock, plan,
            hitMaps.get('supported-boulder', [{ image: terrainRenderer.images['boulder-light'] }])),
        })
        terrain.setArt(art)
      } else if (name === 'supported') {
        const up = await traversalAssets(ROOT, assets, 'mantle-up')
        try { terrain.setSupportedArt({ up, down: await traversalAssets(ROOT, assets, 'mantle-down') }) }
        catch (error) { assets.release(up); throw error }
      } else if (name === 'dog') {
        const m = await assets.manifest(ROOT + 'dog/manifest.json')
        dog = new M.SpriteCompanion.Companion(m)
        dog.enabled = false
        dog.obstacles = []
        dogRenderer = atlasRenderer(M.SpriteCompanion.DogRenderer, m, [ROOT + 'dog/atlas.webp', ROOT + 'dog/atlas-dark.webp'], assets)
        await dogRenderer.ready
      }
    })().catch(e => { packs.delete(name); throw e }))
    return packs.get(name)
  }
  const needs = id => [...(CONTROL_PRESETS[id].rocks.length ? ['terrain'] : []), ...(CONTROL_PRESETS[id].supports ? ['supported'] : []), ...(CONTROL_PRESETS[id].andy ? ['dog'] : [])]

  // ── Environment ───────────────────────────────────────────────────────────
  function place() {
    const p = CONTROL_PRESETS[preset]
    retireEnvironment()
    const ground = { id: 'ground', x: WORLD_X[0], y: GROUND_Y, w: WORLD_X[1] - WORLD_X[0], solid: false }
    rocks = controlRocks(p, M.SpriteSceneEditor, world.scale)
    const lines = p.lines.map(l => ({ ...l, solid: false, seatable: true }))
    world.platforms = [ground, ...rocks, ...lines]; world.obstacles = rocks
    world.vx = world.vy = 0; world.jumpStyle = 'stationary'; world.fallOrigin = 'jump'; world.grabCooldown = 0
    world.hangMoving = false; world.hangDistance = 0; world.hangDirection = 0
    world.x = p.spawn.x; world.y = GROUND_Y; world.facing = p.spawn.facing; world.platform = ground
    world.state = 'idle'; world.elapsed = 0; world.distance = 0
    if (dog && p.andy) {
      dog.x = p.andy.x; dog.y = GROUND_Y; dog.facing = p.andy.facing; dog.elapsed = dog.distance = 0
      dog.enabled = true; dog.petTime = 0; dog.setState('idle')
    }
    camera = null
  }

  function retireEnvironment() {
    quiet?.cancel(); activity?.reset(); terrain?.cancel('reset')
    if (dog) { dog.enabled = false; dog.petTime = 0 }
    approach = null; exiting = false; runLatch = false
    input.clear()
  }

  // ── Input ───────────────────────────────────────────────────────────────
  function onEdge(intent) {
    if (disposed || !ready) return
    if (intent === 'pause') return setPaused(!paused)
    if (intent === 'reset') { reset(); return }
    if (paused) return
    if (intent === 'left' || intent === 'right') latest = intent === 'right' ? 1 : -1
    else if (intent === 'interact') { const a = actions(); if (a.length) act(a[0]) }
    else edges[intent] = now
    wake()
  }
  const held = () => ({ left: input.held('left'), right: input.held('right'), run: input.held('run') || runLatch, grab: input.held('jump') || input.held('up') })
  const wantsToMove = h => heldDirection(h, latest) !== 0 || ['jump', 'up', 'down'].some(k => edges[k] !== undefined)

  // ── Contextual actions (only what the current physical context supports) ──
  const onGround = () => world.platform?.id === 'ground'
  const onLine = () => !!world.platform && !world.platform.solid && world.platform.id !== 'ground'
  const standing = () => ['idle', 'walk', 'run'].includes(world.state) && !!world.platform && !terrain?.active && !approach
  function petReach() {
    const dog = activeDog()
    if (!dog || !onGround()) return false
    const dx = dog.x - world.x
    // Approach only from the side Andy is facing, so the contact is the approved one.
    return Math.abs(dog.y - world.y) < 5 && Math.sign(dx) === -dog.facing && Math.abs(dx) <= PET_RANGE && Math.abs(dx) >= 13
  }
  function actions() {
    if (!ready || paused || exiting) return []
    if (activity.active) {
      if (['groundSitHold', 'ledgeDangle', 'ledgeSit'].includes(activity.name)) return onLine() ? ['read', 'sketch', 'stand'] : ['stand']
      if (['read', 'sketch'].includes(activity.name)) return ['stand']
      return []
    }
    if (!standing() || world.platform.solid) return []
    return [...(petReach() ? ['pet'] : []), 'sit']
  }
  function act(name) {
    if (!actions().includes(name)) return false
    if (name === 'pet') {
      const dog = activeDog()
      const side = Math.sign(dog.x - world.x)
      const target = dog.x - side * PET_CONTACT
      approach = { target, dir: Math.sign(target - world.x) || side }
    } else if (name === 'sit') {
      activity.request(onLine() ? 'ledge' : 'sit', world, activeDog())
    } else if (name === 'stand') {
      standUp()
    } else if (name === 'read' || name === 'sketch') {
      const ticket = ++studyRequest
      const valid = () => !disposed && ticket === studyRequest && !exiting && !paused && !document.hidden
      quiet.start(name, valid).then(ok => {
        if (!valid()) return
        notice = ok ? '' : 'This activity could not start. Try again.'
        draw(); status()
      })
    }
    wake(); draw(); status()
    return true
  }
  // Native exits only: put the book or sketchbook away while seated, then stand.
  function standUp() {
    if (!activity.active || exiting) return
    studyRequest++
    if (['read', 'sketch', 'readPutAway', 'sketchPutAway'].includes(activity.name)) quiet.putAway({ stand: true })
    else activity.request('wake', world, activeDog())
    exiting = true
  }

  // ── Simulation ──────────────────────────────────────────────────────────
  function update(dt) {
    if (!ready || paused) return
    now += dt
    const h = held(), dog = activeDog()
    if (dog) {
      dog.elapsed += dt; dog.petTime = Math.max(0, dog.petTime - dt)
      if (activity.name !== 'petDog') {
        const near = onGround() && Math.abs(dog.x - world.x) <= WAG_RANGE
        if (near && dog.state === 'idle') dog.setState('wag')
        else if (!near && dog.state === 'wag') dog.setState('idle')
      }
    }
    if (activity.active) {
      // A movement intent ends a settled seat through its native transition;
      // petting and every in-between clip always finish.
      if (SEATED.includes(activity.name) && !exiting && wantsToMove(h)) standUp()
      clearEdges()
      if (activity.name === 'petDog') world.tick(dt, {})
      quiet.tick(dt)
      activity.tick(dt, world, dog)
      if (!activity.active) exiting = false
    } else if (terrain?.active) {
      // A certified clip owns motion through completion. Held directions can
      // resume afterwards, but action presses during the clip expire here.
      clearEdges()
      terrain.step(dt, {})
    } else if (approach) {
      if (heldDirection(h, latest) || edges.jump !== undefined) approach = null
      else {
        // Walk (native physics) toward the approved contact distance, then
        // settle exactly on it: the last correction is under one walk step.
        if ((approach.target - world.x) * approach.dir > .5) world.tick(dt, { left: approach.dir < 0, right: approach.dir > 0, allowAutoGrab: false })
        if ((approach.target - world.x) * approach.dir <= .5 && world.platform) {
          world.x = approach.target; world.vx = 0; world.setState('idle'); approach = null
          world.facing = Math.sign(dog.x - world.x) || world.facing
          if (activity.request('pet', world, dog)) dog.setState('wag')
        } else if (!world.platform) approach = null
      }
    } else {
      manualStep({ world, terrain, rocks, held: h, edges, now, latest, dt })
    }
    expireEdges(edges, now)
    follow(dt)
  }

  // ── Stage and camera (lab units; k CSS px per unit) ─────────────────────
  function measure() {
    const r = canvas.getBoundingClientRect(), width = Math.round(r.width), height = Math.round(r.height)
    if (!(width > 0 && height > 0)) return false
    const dpr = Math.min(2, window.devicePixelRatio || 1), v = CONTROL_PRESETS[preset].view
    const k = Math.min(1.6, height / (v.bottom - v.top))
    view = { ...view, width, height, dpr, k, w: width / k, h: height / k, top: v.bottom - height / k }
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) { canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr) }
    camera = controlCamera(world?.x ?? CONTROL_PRESETS[preset].spawn.x, view.w, camera)
    return true
  }
  function follow(dt) {
    const target = controlCamera(world.x, view.w, camera)
    camera = motion.matches || camera === null ? target : camera + (target - camera) * (1 - Math.exp(-dt * 7))
  }

  // ── Rendering ───────────────────────────────────────────────────────────
  function line(x1, y1, x2, y2) { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke() }
  function draw() {
    if (disposed) return
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height)
    if (!ready || !world) return
    if (camera === null) camera = controlCamera(world.x, view.w, null)
    const { k, dpr, top } = view, p = CONTROL_PRESETS[preset]
    ctx.setTransform(k * dpr, 0, 0, k * dpr, -camera * k * dpr, -top * k * dpr)
    const snap = y => Math.round(y * k) / k + .5 / k
    ctx.lineWidth = 1 / k
    ctx.strokeStyle = '#e2e2e2'; line(WORLD_X[0], snap(GROUND_Y), WORLD_X[1], snap(GROUND_Y))
    ctx.strokeStyle = '#cfcfcf'
    for (const l of p.lines) line(l.x, snap(l.y), l.x + l.w, snap(l.y))
    for (const r of rocks) terrainRenderer?.drawAsset(ctx, 'boulder', 'light', ...r.art.slice(1))
    const studying = ['read', 'sketch', 'readPutAway', 'sketchPutAway'].includes(activity.name)
    if (!(terrain?.active && terrain.draw(ctx, false))) {
      if (!(studying && quiet.draw(ctx, false))) graphite.draw(ctx, world, activity, false)
    }
    const companion = activeDog()
    if (companion) dogRenderer.draw(ctx, companion, false)
    let state = activity.active ? activity.name : world.state
    if (terrain?.active) {
      const { mode, kind } = terrain.snapshot()
      state = mode === 'supported' ? 'supported-' + kind : 'step'
    }
    canvas.dataset.controlState = state
    canvas.dataset.controlSupport = world.platform?.id ?? 'air'
    const screenX = String(Math.round((world.x - camera) * k))
    if (canvas.dataset.controlX !== screenX) canvas.dataset.controlX = screenX
    status()
    if (!active()) loop.stop()
  }

  // Under reduced motion nothing moves unbidden: the loop runs only while the
  // visitor holds input or an action they started is still settling.
  function quiescent() {
    if (approach || terrain?.active || exiting) return false
    if (['left', 'right', 'run', 'jump', 'up', 'down'].some(i => input.held(i)) || Object.keys(edges).length) return false
    if (activity.active) return SEATED.includes(activity.name) && !['read', 'sketch'].includes(activity.name)
    return world.state === 'idle' && !!world.platform
  }
  const active = () => ready && !paused && !disposed && !document.hidden && !(motion.matches && quiescent())
  const loop = fixedStep({ request: cb => requestAnimationFrame(cb), cancel: f => cancelAnimationFrame(f), update, draw })
  function wake() { if (active()) loop.start() }

  function status() {
    const s = { ready, loading, error, notice, preset, paused, actions: actions(), seated: activity?.active && SEATED.includes(activity.name), run: runLatch }
    const key = JSON.stringify(s)
    if (key !== lastStatus) { lastStatus = key; onStatus(s) }
  }

  // ── Selection and lifecycle ─────────────────────────────────────────────
  async function select(next) {
    if (disposed || !PRESET_IDS.includes(next)) return false
    const ticket = ++revision
    loop.stop(); ready = false; retireEnvironment()
    preset = next; paused = false; error = ''; notice = ''
    loading = next
    draw(); status()
    try {
      baseLoad ??= loadBen().catch(error => { baseLoad = null; throw error })
      await baseLoad
      for (const name of needs(next)) {
        if (disposed || ticket !== revision) return false
        await pack(name)
      }
    } catch (e) {
      if (disposed || e?.name === 'AbortError' || ticket !== revision) return false
      loading = ''; error = 'This environment could not load.'; status(); return false
    }
    if (disposed || ticket !== revision) return false
    loading = ''; ready = true
    place(); measure(); draw(); wake(); status()
    return true
  }
  function reset() { if (!ready) return; revision++; place(); paused = false; draw(); wake(); status() }
  function setPaused(value) {
    paused = !!value; input.clear()
    if (paused) loop.stop(); else wake()
    draw(); status()
  }

  const visibility = () => { if (document.hidden) loop.stop(); else wake() }
  document.addEventListener('visibilitychange', visibility)
  const reduce = () => wake()
  motion.addEventListener('change', reduce)
  const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => { if (measure()) { draw(); wake() } }) : null
  observer?.observe(canvas)
  select(preset)

  const api = {
    select,
    act,
    setPaused,
    reset,
    setRun(value) { runLatch = !!value; wake(); status() },
    press: (intent, pointer) => { if (ready && !paused && (EDGE_INTENTS.includes(intent) || intent === 'run')) input.press(intent, pointer) },
    release: (intent, pointer, cancelled) => input.release(intent, pointer, cancelled),
    inspect: () => ({ ready, preset, paused, state: world?.state, activity: activity?.name ?? null, support: world?.platform?.id ?? null,
      x: world?.x, y: world?.y, facing: world?.facing, camera, companion: !!activeDog(), traversal: terrain?.snapshot() ?? null, actions: actions(), scheduler: loop.running,
      assets: assets.stats(), resources: assets.resources(), backing: { width: canvas.width, height: canvas.height } }),
    dispose() {
      if (disposed) return
      disposed = true; revision++
      loop.dispose(); input.dispose(); observer?.disconnect()
      document.removeEventListener('visibilitychange', visibility)
      motion.removeEventListener('change', reduce)
      quiet?.cancel(); hitMaps.dispose(); abort.abort(); assets.dispose()
      canvas.width = 0; canvas.height = 0
    },
  }
  // Development inspection only (compile-time guarded, as canvas.__worldPreview).
  if (process.env.NODE_ENV !== 'production') canvas.__graphiteControl = api
  return api
}
