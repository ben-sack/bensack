// Graphite journey (development only): Between Worlds hands over to Graphite City.
//
//   clock      one scheduler (this module's requestAnimationFrame) owns time from the first drawn
//              frame until the visitor is given the wheel: it seeks the Between Worlds lab (its own
//              clock never starts: `autoplay: false`) and draws the City in manual mode, synced to
//              the same clock. At the control beat the City's own loop takes over and this one
//              stops: one update owner at a time, never two loops.
//   loading    three.js, the City and the car load and the City is built, compiled for every style
//              of the progression and drawn once at the hand-over pose *before* the drawing starts,
//              so nothing heavy happens during the animation (building the City is one long task).
//   hand-over  at the cut (the lab's chase, settled) the City car takes the lab car's exact state
//              and the City camera the lab camera's exact pose (match.mjs); the drawing then opens
//              from the car outward (reveal), dissolves, or cuts. Both render only for that window;
//              then the lab is disposed (its canvases zeroed, its pixels and atlases released).
//   City       the autopilot drives on; the camera eases from the matched long lens into the City's
//              chase; the progression plays (graphite → blueprint → clay → watercolour → real); then
//              the wheel is offered. Takeover is any drive input after the camera arrives.
//   lifecycle  pauses when hidden; never autoplays under reduced motion; seeks are exact (the lab's
//              timeline, the City's fixed-step simulation replayed from the cut); dispose releases both.

import { createAutopilot, carState, cityOffset, matchCamera, REAR_FACE, toCarFrame, fromCarFrame, journeyTimeline, HANDOVERS, JOURNEY } from './match.mjs'
import { PX_PER_M } from '../between-worlds/world.mjs'
import { progressionTimeline } from '../graphite-city/progression.mjs'

const clamp = (n, a, b) => Math.max(a, Math.min(b, n))
const smooth = (a, b, t) => { const x = clamp((t - a) / (b - a), 0, 1); return x * x * (3 - 2 * x) }
const INK = 'rgba(62,59,54,'
const STYLES_AHEAD = ['blueprint', 'clay', 'watercolour', 'real']

/**
 * @param {{ bwCanvas: HTMLCanvasElement, cityCanvas: HTMLCanvasElement, carCanvas?: HTMLCanvasElement | null, onStatus?: (s: object) => void,
 *   handover?: 'reveal'|'dissolve'|'cut', reducedMotion?: boolean }} o
 */
export function createJourney({ bwCanvas, cityCanvas, carCanvas = null, onStatus = () => {}, handover = 'reveal', reducedMotion = false }) {
  let disposed = false, raf = 0, last = 0, t = 0, playing = false, ready = false, error = '', waiting = false, control = false
  let bw = null, bwStatus = {}, bwSeq = 0, city = null, cityStatus = {}, tl = null, labMarkers = null
  let offset = null, cut0 = null, cut1 = null, rigRel = null, placed = false, progressing = false, driver = 'autopilot'
  let frameMs = 0, lastStatus = ''
  const progDuration = progressionTimeline({ start: JOURNEY.progressionStart }).duration
  const autopilot = createAutopilot()
  // The stage's size, from the City canvas (always laid out; the lab's is removed once released).
  const cssSize = () => { const r = cityCanvas.getBoundingClientRect(); return { width: Math.round(r.width), height: Math.round(r.height) } }

  // ── the Between Worlds lab (re-created after its release if a seek goes back into it) ──
  let BW = null
  function makeLab() {
    const seq = ++bwSeq
    bwStatus = {}
    bwCanvas.style.opacity = '1'; bwCanvas.style.display = 'block'
    bw = BW.createBetweenWorldsLab({ canvas: bwCanvas, autoplay: false, onStatus: s => { if (seq === bwSeq) { bwStatus = s; if (s.ready && !labMarkers) labReady() } } })
  }
  function releaseLab() {
    if (!bw) return
    bwSeq++; bw.dispose(); bw = null; bwStatus = {}
    bwCanvas.style.display = 'none'
  }
  const labUp = () => !!(bw && bwStatus.ready)

  // The cut: the lab's samples there (and one step on) give the City's car state, its offset and the camera.
  function measureCut() {
    const i = bw.inspect(), keep = i.t, { height } = cssSize()
    bw.seek(tl.cut); cut0 = bw.inspect().sample
    bw.seek(tl.cut + 1000 / 120); cut1 = bw.inspect().sample
    bw.seek(keep)
    offset = cityOffset(cut0)
    const state = carState(cut0, cut1, offset)
    rigRel = toCarFrame(matchCamera(cut0, height, offset, REAR_FACE), state)
    return state
  }
  function labReady() {
    labMarkers = bw.inspect().markers
    tl = journeyTimeline(labMarkers, { handover, progression: progDuration })
    maybeReady()
  }

  // ── the City ──
  function placeCity() {
    const state = carState(cut0, cut1, offset)
    city.place(state); city.setAutopilot(autopilot, { takeover: false }); driver = 'autopilot'
    placed = true
  }
  function rigAt(time, car) {
    const k = tl.rigK(time)
    if (labUp() && time < tl.handed) {
      // While the lab still draws, the rig is the lab's camera at this instant, carried from the lab
      // car onto the City car: the two cars run different specs of the same model and part by a few
      // centimetres over the window, so the car never shifts on screen (the street takes the difference).
      const s = bw.inspect().sample
      return { ...fromCarFrame(toCarFrame(matchCamera(s, cssSize().height, offset, REAR_FACE), carState(s, null, offset)), car), k: 0 }
    }
    return { ...fromCarFrame(rigRel, car), k }
  }
  function cityProgression(time) {
    if (time >= tl.progressionAt) { city.seekProgression((time - tl.progressionAt) / 1000, { start: JOURNEY.progressionStart }); progressing = true }
    else if (progressing) { city.setStyle('graphite'); progressing = false }
  }

  async function load() {
    try {
      const [lab, game] = await Promise.all([import('../between-worlds/lab.mjs'), import('../graphite-city/game.mjs')])
      if (disposed) return
      BW = lab
      city = game.createGraphiteCity({ canvas: cityCanvas, manual: true, autofocus: false, aa: true, reducedMotion, onStatus: s => { cityStatus = s; if (s.error && !ready) fail(s.error); maybeReady(); emit() }, onTakeover })
      makeLab()
    } catch (e) { fail('The journey could not load.'); console.error(e) }
  }
  let preparing = false
  async function maybeReady() {
    if (ready || preparing || disposed || !labMarkers || !cityStatus.ready) return
    preparing = true
    measureCut(); placeCity()
    // Draw the City once at the hand-over pose (compiles the graphite programs now), then compile
    // every style the progression will use (the real style's sky loads here too).
    // The City canvas sits under the opaque drawing from here on, already presented: making a canvas
    // visible for the first time at the cut cost a long first frame (measured), drawing under cover does not.
    cityCanvas.style.visibility = 'visible'
    city.setCameraRig({ ...fromCarFrame(rigRel, city.car), k: 0 })
    city.frame(performance.now(), 0)
    await city.preloadStyles(STYLES_AHEAD)
    if (disposed) return
    city.setStyle('graphite'); placeCity()
    // And once more after: loading the real style changes the scene's lights, which keys new graphite
    // programs; drawing the hand-over pose again compiles those now, not at the cut.
    city.setCameraRig({ ...fromCarFrame(rigRel, city.car), k: 0 }); city.frame(performance.now(), 0)
    ready = true; preparing = false
    seek(0)
    if (!reducedMotion) api.play(); else emit()
  }
  function fail(msg) { error = msg; emit() }
  function onTakeover() { driver = 'visitor'; emit() }

  // ── rendering at a journey time ──
  const reveal = { pts: new Float32Array(2 * 120) }
  function drawHandover(time, now) {
    const p = clamp((time - tl.cut) / (tl.H || 1), 0, 1)
    if (tl.handover === 'dissolve') { bwCanvas.style.opacity = String(1 - smooth(0, 1, p)); return }
    if (tl.handover !== 'reveal') return
    bwCanvas.style.opacity = '1'
    const i = bw.inspect(), cs = i.carScreen, { width, height } = cssSize()
    if (!cs) return
    const g = bwCanvas.getContext('2d'), dpr = bwCanvas.width / Math.max(1, width)
    // The opening: from the car's body (0.6 m above its ground point) outward, its radius growing
    // exponentially so the car turns first, then the street, then the frame; a ragged edge with a
    // pencil line along it (the City's own progression edge in 2D).
    const ox = cs[0], oy = cs[1] - .6 * PX_PER_M * cs[2], R = Math.hypot(Math.max(ox, width - ox), Math.max(oy, height - oy)) * 1.15
    // Eased out and seeded at 40 px: the car has turned by ~250 ms; the street opens over the rest.
    const e = 1 - (1 - p) ** 1.5, r = p <= 0 ? 0 : 40 * ((1 + R / 40) ** e - 1)
    if (r <= 0) return
    const n = reveal.pts.length / 2, rough = Math.min(.12, 3.5 / Math.sqrt(r + 1) + .05)
    for (let k = 0; k < n; k++) {
      const a = k / n * Math.PI * 2
      const wob = Math.sin(3 * a + 1.3) * .5 + Math.sin(5 * a + .2 + p) * .3 + Math.sin(11 * a + 2.1) * .14 + Math.sin(23 * a + .7 - p * 2) * .06
      const rr = r * (1 + rough * wob)
      reveal.pts[2 * k] = ox + Math.cos(a) * rr; reveal.pts[2 * k + 1] = oy + Math.sin(a) * rr * .82
    }
    const path = (grow = 0) => { g.beginPath(); for (let k = 0; k < n; k++) { const x = reveal.pts[2 * k], y = reveal.pts[2 * k + 1], dx = x - ox, dy = y - oy, l = Math.hypot(dx, dy) || 1; const px = x + dx / l * grow, py = y + dy / l * grow; k ? g.lineTo(px, py) : g.moveTo(px, py) } g.closePath() }
    g.save(); g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.globalCompositeOperation = 'destination-out'
    for (const [grow, a] of [[9, .25], [4, .45], [0, 1]]) { g.globalAlpha = a; path(grow); g.fill() }
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1
    g.strokeStyle = INK + (.5 * (1 - smooth(.75, 1, p))) + ')'; g.lineWidth = 1; path(2); g.stroke()
    g.restore()
  }

  // The car's tone at the switch: the pack's own car, as the lab paints it (paper tooth and all), lies
  // over everything from the cut and fades into the live 993 beneath it, which stands on the same
  // pixel at the same size. The first City frame is the lab's frame; the 993 arrives over ~1 s.
  function drawCar(time) {
    if (!carCanvas) return
    const a = 1 - smooth(tl.cut + JOURNEY.carFade[0], tl.cut + JOURNEY.carFade[1], time)
    if (a <= 0) return hideCar()
    if (carCanvas.width !== bwCanvas.width || carCanvas.height !== bwCanvas.height) { carCanvas.width = bwCanvas.width; carCanvas.height = bwCanvas.height }
    if (!bw.paintCar(carCanvas.getContext('2d'))) return hideCar()
    carCanvas.style.opacity = String(a); carCanvas.style.display = 'block'
  }
  function hideCar() { if (carCanvas && carCanvas.width) { carCanvas.style.display = 'none'; carCanvas.width = carCanvas.height = 0 } }

  function render(now = performance.now()) {
    if (!ready || disposed) return
    const t0 = performance.now()
    if (t < tl.handed && !labUp()) { waiting = true; emit(); return } // the lab is coming back (a seek into it)
    if (t < tl.cut) {
      bw.seek(t); bwCanvas.style.opacity = '1'; bwCanvas.style.display = 'block'; hideCar()
    } else {
      waiting = false
      const u = (t - tl.cut) / 1000
      if (!placed || city.simTime > u + 1e-6) placeCity()
      if (t < tl.handed && labUp()) { bw.seek(t); drawHandover(t, now); drawCar(t) }
      else { releaseLab(); hideCar() }
      city.allowTakeover(t >= tl.rigTo)
      cityProgression(t)
      const car = city.car
      city.setCameraRig(t < tl.rigTo ? rigAt(t, car) : null)
      city.frame(now, u)
    }
    frameMs = performance.now() - t0
    emit()
  }

  // ── clock ──
  function tick(now) {
    raf = 0
    if (disposed || !playing) return
    const dt = last ? Math.min(.1, (now - last) / 1000) : 0; last = now
    // As the lab does: never reach the change before the pack's wheels are decoded; hold just before it.
    const i = labUp() ? bw.inspect() : null
    waiting = !!(i && !i.wheelsReady && t + dt * 1000 >= i.swapAt - 1900 && t < tl.cut)
    if (!waiting && !(t < tl.handed && !labUp())) t = Math.min(tl.end, t + dt * 1000)
    render(now)
    if (t >= tl.end) { enterControl(); return }
    raf = requestAnimationFrame(tick)
  }
  function start() { if (!raf && playing && ready && !document.hidden && !control) { last = 0; raf = requestAnimationFrame(tick) } }
  function stop() { if (raf) cancelAnimationFrame(raf); raf = 0; last = 0 }

  /** The wheel is offered: the City's own loop runs on (autopilot until the visitor drives). */
  function enterControl() {
    if (control) return
    stop(); playing = false; control = true
    releaseLab()
    city.setCameraRig(null); city.allowTakeover(true); city.setManual(false)
    emit()
  }
  function leaveControl() {
    if (!control) return
    control = false; city.setManual(true)
  }

  // ── seeking: the lab's timeline is exact; the City replays its fixed-step drive from the cut ──
  function seek(ms) {
    if (!ready) return
    leaveControl()
    t = clamp(ms, 0, tl.end)
    if (t < tl.handed && !bw) { makeLab(); waitLab() }
    if (t >= tl.cut) { const u = (t - tl.cut) / 1000; if (!placed || city.simTime > u + 1e-6) placeCity(); city.advance(u) }
    render()
    if (t >= tl.end && !playing) enterControl()
  }
  function waitLab() {
    const seq = bwSeq
    const check = () => { if (disposed || seq !== bwSeq) return; if (labUp()) { waiting = false; render() } else setTimeout(check, 100) }
    check()
  }

  const onVisibility = () => { if (document.hidden) stop(); else start() }
  document.addEventListener('visibilitychange', onVisibility)
  // Resizing changes the lab's framing (it rebuilds its timeline for the new view): re-measure the cut.
  const observer = new ResizeObserver(() => { if (ready && labUp() && cssSize().height > 0) { measureCut(); render() } })
  observer.observe(cityCanvas)

  function status() {
    const phase = !ready ? (error ? 'error' : 'loading') : control ? (driver === 'visitor' ? 'driving' : 'the wheel is yours') : t < tl.cut ? (bwStatus.phase ?? 'Between Worlds') : t < tl.handed ? 'hand-over' : t < tl.progressionAt ? 'Graphite City' : 'progression'
    return { ready, error, loading: !ready && !error, playing, waiting, t: Math.round(t), end: tl ? Math.round(tl.end) : 0, phase, control, driver, handover,
      markers: tl ? Object.fromEntries(Object.entries(tl.markers).map(([k, v]) => [k, Math.round(v)])) : {},
      speed: cityStatus.speed ?? 0, style: cityStatus.style, styleLoading: cityStatus.styleLoading ?? null }
  }
  function emit() {
    const s = status(), key = JSON.stringify({ ...s, t: Math.round(s.t / 100) })
    if (key !== lastStatus) { lastStatus = key; onStatus(s) }
  }

  const api = {
    play() { if (!ready) return; if (control) return; if (t >= tl.end) seek(0); playing = true; start(); emit() },
    pause() { playing = false; stop(); if (control) city.setPaused(true); emit() },
    toggle() { playing ? api.pause() : api.play() },
    seek(ms) { const was = playing; stop(); seek(ms); if (was && !control) start() },
    replay() { if (!ready) return; stop(); seek(0); playing = true; start(); emit() },
    /** Jump to just before the hand-over (dev review). */
    toHandover() { api.seek(tl.cut - 1000) },
    /** Skip to the end: the progression done, the wheel offered. */
    toControl() { stop(); playing = false; seek(tl.end); enterControl() },
    focusCity() { city?.focus() },
    press: (intent, id) => city?.press(intent, id), release: (intent, id) => city?.release(intent, id),
    inspect: () => ready ? { ready, playing, t, end: tl.end, markers: { ...tl.markers }, handover: tl.handover, H: tl.H, lab: labUp(), labT: labUp() ? bw.inspect().t : null,
      car: city.car, simTime: city.simTime, frameMs, control, driver, offset, cut: cut0 && { x: cut0.x / PX_PER_M, z: cut0.z / PX_PER_M, heading: cut0.heading, speed: cut0.speed / PX_PER_M },
      rig: rigRel, cityRenderMs: cityCanvas.__graphiteCity?.renderMs ?? null, labRenderMs: labUp() ? bw.inspect().renderMs : null } : { ready, error },
    dispose() {
      if (disposed) return
      disposed = true; stop(); observer.disconnect(); document.removeEventListener('visibilitychange', onVisibility)
      releaseLab(); hideCar(); city?.dispose(); city = null; BW = null
      if (bwCanvas.__journey === api) delete bwCanvas.__journey
    },
  }
  if (process.env.NODE_ENV !== 'production') bwCanvas.__journey = api
  emit()
  load()
  return api
}

export { HANDOVERS }
