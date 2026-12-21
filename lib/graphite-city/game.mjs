// Graphite City: the runtime. One owner for the clock, input, physics, camera and rendering.
// Physics runs at a fixed 120 Hz and the renderer interpolates. The loop runs only while the
// page is visible and not paused; everything is released in dispose().

import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { createCity, cityObstacles, heightAt, placeAt, roadLine, KERB } from './city.mjs'
import { createShared, classTone, restyle, STYLES as DRAWN } from './graphite.mjs'
import { createPost, contactShadow } from './post.mjs'
import { createDaylight, TIMES, TIME_ORDER } from './daylight.mjs'
import { buildCityScene, carMaterials } from './scene.mjs'
import { STEP, createVehicleState, stepVehicle, createCollisionWorld } from './vehicle.mjs'
import { holdDrive, thumbInput } from './thumbstick.mjs'
import { VEHICLES, DEFAULT_VEHICLE, vehicleById, specFor, cameraScale, paintFor } from './vehicles.mjs'
import { progressionTimeline } from './progression.mjs'
import { chaseFraming } from './chase.mjs'
// Render styles: the drawn ones (graphite.mjs) and 'real' (real.mjs, loaded only when chosen).
const STYLES = [...DRAWN, 'real']
const clamp = (n, a, b) => Math.max(a, Math.min(b, n))
const damp = (rate, dt) => 1 - Math.exp(-rate * dt)
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
// The speed effect's look per style: [drawn streaks, blueprint streaks, wet smear, motion blur].
const FX_KIND = { graphite: [1, 0, 0, 0], ink: [1, 0, 0, 0], poster: [1, 0, 0, 0], blueprint: [0, 1, 0, 0], watercolour: [0, 0, 1, 0], 'watercolour-v2': [0, 0, 1, 0], clay: [0, 0, 0, .7], real: [0, 0, 0, 1] }
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a))

const CAMERAS = {
  chase: { dist: 6.4, height: 2.0, look: 1.0, ahead: 2.6, fov: 56, lag: 7 },
  far: { dist: 13, height: 5.6, look: .8, ahead: 4, fov: 46, lag: 5 },
  low: { dist: 4.6, height: .85, look: .75, ahead: 3, fov: 62, lag: 10 },
}
const CAMERA_ORDER = ['chase', 'far', 'low']

/**
 * @param {{ canvas: HTMLCanvasElement, onStatus?: (s: object) => void, reducedMotion?: boolean, vehicle?: string, paint?: string, style?: string }} opts
 *   `paint` and `style` are development explorations; the defaults are the approved look.
 *   The journey (lib/graphite-journey) embeds the City: `manual` hands the clock to its scheduler
 *   (no requestAnimationFrame of the City's own until `setManual(false)`), `autofocus: false` leaves
 *   the focus alone on load, and `onTakeover` reports the visitor taking the wheel from the autopilot.
 *   `aa` anti-aliases the finished frame (FXAA). With the defaults the City behaves exactly as before.
 */
export function createGraphiteCity({ canvas, onStatus = () => {}, reducedMotion = false, vehicle = DEFAULT_VEHICLE, paint = null, style = 'graphite', manual = false, autofocus = true, onTakeover = () => {}, aa = false }) {
  let disposed = false, raf = 0, last = 0, acc = 0, userPaused = false, hidden = document.hidden, lost = false
  // Embedding (journey): an autopilot (car, simTime) → input evaluated every fixed step, the simulated
  // time since the last `place`, whether user input may take over, and a camera rig blended with the chase.
  let onFrame = null, autopilot = null, simTime = 0, takeoverAllowed = false, rig = null, drama = 0, forceFx = false, lastSync = null
  const status = { loading: true, ready: false, paused: false, speed: 0, place: null, camera: 'chase', error: null, gear: 'D', time: 'day', vehicle: null, vehicleLoading: null, vehicleError: null, paint: null, paints: [], style: 'graphite', styles: STYLES }
  let statusDirty = true, statusAt = 0
  const emit = (patch = {}) => { Object.assign(status, patch); statusDirty = true }

  // Renderer
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false })
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  const shared = createShared()
  const post = createPost(renderer, { line: 1, fogNear: 90, fogFar: 520 })
  post.setAA(aa) // off by default: the approved frames are exactly as they were

  // World
  const city = createCity()
  const built = buildCityScene(city, shared, { shadowSize: renderer.capabilities.maxTextureSize >= 4096 ? 4096 : 2048 })
  const { scene } = built
  const camera = new THREE.PerspectiveCamera(56, 1, .1, 4000)
  scene.add(camera)
  const collision = createCollisionWorld(cityObstacles(city))
  // Time of day; street lamps light from under their heads (the lamp arm reaches 1.75 m out).
  const daylight = createDaylight({ built, shared, post, lampHeads: city.lights.map(l => [l.x + Math.cos(l.facing) * 1.75, KERB + 6.2, l.z - Math.sin(l.facing) * 1.75]) })

  // Car: one of VEHICLES (vehicles.mjs). Everything car-specific (handling, hubs, footprint,
  // collision circles, headlamp, camera framing) comes from its manifest and entry.
  let entry = vehicleById(vehicle), spec = specFor(entry), framing = cameraScale(null), headlamp = entry.headlamp
  const car = createVehicleState(city.spawn), prev = { x: car.x, z: car.z, yaw: car.yaw }
  const carRoot = new THREE.Group(), bodyPivot = new THREE.Group(), bodyOffset = new THREE.Group()
  carRoot.add(bodyPivot); bodyPivot.add(bodyOffset)
  scene.add(carRoot)
  const wheels = {}, wheelRate = {} // per wheel: the manifest's (front) tyre radius rescaled to its own hub height
  let carMats = null, lampMats = [], carBox = null, contact = null
  const visual = { y: 0, yV: 0, grade: 0 }

  // One load at a time: a newer request aborts the older one, and dispose aborts whatever is in
  // flight. The current car stays on the road until its replacement has parsed, then swaps whole.
  const loader = new GLTFLoader()
  let loading = null, loadSeq = 0
  function loadVehicle(id) {
    const next = VEHICLES[id]
    if (!next || disposed) return
    loading?.abort(); const ctl = loading = new AbortController(), seq = ++loadSeq
    emit({ vehicleLoading: id, vehicleError: null })
    const fetchOk = url => fetch(url, { signal: ctl.signal }).then(r => { if (!r.ok) throw Error(url + ' ' + r.status); return r })
    const parseGlb = buffer => new Promise((resolve, reject) => loader.parse(buffer, next.asset, resolve, reject))
    Promise.all([fetchOk(next.asset + 'manifest.json').then(r => r.json()), fetchOk(next.asset + 'car.glb').then(r => r.arrayBuffer()).then(parseGlb)]).then(([manifest, gltf]) => {
      if (disposed || seq !== loadSeq) { disposeObject(gltf.scene); return }
      loading = null
      installVehicle(next, manifest, gltf)
      emit({ loading: false, ready: true, vehicle: next.id, vehicleLoading: null, paints: next.paints.map(p => ({ id: p.id, name: p.name })) })
      if (autofocus) canvas.focus({ preventScroll: true }) // keys act on the canvas, so it starts focused
      kick()
    }).catch(err => {
      if (disposed || seq !== loadSeq) return
      loading = null
      if (status.ready) emit({ vehicleLoading: null, vehicleError: `The ${next.label} could not load.` })
      else emit({ loading: false, error: 'The car could not load.' })
      console.error(err)
    })
  }
  function clearVehicle() {
    for (const k of Object.keys(wheels)) { carRoot.remove(wheels[k]); disposeObject(wheels[k]); delete wheels[k] }
    for (const node of [...bodyOffset.children]) { bodyOffset.remove(node); disposeObject(node) }
    if (contact) { carRoot.remove(contact.mesh); contact.dispose(); contact = null }
    carBox = null
  }
  function installVehicle(next, manifest, gltf) {
    clearVehicle()
    entry = next; spec = specFor(next, manifest); framing = cameraScale(manifest); headlamp = next.headlamp
    bodyPivot.position.y = next.pivot; bodyOffset.position.y = -next.pivot
    // Lamps light in the car's bands; on cars whose opaque lenses cover the buckets, the lenses light too.
    carMats ??= carMaterials(shared)
    for (const m of [carMats.lights, carMats.lens]) { const u = m.userData.graphite; u.uHead.value = u.uBrake.value = 0 }
    lampMats = next.litLens ? [carMats.lights, carMats.lens] : [carMats.lights]
    const lb = next.lampBands; for (const m of lampMats) m.userData.graphite.uLampBand.value.set(lb.headZ, lb.headY, lb.brakeZ, lb.brakeX)
    const lu = carMats.lens.userData.graphite; lu.uLensGlow.value = next.litLens ? 1 : 0; lu.uHeadC.value.set(headlamp[0], headlamp[1], headlamp[3])
    const root = gltf.scene.getObjectByName(next.root) ?? gltf.scene.getObjectByName('wheel_FL')?.parent ?? gltf.scene
    for (const node of [...root.children]) {
      if (/^wheel_/.test(node.name)) {
        const k = node.name.slice(6); node.rotation.order = 'YXZ'; wheels[k] = node; carRoot.add(node)
        const hub = manifest.hubs[node.name]?.[1], front = ((manifest.hubs.wheel_FL?.[1] ?? hub) + (manifest.hubs.wheel_FR?.[1] ?? hub)) / 2
        wheelRate[k] = hub && front ? front / hub : 1
      } else bodyOffset.add(node)
    }
    carRoot.traverse(o => {
      if (!o.isMesh) return
      const old = o.material, key = String(old.name).replace(/\.\d+$/, '')
      o.material = carMats[key] ?? carMats.body; old.dispose?.()
      o.castShadow = true; o.receiveShadow = true
    })
    carRoot.updateMatrixWorld(true); carBox = new THREE.Box3().setFromObject(bodyOffset)
    contact = contactShadow({ ...manifest.extents, width: next.bodyWidth, hubs: Object.values(manifest.hubs) }); carRoot.add(contact.mesh)
    dressed = 'graphite' // the new car wears its graphite materials until the next pass dresses it
    applyPaint(paintFor(next, paintId))
    // A new car starts at rest where the old one stood.
    Object.assign(car, createVehicleState({ x: car.x, z: car.z, yaw: car.yaw })); Object.assign(prev, { x: car.x, z: car.z, yaw: car.yaw })
    setHeadlights(headlights)
  }
  loadVehicle(entry.id)

  // Paint: the body's colour and its graphite reading (vehicles.mjs paints). Uniform values only,
  // so the default paint leaves the approved drawing exactly as it was.
  let paintId = paint
  function applyPaint(p) {
    if (!p || !carMats) return
    const t = { ...classTone('body'), ...p.tone }, m = carMats.body, u = m.userData.graphite
    u.uBase.value = t.base; u.uLift.value = t.lift; u.uGamma.value = t.gamma; u.uSpec.value = t.spec; u.uGrain.value = t.grain; u.uForm.value = t.form
    u.uAlbedo.value.set(...p.color); m.shininess = t.shininess
    real?.setPaint(p)
    paintId = p.id; emit({ paint: p.id }); kick()
  }

  // Render styles (development exploration). Every mesh drawn by graphite.mjs can wear a copy of
  // its material in another style (restyle) or its real-world counterpart (real.mjs); a pass dresses
  // the scene for its style. 'graphite' is the approved look: the original materials, untouched.
  // Styles blend through a sphere around the car (post.renderBlend); the progression demo drives
  // that blend from a timeline (progression.mjs).
  const LINE_STYLES = new Set(['ink', 'blueprint']) // no soft tone footprint in line-only styles
  const variants = new Map() // graphite material → Map(style → material)
  let dressed = 'graphite', real = null, realLoading = null
  function variantOf(base, name) {
    if (name === 'graphite') return base
    let byStyle = variants.get(base); if (!byStyle) variants.set(base, byStyle = new Map())
    let v = byStyle.get(name)
    if (!v) { v = name === 'real' ? real.materialFor(base) : restyle(base, name); byStyle.set(name, v) }
    if (v.isMeshPhongMaterial) v.shininess = base.shininess // paints set the original's gloss
    return v
  }
  function prepare(name) {
    if (dressed !== name) {
      scene.traverse(o => { if (!o.isMesh) return; const m = o.material, base = m?.userData?.gBase ?? (m?.userData?.graphite ? m : null); if (base) o.material = variantOf(base, name) })
      dressed = name
    }
    if (contact) contact.mesh.visible = !LINE_STYLES.has(name) && name !== 'real' // real: its shadows and occlusion ground the car
    if (name === 'real') real.enter(); else real?.exit()
  }
  // What is on screen: one style, or two blending (amount 0..1 within radius of the car).
  const view = { from: 'graphite', to: 'graphite', amount: 0, radius: 1e6, stack: null }
  const blendOrigin = new THREE.Vector3(), fixedOrigin = { on: false, x: 0, z: 0 }
  const usable = name => name !== 'real' || !!real?.ready
  let lastDrawn = 'graphite'
  function plan() {
    const { from, to, amount, radius, stack } = view
    // Several styles at once (the cascade): drawn as a stack while every style in it is ready.
    if (stack && amount > 0) { if ([from, ...stack.map(l => l.style)].every(usable)) return { stack, from }; return { single: usable(from) ? from : lastDrawn } }
    if (from === to || amount <= 0) return { single: usable(from) ? from : lastDrawn }
    if (amount >= 1 && radius >= 1e5) return { single: usable(to) ? to : usable(from) ? from : lastDrawn }
    if (!usable(from) || !usable(to)) return { single: usable(from) ? from : usable(to) ? to : lastDrawn }
    return { from, to, amount, radius }
  }
  const skyDir = new THREE.Vector3(), skipCar = [null, null], NO_SKIP = [null] // [contact, tyre marks]: filled below once made
  // The speed effect for this frame (post SPEED_FX): camera motion blur over half a frame's motion at
  // 60 Hz (a 180° shutter), growing in from ~65 km/h with the drama; the previous pose is the camera
  // carried back along the car's velocity and yaw rate by 1/60 s (deterministic: a scrub and play agree,
  // whatever the frame rate). Its accents follow the style around the camera (a blend's incoming style
  // takes over as its sphere passes the camera).
  const fxKind = [0, 0, 0, 0], prevVP = new THREE.Matrix4(), prevW = new THREE.Matrix4(), rotY = new THREE.Matrix4(), fxCar = new THREE.Vector3()
  const FX_DT = 1 / 60
  function speedFx(p) {
    const amount = forceFx ? .25 : reducedMotion ? 0 : drama * .5 * sm(18, 40, car.speed)
    if (amount <= .001) { post.setSpeedFx({ amount: 0 }); return }
    const set = (name, w) => { const k = FX_KIND[name] ?? FX_KIND.graphite; for (let i = 0; i < 4; i++) fxKind[i] += (k[i] - fxKind[i]) * w }
    fxKind.fill(0); set(p.single ?? p.from ?? lastDrawn, 1)
    if (p.stack) for (const l of p.stack) set(l.style, sm(8, 50, l.radius))
    else if (p.to) set(p.to, sm(8, 50, p.radius))
    camera.updateMatrixWorld()
    const sy = Math.sin(car.yaw), cy = Math.cos(car.yaw), vxW = car.vx * sy + car.vy * cy, vzW = car.vx * cy - car.vy * sy
    // Previous camera: rotated back about the vertical through its position by the yaw rate, moved back along the velocity.
    const e = camera.matrixWorld.elements, px = e[12], py = e[13], pz = e[14]
    rotY.makeRotationY(-car.r * FX_DT)
    prevW.copy(camera.matrixWorld); prevW.elements[12] = prevW.elements[13] = prevW.elements[14] = 0
    prevW.premultiply(rotY); prevW.setPosition(px - vxW * FX_DT, py, pz - vzW * FX_DT)
    prevVP.copy(prevW).invert().premultiply(camera.projectionMatrix)
    fxCar.set(carRoot.position.x, carRoot.position.y + .6, carRoot.position.z)
    post.setSpeedFx({ amount, kind: fxKind, camera, prevViewProj: prevVP, car: fxCar, time: simTime })
  }
  function draw() {
    // Painted skies turn with the view (css px of sky per radian of heading).
    camera.getWorldDirection(skyDir); post.uniforms.uSkyU.value = -Math.atan2(skyDir.x, skyDir.z) * width / 2 / Math.tan(Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * camera.aspect))
    const skip = contact ? (skipCar[0] = contact.mesh, skipCar) : NO_SKIP, p = plan() // reused: nothing allocated per frame here
    flushMarks()
    speedFx(p)
    if (p.single) { prepare(p.single); post.setStyle(p.single); post.render(scene, camera, skip); lastDrawn = p.single }
    else if (p.stack) {
      if (fixedOrigin.on) blendOrigin.set(fixedOrigin.x, 1, fixedOrigin.z); else blendOrigin.set(carRoot.position.x, carRoot.position.y + 1, carRoot.position.z)
      post.renderStack(scene, camera, skip, { base: p.from, layers: p.stack, origin: blendOrigin, prepare })
    } else {
      if (fixedOrigin.on) blendOrigin.set(fixedOrigin.x, 1, fixedOrigin.z); else blendOrigin.set(carRoot.position.x, carRoot.position.y + 1, carRoot.position.z)
      post.renderBlend(scene, camera, skip, { from: p.from, to: p.to, amount: p.amount, radius: p.radius, origin: blendOrigin, prepare })
    }
    real?.exit() // the real style's lights are its own for its pass only
  }
  function ensureReal() {
    if (real || realLoading || disposed) return
    emit({ styleLoading: 'real' })
    realLoading = import('./real.mjs').then(mod => {
      if (disposed) return
      real = mod.createRealStyle({ renderer, scene, built, shared, post, time: daylight.name, onReady: () => { if (prog.tl?.stages.includes('real')) prewarm(['real']); emit({ styleLoading: null }); kick() }, onError: err => { console.error(err); emit({ styleLoading: null, styleError: 'The real style could not load.' }) } })
      real.setPaint(paintFor(entry, paintId))
      kick()
    }).catch(err => { realLoading = null; console.error(err); emit({ styleLoading: null, styleError: 'The real style could not load.' }) })
  }
  const needs = (...names) => { if (names.includes('real')) ensureReal() }
  function setStyle(name) {
    if (!STYLES.includes(name)) return
    stopProgression(false)
    Object.assign(view, { from: name, to: name, amount: 0, radius: 1e6, stack: null }); fixedOrigin.on = false
    needs(name); emit({ style: name }); kick()
  }
  /** Blend two styles: `amount` 0..1 inside `radius` metres of the car (or of `origin` [x, z]). */
  function setStyleBlend(from, to, amount = 1, radius = 1e6, origin = null) {
    if (!STYLES.includes(from) || !STYLES.includes(to)) return
    stopProgression(false)
    Object.assign(view, { from, to, amount: Math.min(1, Math.max(0, amount)), radius: Math.max(0, radius), stack: null })
    fixedOrigin.on = !!origin; if (origin) { fixedOrigin.x = origin[0]; fixedOrigin.z = origin[1] }
    needs(from, to); emit({ style: amount >= .5 ? to : from }); kick()
  }

  const onePx = new Uint8Array(4), scrV = new THREE.Vector3(), scrW = new THREE.Vector3()
  /** The warm draws for `sequence`: each style alone, then each consecutive pair as a blend. */
  const warmPlan = sequence => [...sequence.map(n => [n, n]), ...sequence.slice(1).map((n, i) => [sequence[i], n]), ...(sequence.length > 2 ? [[sequence[0], 'stack']] : [])]
  /** Draw one style (a = b) or one blend once, then put the view back as it was. */
  function warmOne(a, b) {
    if (!usable(a) || (b !== 'stack' && !usable(b))) return
    const saved = { ...view }, savedFixed = { ...fixedOrigin }
    // 'stack': every later style at once in nested rings (the cascade's path), all through the mix ping-pong.
    if (b === 'stack') Object.assign(view, { from: a, to: a, amount: 1, radius: 40, stack: warmStack.map((style, i) => ({ style, radius: 160 / (i + 1) })) })
    else Object.assign(view, a === b ? { from: a, to: a, amount: 0, radius: 1e6, stack: null } : { from: a, to: b, amount: 1, radius: 40, stack: null })
    fixedOrigin.on = false
    draw()
    Object.assign(view, saved); Object.assign(fixedOrigin, savedFixed)
  }
  let warmStack = []
  function warmDraws(sequence) {
    warmStack = sequence.slice(1).filter(usable); for (const [a, b] of warmPlan(sequence)) warmOne(a, b)
    forceFx = true; warmOne(sequence[0], sequence[0]); forceFx = false // the speed effect's pass too
    // And every block's geometry: three.js uploads a mesh's buffers at its first draw, so a street first
    // seen mid-drive (the slide swings the camera round) cost a dropped frame (measured). One draw with
    // culling off uploads them all now.
    const culled = []
    scene.traverse(o => { if (o.isMesh && o.frustumCulled) { culled.push(o); o.frustumCulled = false } })
    warmOne(sequence[0], sequence[0])
    for (const o of culled) o.frustumCulled = true
  }
  /**
   * Warm `sequence` (the progression's stages) before it is needed, while nothing animates (the
   * journey does it during loading): load what it needs (the real style's sky), compile every
   * style's scene programs and the post passes in parallel (compileAsync), then make each first draw
   * (a style alone, each consecutive blend), so the link checks and GPU pipelines are done too.
   * Measured on an M2 with cold shader caches: doing this while the drawing played blocked it for
   * 0.2–1.8 s at a time (compiles still land on the main thread), so it belongs before playback.
   * Resolves true when every draw is made. See preloadStyles for why drawing matters.
   */
  async function warmStyles(sequence) {
    needs(...sequence)
    while (!disposed && !sequence.every(usable) && !status.styleError) await new Promise(r => setTimeout(r, 60))
    if (disposed) return false
    const names = sequence.filter(usable), was = dressed
    for (const n of names) { prepare(n); await renderer.compileAsync(scene, camera); if (disposed) return false }
    prepare(was); real?.exit()
    await post.compileAsync(names)
    if (disposed) return false
    warmDraws(names)
    return true
  }

  // The progression demo: a timeline drives the blend; scrub-able and replayable.
  const prog = { tl: null, t: 0, playing: false, emitted: 0 }
  function progressState() { return prog.tl ? { t: prog.t, duration: prog.tl.duration, playing: prog.playing, stages: prog.tl.stages, ...prog.tl.at(prog.t) } : null }
  function applyProgression() {
    const s = prog.tl.at(prog.t)
    Object.assign(view, { from: s.from, to: s.to, amount: s.amount, radius: s.radius, stack: s.stack ?? null }); fixedOrigin.on = false
  }
  // Compile a style's programs up front (one pause at the start, not a stall mid-morph).
  function prewarm(names) {
    const was = dressed
    for (const n of names) if (usable(n)) { prepare(n); renderer.compile(scene, camera) }
    prepare(was); real?.exit()
  }
  function playProgression({ start = 'blueprint', t = 0 } = {}) {
    prog.tl = progressionTimeline({ start }); prog.t = Math.min(Math.max(t, 0), prog.tl.duration); prog.playing = true
    needs(...prog.tl.stages); prewarm(prog.tl.stages); applyProgression(); emit({ progression: progressState() }); kick()
  }
  function seekProgression(t, { start, hold, morph, mode, cascade } = {}) {
    // `hold`/`morph` (s): another pace (the journey's speed control); `mode: 'cascade'` (with its
    // `cascade` length, s) the overlapping experiment; omitted, the demo's own.
    const paced = (hold !== undefined && hold !== prog.tl?.hold) || (mode !== 'cascade' && morph !== undefined && morph !== prog.tl?.morph)
      || (mode ?? 'steps') !== (prog.tl?.mode ?? 'steps') || (mode === 'cascade' && cascade !== prog.tl?.cascade)
    if (!prog.tl || (start && !prog.tl.stages.includes(start)) || paced) prog.tl = progressionTimeline({ start, hold, morph, mode, cascade })
    prog.t = Math.min(Math.max(+t || 0, 0), prog.tl.duration); prog.playing = false
    needs(...prog.tl.stages); applyProgression(); emit({ progression: progressState(), style: view.amount >= .5 ? view.to : view.from }); kick()
  }
  function stopProgression(notify = true) { if (!prog.tl) return; prog.tl = null; prog.playing = false; if (notify) emit({ progression: null }); else status.progression = null }
  function stepProgression(dt, now) {
    if (!prog.tl || !prog.playing) return false
    const next = prog.tl.at(prog.t + dt)
    if (!(next.amount > 0 && (!usable(next.from) || !usable(next.to)))) prog.t = Math.min(prog.tl.duration, prog.t + dt) // wait for the real style to arrive
    if (prog.t >= prog.tl.duration) prog.playing = false
    applyProgression()
    if (!prog.playing || now - prog.emitted > 100) { prog.emitted = now; emit({ progression: progressState(), style: view.amount >= .5 ? view.to : view.from }) }
    return true
  }
  if (style !== 'graphite') setStyle(style)

  // Input: keyboard, touch holds, gamepad, plus a dev override for captures.
  const keys = new Set(), holds = new Map()
  let override = null, steerKey = 0
  const GAME_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD'])
  function onKeyDown(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    if (GAME_KEYS.has(e.code)) { e.preventDefault(); keys.add(e.code); if (userPaused) setPaused(false); kick() }
    else if (e.code === 'KeyR' && !e.repeat) reset()
    else if (e.code === 'KeyC' && !e.repeat) cycleCamera()
    else if ((e.code === 'Escape' || e.code === 'KeyP') && !e.repeat) setPaused(!userPaused)
    else if (e.code === 'KeyH' && !e.repeat) setHeadlights(!headlights)
    else if (e.code === 'KeyT' && !e.repeat) cycleTime()
  }
  const onKeyUp = e => keys.delete(e.code)
  const onBlur = () => { keys.clear(); holds.clear() }
  // Keys act on the focused canvas only (as in the other labs), so Space and the arrows still work on the page's own buttons.
  canvas.addEventListener('keydown', onKeyDown); canvas.addEventListener('keyup', onKeyUp); canvas.addEventListener('blur', onBlur)

  function readInput(dt) {
    if (override) return override
    const k = c => keys.has(c), h = i => [...holds.values()].includes(i)
    let throttle = +(k('KeyW') || k('ArrowUp') || h('gas')), brake = +(k('KeyS') || k('ArrowDown') || h('brake'))
    const left = k('KeyA') || k('ArrowLeft') || h('left'), right = k('KeyD') || k('ArrowRight') || h('right')
    let handbrake = +(k('Space') || h('handbrake'))
    // Digital steering eases in and returns a little faster.
    const want = (left ? 1 : 0) - (right ? 1 : 0)
    steerKey += clamp(want - steerKey, -dt * (want ? 3.2 : 5), dt * (want ? 3.2 : 5))
    let steer = steerKey
    const pad = navigator.getGamepads?.()?.find(p => p && p.connected)
    if (pad) {
      const ax = pad.axes[0] ?? 0, dz = .12
      if (Math.abs(ax) > dz) steer = -Math.sign(ax) * ((Math.abs(ax) - dz) / (1 - dz)) ** 1.4
      throttle = Math.max(throttle, pad.buttons[7]?.value ?? 0); brake = Math.max(brake, pad.buttons[6]?.value ?? 0)
      handbrake = Math.max(handbrake, pad.buttons[0]?.pressed ? 1 : 0)
      padEdges(pad)
    }
    return thumbInput({ throttle, brake, steer, handbrake },holds,car)
  }
  const padPrev = {}
  function padEdges(pad) {
    for (const [i, fn] of [[3, cycleCamera], [8, reset], [9, () => setPaused(!userPaused)]]) {
      const p = !!pad.buttons[i]?.pressed
      if (p && !padPrev[i]) fn()
      padPrev[i] = p
    }
  }

  // Camera
  let camMode = 'chase', camYaw = car.yaw, orbit = { yaw: 0, pitch: 0, active: false, idle: 0 }
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), camWant = new THREE.Vector3(), tmpV = new THREE.Vector3()
  let camInit = false, fov = 56, shake = 0
  function cycleCamera() { camMode = CAMERA_ORDER[(CAMERA_ORDER.indexOf(camMode) + 1) % CAMERA_ORDER.length]; emit({ camera: camMode }); kick() }
  const drag = { id: null, x: 0, y: 0 }
  const onPointerDown = e => { if (e.pointerType === 'touch') return; drag.id = e.pointerId; drag.x = e.clientX; drag.y = e.clientY; orbit.active = true; canvas.setPointerCapture?.(e.pointerId); canvas.focus({ preventScroll: true }) }
  const onPointerMove = e => {
    if (drag.id !== e.pointerId) return
    orbit.yaw = wrap(orbit.yaw - (e.clientX - drag.x) * .006); orbit.pitch = clamp(orbit.pitch + (e.clientY - drag.y) * .004, -.25, .9)
    drag.x = e.clientX; drag.y = e.clientY; orbit.idle = 0; kick()
  }
  const onPointerUp = e => { if (drag.id === e.pointerId) { drag.id = null; orbit.active = false } }
  canvas.addEventListener('pointerdown', onPointerDown); canvas.addEventListener('pointermove', onPointerMove)
  canvas.addEventListener('pointerup', onPointerUp); canvas.addEventListener('pointercancel', onPointerUp)

  // Camera collision: pull in toward the car when a building is between.
  function rayToBuildings(from, to) {
    let tMin = 1
    const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z
    for (const b of city.buildings) {
      if (b.x1 < Math.min(from.x, to.x) - 1 || b.x0 > Math.max(from.x, to.x) + 1 || b.z1 < Math.min(from.z, to.z) - 1 || b.z0 > Math.max(from.z, to.z) + 1) continue
      let t0 = 0, t1 = tMin
      for (const [o, d, lo, hi] of [[from.x, dx, b.x0 - .4, b.x1 + .4], [from.y, dy, -1, b.h + .4], [from.z, dz, b.z0 - .4, b.z1 + .4]]) {
        if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) { t0 = 2; break } continue }
        let a = (lo - o) / d, c = (hi - o) / d; if (a > c) [a, c] = [c, a]
        t0 = Math.max(t0, a); t1 = Math.min(t1, c); if (t0 > t1) break
      }
      if (t0 <= t1 && t0 < tMin) tMin = t0
    }
    return tMin
  }

  function updateCamera(dt, x, y, z, yaw) {
    const C = CAMERAS[camMode], speed = car.speed
    // Follow the heading, leaning into a slide so the drift reads.
    const beta = car.speed > 3 ? Math.atan2(car.vy, Math.abs(car.vx)) : 0
    const target = (car.reversing && car.vx < -1 ? yaw : yaw + beta * .45)
    camYaw += wrap(target - camYaw) * damp(camInit ? 3.4 : 1e3, dt)
    if (!orbit.active) { orbit.idle += dt; if (orbit.idle > 1.2) { const k = damp(2.2, dt); orbit.yaw *= 1 - k; orbit.pitch *= 1 - k } }
    // Framing scales with the car (vehicles.mjs cameraScale).
    const cd = C.dist * framing.length, ch = C.height * framing.height, ca = C.ahead * framing.length
    // Framing with speed (chase.mjs): the City's own, plus a capped touch of drama (embedding option,
    // setDrama) past 30 m/s; under hard acceleration the chase also lags a little, so the car pulls away.
    const fr = chaseFraming(speed, drama, reducedMotion)
    const a = camYaw + orbit.yaw, dist = cd + fr.dist, height = ch + fr.height + orbit.pitch * cd * .8
    camLook.set(x + Math.sin(yaw) * ca, y + C.look * framing.height, z + Math.cos(yaw) * ca)
    camWant.set(x - Math.sin(a) * dist, y + height, z - Math.cos(a) * dist)
    // Pull in against buildings, measured from just above the car.
    tmpV.set(x, y + 1.4, z)
    const t = rayToBuildings(tmpV, camWant)
    if (t < 1) camWant.lerpVectors(tmpV, camWant, Math.max(.15, t * .92))
    const snap = !camInit
    const lag = C.lag * (1 - (reducedMotion ? 0 : .25 * drama * sm(3, 9, car.ax)))
    if (!camInit) { camPos.copy(camWant); camInit = true } else camPos.lerp(camWant, damp(lag, dt))
    camPos.y = Math.max(camPos.y, y + .35)
    camera.position.copy(camPos)
    // A very faint, low, deterministic rumble under hard acceleration and at the top (a function of the
    // simulated time, so captures repeat); none under reduced motion.
    if (drama > 0 && !reducedMotion) {
      const amp = drama * (sm(3, 9, Math.abs(car.ax)) * .01 + sm(32, 46, speed) * .004), q = simTime
      camera.position.x += amp * (Math.sin(q * 11.3) * .6 + Math.sin(q * 17.9 + 1.3) * .4)
      camera.position.y += amp * (Math.sin(q * 13.7 + .7) * .6 + Math.sin(q * 7.1 + 2.1) * .4)
    }
    if (shake > .001 && !reducedMotion) { camera.position.x += (Math.random() - .5) * shake; camera.position.y += (Math.random() - .5) * shake; shake *= Math.exp(-dt * 9) }
    camera.lookAt(camLook)
    // Portrait screens keep at least a 46° horizontal view so the street stays readable.
    const fovMin = 2 * Math.atan(Math.tan(23 * Math.PI / 180) / camera.aspect) * 180 / Math.PI
    const fovWant = Math.max(C.fov, fovMin) + fr.fov
    fov = snap && rig ? fovWant : fov + (fovWant - fov) * damp(3, dt)
    let fovOut = fov
    if (rig && rig.k < 1) fovOut = applyRig(x, y, z, yaw)
    if (Math.abs(camera.fov - fovOut) > .01) { camera.fov = fovOut; camera.updateProjectionMatrix() }
  }
  // The embedding's camera rig (journey): `pos`/`look` (world metres) and `fov` (vertical degrees) of
  // a matched camera, blended into the chase camera by `k` (0 = the rig, 1 = the chase). Position and
  // aim interpolate; the field of view follows so the car keeps a steadily changing size on screen
  // (its apparent size interpolates in log space), so the move reads as one dolly, not a zoom pop.
  const rigP = new THREE.Vector3(), rigL = new THREE.Vector3(), rigCar = new THREE.Vector3()
  // A rig given in the car's frame (`rel`: { pos, look } as [right, height, back] metres) is resolved
  // against the pose being drawn, so the car holds its pixel exactly whatever the step it is drawn at.
  const rigAbs = (p, x, z, yaw, out) => { const c = Math.cos(yaw), s = Math.sin(yaw); return out.set(x + p[0] * c + p[2] * s, p[1], z - p[0] * s + p[2] * c) }
  function applyRig(x, y, z, yaw) {
    const k = clamp(rig.k, 0, 1), tan = d => Math.tan(d * Math.PI / 360)
    rigCar.set(x, y + .6, z)
    if (rig.rel) rigAbs(rig.rel.pos, x, z, yaw, rigP); else rigP.set(...rig.pos)
    const d0 = rigP.distanceTo(rigCar), d1 = camera.position.distanceTo(rigCar)
    rigP.lerp(camera.position, k)
    if (rig.rel) rigAbs(rig.rel.look, x, z, yaw, rigL); else rigL.set(...rig.look)
    rigL.lerp(camLook, k)
    const d = rigP.distanceTo(rigCar), rfov = rig.rel ? rig.rel.fov : rig.fov, s0 = -Math.log(d0 * tan(rfov)), s1 = -Math.log(d1 * tan(fov))
    camera.position.copy(rigP); camera.lookAt(rigL)
    return Math.atan(Math.exp(-(s0 + (s1 - s0) * k)) / d) * 360 / Math.PI
  }

  // Car pose in the scene: interpolated position, kerb height, pitch over kerbs, wheels.
  let headlights = false
  function setHeadlights(on) { headlights = on; for (const m of lampMats) m.userData.graphite.uHead.value = on ? 1 : 0; shared.uHeadOn.value = on ? 1 : 0; kick() }
  function setTime(name, opts) { if (!TIMES[name]) return; daylight.set(name, opts); real?.setTime(name, opts); setHeadlights(TIMES[name].night > .5); emit({ time: name }); kick() }
  function cycleTime() { setTime(TIME_ORDER[(TIME_ORDER.indexOf(daylight.name) + 1) % TIME_ORDER.length]) }
  function placeCar(alpha, dt, input) {
    const x = prev.x + (car.x - prev.x) * alpha, z = prev.z + (car.z - prev.z) * alpha, yaw = prev.yaw + wrap(car.yaw - prev.yaw) * alpha
    const fx = Math.sin(yaw), fz = Math.cos(yaw), hf = heightAt(city, x + fx * spec.a, z + fz * spec.a), hr = heightAt(city, x - fx * spec.b, z - fz * spec.b)
    const yWant = (hf + hr) / 2, gradeWant = Math.atan2(hf - hr, spec.wheelbase)
    visual.yV += ((yWant - visual.y) * 260 - visual.yV * 26) * dt; visual.y += visual.yV * dt
    visual.grade += (gradeWant - visual.grade) * damp(18, dt)
    carRoot.position.set(x, visual.y, z); carRoot.rotation.set(0, yaw, 0)
    bodyPivot.rotation.set(car.pitch - visual.grade, 0, car.roll, 'YXZ')
    const steer = car.steer, spin = car.wheelSpin
    for (const [k, w] of Object.entries(wheels)) { w.rotation.set(spin * wheelRate[k], k[0] === 'F' ? steer : 0, 0) }
    // Low beams start at the headlamp lenses (car space [x, y, z]), aimed along the body.
    const [hx, hy, hz] = headlamp
    shared.uHeadPos.value.set(x + fx * hz, visual.y + hy, z + fz * hz); shared.uHeadSide.value.set(fz * hx, 0, -fx * hx)
    shared.uHeadDir.value.set(fx, -.07, fz).normalize()
    const braking = (car.reversing ? input.throttle : input.brake) > .05 || (car.reversing && car.vx < -.1) ? 1 : 0
    for (const m of lampMats) m.userData.graphite.uBrake.value = braking
    return { x, y: visual.y, z, yaw }
  }

  // Sun shadows cover what the camera sees: centred ahead of the car along the view.
  // The time of day follows the same view: night lamps nearest a point 20 m ahead.
  const viewDir = new THREE.Vector3(), focus = { x: 0, z: 0 }
  function followView(dt = 0) {
    camera.getWorldDirection(viewDir); const h = Math.hypot(viewDir.x, viewDir.z) || 1
    built.followSun(carRoot.position.x + viewDir.x / h * 45, carRoot.position.z + viewDir.z / h * 45)
    focus.x = carRoot.position.x + viewDir.x / h * 20; focus.z = carRoot.position.z + viewDir.z / h * 20
    return daylight.update(dt, { camera, focus })
  }

  function reset() {
    // Back to the nearest lane, square to the nearest street, at rest.
    const near = v => { let best = roadLine(0); for (let k = 0; k <= city.size.n; k++) if (Math.abs(v - roadLine(k)) < Math.abs(v - best)) best = roadLine(k); return best }
    const along = Math.abs(Math.sin(car.yaw)) > Math.abs(Math.cos(car.yaw)) ? 'x' : 'z'
    const yaw = along === 'x' ? (Math.sin(car.yaw) > 0 ? Math.PI / 2 : -Math.PI / 2) : (Math.cos(car.yaw) > 0 ? 0 : Math.PI)
    const lane = city.size.road / 4
    let x = car.x, z = car.z
    if (along === 'z') x = near(car.x) - Math.cos(yaw) * lane; else z = near(car.z) + Math.sin(yaw) * lane
    if (car.x > city.seawall - 4) { x = roadLine(city.size.n) - lane; z = clamp(car.z, roadLine(0) + 10, roadLine(city.size.n) - 10) }
    Object.assign(car, createVehicleState({ x, z, yaw })); Object.assign(prev, { x, z, yaw }); camYaw = yaw; camInit = false
    kick()
  }

  function setPaused(p) { userPaused = p; emit({ paused: p }); if (!p) kick() }

  // Places: a quiet caption on arrival.
  let placeId = null, placeCheck = 0
  function checkPlace(dt) {
    if ((placeCheck -= dt) > 0) return
    placeCheck = .25
    const p = placeAt(city, car.x, car.z), id = p?.id ?? null
    if (id !== placeId) { placeId = id; if (p) emit({ place: p.name, placeAt: performance.now() }) }
  }

  // Size and resolution: cap device pixels, back off if frames are slow.
  let pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5), width = 1, height = 1, slow = 0
  function resize() {
    const r = canvas.getBoundingClientRect(); width = Math.max(1, Math.round(r.width)); height = Math.max(1, Math.round(r.height))
    renderer.setPixelRatio(pixelRatio); renderer.setSize(width, height, false)
    post.setSize(width, height, pixelRatio)
    camera.aspect = width / height; camera.updateProjectionMatrix(); kick()
    // Resizing clears the canvas; in manual mode nothing else may draw until the embedding's next
    // frame (none while it is paused), so redraw the current pose now.
    if (manual && status.ready && !disposed) redraw()
  }
  const ro = new ResizeObserver(resize); ro.observe(canvas); resize()

  // Colour: graphite → colour through a sphere that grows from a point with a ragged edge.
  // A development preview of the capability; the moment itself is a design decision to come.
  const reveal = { target: 0, speed: 0 }
  function revealColor({ on = true, x = car.x, z = car.z, speed = 140 } = {}) {
    const u = shared
    if (on) { u.uRevealO.value.set(x, 1, z); u.uRevealR.value = 0; u.uColor.value = 1; reveal.target = 1; reveal.speed = speed }
    else { reveal.target = 0; reveal.speed = speed }
    emit({ color: on }); kick()
  }
  function stepReveal(dt) {
    const u = shared
    if (reveal.target === 1 && u.uRevealR.value < 2400) { u.uRevealR.value += dt * reveal.speed * (1 + u.uRevealR.value / 120); return true }
    if (reveal.target === 0 && u.uColor.value > 0) {
      // Withdraw toward the car, then switch off.
      u.uRevealO.value.set(car.x, 1, car.z); u.uRevealR.value = Math.min(u.uRevealR.value, 900) - dt * reveal.speed * 4
      if (u.uRevealR.value <= -u.uSoft.value) { u.uColor.value = 0; u.uRevealR.value = 1e6 }
      return true
    }
    return false
  }

  /** Draw the current pose again without advancing anything (dt 0: no camera or blend moves). */
  function redraw() {
    const pose = placeCar(acc / STEP, 0, lastInput)
    updateCamera(0, pose.x, pose.y, pose.z, pose.yaw); followView(0); real?.update(0, camera); draw()
  }

  // Loop
  let renderMs = 0, frames = 0, lastInput = { throttle: 0, brake: 0, steer: 0, handbrake: 0 }
  // A user input that takes the wheel from the autopilot (any drive key, pad or held touch control).
  const engaged = i => i.throttle > .05 || i.brake > .05 || i.handbrake > .05 || Math.abs(i.steer) > .05 || keys.size > 0 || holds.size > 0
  function takeOver() { autopilot = null; emit({ driver: 'visitor' }); onTakeover() }
  /** One fixed step: the autopilot's input when it drives, otherwise `input`. */
  // An autopilot may lift the governor for a scripted run (input.governor, m/s): the car's own spec
  // with that cap, made once per value. The visitor's driving always uses the car's spec.
  const governed = new Map(); let governedFor = null
  const specWith = g => { if (governedFor !== spec) { governed.clear(); governedFor = spec } let sp = governed.get(g); if (!sp) governed.set(g, sp = Object.freeze({ ...spec, governor: g })); return sp }
  function stepOnce(input) {
    prev.x = car.x; prev.z = car.z; prev.yaw = car.yaw
    const i = autopilot ? autopilot(car, simTime) : input
    stepVehicle(car, i.governor ? specWith(i.governor) : spec, i, collision); simTime += STEP
    if (car.contact > 2) shake = Math.max(shake, Math.min(.12, car.contact * .02))
    if (marks.on) markTyres(i)
    return i
  }

  // Tyre marks (embedding option, `setTyreMarks`): the rear tyres leave rubber where they slide (a slip
  // angle past ~6°, the handbrake) or spin up on a hard launch. Laid in the fixed step, so replays and
  // seeks lay the same marks; a ring of quads in one buffer, drawn in colour only (no lines), any style.
  const MARK_QUADS = 900
  const marks = (() => {
    const pos = new Float32Array(MARK_QUADS * 6 * 3), att = new Float32Array(MARK_QUADS * 6 * 2)
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage))
    geo.setAttribute('aMark', new THREE.BufferAttribute(att, 2).setUsage(THREE.DynamicDrawUsage))
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      vertexShader: 'attribute vec2 aMark; varying vec2 vM; void main() { vM = aMark; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec2 vM; void main() { float edge = 1.0 - smoothstep(0.55, 1.0, abs(vM.y)); gl_FragColor = vec4(vec3(0.07, 0.07, 0.075), vM.x * edge * 0.5); }',
    })
    const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = -1; mesh.name = 'tyre-marks'
    return { on: false, pos, att, geo, mat, mesh, next: 0, last: [null, null], dirty: false }
  })()
  scene.add(marks.mesh); skipCar[1] = NO_SKIP[0] = marks.mesh
  function clearMarks() { marks.pos.fill(0); marks.att.fill(0); marks.next = 0; marks.last = [null, null]; marks.dirty = true }
  function markTyres(input) {
    const beta = car.speed > 2 ? Math.abs(Math.atan2(car.vy, Math.abs(car.vx))) : 0
    const spin = (input.throttle ?? 0) > .9 && car.vx < 26 && car.ax > 4.5 ? .35 : 0
    const k = Math.max(input.handbrake && car.speed > 2 ? .9 : 0, clamp((beta - .1) / .25, 0, 1), spin)
    const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw), lx = Math.cos(car.yaw), lz = -Math.sin(car.yaw), half = .76
    for (let w = 0; w < 2; w++) {
      const side = w ? half : -half, px = car.x - fx * spec.b + lx * side, pz = car.z - fz * spec.b + lz * side
      const l = marks.last[w]
      if (k <= 0) { marks.last[w] = null; continue }
      if (!l) { marks.last[w] = [px, pz, k]; continue }
      const dx = px - l[0], dz = pz - l[1], len = Math.hypot(dx, dz)
      if (len < .3) continue
      const nx = -dz / len * .11, nz = dx / len * .11, q = marks.next, o = q * 18, a = q * 12, y = .02
      const v = [l[0] - nx, y, l[1] - nz, l[0] + nx, y, l[1] + nz, px + nx, y, pz + nz, l[0] - nx, y, l[1] - nz, px + nx, y, pz + nz, px - nx, y, pz - nz]
      marks.pos.set(v, o); marks.att.set([l[2], -1, l[2], 1, k, 1, l[2], -1, k, 1, k, -1], a)
      marks.next = (q + 1) % MARK_QUADS; marks.last[w] = [px, pz, k]; marks.dirty = true
    }
  }
  function flushMarks() { if (!marks.dirty) return; marks.geo.attributes.position.needsUpdate = true; marks.geo.attributes.aMark.needsUpdate = true; marks.dirty = false }
  /**
   * `sync` (manual mode): the simulated time to reach (seconds since `place`); the steps run until
   * just short of it and the remainder interpolates, so the embedding's clock and the car agree exactly.
   */
  function frame(now, sync = null) {
    raf = 0
    if (disposed || lost) return
    // Synced (an embedding's clock): the camera and effects move by the simulated time since the last
    // frame, so a scrub and live play draw the same frames; otherwise by the wall clock.
    const dt = sync !== null && lastSync !== null ? clamp(sync - lastSync, 0, .1) : last ? Math.min(.1, (now - last) / 1000) : 1 / 60
    last = now
    if (sync !== null) lastSync = sync
    const running = status.ready && !userPaused && !hidden
    if (running) {
      let input = readInput(dt)
      if (autopilot && takeoverAllowed && !override && engaged(input)) takeOver()
      if (sync === null) acc += dt; else acc = Math.max(0, sync - simTime)
      let n = 0
      while (acc >= STEP && (sync !== null || n < 12)) { input = stepOnce(input); acc -= STEP; n++ }
      lastInput = input
      if (sync === null && n === 12) acc = 0
      shared.uTime.value += dt
      checkPlace(dt)
    }
    const revealing = stepReveal(dt), progressing = stepProgression(dt, now)
    const t0 = performance.now()
    const pose = placeCar(running ? acc / STEP : 1, dt, running ? lastInput : override ?? lastInput) // paused: a dev capture's input holds
    updateCamera(dt, pose.x, pose.y, pose.z, pose.yaw)
    const shifting = followView(dt)
    real?.update(dt, camera)
    draw()
    renderMs = renderMs * .9 + (performance.now() - t0) * .1; frames++
    // Adaptive cost: sustained slow frames drop to 1×, then turn ambient occlusion off.
    if (running && dt > .024) {
      if ((slow += dt) > 2) {
        if (pixelRatio > 1) { pixelRatio = 1; resize(); slow = 0 } else if (post.uniforms.uAO.value > 0) { post.uniforms.uAO.value = 0; slow = 0 }
      }
    } else slow = Math.max(0, slow - dt * .5)
    if (statusDirty || now - statusAt > 125) {
      const speed = Math.round(car.speed * 3.6), gear = car.reversing ? 'R' : 'D'
      if (statusDirty || speed !== status.speed || gear !== status.gear) { status.speed = speed; status.gear = gear; onStatus({ ...status }) }
      statusDirty = false; statusAt = now
    }
    if (running || revealing || progressing || shifting || orbit.idle < 3 || Math.abs(orbit.yaw) > .001) kick()
    else last = 0
    if (onFrame && running) onFrame()
  }
  function kick() {
    // Manual (embedded): the embedding's scheduler draws; changes are only reported.
    if (manual) { if (statusDirty && !disposed) { statusDirty = false; onStatus({ ...status }) } return }
    if (!raf && !disposed && !lost && !hidden) raf = requestAnimationFrame(frame)
  }

  const onVisibility = () => { hidden = document.hidden; if (hidden) { cancelAnimationFrame(raf); raf = 0; last = 0; keys.clear() } else kick() }
  document.addEventListener('visibilitychange', onVisibility)
  const onLost = e => { e.preventDefault(); lost = true; cancelAnimationFrame(raf); raf = 0; emit({ error: 'The graphics context was lost; it will resume when restored.' }); onStatus({ ...status }) }
  const onRestored = () => { lost = false; last = 0; emit({ error: null }); resize(); kick() }
  canvas.addEventListener('webglcontextlost', onLost); canvas.addEventListener('webglcontextrestored', onRestored)

  kick()

  // Development-only inspection for captures and tuning.
  const api = {
    press(intent, id, value) {
      holdDrive(holds,intent,id,value,Math.atan2(camLook.x-camPos.x,camLook.z-camPos.z))
      if (userPaused) setPaused(false)
      kick()
    },
    release(intent, id) { holds.delete(id) },
    setPaint: id => applyPaint(paintFor(entry, id)), setStyle, setStyleBlend, playProgression, seekProgression, stopProgression: () => stopProgression(),
    cycleCamera, reset, setPaused, setVehicle: id => { if (VEHICLES[id] && id !== status.vehicleLoading && (id !== entry.id || !status.ready)) loadVehicle(id) }, togglePause: () => setPaused(!userPaused), setHeadlights: on => setHeadlights(on ?? !headlights), revealColor, cycleTime, setTime,
    focus: () => canvas.focus({ preventScroll: true }),
    // ── Embedding (journey) ──
    /** Manual mode: draw one frame now; `sync` is the simulated time (s since `place`) to reach. */
    frame: (now, sync = null) => frame(now, sync),
    /** Hand the clock back (false: the City's own loop runs from now) or take it (true). */
    setManual(on) { manual = !!on; lastSync = null; if (manual) { cancelAnimationFrame(raf); raf = 0 } else { last = 0; acc = 0; kick() } },
    /** Put the car at a state (City units: x, z, yaw, and optionally vx, vy, r, steer, wheelSpin); the camera starts afresh. */
    place(s) {
      Object.assign(car, createVehicleState({ x: s.x, z: s.z, yaw: s.yaw }))
      for (const k of ['vx', 'vy', 'r', 'steer', 'wheelSpin']) if (Number.isFinite(s[k])) car[k] = s[k]
      car.speed = Math.hypot(car.vx, car.vy)
      Object.assign(prev, { x: car.x, z: car.z, yaw: car.yaw }); camYaw = car.yaw; camInit = false; acc = 0; simTime = 0; lastSync = null
      visual.y = heightAt(city, car.x, car.z); visual.yV = 0; visual.grade = 0; shake = 0; clearMarks()
      orbit.yaw = orbit.pitch = 0; orbit.idle = 1e9
    },
    /** Advance the simulation by fixed steps up to `sync` seconds since `place`, without drawing (seeks). */
    advance(sync) {
      // The chase camera lags the car and widens its view with speed, so the camera a frame shows depends
      // on its history. A replay updates it at 60 Hz of simulated time from where it stands (from the
      // car's placing, on a seek back), exactly as live play does: a scrub and play show the same frame.
      let input = lastInput
      while (simTime + STEP <= sync + 1e-9) {
        const before = Math.floor(simTime * 60 + 1e-6)
        input = stepOnce(input)
        if (Math.floor(simTime * 60 + 1e-6) > before) updateCamera(1 / 60, car.x, heightAt(city, car.x, car.z), car.z, car.yaw)
      }
      acc = Math.max(0, sync - simTime); lastInput = input
      lastSync = sync // the replay brought the camera up to `sync`: the next frame adds nothing more
    },
    get simTime() { return simTime },
    /** The autopilot: (car, simTime) → input every fixed step, or null; `takeover` lets user input end it. */
    setAutopilot(fn, { takeover = false } = {}) { autopilot = fn; takeoverAllowed = !!takeover; emit({ driver: fn ? 'autopilot' : 'visitor' }); kick() },
    allowTakeover(on) { takeoverAllowed = !!on },
    setCameraRig(r) { rig = r }, // a rig ends at k = 1, where its view is the chase's own: nothing to hand over
    setAA(on) { post.setAA(!!on); kick() },
    /** Drama for a scripted run (0..1): camera pull-back, lag, rumble and the speed effect past ~95 km/h. 0 under reduced motion. */
    setDrama(k) { drama = reducedMotion ? 0 : clamp(+k || 0, 0, 1); kick() },
    /** Tyre marks on (laid from the next step) or off (and cleared). */
    setTyreMarks(on) { marks.on = !!on; if (!on) clearMarks(); kick() },
    /**
     * Load and warm styles ahead of their use (a pause now rather than a stall mid-drive); resolves
     * when done. `warm`: a sequence of styles (the progression's stages) drawn once each, and each
     * consecutive pair once as a blend, through the real pipeline: compiling is not enough, since the
     * post pass makes its composites, mix and style passes on first use, and three.js (with ANGLE on
     * Metal) finishes linking a program only when it is first drawn, which blocked a whole frame at
     * every morph (measured 283–700 ms each on an M2 with cold shader caches).
     */
    preloadStyles(names, { warm = null } = {}) {
      needs(...names)
      return new Promise(resolve => {
        const check = () => {
          if (disposed) return resolve(false)
          if (names.every(usable)) { prewarm(names); if (warm) warmDraws(warm); return resolve(true) }
          if (status.styleError) return resolve(false)
          setTimeout(check, 120)
        }
        check()
      })
    },
    warmStyles,
    /** Where the car's ground point is on screen (CSS px) and px per metre there, as last drawn (hand-over checks). */
    carScreen() {
      const o = carRoot.position, k = 1 / Math.max(1e-6, Math.tan(camera.fov * Math.PI / 360)) * height / 2
      scrV.copy(o).project(camera); const d = scrW.copy(o).applyMatrix4(camera.matrixWorldInverse).z
      return [(scrV.x + 1) / 2 * width, (1 - scrV.y) / 2 * height, k / Math.max(1e-6, -d)]
    },
    /** Wait (block) until the GPU has finished everything queued, e.g. warm draws before an animation starts. */
    finishGpu() { const gl = renderer.getContext(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, onePx) },
    get car() { return { x: car.x, z: car.z, yaw: car.yaw, speed: car.speed, vx: car.vx, vy: car.vy, r: car.r } },
    /** Sound (lib/graphite-sound): called after each running frame (own loop or synced), or null. */
    setOnFrame(fn) { onFrame = fn || null },
    /**
     * The car's audible state into `o` (no allocation): its motion, the input it was driven with (the
     * autopilot's or the visitor's), contact, where it is in the frame (pan −1..1, `near`: its length as
     * a fraction of the frame's width) and how real the style is (`fidelity`, 0 graphite … 1 real).
     */
    audioState(o, fidelityOf) {
      const i = lastInput
      o.speed = car.speed; o.vx = car.vx; o.vy = car.vy; o.ax = car.ax; o.slip = car.slip; o.contact = car.contact; o.reversing = car.reversing
      o.throttle = i.throttle ?? 0; o.brake = i.brake ?? 0; o.handbrake = i.handbrake ? 1 : 0
      camera.updateMatrixWorld()
      scrV.set(car.x, heightAt(city, car.x, car.z) + .6, car.z)
      const d = -scrW.copy(scrV).applyMatrix4(camera.matrixWorldInverse).z
      scrV.project(camera)
      o.pan = clamp(scrV.x, -1, 1)
      o.near = 4.3 / Math.max(.1, d) / Math.max(1e-6, Math.tan(camera.fov * Math.PI / 360)) / 2 * (height / width)
      o.fidelity = fidelityOf ? fidelityOf(view.from, view.to, view.amount) : 0
      return o
    },
    dispose,
  }
  if (process.env.NODE_ENV !== 'production') {
    canvas.__graphiteCity = {
      get car() { return { ...car } }, get spec() { return spec }, get vehicle() { return entry.id }, get framing() { return framing }, get headlamp() { return headlamp }, city, get carBox() { return carBox && { min: carBox.min.toArray(), max: carBox.max.toArray() } },
      get renderMs() { return renderMs }, get frames() { return frames }, get pixelRatio() { return pixelRatio },
      info: () => ({ ...renderer.info.render, programs: renderer.info.programs?.length, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures }),
      setInput: v => { override = v; kick() },
      teleport: (x, z, yaw = car.yaw) => { Object.assign(car, createVehicleState({ x, z, yaw })); Object.assign(prev, { x, z, yaw }); camYaw = yaw; camInit = false; kick() },
      // Advance the simulation deterministically (no rendering), e.g. to set up a capture.
      simulate: (seconds, input) => { const n = Math.round(seconds / STEP); for (let i = 0; i < n; i++) { prev.x = car.x; prev.z = car.z; prev.yaw = car.yaw; stepVehicle(car, spec, input, collision) } kick() },
      // Render one settled frame with the camera brought up to date (captures).
      settle: (frames = 90, input = override ?? lastInput) => { for (let i = 0; i < frames; i++) { placeCar(1, 1 / 60, input); updateCamera(1 / 60, carRoot.position.x, carRoot.position.y, carRoot.position.z, car.yaw) } followView(); real?.update(0, camera); draw() },
      orbit: (yaw, pitch = 0) => { orbit.yaw = yaw; orbit.pitch = pitch; orbit.idle = -1e9; kick() },
      setCamera: m => { camMode = m; emit({ camera: m }); kick() },
      uniforms: post.uniforms, shared, materials: built.materials, stats: built.stats, scene, renderer, revealColor,
      setTime: name => setTime(name, { instant: true }),
      // Mean GPU+CPU ms of n full renders (scene, normals/depth, AO, composite), for style costs.
      bench: (n = 30) => {
        const gl = renderer.getContext(), px = new Uint8Array(4), sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px) // a read waits for the GPU
        const once = () => { draw(); sync() }
        once(); const t0 = performance.now(); for (let i = 0; i < n; i++) once(); return (performance.now() - t0) / n
      },
      setStyle, setPaint: id => applyPaint(paintFor(entry, id)), setStyleBlend, playProgression, seekProgression, stopProgression: () => stopProgression(),
      get view() { return { ...view, plan: plan(), lastDrawn } }, get progression() { return progressState() }, get realReady() { return !!real?.ready }, get real() { return real?.inspect?.() ?? null },
      setColor: (amount, radius = 1e6) => { shared.uColor.value = amount; shared.uRevealR.value = radius; reveal.target = amount > 0 ? 1 : 0; kick() },
    }
  }

  function disposeObject(o) { o.traverse(n => { if (n.isMesh) { n.geometry?.dispose(); if (!carMats || !Object.values(carMats).includes(n.material)) n.material?.dispose?.() } }) }
  function dispose() {
    if (disposed) return
    disposed = true; onFrame = null; loading?.abort(); cancelAnimationFrame(raf)
    canvas.removeEventListener('keydown', onKeyDown); canvas.removeEventListener('keyup', onKeyUp); canvas.removeEventListener('blur', onBlur)
    document.removeEventListener('visibilitychange', onVisibility)
    canvas.removeEventListener('pointerdown', onPointerDown); canvas.removeEventListener('pointermove', onPointerMove)
    canvas.removeEventListener('pointerup', onPointerUp); canvas.removeEventListener('pointercancel', onPointerUp)
    canvas.removeEventListener('webglcontextlost', onLost); canvas.removeEventListener('webglcontextrestored', onRestored)
    ro.disconnect()
    disposeObject(carRoot)
    contact?.dispose()
    if (carMats) for (const m of Object.values(carMats)) m.dispose()
    for (const byStyle of variants.values()) for (const v of byStyle.values()) v.dispose()
    variants.clear(); real?.dispose(); marks.geo.dispose(); marks.mat.dispose()
    built.dispose(); post.dispose(); renderer.renderLists.dispose(); renderer.dispose(); renderer.forceContextLoss() // free the WebGL context now, not at GC
    delete canvas.__graphiteCity
  }
  return api
}
