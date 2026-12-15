import { createCoreModules } from './core.mjs'
import companion from './vendor/companion.mjs'
import installExpression from './behavior/expression.mjs'
import installBow from './behavior/bow.mjs'
import { WorldAssets, atlasRenderer, imageMapRenderer } from './assets.mjs'
import { createTraversal, traversalAssets } from './traversal-world.mjs'
import { createPhysicsWorld } from './physics-adapter.mjs'
import { scheduler as fixedStep } from './scheduler.mjs'
import { createQuietActivities, readingRenderer } from './quiet-activities.mjs'
import { bowSettings, configuredBow } from './bow-settings.mjs'
import { seededRandom } from './living-planner.mjs'
import { MOTION_ACTIONS, MOTION_RATES, motionAction, motionStudy } from './motion-catalog.mjs'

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
  let baseLoad = null
  let terrain = null, terrainRenderer = null, rock = null
  const specFor = () => motionStudy(action) ?? motionAction(character, action)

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
      } else if (name === 'terrain') {
        const [nature, editor] = await Promise.all([import('./vendor/nature.mjs'), import('./vendor/scene-editor.mjs')])
        nature.default(M); editor.default(M)
        const m = await assets.manifest(ROOT + 'nature/manifest.json')
        terrainRenderer = imageMapRenderer(M.SpriteNature.NatureRenderer, m,
          Object.fromEntries(Object.values(m.assets).map(a => [a.light, ROOT + 'nature/' + a.light])), assets)
        const [art] = await Promise.all([traversalAssets(ROOT, assets), terrainRenderer.ensure(['boulder'], 'light')])
        terrain = createTraversal(world, { enabled: true })
        terrain.setArt(art)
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
    const spec = specFor()
    activity.reset(); expression.cancel(); quiet?.cancel()
    world.vx = 0; world.vy = 0; world.jumpStyle = 'stationary'; world.fallOrigin = 'jump'; world.elapsed = 0; world.distance = 0
    world.state = 'idle'; world.facing = facing
    world.obstacles = []
    terrain?.cancel('reset')
    const ground = { id: 'ground', x: -1000, y: view.ground, w: view.w + 2000, solid: false }
    if (action === 'low-rock') {
      const art = ['boulder', view.w / 2, view.ground, 10, .9, 0]
      rock = { ...M.SpriteSceneEditor.rockGeometry([art])[0], y: view.ground - 10, bottom: view.ground, solid: true, art }
      world.platforms = [ground, rock]; world.obstacles = [rock]; world.platform = ground
      world.x = rock.x - 40; world.y = view.ground; world.facing = 1
      take = { kind: 'terrain', phase: settled ? 'rest' : 'cross' }
    } else if (action === 'petting-andy') {
      world.platforms = [ground]; world.platform = ground; world.y = view.ground
      world.x = view.w / 2 - 55
      dog.x = view.w / 2 + 30; dog.y = view.ground; dog.facing = -1; dog.elapsed = dog.distance = 0
      dog.enabled = true; dog.petTime = 0; dog.setState('idle')
      world.facing = 1
      take = { kind: 'pet', phase: settled ? 'rest' : 'approach', t: 0 }
    } else if (spec?.fixture === 'ledge') {
      const l = ledge(), seat = { id: 'ledge', x: l.x, y: l.y, w: l.w, solid: false, seatable: true }
      world.platforms = [seat, ground]; world.platform = seat; world.y = seat.y; world.x = l.x + l.w / 2
      take = { kind: 'seated', phase: settled ? 'cadence' : 'stand', t: settled ? 1 : 0 }
      if (settled) activity.play(['ledgeDangle'])
      if (spec?.category === 'sequences') {
        world.facing = 1
        if (!settled) world.x -= 26
        take = { kind: 'sequence', phase: settled ? 'cadence' : 'approach', t: 0 }
      }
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
    revision++
    loop.stop()
    random = seededRandom(seed)
    if (character === 'ben' && world) resetBen(settled)
    if (character === 'andy' && dog) resetAndy(settled)
    take.preview = settled
    if (settled && ['seated', 'sequence'].includes(take.kind)) beginCadence(revision)
  }
  function beginCadence(ticket) {
    take.phase = 'cadence'
    quiet?.start(specFor()?.activity ?? action, () => !disposed && ticket === revision).then(ok => {
      if (disposed || ticket !== revision) return
      if (!ok) { error = 'This study needs a seat and could not start.'; status() }
      draw()
    })
  }

  // ── Simulation ───────────────────────────────────────────────────────────
  function updateBen(dt) {
    const t = take
    if (t.kind === 'terrain') {
      const end = rock.x + rock.w + 40
      const input = { right: t.phase === 'cross' && world.x < end }
      if (!terrain.step(dt, input)) world.tick(dt, input)
      if (world.x >= end) { t.phase = 'rest'; world.vx = 0; world.setState('idle') }
    } else if (t.kind === 'pet') {
      dog.elapsed += dt; dog.petTime = Math.max(0, dog.petTime - dt)
      if (t.phase === 'approach') {
        const target = dog.x - 28
        world.tick(dt, { right: world.x < target - .5 })
        if (world.x >= target - .5) {
          world.x = target; world.vx = 0; world.setState('idle'); dog.setState('wag')
          if (activity.request('pet', world, dog)) t.phase = 'pet'
          else { error = 'The petting contact could not be admitted.'; playing = false; run(); status() }
        }
      } else if (t.phase === 'pet') {
        world.tick(dt, {})
        activity.tick(dt, world, dog)
        if (!activity.active) { t.phase = 'rest'; dog.setState('idle') }
      } else world.tick(dt, {})
    } else if (t.kind === 'sequence') {
      if (t.phase === 'approach') {
        const target = view.w / 2
        world.tick(dt, { right: world.x < target - .5 })
        if (world.x >= target - .5) {
          world.x = target; world.vx = 0; world.setState('idle')
          activity.play(['ledgeSitDown', 'ledgeDangle']); t.phase = 'sit'; t.t = 0
        }
      } else if (t.phase === 'sit') {
        activity.tick(dt, world)
        if (activity.name === 'ledgeDangle' && (t.t += dt) > 1.2) { t.t = 0; beginCadence(revision) }
      } else if (t.phase === 'cadence') {
        quiet?.tick(dt); activity.tick(dt, world)
        if ((t.t += dt) >= 22) { quiet?.putAway({ stand: true }); t.phase = 'put-away' }
      } else if (t.phase === 'put-away') {
        activity.tick(dt, world)
        if (!activity.active) t.phase = 'leave'
      } else if (t.phase === 'leave') {
        const target = view.w / 2 + 26
        world.tick(dt, { right: world.x < target - .5 })
        if (world.x >= target - .5) { world.x = target; world.vx = 0; world.setState('idle'); t.phase = 'rest' }
      } else world.tick(dt, {})
    } else if (t.kind === 'cross') {
      const [lo, hi] = bounds()
      if (t.hold > 0) { t.hold -= dt; world.tick(dt, {}); if (t.hold <= 0) t.dir = -t.dir; return }
      world.tick(dt, { left: t.dir < 0, right: t.dir > 0, run: t.run })
      if ((t.dir > 0 && world.x >= hi) || (t.dir < 0 && world.x <= lo)) { world.x = Math.max(lo, Math.min(hi, world.x)); t.hold = .7; world.vx = 0; world.setState('idle') }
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
    canvas.dataset.motionStudy = action
    canvas.dataset.motionPhase = take.phase ?? take.kind ?? ''
    ctx.setTransform(k * dpr, 0, 0, k * dpr, 0, 0)
    ctx.strokeStyle = '#e4e4e4'; ctx.lineWidth = 1 / k
    const g = Math.round(view.ground * k) / k + .5 / k
    hairline(0, g, view.w, g)
    let label = ''
    if (character === 'ben' && world) {
      if (action === 'low-rock' && rock) terrainRenderer.drawAsset(ctx, 'boulder', 'light', ...rock.art.slice(1))
      if (specFor()?.fixture === 'ledge') {
        const l = ledge(), top = Math.round(l.y * k) / k + .5 / k
        hairline(l.x, top, l.x + l.w, top); hairline(l.x + .5 / k, top, l.x + .5 / k, g); hairline(l.x + l.w - .5 / k, top, l.x + l.w - .5 / k, g)
      }
      const studying = ['read', 'sketch', 'readPutAway', 'sketchPutAway'].includes(activity.name)
      if (action === 'low-rock' && terrain.draw(ctx, false)) label = 'step · ' + terrain.snapshot().frame
      else if (expression.active && expressionRenderer) { expressionRenderer.draw(ctx, expression, world, false, graphite); label = expression.active.name + ' · ' + expression.frame }
      else if (studying && quiet) { quiet.draw(ctx, false); label = activity.name + ' · ' + (quiet.inspect()?.frame ?? '') }
      else { graphite.draw(ctx, world, activity, false); const s = graphite.selection(world, activity); label = s ? s.name + ' · ' + s.id : '' }
    } else if (character === 'andy' && dog) {
      if (bow?.active && bow.frame) { bowRenderer.drawFrame(ctx, bow.frame, dog.x, dog.y, DOG_SCALE, dog.facing, false, graphite); label = 'bow · ' + bow.frame }
      else { dogRenderer.draw(ctx, dog, false); label = dog.state + ' · ' + (dog.frameIndex() + 1) + '/' + dog.clip().frames.length }
    }
    if (action === 'petting-andy' && dog) dogRenderer.draw(ctx, dog, false)
    if (frameLabel && label !== lastLabel) { frameLabel.textContent = label; lastLabel = label }
  }

  const loop = fixedStep({ request: cb => requestAnimationFrame(cb), cancel: id => cancelAnimationFrame(id), update, draw, timeScale: () => rate })
  const run = () => { if (!disposed && ready && playing && !document.hidden) loop.start(); else loop.stop() }
  const visibility = () => run()
  document.addEventListener('visibilitychange', visibility)
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const reduce = () => { if (motion.matches) { playing = false; run(); draw(); status() } }
  motion.addEventListener('change', reduce)
  let observer = null
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(() => { if (measure() && ready) { reset(); draw(); run() } })
    observer.observe(canvas)
  }

  // ── Selection ────────────────────────────────────────────────────────────
  async function select(nextCharacter, nextAction) {
    const spec = motionStudy(nextAction) ?? motionAction(nextCharacter, nextAction) ?? MOTION_ACTIONS[nextCharacter]?.[0]
    if (!spec || disposed) return false
    const ticket = ++revision
    character = motionStudy(nextAction) ? 'ben' : nextCharacter; action = spec.id; error = ''
    ready = false
    quiet?.cancel(); activity?.reset(); expression?.cancel(); bow?.cancel('selection')
    terrain?.cancel('selection')
    loop.stop()
    const needs = [...(character === 'andy' ? ['dog'] : []), ...(spec.pack ? [spec.pack] : [])]
    loadingPack = needs.find(n => !packs.has(n)) ?? ''
    status()
    try {
      baseLoad ??= loadBen()
      await baseLoad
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
    setPlaying(value) { playing = !!value; if (playing && take.preview) reset(false); if (playing && take.wait === Infinity) take.wait = .3; run(); draw(); status() },
    replay() { if (!ready) return; reset(false); draw(); run(); status() },
    setRate(value) { if (MOTION_RATES.includes(value)) { rate = value; status() } },
    setFacing(value) { facing = value < 0 ? -1 : 1; if (ready) { reset(); draw(); run() } status() },
    inspect: () => ({ ready, playing, rate, facing, character, action, take: { ...take }, frame: lastLabel, scheduler: loop.running,
      assets: assets.stats(), resources: assets.resources(), backing: { width: canvas.width, height: canvas.height } }),
    dispose() {
      if (disposed) return
      disposed = true; revision++
      loop.dispose(); observer?.disconnect(); document.removeEventListener('visibilitychange', visibility)
      motion.removeEventListener('change', reduce)
      abort.abort(); assets.dispose()
      canvas.width = 0; canvas.height = 0
    },
  }
}
