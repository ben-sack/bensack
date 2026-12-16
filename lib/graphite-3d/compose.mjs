// Graphite 3D pack composition (pure; no DOM). RGBA byte arrays at native
// pack scale, row-major, one view crop wide (W). Used by lab.mjs per frame and
// by scripts/graphite-3d-pack.test.mjs against the pack's recorded hashes.

/** Copy a rect out of an RGBA image ({data, width}). */
export function crop(img, [x, y, w, h]) {
  const out = new Uint8ClampedArray(w * h * 4)
  for (let r = 0; r < h; r++) out.set(img.data.subarray(((y + r) * img.width + x) * 4, ((y + r) * img.width + x + w) * 4), r * w * 4)
  return out
}

/**
 * Wheel tile: write the pixels where the tile differs from the view's base
 * (exact; both axles compose in either order). Marks them unsprung.
 */
export function writeChanged(out, base, W, atlas, { src: [sx, sy, sw, sh], dst: [dx, dy] }, unsprung) {
  const a = atlas.data, aw = atlas.width
  for (let r = 0; r < sh; r++) for (let c = 0; c < sw; c++) {
    const i = ((sy + r) * aw + sx + c) * 4, o = ((dy + r) * W + dx + c) * 4
    if (a[i] === base[o] && a[i + 1] === base[o + 1] && a[i + 2] === base[o + 2] && a[i + 3] === base[o + 3]) continue
    out[o] = a[i]; out[o + 1] = a[i + 1]; out[o + 2] = a[i + 2]; out[o + 3] = a[i + 3]
    if (unsprung) unsprung[o >> 2] = 1
  }
}

/** Lamp tile: write where tile alpha > 0 (each such pixel is opaque or lands on a clear one). */
export function writeOpaque(out, W, atlas, { src: [sx, sy, sw, sh], dst: [dx, dy] }) {
  const a = atlas.data, aw = atlas.width
  for (let r = 0; r < sh; r++) for (let c = 0; c < sw; c++) {
    const i = ((sy + r) * aw + sx + c) * 4
    if (!a[i + 3]) continue
    const o = ((dy + r) * W + dx + c) * 4
    out[o] = a[i]; out[o + 1] = a[i + 1]; out[o + 2] = a[i + 2]; out[o + 3] = a[i + 3]
  }
}

// Suspension. Units follow the 993 dynamics: heave in native px (+ = down);
// pitch in px at the bumper (+ = nose up), as deform993 reads them; roll in px
// at the body side (+ = the car's right side down, as in a left turn).
export const BUMPER_PX = 181, SIDE_UNITS = 0.85

/**
 * Per-pixel vertical displacement (native px, + = down) of the sprung body,
 * from the pack's body map: each visible body point moves by its own 3D
 * offset, so pitch and roll are right at every heading. Wheels (and pixels a
 * wheel tile wrote) stay put. The 911's engine sits behind the rear axle, so
 * engine shake (heave) is weighted toward the tail.
 */
export function displacement(body, W, H, { heave = 0, pitch = 0, roll = 0 }, { longHalf, latHalf, ppu, cosEl = 1 }, unsprung, into) {
  const d = into ?? new Float32Array(W * H)
  const side = SIDE_UNITS * ppu, kl = longHalf * ppu / 127.5, kt = latHalf * ppu / 127.5
  let any = false
  for (let i = 0, j = 0; i < W * H; i++, j += 4) {
    const w = unsprung?.[i] ? 0 : body[j] / 255
    if (!w) { d[i] = 0; continue }
    const long = (body[j + 1] - 128) * kl, lat = (body[j + 2] - 128) * kt
    const rear = Math.min(1, Math.max(0, .5 - long / (2 * BUMPER_PX)))
    d[i] = (heave * (.45 + .55 * rear) - pitch * long / BUMPER_PX - roll * lat / side) * cosEl * w
    if (d[i]) any = true
  }
  return any ? d : null
}

/** Move pixels vertically by `disp` (backward sampling, alpha-weighted linear blend, as deform993). */
export function suspend(src, dst, disp, W, H) {
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, j = i * 4, dv = disp[i]
    if (!dv) { dst[j] = src[j]; dst[j + 1] = src[j + 1]; dst[j + 2] = src[j + 2]; dst[j + 3] = src[j + 3]; continue }
    const sy = Math.max(0, Math.min(H - 1, y - dv)), lo = Math.floor(sy), t = sy - lo
    const k = (lo * W + x) * 4, l = (Math.min(lo + 1, H - 1) * W + x) * 4
    const aa = src[k + 3] * (1 - t), ab = src[l + 3] * t, total = aa + ab
    dst[j + 3] = total
    if (total) for (let c = 0; c < 3; c++) dst[j + c] = (src[k + c] * aa + src[l + c] * ab) / total
    else dst[j] = dst[j + 1] = dst[j + 2] = 0
  }
  return dst
}
