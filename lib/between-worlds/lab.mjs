// Graphite — Between Worlds transition (Playground exhibit; review tools development only).
//
//   assets     the approved v0.6 departure (byte-for-byte, its manifest's
//              files) and the Graphite 3D vehicle pack (read-only; views and
//              body first, the 9 MB wheel atlas warmed during the 2D sequence)
//   timeline   director.mjs: one deterministic fixed-step timeline; the lab
//              only picks the sample for the clock's time, so play, scrub,
//              skip and capture all show the same frame for the same instant
//   render     Canvas 2D: a projected greybox street in graphite tones (line
//              first, then tone, as if drawn in), the approved 2D car until the
//              swap, then the pack's nearest rendered view at the car's
//              relative heading, depth-sorted with the street; one car is
//              ever painted
//   lifecycle  requestAnimationFrame only while playing; pauses when hidden
//              (no catch-up); never autoplays under reduced motion; dispose
//              releases listeners, canvases, pixels and aborts loading.

import { departureTimeline, departureFrame, departureFiles, DEPARTURE_VERSION } from './departure.mjs'
import { createWorld, PX_PER_M } from './world.mjs'
import { createCamera, relativeHeading } from './camera.mjs'
import { buildTimeline } from './director.mjs'
import { deform993 } from '../garage/vehicle-compose.mjs'
import { VEHICLES, mod, nearestView, nearestSteer, decode, pixels, pixelsOffThread, wheelPhase, cropsOf as packCrops, ensureBuf, writeWheels, suspendView } from '../graphite-3d/pack.mjs'
import { writeChanged } from '../graphite-3d/compose.mjs'
import { turnView } from './turn.mjs'
import { lumaHistogram, matchLut, applyLut, inkLines } from './handover.mjs'

const DEFAULT_DEPARTURE = '/graphite-between-worlds/departure-v0.6/'
// The rendered car after the swap: the 993 pack by default; the 930 stays selectable to compare.
const DEFAULT_VEHICLE = '993-turbo'
// Eye-level companions of a vehicle's pack: the same model, scale, anchors and lighting rendered from
// lower camera elevations (Graphite 3D pipeline). The approved drawing is a level side view, so the
// change uses the lowest; the car climbs into its own pack's 10° as the camera does. Optional: a
// vehicle without them stays at 10° throughout. Name only packs served from public/graphite-3d/ (the
// exhibit must not request missing files); a 5° companion is added here when its pack lands.
const ELEVATION_PACKS = { '993-turbo': ['/graphite-3d/993-turbo-el0/'] }
const W2 = 362, H2 = 140 // the 993 car buffer (manifest car frames)
const PAPER = [240, 237, 230], INK = [62, 59, 54]
const rgb = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const clamp = (n, a, b) => Math.max(a, Math.min(b, n))
const smooth = (a, b, t) => { const x = clamp((t - a) / (b - a), 0, 1); return x * x * (3 - 2 * x) }
const TONES = { road: [223, 220, 212], walk: [236, 233, 226], ground: [234, 231, 223] }
const SUN = (() => { const v = [-.62, .62, .48], l = Math.hypot(...v); return v.map(c => c / l) })()

/**
 * @param {{canvas:HTMLCanvasElement, onStatus?:(s:object)=>void, vehicle?:string, autoplay?:boolean,
 *   assets?:{departure:string, pack:string, lower:readonly string[]}}} options
 *   `autoplay: false` (the journey, lib/graphite-journey) never starts the lab's own clock: the
 *   embedding drives it with `seek`. The exhibit keeps the default.
 *   `assets` names the departure, the car's pack and its lower-elevation companions explicitly
 *   (the v0.1 exhibit pins its own, lib/between-worlds/v01.mjs); it overrides `vehicle`.
 */
export function createBetweenWorldsLab({ canvas, onStatus = () => {}, vehicle = DEFAULT_VEHICLE, autoplay = true, assets = null }) {
  const VEHICLE = VEHICLES.find(v => v.id === vehicle) ?? VEHICLES.find(v => v.id === DEFAULT_VEHICLE)
  const PACK = assets?.pack ?? VEHICLE.pack, LOWER = assets ? [...assets.lower] : ELEVATION_PACKS[VEHICLE.id] ?? []
  const DEPARTURE = assets?.departure ?? DEFAULT_DEPARTURE
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Error('Canvas is unavailable')
  const abort = new AbortController(), motion = matchMedia('(prefers-reduced-motion: reduce)')
  let disposed = false, ready = false, error = '', M = null, T = null, images = {}, weights = null
  // Every loaded elevation of the car ({ url, el, pack, px, crops, spunViews }, lowest first); `top` is
  // the highest (the vehicle's own pack). `pack`, `px`, `crops`, `spunViews` name the one in use (`use`).
  let packs = [], top = null, pack = null, px = null, crops = null, spunViews = null, route = null, world = null, tl = null
  const use = P => { pack = P.pack; px = P.px; crops = P.crops; spunViews = P.spunViews; return P }
  const wheelsReady = () => packs.length > 0 && packs.every(P => P.px.wheelsReady)
  let t = 0, playing = false, rate = 1, frame = 0, last = 0, debug = false, compare = false, waiting = false
  let view = { width: 0, height: 0, dpr: 1, stageScale: 1 }, swapAt = Infinity, lastStatus = '', painted = '', paintedView = null
  const car2d = document.createElement('canvas'); car2d.width = W2; car2d.height = H2
  const c2 = car2d.getContext('2d', { willReadFrequently: true })
  // Two composed pack views (the bracketing 10° headings) and the canvases the blend and dissolve work in.
  const carPack = [0, 1].map(() => { const c = document.createElement('canvas'); return { c, g: c.getContext('2d') } })
  const work = [0, 1, 2].map(() => { const c = document.createElement('canvas'); return { c, g: c.getContext('2d') } })
  const buf = { size: 0 }, turnScratch = {}
  let grain = null
  const maskCanvas = document.createElement('canvas'), maskCtx = maskCanvas.getContext('2d')
  const carMask = document.createElement('canvas') // paintCar (embedding only): the car's coverage; 0×0 until used
  let maskImg = null, lut = null
  const lines = (() => { const c = document.createElement('canvas'); return { c, g: c.getContext('2d'), img: null, scratch: {} } })()

  // ── layout and timeline ────────────────────────────────────────────────
  function measure() {
    const r = canvas.getBoundingClientRect(), width = Math.round(r.width), height = Math.round(r.height)
    if (!(width > 0 && height > 0)) return false
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    // The Garage stage rule: the approved car at native size on desktop, smaller on narrow screens.
    const stageScale = Math.min(1, width * .84 / 432)
    const changed = width !== view.width || height !== view.height || dpr !== view.dpr
    view = { width, height, dpr, stageScale }
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) { canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr) }
    if (changed && M) rebuild()
    return true
  }
  function anchorOffset() {
    // World z from the car's centre line to the near tyre contact, from the pack's side view (screen px at 10°).
    const v = nearestView(top.pack.views.list, 180), el = top.el * Math.PI / 180
    return ((v.anchor[1] - (v.ground ?? v.anchor)[1]) / Math.sin(el))
  }
  function rebuild() {
    tl = buildTimeline(M, view, { anchorOffset: anchorOffset(), elevLow: packs[0].el, elevHigh: top.el })
    route = tl.route; world = createWorld(route)
    // The swap: the director's instant on the straight, at speed; the hand-over is centred on it.
    swapAt = tl.markers.swap
    tyre = tyreMarks()
    lut = null
    t = Math.min(t, tl.end)
  }
  function camera(s) {
    return createCamera({ tx: s.tx, tz: s.tz, dist: s.dist, scale: s.scale, cx: view.width / 2, cy: view.height * s.frameY, pitch: s.elev })
  }

  // ── speed ──────────────────────────────────────────────────────────────
  // Spokes blur between 5 and 11 m/s (wagon-wheel strobing begins near 6 at 60 fps).
  const wheelBlur = speed => smooth(5, 11, speed / PX_PER_M)
  let spun = null
  /** The approved wheel frames averaged (whole-car frames that differ only at the wheels). */
  function spun2D() {
    if (spun) return spun
    spun = document.createElement('canvas'); spun.width = W2; spun.height = H2
    const g = spun.getContext('2d'), frames = M.mechanical.wheelFrames
    g.globalCompositeOperation = 'lighter'; g.globalAlpha = 1 / frames.length
    for (const f of frames) g.drawImage(images[f + '.png'], 0, 0)
    return spun
  }

  let tyre = { skid: [], puffs: [] }
  const REAR_AXLE = .91 * PX_PER_M, HALF_TRACK = .74 * PX_PER_M // behind the centre; either side (px)
  /**
   * The drift's tyre marks and dust, laid once from the timeline (deterministic): where the
   * rear tyres were while sliding, with how hard; dust puffs shed from them.
   */
  function tyreMarks() {
    const skid = [[], []], puffs = [], from = tl.markers.drift ?? Infinity
    let seed = 41
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    for (let i = Math.ceil(from / 1000 / tl.step); i < tl.n; i += 2) {
      const ms = i * tl.step * 1000, s = tl.at(ms), v = s.speed / PX_PER_M
      if (ms > from + 4000) break
      const h = s.heading * Math.PI / 180, fx = Math.cos(h), fz = Math.sin(h)
      // How hard the rear is sliding: the body's angle to its direction of travel (braking straight leaves nothing).
      const side = Math.abs(((s.heading - s.course + 540) % 360) - 180)
      const k = smooth(4, 16, side) * smooth(2, 5, v)
      for (const [w, side] of [[0, 1], [1, -1]]) {
        const x = s.x - fx * REAR_AXLE + fz * side * HALF_TRACK, z = s.z - fz * REAR_AXLE - fx * side * HALF_TRACK
        skid[w].push({ ms, x, z, a: k })
        if (k > .4 && i % 8 === 0) {
          const cv = s.course * Math.PI / 180, drift = .18 * s.speed
          puffs.push({ t0: ms, life: 900 + 500 * rnd(), x, z, vx: Math.cos(cv) * drift + (rnd() - .5) * 60, vz: Math.sin(cv) * drift + (rnd() - .5) * 60, r0: .25 + .2 * rnd(), r1: 1.3 + .9 * rnd(), a: (.07 + .05 * rnd()) * k })
        }
      }
    }
    return { skid: skid[0].some(p => p.a > 0) ? skid : [], puffs }
  }
  /** Pencil skid marks: the rear tyres' paths while sliding, appearing as they are laid. */
  function drawSkids(s, cam) {
    // Continuous strokes, broken only where the tone changes, so overlapping caps never bead.
    ctx.save(); ctx.lineCap = 'butt'; ctx.lineJoin = 'round'
    for (const run of tyre.skid) {
      let open = null
      const flush = () => { if (open) { ctx.stroke(); open = null } }
      for (let i = 1; i < run.length && run[i].ms <= s.ms; i++) {
        const a = run[i - 1], b = run[i], al = Math.min(a.a, b.a)
        const p = cam.project(a.x, 0, a.z), q = cam.project(b.x, 0, b.z)
        if (al < .02 || !p || !q) { flush(); continue }
        const tone = Math.round(.3 * al * (1 - fog(p.depth)) * 40) / 40, w = Math.max(.6, Math.round(.17 * PX_PER_M * p.k * 4) / 4)
        if (!open || open.tone !== tone || open.w !== w) {
          flush(); open = { tone, w }
          ctx.strokeStyle = rgb(INK, tone); ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(p.x, p.y)
        }
        ctx.lineTo(q.x, q.y)
      }
      flush()
    }
    ctx.restore()
  }
  function drawPuff(cam, f, age) {
    const t = age * f.life / 1000, r = (f.r0 + (f.r1 - f.r0) * (1 - Math.pow(1 - age, 2.2))) * PX_PER_M
    const c = cam.project(f.x + f.vx * t, r * .55, f.z + f.vz * t)
    if (!c) return
    const R = r * c.k, a = f.a * Math.pow(1 - age, 1.6)
    const g = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, R)
    g.addColorStop(0, rgb([128, 123, 114], a)); g.addColorStop(.55, rgb([150, 145, 136], a * .55)); g.addColorStop(1, rgb([170, 165, 156], 0))
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(c.x, c.y, R, 0, Math.PI * 2); ctx.fill()
  }
  /**
   * Pencil speed lines trailing the side-on car on the launch: from behind the body out past
   * its tail, longer with speed, redrawn every 1/12 s (on threes, like drawn animation).
   */
  function drawSpeedLines(s, cam) {
    const k = smooth(5 * PX_PER_M, 13 * PX_PER_M, s.speed) * (1 - smooth(tl.markers.drift, tl.markers.drift + 450, s.ms))
    if (k <= 0) return
    const p = cam.project(s.x, 0, s.z)
    if (!p) return
    const beat = Math.floor(s.ms / 83), len = s.speed * .14 * p.k
    ctx.save(); ctx.lineCap = 'round'
    for (let i = 0; i < 11; i++) {
      const h = (n) => { let x = Math.imul(i * 7919 + beat * 104729 + n * 15485863, 2654435761); x ^= x >>> 15; return (x >>> 0) / 4294967296 }
      const far = i >= 8 // a few faint, longer streaks off the body
      const y = p.y - (far ? 130 + 80 * h(1) : 10 + 100 * h(1)) * p.k
      const x0 = p.x + (far ? 60 + 140 * h(2) : 120 + 50 * h(2)) * p.k, L = len * (far ? 1.2 + h(3) : .4 + .7 * h(3))
      const g = ctx.createLinearGradient(x0, 0, x0 + L, 0), a = k * (far ? .12 : .22 + .2 * h(4))
      g.addColorStop(0, rgb(INK, a)); g.addColorStop(1, rgb(INK, 0))
      ctx.strokeStyle = g; ctx.lineWidth = far ? .8 : .9 + .7 * h(5)
      ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x0 + L, y + (h(6) - .5) * 1.2); ctx.stroke()
    }
    ctx.restore()
  }

  /** A pack view with every wheel roll phase averaged (cached for the last few views). */
  function spunPack(v, wv, st, base, W, H) {
    const key = `${v.heading}|${st}`
    let avg = spunViews.get(key)
    if (avg) { spunViews.delete(key); spunViews.set(key, avg); return avg }
    const Wh = pack.wheels, n = W * H, sum = new Float32Array(n * 4), one = new Uint8ClampedArray(n * 4), mask = new Uint8Array(n)
    for (let k = 0; k < Wh.phases; k++) {
      one.set(base)
      for (const id of [wv.rear[k], wv.front[String(st)][k]]) if (id >= 0) writeChanged(one, base, W, px.wheels, Wh.tiles[id], mask)
      for (let i = 0; i < n * 4; i++) sum[i] += one[i]
    }
    avg = new Uint8ClampedArray(n * 4)
    for (let i = 0; i < n * 4; i++) avg[i] = sum[i] / Wh.phases
    spunViews.set(key, avg)
    if (spunViews.size > 6) spunViews.delete(spunViews.keys().next().value)
    return avg
  }

  // ── the approved 2D car, exactly as lab.html composes it ───────────────
  function draw2D(g, s, x, y, k, match = 0) {
    const f = departureFrame(M, T, s.ms, s.distance), d = view.dpr, exact = Math.abs(k * d - Math.round(k * d)) < 1e-6
    // At an integer device scale the approved pixels are placed on the device grid, unresampled.
    if (exact) { k = Math.round(k * d) / d; x = Math.round(x * d) / d; y = Math.round(y * d) / d }
    g.save(); g.translate(x, y); g.scale(k, k); g.translate(-M.groundAnchor[0], -M.groundAnchor[1])
    g.imageSmoothingEnabled = !exact; g.imageSmoothingQuality = 'high'
    if (f.kind === 'drive') {
      c2.clearRect(0, 0, W2, H2); c2.drawImage(images[f.wheel], 0, 0)
      // At speed the spokes blur: the approved wheel frames, averaged, over the current one.
      const blur = wheelBlur(s.speed)
      if (blur > 0) { c2.globalAlpha = blur; c2.drawImage(spun2D(), 0, 0); c2.globalAlpha = 1 }
      c2.drawImage(images[f.person], ...f.at)
      if (s.heave || s.pitch || match > 0) {
        let a = c2.getImageData(0, 0, W2, H2)
        if (s.heave || s.pitch) { const b = new ImageData(W2, H2); deform993(a.data, b.data, weights, W2, H2, s.heave, s.pitch); a = b }
        // Hand-over only: the drawing leans toward the render's tones (the approved art is untouched).
        if (match > 0) applyLut(a.data, tone().toRender, match)
        c2.putImageData(a, 0, 0)
      }
      g.drawImage(car2d, 0, 0)
    } else { g.drawImage(images[f.car], 0, 0); g.drawImage(images[f.person], ...f.at) }
    g.restore()
    return f
  }

  // ── the pack car (Graphite 3D lab's composition order, via compose.mjs) ─
  const cropsOf = v => packCrops(crops, px, v)
  /** The view composed (wheels, suspension) and turned to the car's exact heading `to`, into a canvas. */
  function composePack(v, s, into = carPack[0], to = v.heading, back = 0) {
    const [, , W, H] = v.rect, n = W * H, { base, body } = cropsOf(v)
    ensureBuf(buf, n)
    const out = buf.a.subarray(0, n * 4), unsprung = buf.unsprung.subarray(0, n)
    out.set(base); unsprung.fill(0)
    const wv = px.wheelsReady && pack.wheels?.views?.[String(v.heading)]
    if (wv) {
      const Wh = pack.wheels, k = wheelPhase(Wh, s.distance)
      const st = nearestSteer(Wh.steers.filter(a => a !== 0), s.steer)
      writeWheels(out, base, W, px, Wh, wv, k, st, unsprung)
      // At speed the spokes blur: every roll phase averaged, over the current one (side-on views,
      // where spokes show; a few views cached).
      const blur = Math.abs(((v.heading % 180) + 180) % 180 - 90) > 50 ? wheelBlur(s.speed) : 0
      if (blur > 0) {
        const avg = spunPack(v, wv, st, base, W, H), kb = blur
        for (let i = 0; i < n * 4; i++) out[i] += (avg[i] - out[i]) * kb
      }
    }
    const b = pack.body
    const { painted } = suspendView(buf, pack, body, out, unsprung, W, H, { heave: s.heave, pitch: s.pitch, roll: s.roll })
    // Hand-over only: the render starts leaning toward the drawing's tones, then lets go.
    if (back > 0) applyLut(painted, tone().toDrawing, back)
    let img = { data: painted, width: W, height: H, pad: 0 }
    // Turned to the car's exact heading, and tilted to the camera's exact pitch (between elevation packs).
    const dh = ((to - v.heading + 540) % 360) - 180, dEl = (s.elev ?? pack.camera.elevationDeg) - pack.camera.elevationDeg
    if (body && (Math.abs(dh) > .02 || Math.abs(dEl) > .02)) {
      const el = pack.camera.elevationDeg * Math.PI / 180, e2 = el + dEl * Math.PI / 180, ppu = b.nativePxPerUnit
      const tilt = Math.abs(dEl) > .02 ? { gy: (v.ground ?? v.anchor)[1], cosEl: Math.cos(el), sinTo: Math.sin(e2), cosTo: Math.cos(e2) } : null
      img = turnView(painted, body, W, H, v.heading, v.heading + dh, { kl: b.longHalf * ppu / 127.5, kt: b.latHalf * ppu / 127.5, sinEl: Math.sin(el), pad: 12, tilt }, turnScratch)
    }
    if (into.c.width !== img.width || into.c.height !== img.height) { into.c.width = img.width; into.c.height = img.height }
    if (into.img?.width !== img.width || into.img?.height !== img.height) into.img = new ImageData(img.width, img.height)
    into.img.data.set(img.data.subarray(0, img.width * img.height * 4)); into.g.putImageData(into.img, 0, 0)
    return img.pad
  }

  // ── the street ─────────────────────────────────────────────────────────
  // Line first, then tone: each item is drawn in from its reveal time.
  const lineR = (it, tau) => smooth(it.at, it.at + .9, tau)
  const fillR = (it, tau) => smooth(it.at + .35, it.at + 1.5, tau)
  let fogRef = 0
  const fog = depth => 1 - Math.exp(-Math.max(0, depth - fogRef) / (78 * PX_PER_M))
  function strokePartial(g, pts, r, closed, over = 0) {
    if (r <= 0 || pts.length < 2) return
    if (r >= 1 && over > 0) {
      // A finished outline: each edge drawn separately, running slightly past its corners, as a pencil construction line does.
      const P = closed ? [...pts, pts[0]] : pts
      g.beginPath()
      for (let i = 1; i < P.length; i++) {
        const [x0, y0] = P[i - 1], [x1, y1] = P[i], l = Math.hypot(x1 - x0, y1 - y0)
        if (l < 1) continue
        const e = Math.min(over, l * .08) / l
        g.moveTo(x0 - (x1 - x0) * e, y0 - (y1 - y0) * e); g.lineTo(x1 + (x1 - x0) * e, y1 + (y1 - y0) * e)
      }
      g.stroke(); return
    }
    const segs = []; let total = 0
    const P = closed ? [...pts, pts[0]] : pts
    for (let i = 1; i < P.length; i++) { const l = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); segs.push(l); total += l }
    let left = total * r
    g.beginPath(); g.moveTo(P[0][0], P[0][1])
    for (let i = 1; i < P.length && left > 0; i++) {
      const l = segs[i - 1], t = Math.min(1, left / (l || 1))
      g.lineTo(P[i - 1][0] + (P[i][0] - P[i - 1][0]) * t, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * t); left -= l
    }
    g.stroke()
  }
  function face(g, cam, quad, tone, it, tau, normal) {
    const pts = cam.polygon(quad)
    if (!pts) return null
    const c = quad.reduce((a, p) => [a[0] + p[0] / 4, a[1] + p[1] / 4, a[2] + p[2] / 4], [0, 0, 0])
    const v = cam.project(c[0], c[1], c[2]), fg = v ? fog(v.depth) : 1
    const shade = .82 + .18 * Math.max(0, normal[0] * SUN[0] + normal[1] * SUN[1] + normal[2] * SUN[2])
    const fr = fillR(it, tau), lr = lineR(it, tau)
    if (fr > 0) {
      g.fillStyle = rgb(mix(PAPER.map(c => c * tone * shade), PAPER, fg), fr)
      g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); g.fill()
    }
    const lit = normal[0] * SUN[0] + normal[1] * SUN[1] + normal[2] * SUN[2]
    if (lit < .05 && fr > 0 && fg < .8 && quad.length === 4) hatch(g, cam, quad, fr * (1 - fg))
    g.strokeStyle = rgb(INK, .58 * (1 - fg)); g.lineWidth = .8
    strokePartial(g, pts, lr, true, 4 * (1 - fg))
    return fg
  }
  // Light diagonal hatching on faces in shade, fixed to the surface (no swimming as the camera moves).
  function hatch(g, cam, quad, a) {
    const [A, B, , D] = quad, step = .75 * PX_PER_M
    const e1 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], e2 = [D[0] - A[0], D[1] - A[1], D[2] - A[2]]
    const L1 = Math.hypot(...e1), L2 = Math.hypot(...e2), n = Math.floor((L1 + L2) / step)
    if (n > 400) return
    g.strokeStyle = rgb(INK, .09 * a); g.lineWidth = .5
    for (let i = 1; i < n; i++) {
      // Lines of constant (u/L1 + v/L2)·… : from the e1 edge to the e2 edge at 45° in the face.
      const d = i * step, u = Math.min(d, L1), v = d - u, u2 = Math.max(0, d - L2), v2 = d - u2
      const P = (uu, vv) => [A[0] + e1[0] * uu / L1 + e2[0] * vv / L2, A[1] + e1[1] * uu / L1 + e2[1] * vv / L2, A[2] + e1[2] * uu / L1 + e2[2] * vv / L2]
      for (const run of cam.polyline([P(u, v), P(u2, Math.min(v2, L2))])) { g.beginPath(); run.forEach(([x, y], j) => j ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke() }
    }
  }
  function drawBox(g, cam, b, tau) {
    const C = cam.position, h = b.h
    const faces = [
      { n: [0, 0, 1], q: [[b.x0, 0, b.z1], [b.x1, 0, b.z1], [b.x1, h, b.z1], [b.x0, h, b.z1]], key: 'z1', vis: C[2] > b.z1 },
      { n: [0, 0, -1], q: [[b.x1, 0, b.z0], [b.x0, 0, b.z0], [b.x0, h, b.z0], [b.x1, h, b.z0]], key: 'z0', vis: C[2] < b.z0 },
      { n: [1, 0, 0], q: [[b.x1, 0, b.z1], [b.x1, 0, b.z0], [b.x1, h, b.z0], [b.x1, h, b.z1]], key: 'x1', vis: C[0] > b.x1 },
      { n: [-1, 0, 0], q: [[b.x0, 0, b.z0], [b.x0, 0, b.z1], [b.x0, h, b.z1], [b.x0, h, b.z0]], key: 'x0', vis: C[0] < b.x0 },
      { n: [0, 1, 0], q: [[b.x0, h, b.z0], [b.x1, h, b.z0], [b.x1, h, b.z1], [b.x0, h, b.z1]], key: 'top', vis: C[1] > h },
    ]
    for (const f of faces) {
      if (!f.vis) continue
      const fg = face(g, cam, f.q, b.tone * (f.key === 'top' ? 1.04 : 1), b, tau, f.n)
      if (fg === null || fg > .92 || f.key === 'top') continue
      // Street face: floor lines, bays, a storefront band, and sometimes a blade sign.
      const lr = lineR(b, tau - .25), a = .24 * (1 - fg) * lr
      if (a <= .01) continue
      g.strokeStyle = rgb(INK, a); g.lineWidth = .6
      const along = f.key === 'z1' || f.key === 'z0' ? 'x' : 'z', p0 = along === 'x' ? b.x0 : b.z0, p1 = along === 'x' ? b.x1 : b.z1
      const at = (u, y) => along === 'x' ? [u, y, f.key === 'z1' ? b.z1 : b.z0] : [f.key === 'x1' ? b.x1 : b.x0, y, u]
      const seg = (A, B) => { for (const run of cam.polyline([A, B])) { g.beginPath(); run.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke() } }
      const base = b.storefront ? b.floor * 1.25 : b.floor
      const bays = Math.max(1, Math.round((p1 - p0) / (b.bay * 2.2))), bw = (p1 - p0) / bays
      // Windows: one opening per bay and floor, a darker tone with a fine edge (skipped where fog or size hides them).
      const probe = cam.project(...at((p0 + p1) / 2, h / 2)), tiny = !probe || bw * probe.k < 4
      const win = mix(PAPER.map(c => c * b.tone * .8), PAPER, fg)
      for (let y = base; y < h - b.floor * .5 && !tiny; y += b.floor) {
        for (let i = 0; i < bays; i++) {
          const u0 = p0 + bw * (i + .22), u1 = p0 + bw * (i + .78), y0 = y + b.floor * .28, y1 = y + b.floor * .8
          const q = cam.polygon([at(u0, y0), at(u1, y0), at(u1, y1), at(u0, y1)])
          if (!q) continue
          g.fillStyle = rgb(win, .85 * lr); g.beginPath(); q.forEach(([x, yy], j) => j ? g.lineTo(x, yy) : g.moveTo(x, yy)); g.closePath(); g.fill(); g.stroke()
        }
      }
      if (b.storefront) {
        const q = cam.polygon([at(p0 + .4 * b.bay, .2 * b.floor), at(p1 - .4 * b.bay, .2 * b.floor), at(p1 - .4 * b.bay, base * .8), at(p0 + .4 * b.bay, base * .8)])
        if (q) { g.fillStyle = rgb(mix(PAPER.map(c => c * b.tone * .74), PAPER, fg), .9 * lr); g.beginPath(); q.forEach(([x, yy], j) => j ? g.lineTo(x, yy) : g.moveTo(x, yy)); g.closePath(); g.fill(); g.stroke() }
        g.strokeStyle = rgb(INK, a * 1.8); seg(at(p0, base * .9), at(p1, base * .9))
      }
      if (b.sign && fg < .7) {
        const u = p0 + (p1 - p0) * b.sign.at, out = 1.1 * PX_PER_M, sy = h - b.floor * .8
        const n = f.n, o = (q, d) => [q[0] + n[0] * d, q[1], q[2] + n[2] * d]
        const sq = [o(at(u, sy - b.sign.h), .15 * PX_PER_M), o(at(u, sy - b.sign.h), out), o(at(u, sy), out), o(at(u, sy), .15 * PX_PER_M)]
        face(g, cam, sq, .9, { at: b.at + .4 }, tau, [n[2], 0, -n[0]])
      }
    }
  }
  function drawPole(g, cam, p, tau) {
    const a = cam.project(p.x, 0, p.z), b = cam.project(p.x, p.h, p.z)
    if (!a || !b) return
    const fg = fog(a.depth), lr = lineR(p, tau)
    g.strokeStyle = rgb(INK, .55 * (1 - fg)); g.lineWidth = Math.max(.6, Math.min(2.2, .22 * PX_PER_M * a.k))
    strokePartial(g, [[a.x, a.y], [b.x, b.y]], lr, false)
    const arm = cam.project(p.x - .9 * PX_PER_M, p.h * .93, p.z)
    if (arm && lr > .9) { g.lineWidth = .7; g.beginPath(); g.moveTo(arm.x, arm.y); const c = cam.project(p.x + .5 * PX_PER_M, p.h * .93, p.z); if (c) { g.lineTo(c.x, c.y); g.stroke() } }
  }
  function drawWires(g, cam, tau) {
    const P = world.poles
    for (let i = 1; i < P.length; i++) {
      const a = P[i - 1], b = P[i], r = Math.min(lineR(a, tau - .5), lineR(b, tau - .5))
      if (r <= 0) continue
      for (const off of [-.5, .3]) {
        const pts = []
        for (let j = 0; j <= 10; j++) { const u = j / 10; pts.push([a.x + off * PX_PER_M + (b.x - a.x) * u, a.h * .93 - Math.sin(u * Math.PI) * .7 * PX_PER_M, a.z + (b.z - a.z) * u]) }
        for (const run of cam.polyline(pts)) {
          const v = cam.project(...pts[5]); const fg = v ? fog(v.depth) : 1
          g.strokeStyle = rgb(INK, .32 * (1 - fg)); g.lineWidth = .55; strokePartial(g, run, r, false)
        }
      }
    }
  }

  // ── frame ──────────────────────────────────────────────────────────────
  let renderMs = 0
  function render() {
    const t0 = performance.now()
    paint()
    renderMs = performance.now() - t0
  }
  function paint() {
    if (disposed) return
    const { width, height, dpr } = view
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.fillStyle = rgb(PAPER); ctx.fillRect(0, 0, width, height)
    if (!ready) return
    const s = tl.at(t), cam = camera(s), tau = s.reveal
    fogRef = s.dist - tl.chaseDist
    const world3d = smooth(0, 2.5, tau)

    // Ground: a faint tint below the horizon, deepening with distance.
    const hz = cam.horizon()
    if (world3d > 0) {
      const top = Math.max(0, Math.min(height, hz))
      const grad = ctx.createLinearGradient(0, top, 0, height)
      grad.addColorStop(0, rgb(mix(TONES.ground, PAPER, .55), world3d)); grad.addColorStop(1, rgb(TONES.ground, world3d))
      ctx.fillStyle = grad; ctx.fillRect(0, top, width, height - top)
      if (hz > 0 && hz < height) {
        const haze = ctx.createLinearGradient(0, hz - 60, 0, hz + 4)
        haze.addColorStop(0, rgb(PAPER, 0)); haze.addColorStop(1, rgb([236, 230, 219], .8 * world3d))
        ctx.fillStyle = haze; ctx.fillRect(0, hz - 60, width, 64)
      }
    }
    for (const f of world.far) {
      const pts = f.pts.map(([x, y]) => cam.project(x, y, f.z)).filter(Boolean)
      const r = fillR(f, tau)
      if (pts.length > 2 && r > 0) {
        const base = cam.project(f.pts[0][0], 0, f.z), endp = cam.project(f.pts[f.pts.length - 1][0], 0, f.z)
        ctx.fillStyle = rgb([226, 222, 213], .55 * r); ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))
        if (base && endp) { ctx.lineTo(endp.x, endp.y); ctx.lineTo(base.x, base.y) } ctx.closePath(); ctx.fill()
      }
    }
    for (const gp of world.ground) {
      const pts = cam.polygon(gp.pts.map(([x, z]) => [x, 0, z])), r = fillR(gp, tau)
      if (!pts || r <= 0) continue
      ctx.fillStyle = rgb(TONES[gp.tone], r); ctx.beginPath(); pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); ctx.fill()
    }
    for (const m of world.marks) {
      const r = lineR(m, tau)
      if (r <= 0) continue
      const mid = m.pts[Math.floor(m.pts.length / 2)], v = cam.project(mid[0], 0, mid[1]), fg = v ? fog(v.depth) : 1
      const w = m.kind === 'dash' ? 1.3 : m.kind === 'stop' ? 1.6 : .8
      ctx.strokeStyle = rgb(INK, (m.kind === 'edge' ? .22 : m.kind === 'dash' ? .3 : .48) * (1 - fg)); ctx.lineWidth = w
      for (const run of cam.polyline(m.pts.map(([x, z]) => [x, 0, z]))) strokePartial(ctx, run, r, false)
    }
    // The approved stage's hairline and sparse ground marks (lab.html: #c6c0b4 line on the ground,
    // #d9d3c7 15 px marks every 72 px, 7 px below), fixed to the ground and fading as the street draws in.
    const stage = 1 - smooth(.6, 3.2, tau)
    if (stage > 0) {
      const zA = tl.at(0).tz, k0 = view.stageScale
      const a = cam.project(-1e4, 0, zA), b = cam.project(1e4, 0, zA)
      if (a && b) {
        ctx.strokeStyle = rgb([198, 192, 180], stage); ctx.lineWidth = 1
        ctx.beginPath(); ctx.moveTo(a.x, Math.round(a.y)); ctx.lineTo(b.x, Math.round(b.y)); ctx.stroke()
        ctx.strokeStyle = rgb([217, 211, 199], stage); ctx.beginPath()
        // At speed each mark streaks into its own motion blur (a 1/40 s exposure).
        const x0 = -(450 - 35) / k0, step = 72 / k0, streak = s.speed / 40 * smooth(2 * PX_PER_M, 8 * PX_PER_M, s.speed)
        for (let i = Math.floor((s.tx - view.width / k0) / step) - 1; i < (s.tx + view.width / k0) / step; i++) {
          // 7 stage px below the line, on screen: at a level camera the ground has no depth to place them in.
          const p = cam.project(x0 + i * step, 0, zA), q = cam.project(x0 + i * step + 15 / k0 + streak, 0, zA)
          if (p && q) { const dy = 7 * p.k / k0; ctx.moveTo(p.x, Math.round(p.y + dy)); ctx.lineTo(q.x, Math.round(q.y + dy)) }
        }
        ctx.stroke()
      }
    }

    // Depth-sorted: buildings, poles and the car.
    const items = []
    for (const b of world.boxes) { if (lineR(b, tau) <= 0) continue; const v = cam.view((b.x0 + b.x1) / 2, b.h * .3, (b.z0 + b.z1) / 2); items.push({ d: v[2], draw: () => drawBox(ctx, cam, b, tau) }) }
    for (const p of world.poles) { if (lineR(p, tau) <= 0) continue; const v = cam.view(p.x, 0, p.z); items.push({ d: v[2], draw: () => drawPole(ctx, cam, p, tau) }) }
    const carDepth = cam.view(s.x, 0, s.z)[2]
    items.push({ d: carDepth, draw: () => { drawSpeedLines(s, cam); drawCar(s, cam) } })
    // Graphite dust from the sliding tyres, depth-sorted with the car and the street.
    for (const f of tyre.puffs) {
      const age = (s.ms - f.t0) / f.life
      if (age < 0 || age >= 1) continue
      const v = cam.view(f.x + f.vx * age * f.life / 1000, 0, f.z + f.vz * age * f.life / 1000)
      items.push({ d: v[2] + .5, draw: () => drawPuff(cam, f, age) })
    }
    if (tyre.skid.length) drawSkids(s, cam)
    items.sort((a, b) => b.d - a.d)
    for (const it of items) it.draw()
    drawWires(ctx, cam, tau)

    // Paper tooth: stable in screen space (the drawing's paper), arriving with the world.
    if (world3d > 0 && grain) { ctx.globalAlpha = .55 * world3d; ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = grain; ctx.fillRect(0, 0, width, height); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over' }
    if (debug) drawDebug(s, cam)
    canvas.dataset.painted = painted
    status(s)
  }

  // Where the car stands on screen and the heading it is seen at (review and motion checks).
  function carScreen() {
    const s = tl.at(t), cam = camera(s), p = cam.project(s.x, 0, s.z)
    return p ? [+p.x.toFixed(2), +p.y.toFixed(2), +p.k.toFixed(4), +relativeHeading(s.heading, cam.rayHeading(s.x, s.z)).toFixed(2)] : null
  }
  /** The loaded elevations either side of the camera's pitch, and the blend between them: neighbouring
   *  elevations differ little, so only the middle of each step is blended (two packs cost double). */
  function bracket(e) {
    let i = 0
    while (i < packs.length - 1 && packs[i + 1].el <= e) i++
    const lo = packs[i], hi = packs[Math.min(i + 1, packs.length - 1)], w = hi === lo ? 0 : smooth(.3, .7, (e - lo.el) / (hi.el - lo.el))
    return w < .002 ? [lo, lo, 0] : w > .998 ? [hi, hi, 0] : [lo, hi, w]
  }
  /** A view's extent along the ground (native px from its ground point): the body's lowest band. */
  function footprint(v) {
    const c = cropsOf(v)
    if (c.foot !== undefined) return c.foot
    const [, , W, H] = v.rect, g = v.ground ?? v.anchor, y1 = Math.min(H - 1, Math.round(g[1])), y0 = Math.max(0, y1 - 40)
    let x0 = W, x1 = -1
    for (let y = y0; y <= y1; y++) for (let x = 0; x < W; x++) if (c.base[(y * W + x) * 4 + 3] > 127) { x0 = Math.min(x0, x); x1 = Math.max(x1, x) }
    return (c.foot = x1 < 0 ? null : [x0 - g[0], x1 - g[0]])
  }
  /** The pencil contact shadow under the eye-level render (rendered edge-on, the pack has none): a
   *  soft dark band along the ground like the approved drawing's, giving way to the packs' own
   *  shadows as the camera climbs. */
  function contactShadow(v, p, k) {
    const f = footprint(v)
    if (!f || k <= .01) return
    const rx = (f[1] - f[0]) / 2 * p.k * 1.04, ry = 4.2 * p.k
    ctx.save(); ctx.translate(p.x + (f[0] + f[1]) / 2 * p.k, p.y); ctx.scale(rx, ry)
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
    g.addColorStop(0, rgb(INK, .58 * k)); g.addColorStop(.72, rgb(INK, .44 * k)); g.addColorStop(1, rgb(INK, 0))
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 1, 0, 2 * Math.PI); ctx.fill(); ctx.restore()
  }
  function drawCar(s, cam) {
    const rh = relativeHeading(s.heading, cam.rayHeading(s.x, s.z))
    const [lo, hi, w] = bracket(s.elev)
    use(lo)
    const shadow = lo.el < 1 ? 1 - smooth(2, 6, s.elev) : 0
    const zA = tl.at(0).tz, a = cam.project(s.x, 0, s.z + zA), p = cam.project(s.x, 0, s.z)
    const u = s.ms - swapAt, ramp = ([a0, a1]) => clamp((u - a0) / (a1 - a0), 0, 1), ease = ([a0, a1]) => smooth(a0, a1, u)
    // The render keeps the drawing's tones until the drift, then settles into its own over the first
    // second of the slide, where the turn and the camera hide the change.
    const back = BACK_MAX * (1 - smooth(tl.markers.drift + RELAX[0], tl.markers.drift + RELAX[1], s.ms))
    if (!px || !p || u < HAND.lines[0]) {
      if (!a) return
      draw2D(ctx, s, a.x, a.y, a.k, px ? MATCH_MAX * ease(HAND.match) : 0); painted = `2D v${DEPARTURE_VERSION}`; paintedView = 180
      if (compare && s.ms >= T.ignitionStart) paintPack(nearestView(pack.views.list, 180), s, cam, .4)
      return
    }
    const pair = viewPair(rh)
    paintedView = pair.w < .5 ? pair.a.heading : pair.b.heading
    const near = pair.w < .5 ? pair.a : pair.b
    if (u >= HAND.done || !a) {
      contactShadow(near, p, shadow)
      // Between two elevations the higher is laid over the lower as the camera climbs.
      paintPack(pair, s, cam, 1, back); painted = `pack ${pack.version} · ${lo.el}°`
      if (w > 0) { use(hi); paintPack(viewPair(rh), s, cam, w, back); painted += ` → ${hi.el}° ${(w * 100).toFixed(0)}%`; use(lo) }
      if (compare && paintedView <= 200 && a) { ctx.globalAlpha = .4; draw2D(ctx, s, a.x, a.y, a.k); ctx.globalAlpha = 1 }
      return
    }
    const ph = { match: MATCH_MAX * ease(HAND.match), lines: ramp(HAND.lines), lineAlpha: 1 - ease(HAND.lineFade), shade: ramp(HAND.shade), back }
    contactShadow(near, p, shadow * ph.shade) // under the drawing's own, appearing where the hatching takes it away
    handOver(s, a, p, pair, ph); painted = `2D → pack · lines ${ph.lines.toFixed(2)} · shade ${ph.shade.toFixed(2)}`
  }

  // ── the turn: the two rendered headings either side of the car's angle ──
  // The pack renders every 10°; painting only the nearest stepped the car round in visible
  // jumps. Both neighbours are turned to the car's exact heading through the body map
  // (turn.mjs), then summed (premultiplied) by how near each is, so the turn is continuous.
  function viewPair(rh) {
    const list = pack.views.list, step = 360 / list.length, lo = Math.floor(mod(rh, 360) / step) * step
    const at = h => list.find(v => v.heading === mod(h, 360)) ?? nearestView(list, h)
    return { a: at(lo), b: at(lo + step), w: (mod(rh, 360) - lo) / step, rh }
  }
  /** Composes the pair into work[0] in pack pixels; returns its ground point inside that canvas. */
  function composePair(pair, s, back = 0) {
    const views = pair.w <= 0 ? [[pair.a, 1]] : pair.w >= 1 ? [[pair.b, 1]] : [[pair.a, 1 - pair.w], [pair.b, pair.w]]
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
    const grounds = []
    views.forEach(([v], i) => {
      const pad = composePack(v, s, carPack[i], pair.rh ?? v.heading, back), g = v.ground ?? v.anchor, gx = g[0] + pad, gy = g[1] + pad
      grounds[i] = [gx, gy]; const { width: W, height: H } = carPack[i].c
      x0 = Math.min(x0, -gx); y0 = Math.min(y0, -gy); x1 = Math.max(x1, W - gx); y1 = Math.max(y1, H - gy)
    })
    x0 = Math.floor(x0); y0 = Math.floor(y0)
    const { c, g } = work[0], W = Math.ceil(x1) - x0, H = Math.ceil(y1) - y0
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H } else g.clearRect(0, 0, W, H)
    g.globalCompositeOperation = 'lighter'
    views.forEach(([, w], i) => { g.globalAlpha = w; g.drawImage(carPack[i].c, -grounds[i][0] - x0, -grounds[i][1] - y0) })
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'
    return [-x0, -y0]
  }
  function drawPair(g, pair, s, p, alpha = 1, back = 0) {
    const at = composePair(pair, s, back)
    g.save(); g.globalAlpha = alpha; g.translate(p.x, p.y); g.scale(p.k, p.k)
    g.imageSmoothingEnabled = !Number.isInteger(p.k * view.dpr); g.imageSmoothingQuality = 'high'
    g.drawImage(work[0].c, -at[0], -at[1]); g.restore()
  }
  function paintPack(v, s, cam, alpha, back = 0) {
    const p = cam.project(s.x, 0, s.z)
    if (p) drawPair(ctx, v.a ? v : { a: v, b: v, w: 0 }, s, p, alpha, back)
  }

  // ── the change: the render drawn in over the drawing ───────────────────
  // Line first, then tone, as the street is drawn. While the car still drives straight the
  // drawing leans toward the render's tones (match); the render's own contours are pencilled
  // in nose to tail over it (lines); short diagonal hatch strokes then shade the render in,
  // each replacing the drawing beneath it, the render starting toned toward the drawing and
  // letting go (shade, back); the pencil lines fade into the render's own edges. Every field
  // is fixed to the car (car pixels from its ground point), so nothing swims.
  const HAND = { match: [-1700, -900], lines: [-1500, -400], shade: [-600, 700], lineFade: [300, 1100], done: 1100 } // ms from the swap
  const RELAX = [-150, 850] // ms from the drift: the render settles into its own tones
  const MATCH_MAX = .85, BACK_MAX = .85
  /** Tone tables between the drawing (at the swap) and the render's side view, made once. Neither car is reshaped. */
  function tone() {
    if (lut) return lut
    // The change happens at the lowest elevation: its side view is the one the drawing meets.
    const was = { pack, px, crops, spunViews }; use(packs[0])
    try { return makeTone() } finally { use(was) }
  }
  function makeTone() {
    const s = tl.at(swapAt), f = departureFrame(M, T, s.ms, s.distance)
    const c = document.createElement('canvas'); c.width = W2; c.height = H2
    const g = c.getContext('2d', { willReadFrequently: true })
    g.drawImage(images[f.kind === 'drive' ? f.wheel : f.car], 0, 0); g.drawImage(images[f.person], ...f.at)
    const d2 = g.getImageData(0, 0, W2, H2).data, v = nearestView(pack.views.list, 180), base = cropsOf(v).base
    c.width = c.height = 0
    return (lut = { toRender: matchLut(lumaHistogram(d2), lumaHistogram(base)), toDrawing: matchLut(lumaHistogram(base), lumaHistogram(d2)) })
  }
  const HATCH = (() => { const t = 40 * Math.PI / 180; return { c: Math.cos(t), s: Math.sin(t), gap: 3.2 } })()
  const hash = (a, b) => { let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296 }
  function handOver(s, a, p, pair, ph) {
    const d = view.dpr, k2 = a.k, gA = M.groundAnchor
    // Screen bounds (device px) covering the drawing and the render.
    const r2 = [a.x - gA[0] * k2, a.y - gA[1] * k2, a.x + (W2 - gA[0]) * k2, a.y + (H2 - gA[1]) * k2]
    const at = composePair(pair, s, ph.back), pw = work[0].c.width, phh = work[0].c.height
    const rp = [p.x - at[0] * p.k, p.y - at[1] * p.k, p.x + (pw - at[0]) * p.k, p.y + (phh - at[1]) * p.k]
    const ox = Math.floor(Math.min(r2[0], rp[0]) * d) - 1, oy = Math.floor(Math.min(r2[1], rp[1]) * d) - 1
    const W = Math.ceil(Math.max(r2[2], rp[2]) * d) + 1 - ox, H = Math.ceil(Math.max(r2[3], rp[3]) * d) + 1 - oy
    const [A, B] = [work[1], work[2]]
    for (const { c, g } of [A, B]) { if (c.width !== W || c.height !== H) { c.width = W; c.height = H } g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H) }
    // A: the drawing (tone-matched); B: the render (composed into work[0] above).
    if (ph.shade < 1) { A.g.setTransform(d, 0, 0, d, -ox, -oy); draw2D(A.g, s, a.x, a.y, a.k, ph.match) }
    if (ph.shade > 0) {
      B.g.setTransform(d, 0, 0, d, -ox, -oy); B.g.save(); B.g.translate(p.x, p.y); B.g.scale(p.k, p.k)
      B.g.imageSmoothingEnabled = !Number.isInteger(p.k * d); B.g.imageSmoothingQuality = 'high'
      B.g.drawImage(work[0].c, -at[0], -at[1]); B.g.restore()
    }
    if (ph.shade > 0 && ph.shade < 1) {
      // The mask: 1 where the render has been shaded in. Worked at CSS pixels (the strokes are
      // several pixels wide) and drawn up to device pixels smoothed, which also softens their edges.
      const mw = Math.ceil(W / d), mh = Math.ceil(H / d)
      if (maskCanvas.width !== mw || maskCanvas.height !== mh) { maskCanvas.width = mw; maskCanvas.height = mh }
      if (maskImg?.width !== mw || maskImg?.height !== mh) maskImg = new ImageData(mw, mh)
      const md = maskImg.data, soft = .09, P = -soft + ph.shade * (1 + 2 * soft)
      const { c: hc, s: hs, gap } = HATCH
      for (let j = 0; j < mh; j++) {
        const cy = (oy / d + j + .5 - p.y) / p.k
        for (let i = 0; i < mw; i++) {
          const cx = (ox / d + i + .5 - p.x) / p.k
          const along = cx * hc - cy * hs, band = Math.floor((cx * hs + cy * hc) / gap)
          // Each stroke grows from its middle out to tapered ends.
          const L = 18 + 30 * hash(band, 7), u = (along + hash(band, 3) * L) / L, seg = Math.floor(u), e = Math.abs(u - seg - .5) * 2
          const v = .52 * clamp(cx / 380 + .5, 0, 1) + .34 * hash(band, seg) + .14 * e * e
          md[(j * mw + i) * 4 + 3] = clamp((P - v) / soft, 0, 1) * 255
        }
      }
      maskCtx.putImageData(maskImg, 0, 0)
      for (const L of [A, B]) { L.g.setTransform(1, 0, 0, 1, 0, 0); L.g.imageSmoothingEnabled = true }
      A.g.globalCompositeOperation = 'destination-out'; A.g.drawImage(maskCanvas, 0, 0, mw * d, mh * d)
      B.g.globalCompositeOperation = 'destination-in'; B.g.drawImage(maskCanvas, 0, 0, mw * d, mh * d)
    }
    if (ph.shade > 0) { A.g.setTransform(1, 0, 0, 1, 0, 0); A.g.globalCompositeOperation = 'lighter'; A.g.drawImage(B.c, 0, 0) }
    A.g.globalCompositeOperation = B.g.globalCompositeOperation = 'source-over'
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(A.c, ox, oy); ctx.restore()
    if (ph.lines > 0 && ph.lineAlpha > 0) drawLines(p, at, pw, phh, ph)
  }
  /** The render's own contours as pencil lines over the car, drawn in nose to tail. */
  function drawLines(p, at, W, H, ph) {
    const src = work[0].g.getImageData(0, 0, W, H).data
    const ink = inkLines(src, W, H, { paperLuma: .299 * PAPER[0] + .587 * PAPER[1] + .114 * PAPER[2] }, lines.scratch)
    if (lines.c.width !== W || lines.c.height !== H) { lines.c.width = W; lines.c.height = H }
    if (lines.img?.width !== W || lines.img?.height !== H) lines.img = new ImageData(W, H)
    const o = lines.img.data, soft = .06, P = -soft + ph.lines * (1 + 2 * soft), k = .8 * ph.lineAlpha
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
      const st = ink[i], j = i * 4
      if (!st) { o[j + 3] = 0; continue }
      const cx = x - at[0], cy = y - at[1], v = .82 * clamp(cx / 380 + .5, 0, 1) + .18 * hash(Math.floor(cx / 7), Math.floor(cy / 7))
      o[j] = INK[0]; o[j + 1] = INK[1]; o[j + 2] = INK[2]; o[j + 3] = 255 * st * k * clamp((P - v) / soft, 0, 1)
    }
    lines.g.putImageData(lines.img, 0, 0)
    ctx.save(); ctx.translate(p.x, p.y); ctx.scale(p.k, p.k)
    ctx.imageSmoothingEnabled = !Number.isInteger(p.k * view.dpr); ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(lines.c, -at[0], -at[1]); ctx.restore()
  }
  function drawDebug(s, cam) {
    ctx.save(); ctx.lineWidth = 1; ctx.font = '11px ui-monospace, monospace'
    const pts = []
    for (let d = 0; d < route.total; d += 40) { const q = route.poseAt(d); const p = cam.project(q.x, 0, q.z); if (p) pts.push(p) }
    ctx.strokeStyle = 'rgba(200,60,40,.5)'; ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.stroke()
    const cross = (p, c) => { if (!p) return; ctx.strokeStyle = c; ctx.beginPath(); ctx.moveTo(p.x - 6, p.y); ctx.lineTo(p.x + 6, p.y); ctx.moveTo(p.x, p.y - 6); ctx.lineTo(p.x, p.y + 6); ctx.stroke() }
    cross(cam.project(s.x, 0, s.z), 'rgba(200,60,40,.9)')
    cross(cam.project(s.tx, 0, s.tz), 'rgba(40,90,200,.9)')
    const rh = relativeHeading(s.heading, cam.rayHeading(s.x, s.z))
    const lines = [`t ${(s.ms / 1000).toFixed(2)} s  τ ${s.reveal.toFixed(2)}`, `pose ${(s.x / PX_PER_M).toFixed(1)}, ${(s.z / PX_PER_M).toFixed(1)} m  hdg ${s.heading.toFixed(1)}°  rel ${rh.toFixed(1)}° → view ${paintedView}`,
      `speed ${(s.speed / PX_PER_M).toFixed(2)} m/s (${s.speed.toFixed(0)} px/s)  accel ${(s.accel / PX_PER_M).toFixed(2)}`, `cam dist ${(s.dist / PX_PER_M).toFixed(1)} m  scale ${s.scale.toFixed(3)}  focal ${cam.focal.toFixed(0)} px`,
      `body heave ${s.heave.toFixed(2)} pitch ${s.pitch.toFixed(2)} roll ${s.roll.toFixed(2)} steer ${s.steer.toFixed(1)}°`, `painted ${painted}${wheelsReady() ? '' : ' (wheels warming)'}  camera ${s.elev.toFixed(1)}°`]
    ctx.fillStyle = 'rgba(240,237,230,.85)'; ctx.fillRect(8, 8, 430, lines.length * 15 + 8)
    ctx.fillStyle = '#5a554d'; lines.forEach((l, i) => ctx.fillText(l, 14, 22 + i * 15))
    ctx.restore()
  }

  // ── clock ──────────────────────────────────────────────────────────────
  function tick(now) {
    frame = 0
    const dt = Math.min(.1, last ? (now - last) / 1000 : 0); last = now
    // Never reach the swap before the pack's wheels are decoded: hold just before it.
    waiting = !wheelsReady() && t + dt * 1000 * rate >= swapAt + HAND.match[0] - 200
    if (!waiting) t += dt * 1000 * rate
    if (t >= tl.end) { t = tl.end; playing = false }
    render()
    if (playing && !document.hidden && !disposed) frame = requestAnimationFrame(tick); else last = 0
  }
  function start() { if (!frame && playing && ready && !document.hidden) { last = 0; frame = requestAnimationFrame(tick) } }
  function stop() { if (frame) cancelAnimationFrame(frame); frame = 0; last = 0 }

  function status(s) {
    const m = tl?.markers ?? {}
    const phase = !ready ? (error ? 'error' : 'loading') : s.ms < m.ignition ? departureFrame(M, T, s.ms).phase ?? 'Approach' : s.ms < m.drive ? 'Ignition' : s.ms < tl.J ? 'Drive away (approved)' : s.ms < swapAt + HAND.done ? 'Launch · the change' : s.ms < m.drift ? 'Launch' : s.ms < (m.chase ?? Infinity) ? 'Handbrake drift · into depth' : 'Rear chase'
    const st = { ready, error, loading: !ready && !error, playing, waiting, rate, debug, compare, t: Math.round(t), end: tl ? Math.round(tl.end) : 0, phase,
      painted, view: paintedView, speed: s ? +(s.speed / PX_PER_M).toFixed(1) : 0,
      markers: tl ? Object.fromEntries(Object.entries(m).map(([k, v]) => [k, Math.round(v)])) : {}, pack: top ? `${top.pack.displayName} · pack ${top.pack.version}${packs.length > 1 ? ` (${packs.map(P => P.el + '°').join(', ')})` : ''}` : '' }
    const key = JSON.stringify({ ...st, t: Math.round(t / 100) })
    if (key !== lastStatus) { lastStatus = key; onStatus(st) }
  }

  // ── loading ────────────────────────────────────────────────────────────
  ;(async () => {
    try {
      const json = async (u, optional) => { const r = await fetch(u, { signal: abort.signal }); if (!r.ok) { if (optional) return null; throw Error(u + ' ' + r.status) } return r.json() }
      const [dm, ...pms] = await Promise.all([json(DEPARTURE + 'manifest.json'), json(PACK + 'manifest.json'), ...LOWER.map(u => json(u + 'manifest.json', true).catch(() => null))])
      M = dm; T = departureTimeline(M)
      const found = [PACK, ...LOWER].map((url, i) => pms[i] && { url, el: pms[i].camera.elevationDeg, pack: pms[i] }).filter(Boolean)
      const files = departureFiles(M)
      const [imgs, ...atlases] = await Promise.all([
        Promise.all(files.map(f => decode(DEPARTURE + 'assets/' + f, abort.signal))),
        ...found.map(P => Promise.all([decode(P.url + P.pack.views.atlas, abort.signal), P.pack.body ? decode(P.url + P.pack.body.atlas, abort.signal) : null])),
      ])
      images = Object.fromEntries(files.map((f, i) => [f, imgs[i]]))
      c2.drawImage(images['suspension-mask.png'], 0, 0)
      const md = c2.getImageData(0, 0, W2, H2).data; weights = Uint8Array.from({ length: W2 * H2 }, (_, i) => md[i * 4]); c2.clearRect(0, 0, W2, H2)
      packs = found.map((P, i) => ({ ...P, px: { views: pixels(atlases[i][0]), body: atlases[i][1] && pixels(atlases[i][1]), wheels: null, wheelsReady: !P.pack.wheels }, crops: new Map(), spunViews: new Map() }))
      top = packs[0]; packs.sort((a, b) => a.el - b.el); use(top)
      grain = makeGrain()
      ready = true; measure(); rebuild(); render()
      if (autoplay && !motion.matches) { playing = true; start() }
      // Warm the wheel atlases while the 2D sequence plays, off the main thread: read back on it,
      // each (~57 MB) blocked the opening frames for 0.1-0.15 s on an M-class Mac, ~0.6 s on slower CPUs.
      for (const P of packs) if (P.pack.wheels) pixelsOffThread(P.url + P.pack.wheels.atlas, abort.signal).then(px => { if (disposed) return; P.px.wheels = px; P.px.wheelsReady = true; render(); if (playing) start() }).catch(() => {})
    } catch (e) {
      if (disposed || e?.name === 'AbortError') return
      error = 'The lab could not load its assets.'; status(null)
    }
  })()
  function makeGrain() {
    const c = document.createElement('canvas'); c.width = c.height = 160
    const g = c.getContext('2d'), d = g.createImageData(160, 160); let seed = 7
    const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    for (let i = 0; i < d.data.length; i += 4) { const v = 255 - Math.pow(r(), 3) * 34; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255 }
    g.putImageData(d, 0, 0)
    const pattern = ctx.createPattern(c, 'repeat'); c.width = c.height = 0 // the pattern keeps its own copy
    return pattern
  }

  const visibility = () => { if (document.hidden) stop(); else start() }
  document.addEventListener('visibilitychange', visibility)
  const key = e => {
    if (!ready) return
    if (e.key === ' ' || e.key === 'k') { api.toggle(); e.preventDefault() }
    else if (process.env.NODE_ENV !== 'production' && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { api.seek(t + (e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 1000 : 1000 / 30)); e.preventDefault() }
  }
  canvas.addEventListener('keydown', key)
  const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => { if (measure() && ready) render() }) : null
  observer?.observe(canvas)
  measure(); status(null)

  const api = {
    play() { if (!ready) return; if (t >= tl.end) t = 0; playing = true; start(); render() },
    pause() { playing = false; stop(); if (ready) render() },
    toggle() { playing ? api.pause() : api.play() },
    seek(ms) { if (!ready) return; t = clamp(ms, 0, tl.end); render() },
    replay() { if (!ready) return; t = 0; playing = true; start(); render() },
    /** Skip the approved 2D sequence: start just before the bridge takes over. */
    skipIntro() { if (!ready) return; t = Math.max(0, tl.J - 1200); playing = true; start(); render() },
    setRate(r) { rate = r; if (ready) render() },
    setDebug(on) { debug = !!on; if (ready) render() },
    setCompare(on) { compare = !!on; if (ready) render() },
    /**
     * Embedding (journey) only: paint the rendered car exactly as this frame paints it in the chase
     * (with the drawing's paper tooth over it) onto `g`: a transparent canvas of this canvas's size,
     * or, with `box` ({ x, y, w, h }, CSS px of this canvas), one holding just that region at the same
     * device resolution. False before the change is done. The exhibit never calls it.
     */
    paintCar(g, box = null) {
      if (!ready || disposed || !px) return false
      const s = tl.at(t), cam = camera(s), p = cam.project(s.x, 0, s.z)
      if (!p || s.ms < swapAt + HAND.done) return false
      const rh = relativeHeading(s.heading, cam.rayHeading(s.x, s.z)), [lo, hi, w] = bracket(s.elev)
      const back = BACK_MAX * (1 - smooth(tl.markers.drift + RELAX[0], tl.markers.drift + RELAX[1], s.ms))
      const { width, height, dpr } = view, b = box ?? { x: 0, y: 0, w: width, h: height }
      // Stage coordinates throughout (the paper tooth's pattern stays anchored to the stage).
      g.save(); g.setTransform(dpr, 0, 0, dpr, -b.x * dpr, -b.y * dpr); g.clearRect(b.x, b.y, b.w, b.h)
      use(lo); drawPair(g, viewPair(rh), s, p, 1, back)
      if (w > 0) { use(hi); drawPair(g, viewPair(rh), s, p, w, back); use(lo) }
      // The paper tooth the frame multiplies over everything, kept to the car's own coverage.
      const world3d = smooth(0, 2.5, s.reveal)
      if (grain && world3d > 0) {
        if (carMask.width !== g.canvas.width || carMask.height !== g.canvas.height) { carMask.width = g.canvas.width; carMask.height = g.canvas.height }
        const m = carMask.getContext('2d'); m.setTransform(1, 0, 0, 1, 0, 0); m.clearRect(0, 0, carMask.width, carMask.height); m.drawImage(g.canvas, 0, 0)
        g.globalAlpha = .55 * world3d; g.globalCompositeOperation = 'multiply'; g.fillStyle = grain; g.fillRect(b.x, b.y, b.w, b.h)
        g.globalAlpha = 1; g.globalCompositeOperation = 'destination-in'; g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(carMask, 0, 0)
      }
      g.restore()
      return true
    },
    inspect: () => ready ? { t, end: tl.end, J: tl.J, swapAt, markers: { ...tl.markers }, sample: tl.at(t), painted, view: paintedView, renderMs, wheelsReady: wheelsReady(), elevations: packs.map(P => P.el), chaseDist: tl.chaseDist, stageScale: view.stageScale, carScreen: carScreen() } : { ready },
    dispose() {
      if (disposed) return
      disposed = true; abort.abort(); stop(); observer?.disconnect()
      document.removeEventListener('visibilitychange', visibility); canvas.removeEventListener('keydown', key)
      car2d.width = car2d.height = 0; if (spun) spun.width = spun.height = 0; for (const { c } of [...carPack, ...work]) c.width = c.height = 0; maskCanvas.width = maskCanvas.height = 0; carMask.width = carMask.height = 0; lines.c.width = lines.c.height = 0; canvas.width = canvas.height = 0
      for (const P of packs) { P.px = null; P.crops.clear(); P.spunViews.clear() }
      grain = null; images = {}; packs = []; top = pack = px = crops = spunViews = null; weights = null; spun = null; tyre = { skid: [], puffs: [] }; buf.size = 0; buf.a = buf.b = buf.unsprung = buf.disp = null; tl = null; world = null
      if (canvas.__betweenWorlds === api) delete canvas.__betweenWorlds
    },
  }
  if (process.env.NODE_ENV !== 'production') canvas.__betweenWorlds = api
  return api
}
