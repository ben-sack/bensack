// Shared render scratch for grid-based artworks (strange attractor, reaction
// diffusion). Each render rewrites every pixel of the ImageData, uploads it to
// the offscreen canvas and draws it onto the artwork's own canvas in the same
// synchronous call, so artworks with equal grid dimensions can share one
// offscreen canvas + ImageData without changing a single output pixel.
// Reference-counted: released by the last runner that uses that grid size.

/** @typedef {{ key: string, canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D, img: ImageData, refs: number }} Scratch */

/** @type {Map<string, Scratch>} */
const pool = new Map()

/** @param {number} w @param {number} h @returns {Scratch} */
export function acquireScratch(w, h) {
  const key = `${w}x${h}`
  let s = pool.get(key)
  if (!s) {
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'))
    s = { key, canvas, ctx, img: ctx.createImageData(w, h), refs: 0 }
    pool.set(key, s)
  }
  s.refs++
  return s
}

/** @param {Scratch} s */
export function releaseScratch(s) {
  if (--s.refs > 0) return
  pool.delete(s.key)
  s.canvas.width = 0 // release the backing store promptly
  s.canvas.height = 0
}

/** Bytes held by live scratch buffers (offscreen backing store + ImageData). */
export function scratchStats() {
  let bytes = 0
  for (const s of pool.values()) bytes += s.img.data.byteLength * 2
  return { buffers: pool.size, bytes }
}
