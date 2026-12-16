// Graphite 3D lab (/dev/graphite-3d, development only): a review stage for
// vehicle packs rendered in Blender by the graphite-3d pipeline. It is not the
// Garage and shares none of its state; it reuses the Garage's stage geometry
// (ground hairline, zoom rule, same-plane scale) so a pack reviewed here can be
// promoted into the Garage's `views` contract without re-scaling.
//
//   assets      manifest + two atlases (views, roll), decoded once on mount;
//               the approved 993 side sprite only when comparison is first used
//   orientation a continuous angle; the nearest pre-rendered heading is painted,
//               never warped (as vehicle-orientation.mjs requires)
//   roll        side headings only: exact RGBA rectangle replacement of wheel
//               patches over the view, composed on a native-size scratch canvas
//   lifecycle   requestAnimationFrame only while turning or rolling; stops when
//               hidden; dispose releases canvases, listeners and the clock.

const DEFAULT_PACK = '/graphite-3d/930-turbo/'
const COMPARE = { url: '/garage/993-turbo/parked.png', anchor: [181, 126], samePlane: 0.5 }
const TURN_DEG_PER_S = 30, ROLL_PHASES_PER_S = 30, DRAG_DEG_PER_PX = 0.6

const mod = (n, m) => ((n % m) + m) % m
const angleGap = (a, b) => Math.abs(mod(a - b + 180, 360) - 180)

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

/**
 * @param {{canvas:HTMLCanvasElement, pack?:string, onStatus?:(s:object)=>void}} options
 */
export function createGraphite3DLab({ canvas, pack = DEFAULT_PACK, onStatus = () => {} }) {
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Error('Canvas is unavailable')
  const abort = new AbortController(), motion = matchMedia('(prefers-reduced-motion: reduce)')
  let disposed = false, ready = false, error = '', manifest = null, atlas = null, roll = null, ghost = null
  let angle = 180, turning = false, rolling = false, compare = false, phase = 0
  let frame = 0, last = 0, lastStatus = '', view = { width: 0, height: 0, dpr: 1, zoom: 2 }
  const scratch = document.createElement('canvas'), sctx = scratch.getContext('2d')

  const current = () => nearestView(manifest.views.list, angle)
  const profile = v => manifest.roll?.profiles?.[String(v.heading)] ?? null

  function measure() {
    const r = canvas.getBoundingClientRect(), width = Math.round(r.width), height = Math.round(r.height)
    if (!(width > 0 && height > 0)) return false
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    // The Garage's stage rule: at zoom 2 a same-plane 0.5 vehicle is drawn at native size.
    view = { width, height, dpr, zoom: Math.min(2, width * .84 / (540 * .4)) }
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) { canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr) }
    return true
  }

  // Compose the current view (and roll phase) at native size, by exact replacement.
  function compose(v) {
    const [x, y, w, h] = v.rect
    if (scratch.width !== w || scratch.height !== h) { scratch.width = w; scratch.height = h } else sctx.clearRect(0, 0, w, h)
    sctx.drawImage(atlas, x, y, w, h, 0, 0, w, h)
    const p = rolling && profile(v)
    if (!p) return null
    const name = 'roll_' + String(Math.floor(phase) % manifest.roll.phases).padStart(2, '0')
    for (const id of p.frames[name].tiles) {
      const { src: [sx, sy, sw, sh], dst: [dx, dy] } = manifest.roll.tiles[id]
      sctx.clearRect(dx, dy, sw, sh)
      sctx.drawImage(roll, sx, sy, sw, sh, dx, dy, sw, sh)
    }
    return name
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
    const painted = compose(v)
    ctx.imageSmoothingEnabled = !Number.isInteger(scale * dpr); ctx.imageSmoothingQuality = 'high'
    ctx.save(); ctx.translate(Math.round(width / 2), ground - .5); ctx.scale(scale, scale)
    ctx.drawImage(scratch, -v.anchor[0], -v.anchor[1])
    ctx.restore()
    // Approved 993 side sprite as a ghost at the same scale and ground anchor (side views only).
    const side = v.heading === 180 ? 1 : v.heading === 0 ? -1 : 0
    if (compare && ghost && side) {
      const s = COMPARE.samePlane * zoom
      ctx.save(); ctx.globalAlpha = .38; ctx.translate(Math.round(width / 2), ground - .5); ctx.scale(side * s, s)
      ctx.drawImage(ghost, -COMPARE.anchor[0], -COMPARE.anchor[1]); ctx.restore()
    }
    canvas.dataset.labHeading = String(v.heading)
    canvas.dataset.labFrame = painted ?? 'view'
    status()
  }

  // ── Clock: only while something moves ─────────────────────────────────
  const animating = () => ready && !document.hidden && !disposed && (turning || (rolling && !!profile(current())))
  function tick(now) {
    frame = 0
    const dt = Math.min(.1, last ? (now - last) / 1000 : 0); last = now
    if (turning) angle = mod(angle - TURN_DEG_PER_S * dt, 360)
    if (rolling) phase = mod(phase + ROLL_PHASES_PER_S * dt, manifest.roll.phases)
    draw()
    if (animating()) frame = requestAnimationFrame(tick); else last = 0
  }
  function wake() { if (!frame && animating()) { last = 0; frame = requestAnimationFrame(tick) } }
  function stop() { if (frame) cancelAnimationFrame(frame); frame = 0; last = 0 }

  function status() {
    const v = ready ? current() : null
    const s = { ready, error, loading: !ready && !error, heading: v?.heading ?? null, headings: ready ? manifest.views.list.length : 0,
      turning, rolling, compare, rollAvailable: !!(v && profile(v)), reducedMotion: motion.matches,
      displayName: manifest?.displayName ?? '', version: manifest?.version ?? '' }
    const key = JSON.stringify(s)
    if (key !== lastStatus) { lastStatus = key; onStatus(s) }
  }

  // ── Input: drag to turn, arrow keys step between rendered headings ─────
  let drag = null
  function down(e) { if (!ready) return; drag = { x: e.clientX, angle, id: e.pointerId }; canvas.setPointerCapture?.(e.pointerId); turning = false; stop() }
  function move(e) { if (!drag || e.pointerId !== drag.id) return; angle = mod(drag.angle - (e.clientX - drag.x) * DRAG_DEG_PER_PX, 360); draw() }
  function up(e) { if (!drag || e.pointerId !== drag.id) return; drag = null; draw(); wake() }
  function key(e) {
    if (!ready) return
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { api.step(e.key === 'ArrowLeft' ? 1 : -1); e.preventDefault() }
    else if (e.key === 'Home') { api.face(180); e.preventDefault() }
  }
  canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', move)
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up); canvas.addEventListener('keydown', key)
  const visibility = () => { if (document.hidden) stop(); else wake() }
  document.addEventListener('visibilitychange', visibility)
  const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => { if (measure()) draw() }) : null
  observer?.observe(canvas)

  ;(async () => {
    try {
      const response = await fetch(pack + 'manifest.json', { signal: abort.signal })
      if (!response.ok) throw Error('manifest ' + response.status)
      manifest = await response.json()
      ;[atlas, roll] = await Promise.all([decode(pack + manifest.views.atlas, abort.signal), decode(pack + manifest.roll.atlas, abort.signal)])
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
      if (!ready) return
      const list = manifest.views.list, i = list.indexOf(current())
      angle = list[mod(i + dir, list.length)].heading; turning = false; stop(); draw()
    },
    face(heading) { if (ready) { angle = mod(heading, 360); turning = false; stop(); draw(); wake() } },
    setTurning(on) { if (!ready) return; turning = !!on; if (turning) wake(); else { stop(); angle = current().heading; draw(); wake() } },
    setRolling(on) { if (!ready) return; rolling = !!on; if (!rolling) phase = 0; draw(); wake() },
    async setCompare(on) {
      compare = !!on
      if (compare && !ghost) try { ghost = await decode(COMPARE.url, abort.signal) } catch { compare = false }
      draw()
    },
    inspect: () => ({ ready, angle, heading: ready ? current().heading : null, turning, rolling, phase, compare, frame: canvas.dataset.labFrame }),
    dispose() {
      if (disposed) return
      disposed = true; abort.abort(); stop(); observer?.disconnect()
      canvas.removeEventListener('pointerdown', down); canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerup', up); canvas.removeEventListener('pointercancel', up); canvas.removeEventListener('keydown', key)
      document.removeEventListener('visibilitychange', visibility)
      scratch.width = scratch.height = 0; canvas.width = canvas.height = 0
      atlas = roll = ghost = manifest = null
    },
  }
  if (process.env.NODE_ENV !== 'production') canvas.__graphite3d = api
  return api
}
