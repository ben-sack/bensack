import { scheduler as fixedStep } from '../world/scheduler.mjs'
import { createHeldInput } from '../playground/held-input.mjs'
import { DYNAMICS, FIXED_STEP, initialDrive, toggleIgnition, isParked, isAtRest } from './vehicle-dynamics.mjs'
import { mechanicsFor, initialMechanics, advanceMechanics, componentFrame, allClosed, setComponent } from './vehicle-mechanics.mjs'
import { resolveOrientation, rotationAvailable, availableHeadings, SIDE_HEADINGS } from './vehicle-orientation.mjs'
import { composeFrames, deform993, deformTacoma } from './vehicle-compose.mjs'

// Graphite Garage (/craft/playground/garage): one small runtime per mounted
// exhibit. It is independent of the Graphite world: no characters, no Home
// scheduler, no shared caches. Separation of concerns:
//   input        createHeldInput (held pedals; discrete commands as edges)
//   mechanics    vehicle-mechanics (door, tailgate; parked-only)
//   simulation   vehicle-dynamics (each vehicle's approved lab model, fixed step)
//   orientation  vehicle-orientation (heading → approved view; travel sign)
//   assets       per-vehicle bytes decoded on selection, fenced by a ticket
//   rendering    vehicle-compose (exact replacement) → native scratch → stage
//   lifecycle    one fixed-step scheduler; stops when the vehicle is at rest,
//                while hidden or paused; dispose releases everything.

export const VEHICLES = Object.freeze(['993-turbo', 'tacoma-2020'])
const ROOT = '/garage/'
const BINDINGS = Object.freeze({
  KeyW: 'throttle', ArrowUp: 'throttle', KeyS: 'brake', ArrowDown: 'brake',
  KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  KeyE: 'engine', KeyL: 'lights', KeyR: 'reset', Escape: 'pause',
})
const EDGES = ['left', 'right', 'engine', 'lights', 'reset', 'pause']
const abortError = () => Object.assign(new Error('Garage disposed'), { name: 'AbortError' })

function canvas2d(w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  return [c, c.getContext('2d', { willReadFrequently: true })]
}
async function decode(url, signal) {
  const image = new Image(); image.src = url
  await image.decode()
  if (signal.aborted) throw abortError()
  return image
}
// Decoded RGBA for byte composition (the approved labs read their images the same way).
function bytes(image) {
  const [c, g] = canvas2d(image.naturalWidth, image.naturalHeight)
  g.drawImage(image, 0, 0)
  const data = g.getImageData(0, 0, c.width, c.height)
  c.width = c.height = 0
  return data
}

async function loadVehicle(id, signal) {
  const response = await fetch(ROOT + id + '/manifest.json', { signal })
  if (!response.ok) throw Error('Unable to load ' + id)
  const manifest = await response.json()
  const url = file => ROOT + id + '/' + file
  const tacoma = id === 'tacoma-2020'
  const files = { base: manifest.base, atlas: manifest.patchAtlas, mask: manifest.suspension.mask,
    headlights: 'headlights.png', tail: 'tail.png', brake: 'brake.png', ...(tacoma ? { gate: manifest.tailgate.atlas } : {}) }
  const images = Object.fromEntries(await Promise.all(Object.entries(files).map(async ([k, f]) => [k, await decode(url(f), signal)])))
  const [W, H] = manifest.frameSize, outW = tacoma ? manifest.tailgate.frame[0] : W
  const mask = bytes(images.mask)
  const v = {
    id, manifest, tacoma, W, H, outW, parts: mechanicsFor(manifest),
    base: bytes(images.base).data, atlas: bytes(images.atlas),
    weights: Uint8Array.from({ length: W * H }, (_, i) => mask.data[i * 4]),
    composed: new Uint8ClampedArray(outW * H * 4), deformed: new Uint8ClampedArray(outW * H * 4),
    images: tacoma ? { headlights: images.headlights, tail: images.tail, brake: images.brake, gate: images.gate } : {},
    lights: {},
  }
  // The 993's lights are replacement patches at manifest positions.
  if (!tacoma) for (const k of ['headlights', 'tail', 'brake']) {
    const p = manifest.lightingPatches[k], d = bytes(images[k])
    if (d.width !== p.w || d.height !== p.h) throw Error('Invalid ' + k + ' patch dimensions')
    v.lights[k] = { rgba: d.data, x: p.x, y: p.y, w: p.w, h: p.h }
  }
  ;[v.scratch, v.scratchCtx] = canvas2d(outW, H)
  v.frame = new ImageData(v.composed, outW, H)
  v.bent = new ImageData(v.deformed, outW, H)
  return v
}

/**
 * @param {{canvas:HTMLCanvasElement, region?:()=>Element|null, onStatus?:(s:object)=>void, vehicle?:string}} options
 */
export function createGarage({ canvas, region = () => null, onStatus = () => {}, vehicle: initial = VEHICLES[0] }) {
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Error('Canvas is unavailable')
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  let disposed = false, ready = false, paused = false, loading = '', error = '', ticket = 0
  let abort = new AbortController()
  let id = VEHICLES.includes(initial) ? initial : VEHICLES[0], v = null
  let mode = 'inspect', drive = initialDrive(), mech = {}, lights = false, heading = SIDE_HEADINGS.left
  let view = { width: 0, height: 0, dpr: 1, zoom: 2 }
  let lastStatus = ''

  const input = createHeldInput({ bindings: BINDINGS, edges: EDGES, region,
    onEdge: command, onChange: () => wake() })

  // ── Commands (discrete; they request state, never move the vehicle) ─────
  function command(name) {
    if (disposed || !ready) return
    if (name === 'pause') return setPaused(!paused)
    if (name === 'reset') return reset()
    if (paused) return
    if (name === 'engine') toggleIgnition(drive)
    else if (name === 'lights') lights = !lights
    else if (name === 'left' || name === 'right') setDirection(name)
    wake(); draw(); status()
  }
  function setDirection(side) {
    // Direction changes only at rest: the side-profile sprite cannot pivot.
    if (!isParked(drive, input.held('throttle') ? 1 : 0)) return false
    const next = resolveOrientation(v.manifest, SIDE_HEADINGS[side])
    if (!next.supported) return false
    heading = next.heading
    return true
  }
  function reset() {
    drive = initialDrive(); mech = v ? initialMechanics(v.parts) : {}; lights = false; paused = false
    heading = SIDE_HEADINGS.left
    input.clear(); wake(); draw(); status()
  }

  // ── Simulation ─────────────────────────────────────────────────────────
  const pedals = () => {
    const driving = mode === 'drive' && !paused
    return { throttle: driving && input.held('throttle') && allClosed(mech) ? 1 : 0, brake: driving && input.held('brake') ? 1 : 0 }
  }
  function update(dt) {
    if (!ready || paused) return
    DYNAMICS[id].advance(drive, dt, pedals())
    advanceMechanics(mech, v.parts, dt)
  }
  const moving = () => !!v && Object.entries(mech).some(([k, s]) => Math.abs(s.goal * (v.parts[k].frames.length - 1) - s.position) > 1e-9)
  const active = () => ready && !paused && !document.hidden && !disposed &&
    (!isAtRest(drive) || moving() || (mode === 'drive' && (input.held('throttle') || input.held('brake'))))

  // ── Rendering ──────────────────────────────────────────────────────────
  function measure() {
    const r = canvas.getBoundingClientRect(), width = Math.round(r.width), height = Math.round(r.height)
    if (!(width > 0 && height > 0)) return false
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    // One stage zoom for every vehicle keeps their approved same-plane scales
    // comparable: at zoom 2 the 993 is drawn at its native pixel size.
    const zoom = Math.min(2, width * .84 / (540 * .4))
    view = { width, height, dpr, zoom }
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) { canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr) }
    return true
  }
  function paintVehicle() {
    const m = v.manifest, phase = DYNAMICS[id].wheelPhase(drive.distance)
    const wheel = v.tacoma ? 'wheel' + String(phase).padStart(2, '0') : m.animations.drive.frames[phase]
    const door = componentFrame(mech, v.parts, 'door')
    const braking = drive.brake > 0
    const suspension = !motion.matches
    if (v.tacoma) {
      composeFrames(v.composed, v.outW, v.base, m, v.atlas, [door, wheel])
      const g = v.scratchCtx
      g.putImageData(v.frame, 0, 0)
      if (lights) { g.drawImage(v.images.headlights, 0, 0); g.drawImage(v.images.tail, 0, 0) }
      if (braking) g.drawImage(v.images.brake, 0, 0)
      const gate = componentFrame(mech, v.parts, 'tailgate')
      for (const pid of gate ? m.tailgate.frames[gate].patches : []) {
        const { src: [x, y, w, h], dst: [dx, dy] } = m.tailgate.patches[pid]
        g.drawImage(v.images.gate, x, y, w, h, dx, dy, w, h)
      }
      if (suspension && Math.abs(drive.pitch) + Math.abs(drive.heave) > .02) {
        const a = g.getImageData(0, 0, v.outW, v.H)
        deformTacoma(a.data, v.deformed, v.weights, v.W, v.outW, v.H, drive.heave, drive.pitch)
        g.putImageData(v.bent, 0, 0)
      }
    } else {
      const replace = [...(lights ? [v.lights.headlights] : []), ...(braking ? [v.lights.brake] : lights ? [v.lights.tail] : [])]
      composeFrames(v.composed, v.outW, v.base, m, v.atlas, [door, wheel], replace)
      const h = suspension ? drive.heave : 0, p = suspension ? drive.pitch : 0
      if (h || p) { deform993(v.composed, v.deformed, v.weights, v.W, v.H, h, p, m.groundAnchor[0]); v.scratchCtx.putImageData(v.bent, 0, 0) }
      else v.scratchCtx.putImageData(v.frame, 0, 0)
    }
    return { door, wheel, phase }
  }
  function draw() {
    if (disposed) return
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height)
    if (!ready || !v) return
    const { width, height, dpr, zoom } = view, orientation = resolveOrientation(v.manifest, heading)
    const scale = v.manifest.displayScale.samePlane * zoom, ground = Math.round(height - 46) + .5
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    // A quiet ground: one hairline and world-anchored marks that pass beneath
    // the vehicle at exactly distance × scale (the lab's relative camera).
    ctx.strokeStyle = '#e2e2e2'; ctx.lineWidth = 1
    ctx.beginPath(); ctx.moveTo(0, ground); ctx.lineTo(width, ground); ctx.stroke()
    const spacing = 48 * zoom, dash = 9 * zoom
    const offset = ((-orientation.travel * drive.distance * scale) % spacing + spacing) % spacing
    ctx.beginPath()
    for (let x = offset - spacing; x < width; x += spacing) { ctx.moveTo(x, ground + 7); ctx.lineTo(x + dash, ground + 7) }
    ctx.stroke()
    const painted = paintVehicle()
    const [ax, ay] = v.manifest.groundAnchor
    // Same-scale pixels stay crisp; any other scale is filtered, never distorted.
    ctx.imageSmoothingEnabled = !Number.isInteger(scale * dpr)
    ctx.imageSmoothingQuality = 'high'
    ctx.translate(Math.round(width / 2), ground - .5)
    ctx.scale(orientation.mirror ? -scale : scale, scale)
    ctx.drawImage(v.scratch, -ax, -ay)
    canvas.dataset.garageFrame = painted.door + '|' + painted.wheel
    canvas.dataset.garagePhase = String(painted.phase)
    status()
    if (!active()) loop.stop()
  }

  const loop = fixedStep({ request: cb => requestAnimationFrame(cb), cancel: f => cancelAnimationFrame(f), update, draw, step: FIXED_STEP })
  function wake() { if (active()) loop.start() }

  // ── Status (coarse; React never receives per-frame state) ───────────────
  function status() {
    const parts = v ? Object.keys(v.parts) : []
    const parked = isParked(drive, pedals().throttle)
    const s = {
      ready, loading, error, vehicle: id, mode, paused, lights,
      engine: drive.phase, parked, moving: drive.speed > .01, throttling: !!pedals().throttle, braking: drive.brake > 0,
      parts: Object.fromEntries(parts.map(k => [k, mech[k]?.goal ? 'open' : 'closed'])),
      closed: allClosed(mech),
      direction: heading === SIDE_HEADINGS.right ? 'right' : 'left',
      headings: v ? availableHeadings(v.manifest) : [], rotation: !!v && rotationAvailable(v.manifest),
      displayName: v?.manifest.displayName ?? '',
    }
    const key = JSON.stringify(s)
    if (key !== lastStatus) { lastStatus = key; onStatus(s) }
  }

  // ── Selection ──────────────────────────────────────────────────────────
  async function select(next) {
    if (disposed || !VEHICLES.includes(next)) return false
    const mine = ++ticket
    abort.abort(); abort = new AbortController()
    loop.stop(); input.clear()
    // Retire the previous vehicle completely before the next arrives.
    if (v) { v.scratch.width = v.scratch.height = 0; v = null }
    id = next; ready = false; paused = false; loading = next; error = ''
    drive = initialDrive(); mech = {}; lights = false; heading = SIDE_HEADINGS.left
    draw(); status()
    try {
      const loaded = await loadVehicle(next, abort.signal)
      if (disposed || mine !== ticket) { loaded.scratch.width = loaded.scratch.height = 0; return false }
      v = loaded; mech = initialMechanics(v.parts)
    } catch (e) {
      if (disposed || mine !== ticket || e?.name === 'AbortError') return false
      loading = ''; error = 'This vehicle could not load. Try again, or reload the page.'; status(); return false
    }
    loading = ''; ready = true
    measure(); draw(); status()
    return true
  }
  function setPaused(value) {
    paused = !!value
    input.clear()
    if (paused) loop.stop(); else wake()
    draw(); status()
  }

  const visibility = () => { if (document.hidden) loop.stop(); else wake() }
  document.addEventListener('visibilitychange', visibility)
  const reduce = () => { draw(); status() }
  motion.addEventListener('change', reduce)
  const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => { if (measure()) draw() }) : null
  observer?.observe(canvas)
  measure()
  select(id)

  const api = {
    select,
    setMode(next) {
      if (!ready || !['inspect', 'drive'].includes(next) || next === mode) return
      mode = next; input.clear()
      // Driving needs every component closed; close them through their frames.
      if (mode === 'drive') for (const k of Object.keys(mech)) setComponent(mech, v?.parts ?? {}, k, false, true)
      wake(); draw(); status()
    },
    toggle(part) {
      if (!ready || paused || !mech[part]) return false
      const ok = setComponent(mech, v.parts, part, !mech[part].goal, isParked(drive, pedals().throttle))
      wake(); draw(); status(); return ok
    },
    command,
    setDirection(side) { if (ready && !paused && setDirection(side)) { draw(); status() } },
    press: (intent, pointer) => { if (ready && !paused) input.press(intent, pointer) },
    release: (intent, pointer) => input.release(intent, pointer),
    setPaused,
    reset() { if (ready) reset() },
    inspect: () => ({ ready, vehicle: id, mode, paused, drive: { ...drive }, mech: structuredClone(mech), lights, heading,
      scheduler: loop.running, frame: canvas.dataset.garageFrame, backing: { width: canvas.width, height: canvas.height } }),
    dispose() {
      if (disposed) return
      disposed = true; ticket++
      abort.abort(); loop.dispose(); input.dispose(); observer?.disconnect()
      document.removeEventListener('visibilitychange', visibility)
      motion.removeEventListener('change', reduce)
      if (v) { v.scratch.width = v.scratch.height = 0; v = null }
      canvas.width = 0; canvas.height = 0
    },
  }
  // Development inspection only (compile-time guarded, as canvas.__worldPreview).
  if (process.env.NODE_ENV !== 'production') canvas.__garage = api
  return api
}
