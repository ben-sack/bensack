// Graphite City: a small, pure geometry builder (no three.js). Every vertex carries its surface:
// position, flat normal, colour (sRGB bytes) and surf = (material id, graphite tone, parameter),
// so anything built with it can be drawn in graphite, in colour, or anywhere between.
// Faces are wound counter-clockwise seen from outside (three.js front faces).

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l] }

export function createMeshBuilder() {
  let P = new Float32Array(3 * 4096), N = new Float32Array(3 * 4096), C = new Uint8Array(3 * 4096), S = new Float32Array(3 * 4096)
  let I = new Uint32Array(6 * 2048), v = 0, ni = 0
  const grow = (nv = 64, nidx = 384) => {
    const g = (a, n) => { const b = new a.constructor(n); b.set(a); return b }
    while ((v + nv) * 3 > P.length) { const n = P.length * 2; P = g(P, n); N = g(N, n); C = g(C, n); S = g(S, n) }
    while (ni + nidx > I.length) I = g(I, I.length * 2)
  }
  function vert(p, n, surf) {
    const k = v * 3
    P[k] = p[0]; P[k + 1] = p[1]; P[k + 2] = p[2]
    N[k] = n[0]; N[k + 1] = n[1]; N[k + 2] = n[2]
    C[k] = Math.round(surf.color[0] * 255); C[k + 1] = Math.round(surf.color[1] * 255); C[k + 2] = Math.round(surf.color[2] * 255)
    S[k] = surf.mat; S[k + 1] = surf.tone; S[k + 2] = surf.floor ?? 0
    return v++
  }
  /** A flat polygon (3 or 4 points); `facing` (optional) picks the winding, else the given order is kept. */
  function poly(pts, surf, facing) {
    if (!surf) return
    grow()
    let n = norm(cross(sub(pts[1], pts[0]), sub(pts[2], pts[0])))
    if (facing && dot(n, facing) < 0) { pts = [...pts].reverse(); n = n.map(x => -x) }
    const i0 = v
    for (const p of pts) vert(p, n, surf)
    for (let k = 1; k < pts.length - 1; k++) { I[ni++] = i0; I[ni++] = i0 + k; I[ni++] = i0 + k + 1 }
  }
  const FACES = {
    px: [[1, 0, 0], b => [[b[3], b[1], b[2]], [b[3], b[4], b[2]], [b[3], b[4], b[5]], [b[3], b[1], b[5]]]],
    nx: [[-1, 0, 0], b => [[b[0], b[1], b[2]], [b[0], b[1], b[5]], [b[0], b[4], b[5]], [b[0], b[4], b[2]]]],
    py: [[0, 1, 0], b => [[b[0], b[4], b[2]], [b[0], b[4], b[5]], [b[3], b[4], b[5]], [b[3], b[4], b[2]]]],
    ny: [[0, -1, 0], b => [[b[0], b[1], b[2]], [b[3], b[1], b[2]], [b[3], b[1], b[5]], [b[0], b[1], b[5]]]],
    pz: [[0, 0, 1], b => [[b[0], b[1], b[5]], [b[3], b[1], b[5]], [b[3], b[4], b[5]], [b[0], b[4], b[5]]]],
    nz: [[0, 0, -1], b => [[b[0], b[1], b[2]], [b[0], b[4], b[2]], [b[3], b[4], b[2]], [b[3], b[1], b[2]]]],
  }
  /**
   * Axis-aligned box. `surf` is one surface or { px, nx, py, ny, pz, nz, side, top } per face
   * (side = all four walls, top = py); a missing face is skipped. The bottom is skipped by default.
   */
  function box(x0, y0, z0, x1, y1, z1, surf) {
    if (x1 < x0) [x0, x1] = [x1, x0]
    if (z1 < z0) [z0, z1] = [z1, z0]
    if (y1 < y0) [y0, y1] = [y1, y0]
    if (x1 - x0 < 1e-4 || y1 - y0 < 1e-4 || z1 - z0 < 1e-4) return
    const b = [x0, y0, z0, x1, y1, z1], per = !surf.color
    for (const [k, [n, corners]] of Object.entries(FACES)) {
      const f = per ? (surf[k] !== undefined ? surf[k] : k === 'py' ? surf.top : k === 'ny' ? surf.bottom : surf.side) : (k === 'ny' ? null : surf)
      if (f) poly(corners(b), f, n)
    }
  }
  /** Oriented box from a centre and three half-extent vectors (stairs, braces, rotated parts). */
  function obox(c, u, w, h, surf) {
    const corner = (a, b, d) => [c[0] + a * u[0] + b * h[0] + d * w[0], c[1] + a * u[1] + b * h[1] + d * w[1], c[2] + a * u[2] + b * h[2] + d * w[2]]
    for (const [ax, sgn] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]]) {
      const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]]
      const pts = q.map(([a, b]) => ax === 0 ? corner(sgn, a, b) : ax === 1 ? corner(a, sgn, b) : corner(a, b, sgn))
      const n = ax === 0 ? u : ax === 1 ? h : w
      poly(pts, surf, n.map(x => x * sgn))
    }
  }
  /** Gable roof over a rectangle: ridge along x (axis 'x') or z, at height `rise` above y0. */
  function gable(x0, z0, x1, z1, y0, rise, axis, roof, end) {
    if (axis === 'x') {
      const zm = (z0 + z1) / 2, y1 = y0 + rise
      poly([[x0, y0, z0], [x1, y0, z0], [x1, y1, zm], [x0, y1, zm]], roof, [0, 1, -1])
      poly([[x0, y0, z1], [x0, y1, zm], [x1, y1, zm], [x1, y0, z1]], roof, [0, 1, 1])
      poly([[x0, y0, z0], [x0, y1, zm], [x0, y0, z1]], end, [-1, 0, 0])
      poly([[x1, y0, z0], [x1, y0, z1], [x1, y1, zm]], end, [1, 0, 0])
    } else {
      const xm = (x0 + x1) / 2, y1 = y0 + rise
      poly([[x0, y0, z0], [xm, y1, z0], [xm, y1, z1], [x0, y0, z1]], roof, [-1, 1, 0])
      poly([[x1, y0, z0], [x1, y0, z1], [xm, y1, z1], [xm, y1, z0]], roof, [1, 1, 0])
      poly([[x0, y0, z0], [x1, y0, z0], [xm, y1, z0]], end, [0, 0, -1])
      poly([[x0, y0, z1], [xm, y1, z1], [x1, y0, z1]], end, [0, 0, 1])
    }
  }
  /** Upright cylinder (or cone/frustum with r1 ≠ r0), optional top cap. */
  function cylinder(x, z, y0, y1, r0, r1, sides, surf, cap = surf) {
    for (let k = 0; k < sides; k++) {
      const a0 = k / sides * Math.PI * 2, a1 = (k + 1) / sides * Math.PI * 2, am = (a0 + a1) / 2
      const p = (a, r, y) => [x + Math.cos(a) * r, y, z + Math.sin(a) * r]
      if (r1 > 1e-4) poly([p(a0, r0, y0), p(a1, r0, y0), p(a1, r1, y1), p(a0, r1, y1)], surf, [Math.cos(am), (r0 - r1) / (y1 - y0), Math.sin(am)])
      else poly([p(a0, r0, y0), p(a1, r0, y0), [x, y1, z]], surf, [Math.cos(am), r0 / (y1 - y0), Math.sin(am)])
      if (cap && r1 > 1e-4) poly([[x, y1, z], p(a1, r1, y1), p(a0, r1, y1)], cap, [0, 1, 0])
    }
  }
  /** Faceted ball (two-level icosphere-like) for foliage. */
  function blob(cx, cy, cz, rx, ry, rz, surf, seg = 6) {
    const rings = seg >> 1
    const p = (i, j) => { const th = i / rings * Math.PI, ph = j / seg * Math.PI * 2; return [cx + Math.sin(th) * Math.cos(ph) * rx, cy + Math.cos(th) * ry, cz + Math.sin(th) * Math.sin(ph) * rz] }
    for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) {
      const a = p(i, j), b = p(i + 1, j), c = p(i + 1, j + 1), d = p(i, j + 1)
      const mid = [(a[0] + c[0]) / 2 - cx, (a[1] + c[1]) / 2 - cy, (a[2] + c[2]) / 2 - cz]
      if (i === 0) poly([a, b, c], surf, mid); else if (i === rings - 1) poly([a, b, d], surf, mid); else poly([a, b, c, d], surf, mid)
    }
  }
  /**
   * Append prepared geometry (a finish() result) turned by `yaw` about y (local +z → (sin, cos))
   * and moved to (x, y, z). Vertices of material `recolor.mat` take `recolor.color` (a car's paint).
   */
  function place(d, x, y, z, yaw, recolor) {
    const nv = d.position.length / 3, c = Math.cos(yaw), s = Math.sin(yaw), i0 = v
    grow(nv, d.index.length)
    for (let i = 0; i < nv; i++) {
      const k = i * 3, o = v * 3, lx = d.position[k], lz = d.position[k + 2], nx = d.normal[k], nz = d.normal[k + 2]
      P[o] = x + c * lx + s * lz; P[o + 1] = y + d.position[k + 1]; P[o + 2] = z - s * lx + c * lz
      N[o] = c * nx + s * nz; N[o + 1] = d.normal[k + 1]; N[o + 2] = -s * nx + c * nz
      S[o] = d.surf[k]; S[o + 1] = d.surf[k + 1]; S[o + 2] = d.surf[k + 2]
      if (recolor && Math.abs(d.surf[k] - recolor.mat) < .5) for (let j = 0; j < 3; j++) C[o + j] = Math.round(recolor.color[j] * 255)
      else { C[o] = d.color[k]; C[o + 1] = d.color[k + 1]; C[o + 2] = d.color[k + 2] }
      v++
    }
    for (let j = 0; j < d.index.length; j++) I[ni++] = i0 + d.index[j]
  }
  return {
    poly, box, obox, gable, cylinder, blob, place,
    get vertices() { return v }, get triangles() { return ni / 3 },
    finish() {
      return { position: P.slice(0, v * 3), normal: N.slice(0, v * 3), color: C.slice(0, v * 3), surf: S.slice(0, v * 3), index: I.slice(0, ni) }
    },
  }
}
