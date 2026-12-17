// Graphite 3D lab (/dev/graphite-3d, development only): a review stage for
// vehicle packs rendered in Blender by the graphite-3d pipeline. It is not the
// Garage and shares none of its state; it reuses the Garage's stage geometry
// (ground hairline, zoom rule, same-plane scale) and the 993's driving
// dynamics, so a pack reviewed here can be promoted into the Garage's `views`
// contract without re-scaling.
//
//   assets      manifest + atlases (views, wheels, lamps, body), decoded once on
//               mount into pixel arrays; the approved 993 side sprite only when
//               comparison is first used
//   orientation a continuous angle; the nearest pre-rendered heading is painted,
//               never warped (as vehicle-orientation.mjs requires)
//   compose     per frame at native size, on the CPU (compose.mjs): base view,
//               wheel tiles (rear axle by roll phase; front axle by steer angle
//               and roll phase; at every heading), lamp tiles, then suspension:
//               every sprung body pixel moves by its own heave + pitch + roll
//               displacement from the pack's body map; wheels stay planted
//   modes       inspect: turn, roll, preview lamp, steer and body states in place
//               drive:   ground-plane bicycle model; speed, pitch and engine
//                        heave from the 993's DYNAMICS.advance unchanged, at its
//                        fixed step; body roll from lateral acceleration (lab)
//   lifecycle   requestAnimationFrame only while something moves; stops when
//               hidden; dispose releases canvases, listeners and the clock.

import { DYNAMICS, FIXED_STEP, initialDrive, toggleIgnition, isParked } from '../garage/vehicle-dynamics.mjs'
import { crop, writeChanged, writeOpaque, displacement, suspend } from './compose.mjs'

// Vehicles the lab can load: one Graphite 3D pack each, served from public/graphite-3d/<id>/.
export const VEHICLES = Object.freeze([
  Object.freeze({ id: '930-turbo', label: '930 Turbo', pack: '/graphite-3d/930-turbo/' }),
  Object.freeze({ id: '993-carrera-s', label: '993 Carrera S', pack: '/graphite-3d/993-carrera-s/' }),
  Object.freeze({ id: '993-turbo', label: '993 Turbo', pack: '/graphite-3d/993-turbo/' }),
  Object.freeze({ id: '993-turbo-el0', label: '993 Turbo · 0°', pack: '/graphite-3d/993-turbo-el0/' }),
])
const DEFAULT_PACK = VEHICLES[0].pack
const COMPARE = { url: '/garage/993-turbo/parked.png', anchor: [181, 126], samePlane: 0.5 }
const TURN_DEG_PER_S = 30, REV_PER_S = 1.25, DRAG_DEG_PER_PX = 0.6
const MAX_STEER = 30, TRAIL = 90, EDGE_SCRUB = 2.5
// Drive handling (lab-side steering; the 993 dynamics are longitudinal only). The stage's car is
// slow for its size (about 130 px/s against a 186 px wheelbase), so true geometry turns lazily.
//   kinematic   bicycle model at the real geometry: 30° lock, real wheelbase, steering rate 8/s
//   responsive  the same model on a quicker rack, with the path `gain` times tighter than the geometry
//   arcade      held steer sets a yaw rate (deg/s), reached by `rollIn` px/s, whatever the speed
// `lead` (s) picks the rendered view ahead along the yaw rate, so the 10° steps keep up with the turn.
export const HANDLING = Object.freeze({
  kinematic: Object.freeze({ rate: 8, gain: 1, lead: 0 }),
  responsive: Object.freeze({ rate: 16, gain: 2, lead: .08 }),
  arcade: Object.freeze({ rate: 16, yaw: 80, rollIn: 30, lead: .08 }),
})
export const DEFAULT_HANDLING = 'responsive'
// Body roll (lab-side; the 993 dynamics have no lateral model): px at the body
// side per px/s² of lateral acceleration, its limit, and its settling rate.
const ROLL_GAIN = .017, ROLL_MAX = 2, ROLL_RATE = 6
// Inspect previews at the dynamics' own limits (pitch is clamped to ±1.5 there).
export const BODY_PRESETS = Object.freeze({ rest: {}, accelerate: { pitch: 1.5 }, brake: { pitch: -1.5 }, 'left turn': { roll: ROLL_MAX }, 'right turn': { roll: -ROLL_MAX } })
const dyn = DYNAMICS['993-turbo']

const mod = (n, m) => ((n % m) + m) % m
const clamp = (n, a, b) => Math.max(a, Math.min(b, n))
const angleGap = (a, b) => Math.abs(mod(a - b + 180, 360) - 180)
const rad = d => d * Math.PI / 180

/** Pixel array of a decoded image ({data, width, height}). */
function pixels(image) {
  const c = document.createElement('canvas'); c.width = image.naturalWidth; c.height = image.naturalHeight
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(image, 0, 0)
  const d = g.getImageData(0, 0, c.width, c.height); c.width = c.height = 0
  return { data: d.data, width: d.width, height: d.height }
}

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
  return arcStep(pose, ds, -ds / wheelbase * Math.tan(rad(steerDeg)))
}
/** Move `ds` along an arc that turns the heading by `turn` radians (Garage convention). */
export function arcStep(pose, ds, turn) {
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
  let disposed = false, ready = false, error = '', manifest = null, px = null, ghost = null
  let angle = 180, turning = false, rolling = false, compare = false, phase = 0
  let handling = DEFAULT_HANDLING, yawRate = 0
  let lights = false, brakeLamp = false, steer = 0, bodyPreset = 'rest', bodyRoll = 0, suspended = false
  let mode = 'inspect', paused = false, gear = 1, drive = initialDrive(), pose = { x: 0, z: 0, heading: 180 }, distance = 0, acc = 0
  const input = { throttle: 0, brake: 0, left: 0, right: 0 }, trail = []
  let frame = 0, last = 0, lastStatus = '', view = { width: 0, height: 0, dpr: 1, zoom: 2 }
  const scratch = document.createElement('canvas'), sctx = scratch.getContext('2d')
  const crops = new Map(), buf = { size: 0 }

  const current = () => nearestView(manifest.views.list, mode === 'drive' ? pose.heading + yawRate * HANDLING[handling].lead : angle)
  const wheelsOf = v => manifest.wheels?.views?.[String(v.heading)] ?? null
  const steerAngles = () => (manifest?.wheels?.steers ?? []).filter(s => s !== 0)
  const wheelbase = () => manifest.displayScale.wheelbasePx ?? 186
  // Stage depth foreshortening follows the pack's camera; an eye-level (0°) pack has none, so the stage keeps
  // the default 10° plane there (the car still moves in depth; only its art is level).
  const depth = () => Math.sin(rad(manifest.camera.elevationDeg || 10))

  function measure() {
    const r = canvas.getBoundingClientRect(), width = Math.round(r.width), height = Math.round(r.height)
    if (!(width > 0 && height > 0)) return false
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    // The Garage's stage rule: at zoom 2 a same-plane 0.5 vehicle is drawn at native size.
    view = { width, height, dpr, zoom: Math.min(2, width * .84 / (540 * .4)) }
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) { canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr) }
    return true
  }

  // Base and body crops per heading, decoded once.
  function cropsOf(v) {
    let c = crops.get(v.heading)
    if (!c) { c = { base: crop(px.views, v.rect), body: px.body ? crop(px.body, v.rect) : null }; crops.set(v.heading, c) }
    return c
  }
  function suspension() {
    if (mode === 'drive') return { heave: drive.heave, pitch: drive.pitch * gear, roll: bodyRoll }
    return BODY_PRESETS[bodyPreset] ?? {}
  }

  // Compose the current view at native size into the scratch canvas. Returns the painted layer names.
  function compose(v) {
    const [, , W, H] = v.rect, layers = [], n = W * H, { base, body } = cropsOf(v)
    if (buf.size < n) Object.assign(buf, { size: n, a: new Uint8ClampedArray(n * 4), b: new Uint8ClampedArray(n * 4), unsprung: new Uint8Array(n), disp: new Float32Array(n) })
    const out = buf.a.subarray(0, n * 4), unsprung = buf.unsprung.subarray(0, n)
    out.set(base); unsprung.fill(0)
    const wv = wheelsOf(v)
    if (wv) {
      const P = manifest.wheels.phases, k = Math.floor(phase) % P, s = nearestSteer(steerAngles(), steer)
      for (const id of [wv.rear[k], wv.front[String(s)][k]]) if (id >= 0) writeChanged(out, base, W, px.wheels, manifest.wheels.tiles[id], unsprung)
      layers.push(`wheels_${s}_${k}`)
    }
    const key = String(v.heading)
    const lamp = state => { const e = manifest.lamps?.states?.[state]?.[key]; if (e) { writeOpaque(out, W, px.lamps, manifest.lamps.tiles[e.tile]); layers.push(state) } }
    if (lights) lamp('head')
    if (brakeLamp) lamp('brake'); else if (lights) lamp('tail')
    let painted = out
    const sus = suspension(), b = manifest.body
    const disp = body && (sus.heave || sus.pitch || sus.roll) &&
      displacement(body, W, H, sus, { longHalf: b.longHalf, latHalf: b.latHalf, ppu: b.nativePxPerUnit, cosEl: Math.cos(rad(manifest.camera.elevationDeg)) }, unsprung, buf.disp.subarray(0, n))
    suspended = !!disp
    if (disp) { painted = suspend(out, buf.b.subarray(0, n * 4), disp, W, H); layers.push('body') }
    if (scratch.width !== W || scratch.height !== H) { scratch.width = W; scratch.height = H }
    sctx.putImageData(new ImageData(painted.slice(0, n * 4), W, H), 0, 0)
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
  function depthRange() { const s = manifest.displayScale.samePlane * view.zoom; return [-(view.height - 120) / s / depth(), 46 / s / depth() * .6] }
  function inBounds(p) {
    const s = manifest.displayScale.samePlane * view.zoom, v = nearestView(manifest.views.list, p.heading), g = v.ground ?? v.anchor
    const half = view.width / 2 / s - 4, [far, near] = depthRange()
    return p.x - g[0] >= -half && p.x + v.rect[2] - g[0] <= half && p.z <= near && p.z >= far
  }
  // Start mid-depth, so a turn toward the viewer has as much room as one away from it.
  const startPose = heading => { const [far, near] = depthRange(); return { x: 0, z: Math.round((far + near) / 2), heading } }
  function driveFixed(dt) {
    const H = HANDLING[handling], target = (input.left - input.right) * MAX_STEER
    steer += (target - steer) * (1 - Math.exp(-dt * H.rate))
    if (Math.abs(steer) < .05 && !target) steer = 0
    const before = drive.speed
    dyn.advance(drive, dt, { throttle: input.throttle, brake: input.brake })
    const ds = (before + drive.speed) * .5 * dt * gear
    yawRate = 0
    if (ds) {
      // + steer turns toward the car's left: forward, that lowers the Garage heading.
      const turn = H.yaw ? -Math.sign(ds) * steer / MAX_STEER * rad(H.yaw) * Math.min(1, drive.speed / H.rollIn) * dt
        : -ds / (wheelbase() / H.gain) * Math.tan(rad(steer))
      const next = arcStep(pose, ds, turn)
      yawRate = turn * 180 / Math.PI / dt
      // At the stage edge the car keeps turning and slides along it, scrubbing speed; boxed in, it stops.
      let moved = next
      if (!inBounds(next)) {
        moved = [{ ...next, z: pose.z }, { ...next, x: pose.x }].find(inBounds) ?? null
        if (moved) drive.speed *= Math.exp(-dt * EDGE_SCRUB)
      }
      if (!moved) { drive.speed = 0; yawRate = 0 }
      else {
        pose = moved; distance += ds
        const last = trail[trail.length - 1]
        if (!last || Math.hypot(last.x - pose.x, last.z - pose.z) > 6) { trail.push({ x: pose.x, z: pose.z }); if (trail.length > TRAIL) trail.shift() }
      }
    }
    // Wheel phase from distance: one period (72° for the 5-spoke wheel) spans `phases` frames.
    const Wh = manifest.wheels, R = Wh.rollingRadiusPx
    phase = Math.floor(mod(distance / (2 * Math.PI * R * Wh.periodDeg / 360), 1) * Wh.phases + 1e-9) % Wh.phases
    // Body roll from the lateral acceleration of the path actually driven: speed × yaw rate (px/s²).
    const lateral = -drive.speed * rad(yawRate) * gear
    bodyRoll += (clamp(lateral * ROLL_GAIN, -ROLL_MAX, ROLL_MAX) - bodyRoll) * (1 - Math.exp(-dt * ROLL_RATE))
    if (Math.abs(bodyRoll) < .002 && !lateral) bodyRoll = 0
    brakeLamp = input.brake > 0
  }
  const driveMoving = () => drive.phase !== 'off' || drive.speed > 0 || input.throttle || input.left || input.right || input.brake || steer !== 0 ||
    Math.abs(drive.pitch) > .001 || Math.abs(drive.heave) > .001 || bodyRoll !== 0

  // ── Clock: only while something moves ─────────────────────────────────
  const animating = () => ready && !document.hidden && !disposed &&
    (mode === 'drive' ? !paused && driveMoving() : turning || (rolling && !!wheelsOf(current())))
  function tick(now) {
    frame = 0
    const dt = Math.min(.1, last ? (now - last) / 1000 : 0); last = now
    if (mode === 'drive') {
      acc += dt
      while (acc >= FIXED_STEP) { driveFixed(FIXED_STEP); acc -= FIXED_STEP }
    } else {
      if (turning) angle = mod(angle - TURN_DEG_PER_S * dt, 360)
      if (rolling) phase = mod(phase + REV_PER_S * 360 / manifest.wheels.periodDeg * manifest.wheels.phases * dt, manifest.wheels.phases)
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
      steerAngles: ready ? steerAngles() : [], handling, handlings: Object.keys(HANDLING), rollAvailable: !!(v && wheelsOf(v)), body: bodyPreset, bodyPresets: Object.keys(BODY_PRESETS), suspended,
      lampsAvailable: !!manifest?.lamps, engine: drive.phase, gear, paused, speed: Math.round(drive.speed),
      reducedMotion: motion.matches, displayName: manifest?.displayName ?? '', version: manifest?.version ?? '',
      vehicleId: manifest?.vehicleId ?? '', credit: manifest?.source?.credit ?? '' }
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
      const names = { views: manifest.views.atlas, wheels: manifest.wheels?.atlas, lamps: manifest.lamps?.atlas, body: manifest.body?.atlas }
      const images = await Promise.all(Object.values(names).map(f => f ? decode(pack + f, abort.signal) : null))
      px = Object.fromEntries(Object.keys(names).map((k, i) => [k, images[i] && pixels(images[i])]))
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
    /** Inspect: preview the body at a suspension state (BODY_PRESETS). */
    setBody(preset) { if (mode === 'inspect' && preset in BODY_PRESETS) { bodyPreset = preset; draw() } },
    async setCompare(on) {
      compare = !!on
      if (compare && !ghost) try { ghost = await decode(COMPARE.url, abort.signal) } catch { compare = false }
      draw()
    },
    setMode(next) {
      if (!ready || next === mode || (next !== 'drive' && next !== 'inspect')) return
      stop(); release(); turning = rolling = false; steer = 0; brakeLamp = false; phase = 0; paused = false; bodyPreset = 'rest'; bodyRoll = 0; yawRate = 0
      if (next === 'drive') { pose = startPose(current().heading); drive = initialDrive(); distance = 0; trail.length = 0; gear = 1 }
      else angle = current().heading
      mode = next; draw(); canvas.focus({ preventScroll: true })
    },
    /** Drive controls: throttle, brake, left, right (held while on). */
    press(control, on) { if (mode !== 'drive' || !(control in input)) return; input[control] = on ? 1 : 0; if (on) paused = false; draw(); wake() },
    ignition() { if (mode === 'drive') { toggleIgnition(drive); paused = false; draw(); wake() } },
    /** Forward/reverse, only at rest (as in the sprite prototype). */
    toggleGear() { if (mode === 'drive' && isParked(drive, input.throttle)) { gear = -gear; draw() } },
    /** Drive: steering model (HANDLING). */
    setHandling(name) { if (name in HANDLING) { handling = name; draw() } },
    reset() { if (mode === 'drive') { pose = startPose(180); drive.speed = 0; distance = 0; steer = 0; bodyRoll = 0; yawRate = 0; trail.length = 0; draw(); wake() } },
    setPaused(on) { if (mode === 'drive') { paused = !!on; if (paused) { release(); stop() } draw(); wake() } },
    inspect: () => ({ ready, mode, angle, heading: ready ? current().heading : null, pose: { ...pose }, speed: drive.speed, handling, yawRate, engine: drive.phase, gear,
      steer, turning, rolling, phase, lights, brake: brakeLamp, compare, body: bodyPreset, suspension: suspension(), frame: canvas.dataset.labFrame }),
    dispose() {
      if (disposed) return
      disposed = true; abort.abort(); stop(); observer?.disconnect()
      canvas.removeEventListener('pointerdown', down); canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerup', up); canvas.removeEventListener('pointercancel', up)
      canvas.removeEventListener('keydown', key); canvas.removeEventListener('keyup', keyup); canvas.removeEventListener('blur', release)
      document.removeEventListener('visibilitychange', visibility)
      scratch.width = scratch.height = 0; canvas.width = canvas.height = 0
      px = ghost = manifest = null; crops.clear(); buf.size = 0; buf.a = buf.b = buf.unsprung = buf.disp = null
    },
  }
  if (process.env.NODE_ENV !== 'production') canvas.__graphite3d = api
  return api
}
