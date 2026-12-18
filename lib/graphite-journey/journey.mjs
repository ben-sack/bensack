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

import { createDrive, carState, cityOffset, matchCamera, REAR_FACE, toCarFrame, fromCarFrame, journeyTimeline, HANDOVERS, JOURNEY } from './match.mjs'
import { PX_PER_M } from '../between-worlds/world.mjs'
import { progressionTimeline, progressionPace, progressionChain } from '../graphite-city/progression.mjs'
import { BRIDGE_DEFAULTS } from '../between-worlds/director.mjs'
import { createFrame, fidelityOf } from '../graphite-sound/model.mjs'

const clamp = (n, a, b) => Math.max(a, Math.min(b, n))
const smooth = (a, b, t) => { const x = clamp((t - a) / (b - a), 0, 1); return x * x * (3 - 2 * x) }
const INK = 'rgba(62,59,54,'
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a))
const LAB_DRIFT = BRIDGE_DEFAULTS.drift

/**
 * @param {{ bwCanvas: HTMLCanvasElement, cityCanvas: HTMLCanvasElement, carCanvas?: HTMLCanvasElement | null, onStatus?: (s: object) => void,
 *   handover?: 'reveal'|'dissolve'|'cut', reducedMotion?: boolean, speed?: number, mode?: 'chain'|'steps'|'cascade', cascade?: number, chainSpeed?: number, drama?: number, sound?: any }} o
 *   `drama` (0..1): the drive's camera pull-back, lag, rumble and speed effect (0 under reduced motion).
 *   `sound`: the car's sound (lib/graphite-sound/car-sound.mjs createCarSound), fed one frame of the car's
 *   state after each drawn frame (the lab's car before the cut, the City's after); null: silent.
 *   `speed`: the progression's pace (× the City demo's 21.4 s; default JOURNEY.progressionSpeed);
 *   `mode`: 'chain' (default: morphs back to back at `chainSpeed` × the demo's), 'steps' (holds, at
 *   `speed`) or 'cascade' (development experiment: every change after graphite in `cascade` s).
 */
export function createJourney({ bwCanvas, cityCanvas, carCanvas = null, onStatus = () => {}, handover = 'reveal', reducedMotion = false, speed = JOURNEY.progressionSpeed, mode = JOURNEY.progressionMode, cascade = .7, chainSpeed = JOURNEY.chainSpeed, drama = 1, sound = null }) {
  let disposed = false, raf = 0, last = 0, t = 0, playing = false, ready = false, error = '', waiting = false, control = false
  let bw = null, bwStatus = {}, bwSeq = 0, city = null, cityStatus = {}, tl = null, labMarkers = null
  let offset = null, cut0 = null, cut1 = null, rigRel = null, placed = false, progressing = false, driver = 'autopilot'
  let frameMs = 0, lastStatus = '', prepMs = 0, warmed = false, steps = null, preDrawn = false
  // The progression: the chain (morphs back to back at `chainSpeed`, the default), stepped at `speed`,
  // or the cascade (every later style at once over `cascade` s).
  const pace = mode === 'chain' ? progressionChain(chainSpeed) : { ...progressionPace(speed), ...(mode === 'cascade' ? { mode, cascade } : {}) }
  const progStages = progressionTimeline({ start: JOURNEY.progressionStart }).stages
  const progDuration = progressionTimeline({ start: JOURNEY.progressionStart, ...pace }).duration
  let drive = null // the scripted drive (match.mjs createDrive), made once the timeline is known
  // The stage's size, from the City canvas (always laid out; the lab's is removed once released).
  const cssSize = () => { const r = cityCanvas.getBoundingClientRect(); return { width: Math.round(r.width), height: Math.round(r.height) } }

  // ── the Between Worlds lab (re-created after its release if a seek goes back into it) ──
  let BW = null
  function makeLab() {
    const seq = ++bwSeq
    bwStatus = {}
    bwCanvas.style.opacity = '1'; bwCanvas.style.display = 'block'; bwCanvas.style.background = ''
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
    // The camera the City takes over once the lab is released: the lab's, relative to its car, at the
    // instant of release (during the hand-over it follows the lab's live; see rigAt).
    bw.seek(tl.handed); const end = bw.inspect().sample; bw.seek(keep)
    rigRel = toCarFrame(matchCamera(end, height, offset, REAR_FACE), carState(end, null, offset))
    return carState(cut0, cut1, offset)
  }
  function labReady() {
    const li = bw.inspect(); labMarkers = li.markers
    tl = journeyTimeline(labMarkers, { handover, progression: progDuration, labEnd: li.end })
    // Cruise, then flat out through the progression, then the slide to a stop (gentler under reduced motion).
    drive = createDrive({ launchAt: (tl.launch - tl.cut) / 1000, landAt: (tl.land - tl.cut) / 1000, reduced: reducedMotion })
    sound?.setMarkers(labMarkers)
    maybeReady()
  }

  // ── the City ──
  function placeCity() {
    const state = carState(cut0, cut1, offset)
    city.place(state); city.setAutopilot(drive, { takeover: false }); driver = 'autopilot'
    city.setDrama(reducedMotion ? 0 : drama); city.setTyreMarks(true)
    placed = true
  }
  // The City camera's rig, in the car's frame (City resolves it against the pose it draws, so the car
  // holds its pixel exactly). While the lab draws it is the lab camera relative to the lab car at this
  // instant, and the last one carries on after the release: no jump when the lab goes.
  function rigAt(time) {
    if (labUp() && time < tl.handed) {
      const s = bw.inspect().sample
      rigRel = toCarFrame(matchCamera(s, cssSize().height, offset, REAR_FACE), carState(s, null, offset))
      return { rel: rigRel, k: 0 }
    }
    return { rel: rigRel, k: tl.rigK(time) }
  }
  function cityProgression(time) {
    if (time >= tl.progressionAt) { city.seekProgression((time - tl.progressionAt) / 1000, { start: JOURNEY.progressionStart, ...pace }); progressing = true }
    else if (progressing) { city.setStyle('graphite'); progressing = false }
  }

  async function load() {
    try {
      const [lab, game] = await Promise.all([import('../between-worlds/lab.mjs'), import('../graphite-city/game.mjs')])
      if (disposed) return
      BW = lab
      city = game.createGraphiteCity({ canvas: cityCanvas, manual: true, autofocus: false, aa: true, reducedMotion, onStatus: s => { cityStatus = s; if (s.error && !ready) fail(s.error); if (s.ready) startWarm(); maybeReady(); emit() }, onTakeover })
      makeLab()
    } catch (e) { fail('The journey could not load.'); console.error(e) }
  }
  // Warm every style and every morph of the progression as soon as the City is built, while the lab's
  // assets are still loading and nothing animates: each morph otherwise blocked one frame for 0.3–0.7 s
  // on an M2 (programs made and linked at first use); doing it while the drawing played blocked the
  // drawing instead (measured). The journey also holds at the cut until it is done.
  let warming = null
  function startWarm() {
    if (warming || !city) return
    const w0 = performance.now()
    warming = city.warmStyles(progStages).then(ok => { if (disposed) return; warmed = true; prepMs = performance.now() - w0; if (!ok) console.warn('journey: styles not warmed') })
  }
  let preparing = false
  async function maybeReady() {
    if (ready || preparing || disposed || !labMarkers || !cityStatus.ready) return
    preparing = true
    measureCut(); placeCity()
    // Draw the City once at the hand-over pose. Its canvas is visible (presented) from creation, under
    // the drawing's opaque paper: a canvas first made visible at the cut, or at the start of playback,
    // cost one long frame there (measured: 4–5 s headless at the cut, 1.4 s on an M2 at the start).
    city.setCameraRig({ rel: rigRel, k: 0 })
    city.frame(performance.now(), 0)
    // The styles were warmed while the lab's assets loaded (startWarm); wait for that, then draw the
    // hand-over pose once more (loading the real style re-keys some graphite programs).
    const s0 = performance.now()
    await warming
    if (disposed) return
    const s1 = performance.now()
    city.setStyle('graphite'); city.setCameraRig({ rel: rigRel, k: 0 }); city.frame(performance.now(), 0)
    const s2 = performance.now()
    // Let the GPU finish the warm draws now, so the drawing's first frame is not queued behind them.
    city.finishGpu()
    steps = { awaitWarm: s1 - s0, frame: s2 - s1, finish: performance.now() - s2 }
    ready = true; preparing = false
    seek(0)
    if (!reducedMotion) api.play(); else emit()
  }
  function fail(msg) { error = msg; emit() }
  function onTakeover() { driver = 'visitor'; city?.setDrama(0); emit() }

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
  // It is painted once, cropped to the car, and then only moved by the compositor (translate and a
  // uniform scale about its ground point, as the lab's camera settles by ~16 px and ~6% over the fade):
  // repainting a full-stage overlay at device resolution every frame cost 33–67 ms frames on an M2.
  const layer = { cs: null, box: null, at: -1, seq: -1 }
  function paintLayer(time) {
    const cs = bw.inspect().carScreen
    if (!cs) return false
    // The car's box (CSS px) around its ground point: 2.8 m either side, 2.4 m above, 0.9 m below.
    const dpr = bwCanvas.width / Math.max(1, cssSize().width), m = PX_PER_M * cs[2]
    const box = { x: Math.floor(cs[0] - 2.8 * m), y: Math.floor(cs[1] - 2.4 * m), w: Math.ceil(5.6 * m), h: Math.ceil(3.3 * m) }
    carCanvas.width = Math.ceil(box.w * dpr); carCanvas.height = Math.ceil(box.h * dpr)
    if (!bw.paintCar(carCanvas.getContext('2d'), box)) return false
    Object.assign(carCanvas.style, { inset: 'auto', left: '0px', top: '0px', width: box.w + 'px', height: box.h + 'px', transformOrigin: '0 0' })
    Object.assign(layer, { cs, box: { x0: box.x, y0: box.y }, at: time, seq: bwSeq })
    return true
  }
  function drawCar(time) {
    if (!carCanvas) return
    const a = 1 - smooth(tl.cut + JOURNEY.carFade[0], tl.cut + JOURNEY.carFade[1], time)
    if (a <= 0) return hideCar()
    // Paint at the first frame of the fade, again after a seek or a new lab, never while playing on.
    const fresh = !layer.cs || layer.seq !== bwSeq || time < layer.at || time - layer.at > 2000 || (seeking && time - layer.at > 200)
    if (fresh && !paintLayer(time)) return hideCar()
    const cs = bw.inspect().carScreen
    if (!cs) return hideCar()
    const k = cs[2] / layer.cs[2], tx = cs[0] + (layer.box.x0 - layer.cs[0]) * k, ty = cs[1] + (layer.box.y0 - layer.cs[1]) * k
    carCanvas.style.transform = `translate(${tx}px, ${ty}px) scale(${k})`
    carCanvas.style.opacity = String(a); carCanvas.style.display = 'block'
  }
  function hideCar() { if (carCanvas && (carCanvas.width || layer.cs)) { carCanvas.style.display = 'none'; carCanvas.width = carCanvas.height = 0; layer.cs = null } }

  function render(now = performance.now()) {
    if (!ready || disposed) return
    const t0 = performance.now()
    if (t < tl.handed && !labUp()) { waiting = true; emit(); return } // the lab is coming back (a seek into it)
    if (t < tl.cut) {
      bw.seek(t); bwCanvas.style.opacity = '1'; bwCanvas.style.display = 'block'
      bwCanvas.style.background = '' // the stage's paper behind the drawing (covers the warming City)
      // The cut's first frame used to do everything at once (the lab, the City's first frame, painting
      // the car layer) and missed a frame every time (33 ms, measured). With the lab camera settled,
      // both can be done a few frames early, apart: the car layer (hidden) ~100 ms before, then one
      // City frame at the cut's pose under the opaque drawing ~50 ms before.
      if (carCanvas && t >= tl.cut - 120 && t < tl.cut - 60) { if (!layer.cs || layer.seq !== bwSeq) paintLayer(t); carCanvas.style.display = 'none' }
      else if (t >= tl.cut - 60 && placed && !preDrawn && warmed) { city.setCameraRig(rigAt(t)); city.frame(now, 0); preDrawn = true }
      else if (t < tl.cut - 120) { hideCar(); preDrawn = false }
    } else {
      if (!warmed) { waiting = true; emit(); return } // the styles are still warming (see maybeReady)
      waiting = false
      const u = (t - tl.cut) / 1000
      if (!placed || city.simTime > u + 1e-6) placeCity()
      // The opening must show the City: no paper behind the drawing from the cut on.
      if (t < tl.handed && labUp()) { bwCanvas.style.background = 'transparent'; bw.seek(t); drawHandover(t, now); drawCar(t) }
      else { releaseLab(); hideCar() }
      city.allowTakeover(t >= tl.rigTo)
      cityProgression(t)
      city.setCameraRig(t < tl.rigTo ? rigAt(t) : null)
      city.frame(now, u)
    }
    frameMs = performance.now() - t0
    // Development: the car on screen from each layer around the hand-over (lab, overlay, City).
    if (DEV && t >= tl.cut - 1000 && t <= tl.handed + 1500 && handTrace.length < 2000) {
      const lab = labUp() ? bw.inspect().carScreen : null, c = t >= tl.cut ? city.carScreen() : null
      const ov = layer.cs && carCanvas?.style.display === 'block' ? { a: +carCanvas.style.opacity, tr: carCanvas.style.transform } : null
      handTrace.push({ t: Math.round(t), now: Math.round(now), lab: lab && lab.slice(0, 3).map(v => +v.toFixed(2)), city: c && c.map(v => +v.toFixed(2)), ov })
    }
    if (sound) { soundAt(sf, t); sf.playing = playing && !seeking && !waiting; sound.frame(sf) }
    emit()
  }

  // ── the car's sound: its state at a journey time into a reused frame (no allocation of its own) ──
  const sf = createFrame(); sf.reduced = reducedMotion
  let soundW = 1 // the stage's CSS width, kept by the resize observer
  function soundAt(f, time) {
    if (time < tl.cut && labUp()) labSound(f, time)
    else if (placed) { city.audioState(f, fidelityOf); f.ignition = Infinity }
    f.t = time
  }
  // The lab's car: the approved departure (ignition, the drive away), the launch and the handbrake turn.
  // Its models carry no driver input: the foot follows the acceleration; the turn's is the lab's script.
  function labSound(f, time) {
    const i = bw.inspect(), s = i.sample, m = labMarkers
    const v = s.speed / PX_PER_M, a = s.accel / PX_PER_M, beta = wrap((s.course - s.heading) * Math.PI / 180)
    f.ignition = (time - m.ignition) / 1000
    f.speed = v; f.vx = v * Math.cos(beta); f.vy = v * Math.sin(beta); f.ax = a; f.slip = s.slip || 0; f.contact = 0; f.reversing = false
    f.throttle = time < m.drive ? 0 : clamp(.12 + a / 4, 0, 1); f.brake = a < -1.5 ? clamp(-a / 9, 0, 1) : 0; f.handbrake = 0
    if (Number.isFinite(m.drift) && time >= m.drift) {
      const u = (time - m.drift) / 1000, d = LAB_DRIFT
      f.throttle = u < d.brake + d.turnIn + d.handbrake ? 0 : u < d.brake + d.turnIn + d.handbrake + 1.6 ? d.exitThrottle : clamp(.1 + a / 4, 0, d.exitThrottle)
      f.brake = u < d.brake ? .7 : u < d.brake + d.turnIn ? .2 : 0
      f.handbrake = u >= d.brake + d.turnIn && u < d.brake + d.turnIn + d.handbrake ? 1 : 0
    }
    const cs = i.carScreen
    if (cs) { f.pan = clamp(cs[0] / soundW * 2 - 1, -1, 1); f.near = cs[2] * 4.3 / soundW }
    f.fidelity = 0
  }
  function feedControl() {
    if (!sound || disposed) return
    city.audioState(sf, fidelityOf); sf.ignition = Infinity
    sf.t = tl.cut + city.simTime * 1000; sf.playing = true
    sound.frame(sf)
  }
  const DEV = process.env.NODE_ENV !== 'production', handTrace = []

  // ── clock ──
  function tick(now) {
    raf = 0
    if (disposed || !playing) return
    const dt = last ? Math.min(.1, (now - last) / 1000) : 0; last = now
    // As the lab does: never reach the change before the pack's wheels are decoded; hold just before it.
    const i = labUp() ? bw.inspect() : null
    waiting = !!(i && !i.wheelsReady && t + dt * 1000 >= i.swapAt - 1900 && t < tl.cut) || (!warmed && t + dt * 1000 >= tl.cut)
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
    city.setCameraRig(null); city.allowTakeover(true); city.setOnFrame(sound ? feedControl : null); city.setManual(false)
    emit()
  }
  function leaveControl() {
    if (!control) return
    control = false; city.setOnFrame(null); city.setManual(true)
  }

  // ── seeking: the lab's timeline is exact; the City replays its fixed-step drive from the cut ──
  let seeking = false
  function seek(ms) {
    if (!ready) return
    leaveControl()
    seeking = true
    t = clamp(ms, 0, tl.end)
    if (t < tl.handed && !bw) { makeLab(); waitLab() }
    if (t >= tl.cut) { const u = (t - tl.cut) / 1000; if (!placed || city.simTime > u + 1e-6) placeCity(); city.advance(u) }
    render()
    seeking = false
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
  const observer = new ResizeObserver(() => { soundW = Math.max(1, cssSize().width); if (ready && labUp() && cssSize().height > 0) { measureCut(); render() } })
  observer.observe(cityCanvas)

  function status() {
    const phase = !ready ? (error ? 'error' : 'loading') : control ? (driver === 'visitor' ? 'driving' : 'the wheel is yours') : t < tl.cut ? (bwStatus.phase ?? 'Between Worlds') : t < tl.handed ? 'hand-over' : t < tl.progressionAt ? 'Graphite City' : 'progression'
    return { ready, error, loading: !ready && !error, playing, waiting, t: Math.round(t), end: tl ? Math.round(tl.end) : 0, phase, control, driver, handover, progressionSpeed: speed, progressionMode: mode, cascade, chainSpeed, drama,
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
    handTrace: () => handTrace.splice(0),
    /**
     * Development: the car's sound state from `from` to `to` (journey ms) at `hz`, without drawing the
     * City (its simulation is stepped; the lab is seeked); then the journey returns to where it was, paused.
     */
    async soundTrace(from = 0, to = tl.end, hz = 60) {
      if (!ready) return []
      const keep = t, out = []
      api.pause()
      soundW = Math.max(1, cssSize().width)
      for (let time = from; time <= to + 1e-6; time += 1000 / hz) {
        if (time < tl.cut) {
          if (!bw) { makeLab(); }
          while (!labUp()) { await new Promise(r => setTimeout(r, 50)); if (disposed) return out }
          bw.seek(time); labSound(sf, time)
        } else {
          const u = (time - tl.cut) / 1000
          if (!placed || city.simTime > u + 1e-6) placeCity()
          if (time < tl.handed && labUp()) bw.seek(time)
          cityProgression(time); city.setCameraRig(time < tl.rigTo ? rigAt(time) : null)
          city.advance(u); city.audioState(sf, fidelityOf); sf.ignition = Infinity
        }
        sf.t = time; sf.playing = true
        out.push({ ...sf })
      }
      seek(keep)
      return out
    },
    /** Development: render the car's sound from `from` to `to` (journey ms) offline; base64 WAV. */
    async soundCapture(from = 0, to = tl.end, { solo = null, recordings = true } = {}) {
      const frames = await api.soundTrace(from, to)
      const { renderOffline, encodeWav } = await import('../graphite-sound/car-sound.mjs')
      const buf = await renderOffline({ frames, markers: labMarkers, sampleRate: 44100, solo, ...(recordings ? {} : { recordings: false }) })
      const bytes = encodeWav([buf.getChannelData(0), buf.getChannelData(1)], buf.sampleRate)
      let bin = ''
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000))
      return btoa(bin)
    },
    inspect: () => ready ? { ready, playing, prepMs, warmed, steps, progressionMode: mode, cascade, chainSpeed, drama, progressionSpeed: speed, progression: progDuration, t, end: tl.end, markers: { ...tl.markers }, handover: tl.handover, H: tl.H, lab: labUp(), labT: labUp() ? bw.inspect().t : null,
      car: city.car, simTime: city.simTime, frameMs, control, driver, offset, cut: cut0 && { x: cut0.x / PX_PER_M, z: cut0.z / PX_PER_M, heading: cut0.heading, speed: cut0.speed / PX_PER_M },
      rig: rigRel, cityRenderMs: cityCanvas.__graphiteCity?.renderMs ?? null, labRenderMs: labUp() ? bw.inspect().renderMs : null } : { ready, error },
    dispose() {
      if (disposed) return
      disposed = true; stop(); observer.disconnect(); city?.setOnFrame(null); document.removeEventListener('visibilitychange', onVisibility)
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
