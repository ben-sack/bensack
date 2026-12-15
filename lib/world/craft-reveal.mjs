import { EnvironmentTransition } from './environment-transition.mjs'

// Craft entrance Candidate B ("drawn into existence"), development review only.
// Loaded by document-world.mjs through a development-only dynamic import, so
// production bundles contain neither this module nor its transition code.
// Candidate B timing (seconds): a brief settle, the sketch-in, then a held
// seat before the sketchbook comes out.
export const DRAWN_REVEAL = Object.freeze({ delay: .25, duration: 1.8, hold: .9, underdrawing: .16 })
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
const smooth = t => { t = clamp(t); return t * t * (3 - 2 * t) }

/**
 * Candidate B presentation. Stepped by the document runtime's own scheduler
 * (pause, step and review speed apply). `paint(g)` must draw the native pose
 * in local coordinates; the result is masked onto `ctx` within `box`.
 * `done` is true from the moment the native frame is drawn unmasked.
 */
export function createDrawnReveal({ createCanvas = () => document.createElement('canvas') } = {}) {
  let t = 0, transition = null, scratch = null
  const total = DRAWN_REVEAL.delay + DRAWN_REVEAL.duration
  const progress = () => clamp((t - DRAWN_REVEAL.delay) / DRAWN_REVEAL.duration)
  function release() {
    transition?.dispose(); transition = null
    if (scratch) { scratch.width = scratch.height = 0; scratch = null }
  }
  return {
    get t() { return t },
    get progress() { return progress() },
    get revealed() { return t >= total },
    get done() { return t >= total + DRAWN_REVEAL.hold },
    tick(dt) { t += dt; if (t >= total) release() },
    /** Paint into `ctx` (already in local coordinates, `scale` device px per unit). */
    draw(ctx, box, scale, paint) {
      const p = progress()
      if (p >= 1) { paint(ctx); return }
      if (p <= 0 || !(box.w > 0 && box.h > 0)) return
      transition ??= new EnvironmentTransition(createCanvas)
      scratch ??= createCanvas()
      const w = Math.max(1, Math.ceil(box.w * scale)), h = Math.max(1, Math.ceil(box.h * scale))
      if (scratch.width !== w || scratch.height !== h) { scratch.width = w; scratch.height = h }
      const g = scratch.getContext('2d')
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.clearRect(0, 0, w, h)
      g.setTransform(scale, 0, 0, scale, -box.x * scale, -box.y * scale); paint(g)
      // Underdrawing: the same frame, very light, fading in ahead of the strokes.
      ctx.save(); ctx.globalAlpha *= DRAWN_REVEAL.underdrawing * smooth(p / .35) * (1 - smooth((p - .7) / .3))
      ctx.drawImage(scratch, 0, 0, w, h, box.x, box.y, w / scale, h / scale); ctx.restore()
      // Upward graphite columns (the Home trees recipe), feathered with grain.
      transition.resize({ width: box.w, height: box.h })
      transition.coverage('trees', p, { x: 0, y: 0, w: box.w, h: box.h }, false, 1)
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'destination-in'
      g.drawImage(transition.mask, 0, 0, transition.width, transition.height, 0, 0, w, h)
      g.globalCompositeOperation = 'source-over'
      ctx.drawImage(scratch, 0, 0, w, h, box.x, box.y, w / scale, h / scale)
    },
    snapshot: () => ({ t, progress: progress(), revealed: t >= total, done: t >= total + DRAWN_REVEAL.hold }),
    dispose: release,
  }
}
