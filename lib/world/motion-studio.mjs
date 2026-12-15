import { createCoreModules } from './core.mjs'
import companion from './vendor/companion.mjs'
import installExpression from './behavior/expression.mjs'
import installBow from './behavior/bow.mjs'
import { WorldAssets, atlasRenderer } from './assets.mjs'
import { createPhysicsWorld } from './physics-adapter.mjs'
import { scheduler as fixedStep } from './scheduler.mjs'
import { createQuietActivities, readingRenderer } from './quiet-activities.mjs'
import { bowSettings, configuredBow } from './bow-settings.mjs'
import { seededRandom } from './living-planner.mjs'
import { MOTION_ACTIONS, MOTION_RATES, motionAction } from './motion-catalog.mjs'

// The public motion studio (/craft/playground/motion).
//
// A small playback runtime over the approved controllers and renderers, not a
// second character implementation: the original physics World moves Ben, the
// Relaxation controller owns seated/lying clips, ExpressionController the
// gestures, createQuietActivities the reading/sketching cadences, Companion's
// clip/frame selection and DogRenderer draw Andy, and BowController the bow.
// Clip names, frames, timing and strides all come from the approved manifests.
// Nothing here is shared with /dev's review studio or exposes its APIs.
//
// One fixed-step scheduler, one canvas, per-instance assets (no global cache),
// packs decoded only when an action needs them, and full disposal.

const ROOT = '/sprite-world/'
const DOG_SCALE = 32 / 156

/**
 * @param {{canvas:HTMLCanvasElement, frameLabel?:HTMLElement|null, onStatus?:(s:object)=>void, playing?:boolean, seed?:number}} options
 */
export function createMotionStudio({ canvas, frameLabel = null, onStatus = () => {}, playing: initiallyPlaying = true, seed = 1 }) {
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Error('Canvas is unavailable')
  const abort = new AbortController()
  const assets = new WorldAssets({ signal: abort.signal })
  const M = createCoreModules(); companion(M)
  const extra = {}; installExpression(extra); installBow(extra)

  let disposed = false, ready = false, playing = initiallyPlaying, rate = 1, facing = 1
  let character = 'ben', action = 'idle', revision = 0, error = '', loadingPack = ''
  let view = { width: 0, height: 0, k: 1.5, w: 240, h: 176, ground: 160, dpr: 1 }
  let random = seededRandom(seed)
  // Ben
  let world = null, activity = null, graphite = null, expression = null, expressionRenderer = null, quiet = null
  // Andy
  let dog = null, dogRenderer = null, bow = null, bowRenderer = null
  const packs = new Map()
  let take = {}

  const status = () => onStatus({ ready, playing, rate, facing, character, action, loading: loadingPack, error })

  // ── Assets ────────────────────────────────────────────────────────────────
  async function loadBen() {
    const [physics, g, r] = await Promise.all(['manifest.json', 'graphite/manifest.json', 'relaxation/manifest.json'].map(p => assets.manifest(ROOT + p)))
    world = createPhysicsWorld(M.SpritePhysics, physics, { document: true })
    activity = new M.SpriteRelaxation.Relaxation(r)
    // The site is presented light; the dark sheet is never requested here.
    graphite = atlasRenderer(M.GraphiteRenderer, g, [ROOT + 'graphite/atlas.webp', ROOT + 'graphite/atlas-dark.webp'], assets)
    await graphite.ready
    expression = new extra.SpriteExpression.ExpressionController({ animations: {} })
  }
  function pack(name) {
    if (!packs.has(name)) packs.set(name, (async () => {
      if (name === 'expression') {
        const m = await assets.manifest(ROOT + 'expression/manifest.json')
        const renderer = atlasRenderer(extra.SpriteExpression.ExpressionRenderer, m, [ROOT + 'expression/atlas.webp', ROOT + 'expression/atlas-dark.webp'], assets)
        await renderer.ready
        expressionRenderer = renderer; expression.m = m
      } else if (name === 'reading') {
        quiet = createQuietActivities({ assets, Renderer: M.GraphiteRenderer, activity, world, dog: null, lightOnly: true,
          random: () => random(), seated: () => ['ledgeDangle', 'ledgeSit'].includes(activity.name) || ['read', 'sketch'].includes(activity.name) })
        // Decode the seated pack before the take starts; the quiet controller's
        // own lazy load then reuses this instance's manifest and decoded atlas.
        await readingRenderer({ assets, Renderer: M.GraphiteRenderer, lightOnly: true })
      } else if (name === 'dog') {
        const m = await assets.manifest(ROOT + 'dog/manifest.json')
        dog = new M.SpriteCompanion.Companion(m)
        dog.obstacles = []
        dogRenderer = atlasRenderer(M.SpriteCompanion.DogRenderer, m, [ROOT + 'dog/atlas.webp', ROOT + 'dog/atlas-dark.webp'], assets)
        await dogRenderer.ready
      } else if (name === 'bow') {
        const m = await assets.manifest(ROOT + 'bow/manifest.json')
        const renderer = atlasRenderer(extra.SpriteExpression.ExpressionRenderer, m, [ROOT + 'bow/dog-bow.png', ROOT + 'bow/dog-bow-dark.png'], assets)
        await renderer.ready
        bow = configuredBow(extra.SpriteBow.BowController, m, bowSettings().timing); bowRenderer = renderer
      }
    })().catch(e => { packs.delete(name); throw e }))
    return packs.get(name)
  }

  // ── Stage geometry (lab units; one unit = k CSS px) ─────────────────────────
  function measure() {
    const r = canvas.getBoundingClientRect()
    const width = Math.round(r.width), height = Math.round(r.height)
    if (!(width > 0 && height > 0)) return false
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    // Andy is drawn larger when he is the subject; each character keeps its own
    // proportions and the approved frames. Ben's scale leaves room for a jump.
    const k = character === 'andy' ? Math.min(2.6, height / 64) : Math.min(1.6, height / 176)
    const changed = width !== view.width || height !== view.height || k !== view.k
    view = { width, height, k, dpr, w: width / k, h: height / k, ground: height / k - 14 }
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr)
    }
    return changed
  }
  const ledge = () => { const w = 76, h = 30; return { x: view.w / 2 - w / 2, y: view.ground - h, w, h } }
  const bounds = () => [Math.min(view.w / 2, 34), Math.max(view.w / 2, view.w - 34)]

  // ── Takes ────────────────────────────────────────────────────────────────
  // Every take starts from the same state, with the seeded cadence random, so a
  // replay at any speed shows the same sequence. `settled` (reduced motion, or
  // a still preview) starts in the action's held pose without its transition.
  function resetBen(settled) {
    const spec = motionAction('ben', action)
    activity.reset(); expression.cancel(); quiet?.cancel()
    world.vx = 0; world.vy = 0; world.jumpStyle = 'stationary'; world.fallOrigin = 'jump'; world.elapsed = 0; world.distance = 0
    world.state = 'idle'; world.facing = facing
    const ground = { id: 'ground', x: -1000, y: view.ground, w: view.w + 2000, solid: false }
    if (spec?.fixture === 'ledge') {
      const l = ledge(), seat = { id: 'ledge', x: l.x, y: l.y, w: l.w, solid: false, seatable: true }
      world.platforms = [seat, ground]; world.platform = seat; world.y = seat.y; world.x = l.x + l.w / 2
      take = { kind: 'seated', phase: settled ? 'cadence' : 'stand', t: settled ? 1 : 0 }
      if (settled) activity.play(['ledgeDangle'])
    } else {
      world.platforms = [ground]; world.platform = ground; world.y = view.ground; world.x = view.w / 2
      if (['walk', 'run'].includes(action)) take = { kind: 'cross', dir: facing, hold: 0, run: action === 'run' }
      else if (action === 'jump') take = { kind: 'jump', wait: settled ? Infinity : .5, airborne: false }
      else if (spec?.pack === 'expression') take = { kind: 'expression', wait: settled ? Infinity : .4 }
      else if (action === 'sit') { take = { kind: 'relax' }; activity.play(settled ? ['groundSitHold'] : ['groundSit', 'groundSitHold']) }
      else if (action === 'sleep') { take = { kind: 'relax' }; activity.play(settled ? ['sleep'] : ['groundSit', 'lieDown', 'sleep']) }
      else take = { kind: 'idle' }
    }
  }
  function resetAndy(settled) {
    bow?.cancel('reset')
    dog.x = view.w / 2; dog.y = view.ground; dog.facing = facing; dog.state = null; dog.elapsed = 0; dog.distance = 0
    const state = { idle: 'idle', wag: 'wag', walk: 'walk', trot: 'trot', sit: settled ? 'sit' : 'sitDown', sleep: settled ? 'sleep' : 'lieDown', bow: 'idle', stretch: 'idle' }[action] ?? 'idle'
    dog.setState(state)
    if (['walk', 'trot'].includes(action)) take = { kind: 'cross', dir: facing, hold: 0 }
    else if (['bow', 'stretch'].includes(action)) take = { kind: 'bow', wait: settled ? Infinity : .5 }
    else take = { kind: 'settle' }
  }
  function reset(settled = !playing) {
    random = seededRandom(seed)
    if (character === 'ben' && world) resetBen(settled)
    if (character === 'andy' && dog) resetAndy(settled)
    if (settled && take.kind === 'seated') beginCadence(revision)
  }
  function beginCadence(ticket) {
    take.phase = 'cadence'
    quiet?.start(action).then(ok => {
      if (disposed || ticket !== revision) return
      if (!ok) { error = 'This study needs a seat and could not start.'; status() }
      draw()
    })
  }

  // ── Simulation ───────────────────────────────────────────────────────────
  function updateBen(dt) {
    const t = take
    if (t.kind === 'cross') {
      const [lo, hi] = bounds()
      if (t.hold > 0) { t.hold -= dt; world.tick(dt, {}); if (t.hold <= 0) t.dir = -t.dir; return }
      world.tick(dt, { left: t.dir < 0, right: t.dir > 0, run: t.run })
      if ((t.dir > 0 && world.x >= hi) || (t.dir < 0 && world.x <= lo)) { world.x = Math.max(lo, Math.min(hi, world.x)); t.hold = .7; world.tick(0, {}) }
    } else if (t.kind === 'jump') {
      if (!t.airborne) { world.tick(dt, {}); t.wait -= dt; if (t.wait <= 0) { world.tick(dt, { jump: true }); t.airborne = true } }
      else { world.tick(dt, {}); if (world.platform && world.state === 'idle') { t.airborne = false; t.wait = 1.1 } }
    } else if (t.kind === 'expression') {
      if (expression.active) { expression.tick(dt); world.tick(dt, {}); if (!expression.active) t.wait = 1.4 }
      else { world.tick(dt, {}); t.wait -= dt; if (t.wait <= 0) expression.request(action, world.facing) }
    } else if (t.kind === 'relax') {
      activity.tick(dt, world)
    } else if (t.kind === 'seated') {
      if (t.phase === 'stand') { world.tick(dt, {}); t.t += dt; if (t.t > .6) { activity.play(['ledgeSitDown', 'ledgeDangle']); t.phase = 'sit'; t.t = 0 } }
      else if (t.phase === 'sit') { activity.tick(dt, world); if (activity.name === 'ledgeDangle' && (t.t += dt) > 1.2) beginCadence(revision) }
      else { quiet?.tick(dt); activity.tick(dt, world) }
    } else world.tick(dt, {})
  }
  function updateAndy(dt) {
    const t = take
    if (t.kind === 'cross') {
      const [lo, hi] = bounds(), gait = action
      if (t.hold > 0) { dog.elapsed += dt; t.hold -= dt; if (t.hold <= 0) { t.dir = -t.dir; dog.facing = t.dir; dog.setState(gait) } return }
      const step = dog.speed(gait) * dt
      dog.x += t.dir * step; dog.distance += step; dog.elapsed += dt
      if ((t.dir > 0 && dog.x >= hi) || (t.dir < 0 && dog.x <= lo)) { dog.x = Math.max(lo, Math.min(hi, dog.x)); t.hold = .8; dog.setState('idle') }
    } else if (t.kind === 'bow') {
      dog.elapsed += dt
      if (bow.active) { if (bow.tick(dt)) t.wait = 1.4 }
      else { t.wait -= dt; if (t.wait <= 0) bow.start(action === 'stretch' ? 'stretch' : 'play') }
    } else {
      dog.elapsed += dt
      if (dog.state === 'sitDown' && dog.done()) dog.setState('sit')
      if (dog.state === 'lieDown' && dog.done()) dog.setState('sleep')
    }
  }
  function update(dt) {
    if (disposed || !ready) return
    if (character === 'ben' && world) updateBen(dt)
    else if (character === 'andy' && dog) updateAndy(dt)
  }

  // ── Rendering ────────────────────────────────────────────────────────────
  // Hairlines only: a ground line and, for seated studies, a ledge. Characters
  // are the approved frames drawn by their own renderers.
  function hairline(x1, y1, x2, y2) {
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke()
  }
  let lastLabel = ''
  function draw() {
    if (disposed) return
    const { k, dpr } = view
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height)
    if (!ready) return
    ctx.setTransform(k * dpr, 0, 0, k * dpr, 0, 0)
    ctx.strokeStyle = '#e4e4e4'; ctx.lineWidth = 1 / k
    const g = Math.round(view.ground * k) / k + .5 / k
    hairline(0, g, view.w, g)
    let label = ''
    if (character === 'ben' && world) {
      if (motionAction('ben', action)?.fixture === 'ledge') {
        const l = ledge(), top = Math.round(l.y * k) / k + .5 / k
        hairline(l.x, top, l.x + l.w, top); hairline(l.x + .5 / k, top, l.x + .5 / k, g); hairline(l.x + l.w - .5 / k, top, l.x + l.w - .5 / k, g)
      }
      const studying = ['read', 'sketch', 'readPutAway', 'sketchPutAway'].includes(activity.name)
      if (expression.active && expressionRenderer) { expressionRenderer.draw(ctx, expression, world, false, graphite); label = expression.active.name + ' · ' + expression.frame }
      else if (studying && quiet) { quiet.draw(ctx, false); label = activity.name + ' · ' + (quiet.inspect()?.frame ?? '') }
      else { graphite.draw(ctx, world, activity, false); const s = graphite.selection(world, activity); label = s ? s.name + ' · ' + s.id : '' }
    } else if (character === 'andy' && dog) {
      if (bow?.active && bow.frame) { bowRenderer.drawFrame(ctx, bow.frame, dog.x, dog.y, DOG_SCALE, dog.facing, false, graphite); label = 'bow · ' + bow.frame }
      else { dogRenderer.draw(ctx, dog, false); label = dog.state + ' · ' + (dog.frameIndex() + 1) + '/' + dog.clip().frames.length }
    }
    if (frameLabel && label !== lastLabel) { frameLabel.textContent = label; lastLabel = label }
  }

  const loop = fixedStep({ request: cb => requestAnimationFrame(cb), cancel: id => cancelAnimationFrame(id), update, draw, timeScale: () => rate })
  const run = () => { if (!disposed && ready && playing && !document.hidden) loop.start(); else loop.stop() }
  const visibility = () => run()
  document.addEventListener('visibilitychange', visibility)
  let observer = null
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(() => { if (measure() && ready) { reset(); draw() } })
    observer.observe(canvas)
  }

  // ── Selection ────────────────────────────────────────────────────────────
  async function select(nextCharacter, nextAction) {
    const spec = motionAction(nextCharacter, nextAction) ?? MOTION_ACTIONS[nextCharacter]?.[0]
    if (!spec || disposed) return false
    const ticket = ++revision
    character = nextCharacter; action = spec.id; error = ''
    loop.stop()
    const needs = [...(character === 'andy' ? ['dog'] : []), ...(spec.pack ? [spec.pack] : [])]
    loadingPack = needs.find(n => !packs.has(n)) ?? ''
    status()
    try {
      if (!world) await loadBen()
      for (const name of needs) await pack(name)
    } catch (e) {
      if (disposed || e?.name === 'AbortError' || ticket !== revision) return false
      loadingPack = ''; error = 'This animation could not load. Try another, or reload the page.'; status(); return false
    }
    if (disposed || ticket !== revision) return false
    loadingPack = ''; ready = true
    measure(); reset(); draw(); run(); status()
    return true
  }

  // Initial admission: Ben's base pack only.
  select('ben', 'idle')

  return {
    select,
    setPlaying(value) { playing = !!value; if (playing && take.wait === Infinity) take.wait = .3; run(); draw(); status() },
    replay() { if (!ready) return; reset(false); draw(); run(); status() },
    setRate(value) { if (MOTION_RATES.includes(value)) { rate = value; status() } },
    setFacing(value) { facing = value < 0 ? -1 : 1; if (ready) { reset(); draw() } status() },
    inspect: () => ({ ready, playing, rate, facing, character, action, take: { ...take }, frame: lastLabel, scheduler: loop.running,
      assets: assets.stats(), resources: assets.resources(), backing: { width: canvas.width, height: canvas.height } }),
    dispose() {
      if (disposed) return
      disposed = true; revision++
      loop.dispose(); observer?.disconnect(); document.removeEventListener('visibilitychange', visibility)
      abort.abort(); assets.dispose()
      canvas.width = 0; canvas.height = 0
    },
  }
}
