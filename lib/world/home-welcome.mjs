import { planDockEntrance, clearGround } from './dock-entrance.mjs'

// First-visit Home choreography. The scene establishes itself, Andy runs in from
// beyond the left edge on her native trot/walk, settles, then the approved dock
// welcome starts unchanged and releases into ordinary life exactly once.
// One finite controller, stepped only by the existing world scheduler: holds use
// simulation time; every other transition waits for an actual completion state.
export const HOME_WELCOME = Object.freeze({
  environmentHold: .6, // after the actual reveal completes
  preBenHold: .8,      // after Andy settles; also covers the dock's own readiness wait
  revealTimeout: 6,    // bounded fallbacks: nothing can block the welcome indefinitely
  arrivalSlack: 5,
  settleTimeout: 2.5,
  minimumSettle: .2,
})
// The production review gate lives in traversal-config.mjs (`homeWelcomeEnabled`).

// With Explore (EXPLORE_PRODUCTION), a shorter welcome: the same approved
// clips and speeds, but Andy's run overlaps Ben's climb and greet (the dock
// plans against her destination), shorter holds, and her spot a little nearer
// the dock so Ben's walk to her is shorter. Gate off: HOME_WELCOME, unchanged.
export const HOME_WELCOME_SHORT = Object.freeze({
  ...HOME_WELCOME,
  environmentHold: .3,
  preBenHold: .3,
  settleTimeout: 1.2,
  arrivalSlack: 2.5,
  overlap: true,
  preferredOffset: -80,
})

// Extent of Andy's widest trot frame from her root, in CSS px. A start this far
// beyond the canvas's left edge is fully clipped.
export function companionExtent(manifest, scale) {
  let left = 0, right = 0
  for (const name of ['trot', 'walk', 'idle']) for (const id of manifest.animations[name]?.frames ?? []) {
    const f = manifest.frames[id]; if (!f) continue
    left = Math.max(left, f.anchor.x * scale); right = Math.max(right, (f.w - f.anchor.x) * scale)
  }
  return { left, right }
}

// Choose where Andy stops: clear, unobstructed ground she can reach on the
// foreground plane, where the existing certified dock plan can later land Ben
// beside her. Prefer Ben arriving on the side she faces after running right,
// so no forced turn is needed, and the shortest grounded approach.
export function planAndyArrival({ view, world, dog, dock, avoid = [], safeAt = () => true, obstacles = world.obstacles, extent = { left: 24, right: 24 }, propBounds = o => o.visualBounds ?? o, preferredOffset = -130 }) {
  const ground = world.platforms.find(p => p.id === 'ground')
  if (!ground) return { ok: false, reason: 'no ground' }
  // Facing right, the leading edge is `right` px ahead of the root.
  const start = -view.x - extent.right - 4
  const lo = Math.max(dog.safe(view.minX), view.minX + 60), hi = Math.min(dog.safe(view.maxX), view.maxX - 60)
  // Andy paints in front of props: keep her whole body clear of their artwork.
  const visual = x => obstacles.every(o => { const b = propBounds(o); return x + extent.right + 6 < b.x || x - extent.left - 6 > b.x + b.w })
  // Narrow scenes may have no gap wider than Andy between painted props. She
  // already paints in front of them, so fall back to collider-clear ground,
  // then to any companion-safe ground, rather than skipping her arrival.
  const range = []
  for (let x = lo; x <= hi; x += 12) if (dog.safe(x) === x && safeAt(x, ground.y)) range.push(x)
  let clearance = 'visual', candidates = range.filter(visual)
  if (!candidates.length) { clearance = 'collider'; candidates = range.filter(x => clearGround(x, { obstacles }, view, 12)) }
  if (!candidates.length) { clearance = 'ground'; candidates = range }
  if (!candidates.length) return { ok: false, reason: 'no clear destination', start }
  const center = dock ? view.world(dock.x + dock.w / 2, 0).x : (view.minX + view.maxX) / 2
  // Slightly left of the dock: a shorter run from the left edge, and room for
  // Ben to land on the side she faces after running right.
  const preferred = center + preferredOffset
  const scored = []
  if (dock) for (const x of candidates) {
    const probe = { ...dog, x, y: ground.y, enabled: true, facing: 1, shelter: null, hop: null }
    const plan = planDockEntrance({ dock, view, world, dog: probe, avoid, safeAt, obstacles })
    if (!plan.ok || !plan.pet) continue
    const approach = Math.abs(plan.petTarget - plan.ground.x)
    scored.push({ x, plan, score: (plan.petTarget < x ? 400 : 0) + approach + Math.abs(x - preferred) * .2 })
  }
  scored.sort((a, b) => a.score - b.score)
  if (scored[0]) return { ok: true, start, x: scored[0].x, ben: scored[0].plan.petTarget, compatible: true, clearance, candidates: candidates.length, distance: scored[0].x - start }
  // Ben's corridor is unavailable (missing/short dock): Andy still arrives on
  // clear ground; the dock welcome later declines safely with its own reason.
  const x = candidates.sort((a, b) => Math.abs(a - preferred) - Math.abs(b - preferred))[0]
  return { ok: true, start, x, ben: null, compatible: false, clearance, candidates: candidates.length, distance: x - start }
}

export function createHomeWelcome({ world, dog, extent, propBounds, context, revealing, beforePlan = () => {}, createDock, preload = () => {}, measure, onPhase = () => {}, mode = 'full', tuning = HOME_WELCOME }) {
  // mode: 'full' (first visit), 'andy' (review Andy only), 'reveal' (review scene reveal only)
  let phase = 'waitingForAssets', age = 0, total = 0, allowed = false, reason = '', handoffs = 0, finishing = false
  let arrival = null, dock = null, andyVisible = false, benVisible = mode === 'andy', travelled = 0, settled = null, running = false
  const history = [], phases = []
  function setPhase(next) {
    phase = next; age = 0
    history.push({ phase: next, t: +total.toFixed(3) }); if (history.length > 40) history.shift()
    phases.push(next); if (phases.length > 40) phases.shift()
    onPhase(next)
  }
  const active = () => phase !== 'autonomous'
  const dockPhase = () => dock && dock.active && dock.phase !== 'waitingForDock'
  function groundBen() {
    const c = context(), g = world.platforms.find(p => p.id === 'ground'); if (!g) return
    const geometry = { obstacles: c.obstacles ?? world.obstacles }
    const x = clearGround(world.x, geometry, c.view) ? world.x : Array.from({ length: 101 }, (_, i) => c.view.minX + 22 + (c.view.maxX - c.view.minX - 44) * i / 100)
      .filter(x => clearGround(x, geometry, c.view)).sort((a, b) => Math.abs(a - world.x) - Math.abs(b - world.x))[0]
    if (x === undefined) { world.platform = null; world.vx = world.vy = 0; world.setState('fall'); return }
    world.x = x; world.y = g.y; world.platform = g; world.vx = world.vy = 0; world.distance = 0; world.elapsed = 0; world.setState('idle')
  }
  function placeAndy() {
    // Never leave Andy beyond the canvas or partway into an owned run.
    const c = context(), offscreen = dog.x + (extent?.right ?? 24) < -c.view.x
    if (!andyVisible || offscreen) {
      dog.x = dog.safe(arrival?.x ?? dog.x); dog.y = 490
      if (['trot', 'walk'].includes(dog.state)) dog.setState('idle')
      dog.moving = false; dog.rest = 0
    }
    // A visible Andy keeps her pose; her own controller continues from here.
    dog.roamTarget = null
  }
  function finish(why = 'completed') {
    if (!active() || finishing) return
    finishing = true
    try {
      reason = why
      if (dock?.active) dock.dispose()
      placeAndy()
      if (!benVisible) groundBen()
      andyVisible = benVisible = true; handoffs++
      setPhase('autonomous')
    } finally { finishing = false }
  }
  function startAndy() {
    beforePlan()
    const c = context()
    arrival = planAndyArrival({ ...c, world, dog, dock: mode === 'full' ? measure() : null, extent, propBounds, preferredOffset: tuning.preferredOffset })
    if (!arrival.ok) { finish('Andy arrival unavailable: ' + arrival.reason); return }
    dog.hop = null; dog.shelter = null; dog.petTime = 0
    dog.x = arrival.start; dog.y = 490; dog.facing = 1; dog.setState('trot'); dog.moving = true; dog.rest = 0
    andyVisible = true; travelled = 0; running = true
    arrival.timeout = Math.abs(arrival.x - arrival.start) / dog.speed('walk') + tuning.arrivalSlack
    arrival.began = total
    setPhase('andyEntering')
    // Short welcome: Ben's climb begins while she runs.
    if (tuning.overlap && mode === 'full') startBen()
  }
  // Andy's run is checked on every tick, whoever owns the phase.
  function checkArrival() {
    if (!running) return false
    const arrived = !dog.moving && Math.abs(dog.x - arrival.x) <= 3.5
    if (arrived || total - arrival.began > arrival.timeout) {
      running = false
      settled = { x: dog.x, facing: dog.facing, state: dog.state, at: +total.toFixed(3), timedOut: !arrived }
      return true
    }
    return false
  }
  function startBen() {
    dock = createDock({
      ...(tuning.overlap ? { planDog: () => arrival?.ok ? { ...dog, x: arrival.x, y: 490, facing: 1, state: 'idle', moving: false } : dog } : {}),
      // The dock's readiness sampling overlaps this hold; it may begin only after it.
      // Short welcome: the hold runs inside Andy's run, which keeps the phase.
      canBegin: () => (phase === 'preBenHold' || (tuning.overlap && phase === 'andyEntering')) && age >= tuning.preBenHold,
      onPhase: next => {
        if (next === 'autonomous') { if (!finishing) { benVisible = true; finish(dock?.snapshot().reason || 'completed') } return }
        if (next === 'waitingForDock') return
        benVisible = true; setPhase(next)
      },
    })
    if (!tuning.overlap) setPhase('preBenHold')
    dock.start(true)
  }
  return {
    mode,
    get phase() { return phase }, get active() { return active() },
    // Hover/name-tag suppression and hidden human/companion paint.
    get foreground() { return active() && (!benVisible || !!dock?.foreground || !andyVisible) },
    get hidesDog() { return active() && !andyVisible },
    get hidesBen() { return active() && !benVisible },
    start(value) {
      allowed = value
      if (!value) { finish('motion disabled'); return }
      if (mode === 'full') preload()
      onPhase(phase)
      setPhase(mode === 'andy' ? 'environmentHold' : 'revealingScene')
    },
    // Layout changes end ownership; visual-viewport and dock observers only
    // invalidate once Ben's certified dock presentation is underway.
    reflow(kind) {
      if (!active()) return
      if (dock && dock.active && dock.phase !== 'waitingForDock') { dock.reflow(kind); return }
      if (kind === 'layout') finish('geometry changed')
    },
    interrupt() { finish('interrupted') }, skip() { finish('skipped') }, dispose() { finish('disposed') },
    // Short welcome: a click on the scene lands on the welcome's end state,
    // Ben beside Andy facing her as after the pet; the caller dissolves.
    fastForward() {
      if (!active() || finishing) return
      finishing = true
      try {
        reason = 'fast-forwarded'
        if (dock?.active) dock.dispose()
        running = false
        if (arrival?.ok) { dog.x = dog.safe(arrival.x); dog.y = 490; dog.moving = false; dog.rest = 0; dog.hop = null; if (['trot', 'walk'].includes(dog.state)) dog.setState('idle') }
        dog.roamTarget = null
        const c = context(), g = world.platforms.find(p => p.id === 'ground')
        if (g && arrival?.ben != null && clearGround(arrival.ben, { obstacles: c.obstacles ?? world.obstacles }, c.view)) {
          world.x = arrival.ben; world.y = g.y; world.platform = g; world.vx = world.vy = 0; world.distance = 0; world.elapsed = 0; world.setState('idle')
        } else groundBen()
        world.facing = Math.sign(dog.x - world.x) || world.facing
        dog.facing = Math.sign(world.x - dog.x) || dog.facing
        andyVisible = benVisible = true; handoffs++
        setPhase('autonomous')
      } finally { finishing = false }
    },
    snapshot() {
      const d = dock?.snapshot()
      return { ...(d ?? {}), welcome: true, mode, phase, age, total, reason: reason || d?.reason || '', handoffs, history: history.slice(), phases: phases.slice(),
        dockPhase: dock?.phase ?? null, dockHandoffs: d?.handoffs ?? 0, visible: { ben: !this.hidesBen, andy: !this.hidesDog },
        arrival: arrival && { ok: arrival.ok, start: arrival.start, x: arrival.x, ben: arrival.ben, compatible: arrival.compatible, clearance: arrival.clearance, distance: arrival.distance, reason: arrival.reason,
          progress: arrival.ok ? Math.max(0, Math.min(1, travelled / Math.max(1, Math.abs(arrival.x - arrival.start)))) : 0 },
        settled, revealing: revealing(), petEligibility: d?.petEligibility ?? 'not evaluated',
        dog: { x: dog.x, y: dog.y, state: dog.state, facing: dog.facing, mode: dog.mode, petTime: dog.petTime },
        world: { x: world.x, y: world.y, scale: world.scale, platform: world.platform?.id, facing: world.facing } }
    },
    tick(dt) {
      if (!active()) return false
      total += dt
      const c = context()
      if (!allowed || c.unsafe) { finish(c.unsafe ? 'unsafe weather or lifecycle' : 'motion disabled'); return true }
      if (tuning.overlap && running) checkArrival()
      if (dockPhase() || phase === 'preBenHold') { if (phase === 'preBenHold') age += dt; dock.tick(dt); return true }
      // Short welcome: Ben's dock readies while Andy runs (phase andyEntering).
      if (tuning.overlap && dock && phase === 'andyEntering') { age += dt; dock.tick(dt); return true }
      age += dt
      if (phase === 'revealingScene') {
        if (!revealing() || age > tuning.revealTimeout) setPhase('environmentHold')
      } else if (phase === 'environmentHold') {
        if (age >= tuning.environmentHold) { if (mode === 'reveal') finish('completed'); else startAndy() }
      } else if (phase === 'andyEntering') {
        if (checkArrival()) setPhase('andySettling')
      } else if (phase === 'andySettling') {
        const still = !dog.moving && ['idle', 'wag', 'sit'].includes(dog.state)
        if ((still && age >= tuning.minimumSettle) || age > tuning.settleTimeout) {
          if (mode === 'andy') finish('completed'); else startBen()
        }
      }
      return true
    },
    tickDog(dt, weather, scene, opts) {
      if (!active()) { dog.tick(dt, world, weather, scene, opts); return }
      // Short welcome: her run stays the welcome's until she arrives.
      if (dockPhase() && !running) { dock.tickDog(dt, weather, scene, opts); return }
      if (!andyVisible) return // Not yet in the world: no hidden simulation, no catch-up.
      // Scoped ownership: the saved follow/roam mode is restored after every tick.
      const mode = dog.mode, before = dog.x
      if (running) { dog.mode = 'roam'; dog.roamTarget = arrival.x; dog.rest = 0 }
      else { dog.mode = 'stay'; dog.rest = Math.min(dog.rest, 1) }
      try { dog.tick(dt, world, weather, scene, opts) } finally { dog.mode = mode; dog.roamTarget = null }
      travelled += Math.abs(dog.x - before)
    },
    draw(ctx, view, dark) {
      if (!active()) return false
      if (!benVisible) return true
      return dock?.active ? dock.draw(ctx, view, dark) : false
    },
  }
}
