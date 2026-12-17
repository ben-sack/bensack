// Graphite — Between Worlds: the 2D → render hand-over, pure pixel helpers.
//
//   tone    the drawing and the render are both graphite, but the render runs a
//           little brighter with deeper darks. A luminance histogram match in each
//           direction lets the drawing lean toward the render before the change,
//           and the render begin leaning toward the drawing, then let go.
//   lines   the render's own contours (silhouette and panel lines) as thin pencil
//           strokes, so the render can be drawn in line first, then tone — the
//           same order the street is drawn in.

const luma = (d, i) => .299 * d[i] + .587 * d[i + 1] + .114 * d[i + 2]

/** 256-bin luminance histogram of the (near) opaque pixels of RGBA `data`. */
export function lumaHistogram(data, minAlpha = 220) {
  const h = new Float64Array(256)
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] >= minAlpha) h[Math.round(luma(data, i))]++
  return h
}

/** Lookup table carrying the `from` distribution onto `to` (monotone histogram matching). */
export function matchLut(from, to) {
  const cdf = h => { const c = new Float64Array(256), n = h.reduce((a, b) => a + b, 0) || 1; let s = 0; for (let i = 0; i < 256; i++) { s += h[i]; c[i] = s / n } return c }
  const a = cdf(from), b = cdf(to), lut = new Uint8Array(256)
  for (let i = 0, j = 0; i < 256; i++) { while (j < 255 && b[j] < a[i]) j++; lut[i] = j }
  return lut
}

/** Shift each pixel's grey by `k` (0..1) of the way to its matched value; alpha untouched. In place. */
export function applyLut(data, lut, k) {
  if (!(k > 0)) return data
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue
    const l = luma(data, i), dv = k * (lut[Math.min(255, Math.round(l))] - l)
    data[i] += dv; data[i + 1] += dv; data[i + 2] += dv
  }
  return data
}

/**
 * Contour strength (0..1) of an RGBA image seen over paper: Sobel on luminance
 * composited over `paperLuma`, thinned to one pixel (non-maximum along the
 * dominant gradient axis) and mapped `lo`..`hi` → 0..1. `scratch` (reused
 * between calls) holds the working buffers; the result is `scratch.out`.
 */
export function inkLines(data, W, H, { paperLuma = 237, lo = 85, hi = 270 } = {}, scratch = {}) {
  const n = W * H
  if (!(scratch.size >= n)) Object.assign(scratch, { size: n, L: new Float32Array(n), mag: new Float32Array(n), axis: new Uint8Array(n), out: new Float32Array(n) })
  const L = scratch.L, mag = scratch.mag, axis = scratch.axis, out = scratch.out.subarray(0, n)
  mag.fill(0, 0, n)
  for (let i = 0; i < n; i++) { const a = data[i * 4 + 3] / 255; L[i] = a * luma(data, i * 4) + (1 - a) * paperLuma }
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x
    const gx = L[i - W + 1] + 2 * L[i + 1] + L[i + W + 1] - L[i - W - 1] - 2 * L[i - 1] - L[i + W - 1]
    const gy = L[i + W - 1] + 2 * L[i + W] + L[i + W + 1] - L[i - W - 1] - 2 * L[i - W] - L[i - W + 1]
    mag[i] = Math.abs(gx) + Math.abs(gy); axis[i] = Math.abs(gx) >= Math.abs(gy) ? 1 : 0
  }
  out.fill(0)
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x, m = mag[i], s = axis[i] ? 1 : W
    if (m < lo || m < mag[i - s] || m < mag[i + s]) continue
    const t = Math.min(1, (m - lo) / (hi - lo)); out[i] = t * t * (3 - 2 * t)
  }
  return out
}
