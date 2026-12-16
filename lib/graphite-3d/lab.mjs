// Graphite 3D lab (/dev/graphite-3d, development only): a review stage for
// vehicle packs rendered in Blender by the graphite-3d pipeline. It is not the
// Garage and shares none of its state; it reuses the Garage's stage geometry
// (ground hairline, zoom rule, same-plane scale) and the 993's driving
// dynamics, so a pack reviewed here can be promoted into the Garage's `views`
// contract without re-scaling.
//
//   assets      manifest + atlases (views, roll, states), decoded once on mount;
//               the approved 993 side sprite only when comparison is first used
//   orientation a continuous angle; the nearest pre-rendered heading is painted,
//               never warped (as vehicle-orientation.mjs requires)
//   patches     composed on a native-size scratch canvas, in order:
//               roll (side views, exact rectangle replacement), steer (front
//               wheels, exact rectangle replacement), lamps (lit pixels + glow;
//               every tile pixel is opaque or lands on a clear pixel, so
//               source-over equals replacement)
//   modes       inspect: turn, roll, preview lamp and steer states in place
//               drive:   ground-plane bicycle model; speed from the 993's
//                        DYNAMICS.advance unchanged, at its fixed step
//   lifecycle   requestAnimationFrame only while something moves; stops when
//               hidden; dispose releases canvases, listeners and the clock.

import { DYNAMICS, FIXED_STEP, initialDrive, toggleIgnition, isParked } from '../garage/vehicle-dynamics.mjs'

const DEFAULT_PACK = '/graphite-3d/930-turbo/'
const COMPARE = { url: '/garage/993-turbo/parked.png', anchor: [181, 126], samePlane: 0.5 }
const TURN_DEG_PER_S = 30, ROLL_PHASES_PER_S = 30, DRAG_DEG_PER_PX = 0.6
const MAX_STEER = 30, STEER_RATE = 8, TRAIL = 90
const dyn = DYNAMICS['993-turbo']

const mod = (n, m) => ((n % m) + m) % m
const clamp = (n, a, b) => Math.max(a, Math.min(b, n))
const angleGap = (a, b) => Math.abs(mod(a - b + 180, 360) - 180)
const rad = d => d * Math.PI / 180

async function decode(url, signal) {
  const image = new Image(); image.src = url
  await image.decode()
  if (signal.aborted) throw Object.assign(new Error('disposed'), { name: 'AbortError' })
  return image
}

/** Nearest pre-rendered view for a continuous angle (Garage heading convention). */
export function nearestView(views, angle) {
  let best = views[0]
  for (const v of views) if (angleGap(v.heading, angle) < angleGap(best.heading, angle)) best = v
  return best
}

/** Nearest rendered steer angle (0 = straight, no patch). */
export function nearestSteer(angles, deg) {
  let best = 0
  for (const a of angles) if (Math.abs(a - deg) < Math.abs(best - deg)) best = a
  return best
}

/**
 * One fixed step of the lab's ground-plane bicycle model. Garage headings:
 * 0 faces screen-right (+x), 90 faces the viewer (+z). Positive steer turns
 * toward the car's left, which lowers the heading. Pure; returns the new pose.
 */
export function driveStep(pose, ds, steerDeg, wheelbase) {
  const turn = -ds / wheelbase * Math.tan(rad(steerDeg))
  const mid = rad(pose.heading) + turn / 2
  return { x: pose.x + Math.cos(mid) * ds, z: pose.z + Math.sin(mid) * ds, heading: mod(pose.heading + turn * 180 / Math.PI, 360) }
}

/**
 * @param {{canvas:HTMLCanvasElement, pack?:string, onStatus?:(s:object)=>void}} options
 */
export function createGraphite3DLab({ canvas, pack = DEFAULT_PACK, onStatus = () => {} }) {
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Error('Canvas is unavailable')
  const abort = new AbortController(), motion = matchMedia('(prefers-reduced-motion: reduce)')
  let disposed = false, ready = false, error = '', manifest = null, atlas = null, roll = null, states = null, ghost = null
  let angle = 180, turning = false, rolling = false, compare = false, phase = 0
  let lights = false, brakeLamp = false, steer = 0
  let mode = 'inspect', paused = false, gear = 1, drive = initialDrive(), pose = { x: 0, z: 0, heading: 180 }, distance = 0, acc = 0
  const input = { throttle: 0, brake: 0, left: 0, right: 0 }, trail = []
  let frame = 0, last = 0, lastStatus = '', view = { width: 0, height: 0, dpr: 1, zoom: 2 }
  const scratch = document.createElement('canvas'), sctx = scratch.getContext('2d')

  const current = () => nearestView(manifest.views.list, mode === 'drive' ? pose.heading : angle)
  const profile = v => manifest.roll?.profiles?.[String(v.heading)] ?? null
  const steerAngles = () => manifest?.steer?.angles ?? []
  const wheelbase = () => manifest.displayScale.wheelbasePx ?? 186
  const depth = () => Math.sin(rad(manifest.camera.elevationDeg ?? 10))

  function measure() {
    const r = canvas.getBoundingClientRect(), width = Math.round(r.width), height = Math.round(r.height)
    if (!(width > 0 && height > 0)) return false
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    // The Garage's stage rule: at zoom 2 a same-plane 0.5 vehicle is drawn at native size.
    view = { width, height, dpr, zoom: Math.min(2, width * .84 / (540 * .4)) }
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) { canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr) }
    return true
  }

  function blit(img, { src: [sx, sy, sw, sh], dst: [dx, dy] }, replace) {
    if (replace) sctx.clearRect(dx, dy, sw, sh)
    sctx.drawImage(img, sx, sy, sw, sh, dx, dy, sw, sh)
  }

  // Compose the current view at native size. Returns the painted layer names.
  function compose(v) {
    const [x, y, w, h] = v.rect, layers = []
    if (scratch.width !== w || scratch.height !== h) { scratch.width = w; scratch.height = h } else sctx.clearRect(0, 0, w, h)
    sctx.drawImage(atlas, x, y, w, h, 0, 0, w, h)
    const key = String(v.heading), s = nearestSteer(steerAngles(), steer)
    const p = profile(v), spinning = mode === 'drive' ? drive.speed > 0 || distance !== 0 : rolling
    if (p && spinning && s === 0) {
      const name = 'roll_' + String(Math.floor(phase) % manifest.roll.phases).padStart(2, '0')
      for (const id of p.frames[name].tiles) blit(roll, manifest.roll.tiles[id], true)
      layers.push(name)
    }
    const st = s && manifest.steer?.views?.[key]?.[String(s)]
    if (st) { blit(states, manifest.states.tiles[st.tile], true); layers.push('steer_' + s) }
    const lamp = state => { const e = manifest.lamps?.states?.[state]?.[key]; if (e) { blit(states, manifest.states.tiles[e.tile], false); layers.push(state) } }
    if (lights) lamp('head')
    if (brakeLamp) lamp('brake'); else if (lights) lamp('tail')
    return layers
  }

  function draw() {
    if (disposed) return
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height)
    if (!ready) return
    const { width, height, dpr, zoom } = view, v = current()
    const scale = manifest.displayScale.samePlane * zoom, ground = Math.round(height - 46) + .5
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.strokeStyle = '#e2e2e2'; ctx.lineWidth = 1
    ctx.beginPath(); ctx.moveTo(0, ground); ctx.lineTo(width, ground); ctx.stroke()
    const layers = compose(v)
    ctx.imageSmoothingEnabled = !Number.isInteger(scale * dpr); ctx.imageSmoothingQuality = 'high'
    if (mode === 'drive') {
      // The view's ground point (under the wheelbase centre) sits at the car's world position.
      const sx = p => Math.round(width / 2 + p.x * scale), sy = p => ground - .5 + p.z * depth() * scale
      ctx.fillStyle = '#d6d6d6'
      for (const t of trail) ctx.fillRect(sx(t) - .5, sy(t) - .5, 1, 1)
      const g = v.ground ?? v.anchor
      ctx.save(); ctx.translate(sx(pose), sy(pose)); ctx.scale(scale, scale)
      ctx.drawImage(scratch, -g[0], -g[1]); ctx.restore()
    } else {
      ctx.save(); ctx.translate(Math.round(width / 2), ground - .5); ctx.scale(scale, scale)
      ctx.drawImage(scratch, -v.anchor[0], -v.anchor[1])
      ctx.restore()
    }
    // Approved 993 side sprite as a ghost at the same scale and ground anchor (inspect, side views only).
    const side = v.heading === 180 ? 1 : v.heading === 0 ? -1 : 0
    if (mode === 'inspect' && compare && ghost && side) {
      const s = COMPARE.samePlane * zoom
      ctx.save(); ctx.globalAlpha = .38; ctx.translate(Math.round(width / 2), ground - .5); ctx.scale(side * s, s)
      ctx.drawImage(ghost, -COMPARE.anchor[0], -COMPARE.anchor[1]); ctx.restore()
    }
    canvas.dataset.labHeading = String(v.heading)
    canvas.dataset.labFrame = layers.length ? layers.join('+') : 'view'
    status()
  }

  // ── Drive: fixed-step dynamics, bicycle steering on the ground plane ───
  // The car's painted extent (the view crop around its ground point) stays on the stage.
  function inBounds(p) {
    const s = manifest.displayScale.samePlane * view.zoom, v = nearestView(manifest.views.list, p.heading), g = v.ground ?? v.anchor
    const half = view.width / 2 / s - 4
    return p.x - g[0] >= -half && p.x + v.rect[2] - g[0] <= half && p.z <= 46 / s / depth() * .6 && p.z >= -(view.height - 120) / s / depth()
  }
  function driveFixed(dt) {
    const target = (input.left - input.right) * MAX_STEER
    steer += (target - steer) * (1 - Math.exp(-dt * STEER_RATE))
    if (Math.abs(steer) < .05 && !target) steer = 0
    const before = drive.speed
    dyn.advance(drive, dt, { throttle: input.throttle, brake: input.brake })
    const ds = (before + drive.speed) * .5 * dt * gear
    if (ds) {
      const next = driveStep(pose, ds, steer, wheelbase())
      if (!inBounds(next)) drive.speed = 0
      else {
        pose = next; distance += ds
        const last = trail[trail.length - 1]
        if (!last || Math.hypot(last.x - pose.x, last.z - pose.z) > 6) { trail.push({ x: pose.x, z: pose.z }); if (trail.length > TRAIL) trail.shift() }
      }
    }
    const R = manifest.roll.rollingRadiusPx, n = manifest.roll.phases
    phase = Math.floor(mod(distance / (2 * Math.PI * R), 1) * n + 1e-9) % n
    brakeLamp = input.brake > 0
  }
  const driveMoving = () => drive.phase !== 'off' || drive.speed > 0 || input.throttle || input.left || input.right || input.brake || steer !== 0

  // ── Clock: only while something moves ─────────────────────────────────
  const animating = () => ready && !document.hidden && !disposed &&
    (mode === 'drive' ? !paused && driveMoving() : turning || (rolling && !!profile(current())))
  function tick(now) {
    frame = 0
    const dt = Math.min(.1, last ? (now - last) / 1000 : 0); last = now
    if (mode === 'drive') {
      acc += dt
      while (acc >= FIXED_STEP) { driveFixed(FIXED_STEP); acc -= FIXED_STEP }
    } else {
      if (turning) angle = mod(angle - TURN_DEG_PER_S * dt, 360)
      if (rolling) phase = mod(phase + ROLL_PHASES_PER_S * dt, manifest.roll.phases)
    }
    draw()
    if (animating()) frame = requestAnimationFrame(tick); else { last = 0; acc = 0 }
  }
  function wake() { if (!frame && animating()) { last = 0; frame = requestAnimationFrame(tick) } }
  function stop() { if (frame) cancelAnimationFrame(frame); frame = 0; last = 0 }

  function status() {
    const v = ready ? current() : null
    const s = { ready, error, loading: !ready && !error, heading: v?.heading ?? null, headings: ready ? manifest.views.list.length : 0,
      mode, turning, rolling, compare, lights, brake: brakeLamp, steer: ready ? nearestSteer(steerAngles(), steer) : 0,
      steerAngles: ready ? steerAngles() : [], rollAvailable: !!(v && profile(v)),
      lampsAvailable: !!manifest?.lamps, engine: drive.phase, gear, paused, speed: Math.round(drive.speed),
      reducedMotion: motion.matches, displayName: manifest?.displayName ?? '', version: manifest?.version ?? '' }
    const key = JSON.stringify(s)
    if (key !== lastStatus) { lastStatus = key; onStatus(s) }
  }

  // ── Input ───────────────────────────────────────────────────────────────
  let drag = null
  function down(e) { if (!ready || mode === 'drive') return; drag = { x: e.clientX, angle, id: e.pointerId }; canvas.setPointerCapture?.(e.pointerId); turning = false; stop() }
  function move(e) { if (!drag || e.pointerId !== drag.id) return; angle = mod(drag.angle - (e.clientX - drag.x) * DRAG_DEG_PER_PX, 360); draw() }
  function up(e) { if (!drag || e.pointerId !== drag.id) return; drag = null; draw(); wake() }
  const DRIVE_KEYS = { ArrowUp: 'throttle', w: 'throttle', ArrowDown: 'brake', s: 'brake', ArrowLeft: 'left', a: 'left', ArrowRight: 'right', d: 'right' }
  function key(e) {
    if (!ready) return
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key
    if (mode === 'drive') {
      if (DRIVE_KEYS[k]) { if (!e.repeat) api.press(DRIVE_KEYS[k], true); e.preventDefault(); return }
      const act = { e: () => api.ignition(), g: () => api.toggleGear(), l: () => api.setLights(!lights), r: () => api.reset(), Escape: () => api.setPaused(!paused) }[k]
      if (act && !e.repeat) { act(); e.preventDefault() }
      return
    }
    if (k === 'ArrowLeft' || k === 'ArrowRight') { api.step(k === 'ArrowLeft' ? 1 : -1); e.preventDefault() }
    else if (k === 'Home') { api.face(180); e.preventDefault() }
    else if (k === 'l' && !e.repeat) api.setLights(!lights)
  }
  function keyup(e) {
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key
    if (mode === 'drive' && DRIVE_KEYS[k]) api.press(DRIVE_KEYS[k], false)
  }
  const release = () => { for (const k in input) input[k] = 0; if (mode === 'drive') brakeLamp = false; draw() }
  canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', move)
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up)
  canvas.addEventListener('keydown', key); canvas.addEventListener('keyup', keyup); canvas.addEventListener('blur', release)
  const visibility = () => { if (document.hidden) { release(); stop() } else wake() }
  document.addEventListener('visibilitychange', visibility)
  const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => { if (measure()) draw() }) : null
  observer?.observe(canvas)

  ;(async () => {
    try {
      const response = await fetch(pack + 'manifest.json', { signal: abort.signal })
      if (!response.ok) throw Error('manifest ' + response.status)
      manifest = await response.json()
      ;[atlas, roll, states] = await Promise.all([manifest.views.atlas, manifest.roll.atlas, manifest.states?.atlas]
        .map(f => f ? decode(pack + f, abort.signal) : null))
      ready = true; measure(); draw()
    } catch (e) {
      if (disposed || e?.name === 'AbortError') return
      error = 'The pack could not load. Run the graphite-3d pack build, then reload.'; status()
    }
  })()
  measure(); status()

  const api = {
    /** Step to the neighbouring rendered heading (+1 = counter-clockwise from above). */
    step(dir) {
      if (!ready || mode !== 'inspect') return
      const list = manifest.views.list, i = list.indexOf(current())
      angle = list[mod(i + dir, list.length)].heading; turning = false; stop(); draw()
    },
    face(heading) { if (ready && mode === 'inspect') { angle = mod(heading, 360); turning = false; stop(); draw(); wake() } },
    setTurning(on) { if (!ready || mode !== 'inspect') return; turning = !!on; if (turning) wake(); else { stop(); angle = current().heading; draw(); wake() } },
    setRolling(on) { if (!ready || mode !== 'inspect') return; rolling = !!on; if (!rolling) phase = 0; draw(); wake() },
    setLights(on) { lights = !!on; draw() },
    setBrake(on) { if (mode === 'inspect') { brakeLamp = !!on; draw() } },
    /** Inspect: preview a rendered steer angle (degrees, + = toward the car's left). */
    setSteer(deg) { if (mode === 'inspect') { steer = clamp(deg, -MAX_STEER, MAX_STEER); draw() } },
    async setCompare(on) {
      compare = !!on
      if (compare && !ghost) try { ghost = await decode(COMPARE.url, abort.signal) } catch { compare = false }
      draw()
    },
    setMode(next) {
      if (!ready || next === mode || (next !== 'drive' && next !== 'inspect')) return
      stop(); release(); turning = rolling = false; steer = 0; brakeLamp = false; phase = 0; paused = false
      if (next === 'drive') { pose = { x: 0, z: 0, heading: current().heading }; drive = initialDrive(); distance = 0; trail.length = 0; gear = 1 }
      else angle = current().heading
      mode = next; draw(); canvas.focus({ preventScroll: true })
    },
    /** Drive controls: throttle, brake, left, right (held while on). */
    press(control, on) { if (mode !== 'drive' || !(control in input)) return; input[control] = on ? 1 : 0; if (on) paused = false; draw(); wake() },
    ignition() { if (mode === 'drive') { toggleIgnition(drive); paused = false; draw(); wake() } },
    /** Forward/reverse, only at rest (as in the sprite prototype). */
    toggleGear() { if (mode === 'drive' && isParked(drive, input.throttle)) { gear = -gear; draw() } },
    reset() { if (mode === 'drive') { pose = { x: 0, z: 0, heading: 180 }; drive.speed = 0; distance = 0; steer = 0; trail.length = 0; draw(); wake() } },
    setPaused(on) { if (mode === 'drive') { paused = !!on; if (paused) { release(); stop() } draw(); wake() } },
    inspect: () => ({ ready, mode, angle, heading: ready ? current().heading : null, pose: { ...pose }, speed: drive.speed, engine: drive.phase, gear,
      steer, turning, rolling, phase, lights, brake: brakeLamp, compare, frame: canvas.dataset.labFrame }),
    dispose() {
      if (disposed) return
      disposed = true; abort.abort(); stop(); observer?.disconnect()
      canvas.removeEventListener('pointerdown', down); canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerup', up); canvas.removeEventListener('pointercancel', up)
      canvas.removeEventListener('keydown', key); canvas.removeEventListener('keyup', keyup); canvas.removeEventListener('blur', release)
      document.removeEventListener('visibilitychange', visibility)
      scratch.width = scratch.height = 0; canvas.width = canvas.height = 0
      atlas = roll = states = ghost = manifest = null
    },
  }
  if (process.env.NODE_ENV !== 'production') canvas.__graphite3d = api
  return api
}
