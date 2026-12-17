// Graphite — Between Worlds: turning a rendered view by a few degrees.
//
// The pack renders the car every 10° with an orthographic camera, and its body
// map records, for every car pixel (and a 4 px rim past the silhouette), the
// car-space position it shows (G = long, B = lat; 0,0,0 off the car). Turning
// about the vertical axis moves each pixel's footprint by a known amount, so a
// view can be carried to any nearby heading exactly; two neighbouring views,
// each carried to the car's true heading, then cross-fade without ghosting.
//
// Garage heading convention: 180 is the side view nose-left, 270 the rear view.
//   screen x  =  long·cos h + lat·sin h
//   depth     = −long·sin h + lat·cos h      (positive is away from the camera)
//   screen y  = −height·cos(elevation) − depth·sin(elevation)
// A turn leaves height alone. Tilting the camera (another elevation) is the same
// sum: each pixel's height above the ground point is recovered from its row and
// depth, then projected at the new elevation, so a pack rendered at one
// elevation can be carried a few degrees toward another before two cross-fade.

/**
 * Forward-splat `src` (RGBA, W×H) from heading `from` to heading `to` (degrees),
 * and, given `tilt: { gy, cosEl, sinTo, cosTo }` (the ground row in `src` and the
 * target elevation), from elevation asin(sinEl) to the target elevation.
 * The output is padded by `pad` px on every side; its ground point is the
 * source's plus `pad`. Unmapped opaque pixels stay put; unmapped clear ones are
 * skipped. Pure apart from the reusable `scratch`.
 * @returns {{data:Uint8ClampedArray, width:number, height:number, pad:number}}
 */
export function turnView(src, map, W, H, from, to, { kl, kt, sinEl, pad = 10, tilt = null }, scratch = {}) {
  const OW = W + 2 * pad, OH = H + 2 * pad, n = OW * OH
  if (!(scratch.size >= n)) Object.assign(scratch, { size: n, acc: new Float32Array(n * 5), out: new Uint8ClampedArray(n * 4) })
  const acc = scratch.acc.subarray(0, n * 5), out = scratch.out.subarray(0, n * 4)
  acc.fill(0)
  const r = Math.PI / 180, dc = Math.cos(to * r) - Math.cos(from * r), ds = Math.sin(to * r) - Math.sin(from * r)
  const c1 = Math.cos(from * r), s1 = Math.sin(from * r), c2 = Math.cos(to * r), s2 = Math.sin(to * r)
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
    const j = i * 4, G = map[j + 1], B = map[j + 2], a = src[j + 3]
    let dx = 0, dy = 0
    if (G || B) {
      const long = (G - 128) * kl, lat = (B - 128) * kt
      dx = long * dc + lat * ds
      if (tilt) {
        const d1 = -long * s1 + lat * c1, d2 = -long * s2 + lat * c2, rel = y - tilt.gy
        dy = (rel + d1 * sinEl) * (tilt.cosTo / tilt.cosEl) - d2 * tilt.sinTo - rel
      } else dy = -sinEl * (-long * ds + lat * dc)
    } else if (!a) continue
    const X = x + pad + dx, Y = y + pad + dy, x0 = Math.floor(X), y0 = Math.floor(Y), fx = X - x0, fy = Y - y0
    const pr = src[j] * a, pg = src[j + 1] * a, pb = src[j + 2] * a
    for (let q = 0; q < 4; q++) {
      const xx = x0 + (q & 1), yy = y0 + (q >> 1)
      if (xx < 0 || yy < 0 || xx >= OW || yy >= OH) continue
      const w = ((q & 1) ? fx : 1 - fx) * ((q >> 1) ? fy : 1 - fy)
      if (!w) continue
      const k = (yy * OW + xx) * 5
      acc[k] += pr * w; acc[k + 1] += pg * w; acc[k + 2] += pb * w; acc[k + 3] += a * w; acc[k + 4] += w
    }
  }
  // Normalised by the weight that landed, so a slight stretch leaves no pinholes.
  for (let i = 0, k = 0, j = 0; i < n; i++, k += 5, j += 4) {
    const wa = acc[k + 3], w = acc[k + 4]
    if (!wa || !w) { out[j] = out[j + 1] = out[j + 2] = out[j + 3] = 0; continue }
    out[j] = acc[k] / wa; out[j + 1] = acc[k + 1] / wa; out[j + 2] = acc[k + 2] / wa; out[j + 3] = wa / w
  }
  return { data: out, width: OW, height: OH, pad }
}
