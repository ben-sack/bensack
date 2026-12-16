// Byte-level composition of approved vehicle frames, shared by the browser
// renderer and the Node integrity test (which proves every composed frame
// matches its manifest `rgbaSha256`).
//
// The package's patch semantics are exact rectangular RGBA replacement, NOT
// source-over: each patch's rows are copied over the parked sprite's bytes.
// The 993's lighting patches use the same replacement; the Tacoma's lights and
// tailgate are source-over layers composited by the renderer after this step.
// The suspension samplers are each vehicle's own lab code, ported unchanged:
// the 993 interpolates vertically with alpha weighting, the Tacoma samples the
// nearest row over its 600-px tailgate-wide buffer.

/** Copy a w×h rectangle of RGBA rows from src (width srcW) into dst (width dstW). */
export function blit(dst, dstW, src, srcW, sx, sy, w, h, dx, dy) {
  for (let r = 0; r < h; r++) {
    const s = ((sy + r) * srcW + sx) * 4
    dst.set(src.subarray(s, s + w * 4), ((dy + r) * dstW + dx) * 4)
  }
}

/**
 * Compose base + every patch of the named frames into `out` (width outW ≥ base width).
 * Columns beyond the base are cleared. `replace` lists extra full-image
 * replacement patches `{rgba, x, y, w, h}` (the 993's lights), applied last.
 */
export function composeFrames(out, outW, base, manifest, atlas, frameNames, replace = []) {
  const [W, H] = manifest.frameSize
  if (outW === W) out.set(base.subarray(0, W * H * 4))
  else { out.fill(0); blit(out, outW, base, W, 0, 0, W, H, 0, 0) }
  for (const name of frameNames) {
    const frame = name && manifest.frames[name]
    if (!frame) continue
    for (const id of frame.patches) {
      const { src: [sx, sy, w, h], dst: [dx, dy] } = manifest.patches[id]
      blit(out, outW, atlas.data, atlas.width, sx, sy, w, h, dx, dy)
    }
  }
  for (const p of replace) blit(out, outW, p.rgba, p.w, 0, 0, p.w, p.h, p.x, p.y)
  return out
}

/** Tailgate pose into a cleared 600×180 layer (source-over is the renderer's job). */
export function composeTailgate(out, manifest, atlas, pose) {
  const [W] = manifest.tailgate.frame
  out.fill(0)
  for (const id of manifest.tailgate.frames[pose]?.patches ?? []) {
    const { src: [sx, sy, w, h], dst: [dx, dy] } = manifest.tailgate.patches[id]
    blit(out, W, atlas.data, atlas.width, sx, sy, w, h, dx, dy)
  }
  return out
}

/** 993 suspension: weighted vertical inverse sampling, alpha-weighted interpolation (porsche-lab `deform`). */
export function deform993(a, b, weights, W, H, h, p, center = 181) {
  if (!h && !p) { b.set(a); return b }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, j = i * 4, w = weights[i]
    if (!w) { b[j] = a[j]; b[j + 1] = a[j + 1]; b[j + 2] = a[j + 2]; b[j + 3] = a[j + 3]; continue }
    const sy = Math.max(0, Math.min(H - 1, y - (h + p * (x - center) / center) * w / 255)), lo = Math.floor(sy), t = sy - lo
    const k = (lo * W + x) * 4, l = (Math.min(lo + 1, H - 1) * W + x) * 4
    if (!t) { b[j] = a[k]; b[j + 1] = a[k + 1]; b[j + 2] = a[k + 2]; b[j + 3] = a[k + 3]; continue }
    const aa = a[k + 3] * (1 - t), ab = a[l + 3] * t, total = aa + ab
    b[j + 3] = total
    if (total) for (let c = 0; c < 3; c++) b[j + c] = (a[k + c] * aa + a[l + c] * ab) / total
    else b[j] = b[j + 1] = b[j + 2] = 0
  }
  return b
}

/** Tacoma suspension: nearest-row sampling; columns past the 540-px body (tailgate) weigh 1 (tacoma-lab draw). */
export function deformTacoma(a, b, weights, bodyW, W, H, heave, pitch, center = 270, span = 150) {
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4, weight = x < bodyW ? weights[y * bodyW + x] / 255 : 1
    const sy = Math.max(0, Math.min(H - 1, Math.round(y - (heave + pitch * (x - center) / span) * weight))), j = (sy * W + x) * 4
    b[i] = a[j]; b[i + 1] = a[j + 1]; b[i + 2] = a[j + 2]; b[i + 3] = a[j + 3]
  }
  return b
}
