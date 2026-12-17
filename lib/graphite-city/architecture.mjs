// Graphite City: buildings with real architecture (pure; deterministic per building).
//
// Street faces get geometry: recessed windows between piers and spandrels, sills and lintels,
// shopfronts with fascias, doors and awnings, cornices, fire escapes, balconies, fins, porticos.
// Faces seen only obliquely (courtyards, party walls) keep shader-drawn windows. Every part is
// built from SURFACES, so the same geometry draws in graphite or in colour.
//
// Types: walkup (brick), stucco (rendered walk-up), midrise (concrete, ribbon windows), tower
// (curtain wall), podium (stone base of a stepped tower), rowhouse (gabled terraces), shed
// (market), civic (school), arcade (stone colonnade), garage.

import { SURFACES as S, PALETTES, pick, windowed, striped, lettered } from './surfaces.mjs'

export const TYPES = {
  walkup: { ground: 4.2, floor: 3.3, top: 1.0 },
  stucco: { ground: 4.0, floor: 3.2, top: .9 },
  midrise: { ground: 4.6, floor: 3.5, top: 1.2 },
  tower: { ground: 5.2, floor: 3.8, top: 4.5 },
  podium: { ground: 4.8, floor: 4.0, top: 1.1 },
  rowhouse: { ground: 3.3, floor: 3.0, top: 0 },
  shed: { ground: 5.2, floor: 5.2, top: 0 },
  civic: { ground: 4.8, floor: 4.4, top: 1.2 },
  arcade: { ground: 4.6, floor: 3.6, top: 1.0 },
  garage: { ground: 7.2, floor: 7.2, top: .8 },
}

/** Floors and roof height for a requested height (city and renderer agree on it). */
export function fitHeight(type, h, y0 = 0) {
  const T = TYPES[type], floors = Math.max(1, Math.round((h - y0 - T.ground - T.top) / T.floor))
  return { floors, top: y0 + T.ground + floors * T.floor + T.top }
}

function rng(seed) {
  let a = seed >>> 0
  return () => { a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
}

// Faces of a footprint: plane coordinate, outward side, the along-range, and whether it fronts a street.
function faces(b) {
  return [
    { key: 'px', axis: 'x', side: 1, plane: b.x1, a0: b.z0, a1: b.z1 },
    { key: 'nx', axis: 'x', side: -1, plane: b.x0, a0: b.z0, a1: b.z1 },
    { key: 'pz', axis: 'z', side: 1, plane: b.z1, a0: b.x0, a1: b.x1 },
    { key: 'nz', axis: 'z', side: -1, plane: b.z0, a0: b.x0, a1: b.x1 },
  ].map(f => ({ ...f, len: f.a1 - f.a0, street: !!b.street?.[f.key] }))
}
/** A box against a face: along [a0,a1], height [y0,y1], depth [o0,o1] metres outward (negative = inside). */
function fbox(m, f, a0, a1, y0, y1, o0, o1, surf) {
  const p0 = f.plane + f.side * o0, p1 = f.plane + f.side * o1
  if (f.axis === 'x') m.box(Math.min(p0, p1), y0, a0, Math.max(p0, p1), y1, a1, surf)
  else m.box(a0, y0, Math.min(p0, p1), a1, y1, Math.max(p0, p1), surf)
}
const fpt = (f, a, y, o) => { const p = f.plane + f.side * o; return f.axis === 'x' ? [p, y, a] : [a, y, p] }
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const fout = f => f.axis === 'x' ? [f.side, 0, 0] : [0, 0, f.side]
const falong = f => f.axis === 'x' ? [0, 0, 1] : [1, 0, 0]

/** The main volume, inset on chosen faces, with a surface per face and a roof. */
function mass(m, b, y0, y1, inset, surfOf, roof, bottom = null) {
  const x0 = b.x0 + (inset.nx ?? 0), x1 = b.x1 - (inset.px ?? 0), z0 = b.z0 + (inset.nz ?? 0), z1 = b.z1 - (inset.pz ?? 0)
  m.box(x0, y0, z0, x1, y1, z1, { px: surfOf.px, nx: surfOf.nx, pz: surfOf.pz, nz: surfOf.nz, top: roof, bottom })
}

/** Bays along a face: centres and spacing. */
function bays(f, target, margin = .6) {
  const n = Math.max(1, Math.round((f.len - 2 * margin) / target)), w = (f.len - 2 * margin) / n
  return { n, w, c: Array.from({ length: n }, (_, i) => f.a0 + margin + (i + .5) * w) }
}

/** Punched facade: piers and spandrels in front of a recessed glass plane, with sills and lintels. */
function punched(m, f, { y0, floors, floorH, yTop, bay, winW, sillH, winH, depth, wall, sill, lintel }) {
  const B = bays(f, bay), ww = Math.min(winW, B.w - .5)
  let prev = f.a0
  for (const c of B.c) { fbox(m, f, prev, c - ww / 2, y0, yTop, -depth, 0, wall); prev = c + ww / 2 }
  fbox(m, f, prev, f.a1, y0, yTop, -depth, 0, wall)
  const bands = [[y0, y0 + sillH]]
  for (let j = 0; j < floors; j++) bands.push([y0 + j * floorH + sillH + winH, j < floors - 1 ? y0 + (j + 1) * floorH + sillH : yTop])
  for (const [a, b] of bands) fbox(m, f, f.a0, f.a1, a, b, -depth, 0, wall)
  if (sill || lintel) for (let j = 0; j < floors; j++) for (const c of B.c) {
    const ys = y0 + j * floorH + sillH
    if (sill) fbox(m, f, c - ww / 2 - .12, c + ww / 2 + .12, ys - .12, ys, -depth, .1, sill)
    if (lintel) fbox(m, f, c - ww / 2 - .1, c + ww / 2 + .1, ys + winH, ys + winH + .28, -.02, .05, lintel)
  }
  return B
}

/**
 * Ground-floor shops: piers, recessed glass, bulkhead, fascia, a door per shop, some awnings.
 * With `rs` (a second random stream, so signage never reshuffles the building itself): a lettered
 * sign per shop, some hanging blade signs, and café tables under a few awnings (colliders to `out`).
 */
function shopfront(m, f, r, { h, depth, pier, glass, fascia, awnings = true, rs, out }) {
  const n = Math.max(1, Math.round(f.len / 7)), w = f.len / n
  for (let i = 0; i <= n; i++) { const a = f.a0 + i * w; fbox(m, f, Math.max(f.a0, a - .35), Math.min(f.a1, a + .35), 0, h, -depth, .04, pier) }
  fbox(m, f, f.a0, f.a1, h - 1.0, h, -depth, .1, fascia)
  for (let i = 0; i < n; i++) {
    const a0 = f.a0 + i * w + .35, a1 = f.a0 + (i + 1) * w - .35
    fbox(m, f, a0, a1, 0, .55, -depth, -depth + .12, pier) // bulkhead
    const door = r() < .5 ? a0 + .3 : a1 - 1.5
    fbox(m, f, door, door + 1.2, 0, 2.5, -depth, -depth + .06, S[pick(PALETTES.door, r())])
    if (rs) shopSigns(m, f, rs, out, { a0, a1, h, door })
    if (awnings && r() < .62) {
      const surf = r() < .3 ? striped(S[pick(PALETTES.awning, r())]) : S[pick(PALETTES.awning, r())]
      const yt = h - 1.1, yb = h - 1.95, o = 1.6
      m.poly([fpt(f, a0, yt, .05), fpt(f, a1, yt, .05), fpt(f, a1, yb, o), fpt(f, a0, yb, o)], surf, [...fout(f).map(x => x * .5)].map((x, k) => k === 1 ? .8 : x))
      m.poly([fpt(f, a0, yb, o), fpt(f, a1, yb, o), fpt(f, a1, yb - .28, o), fpt(f, a0, yb - .28, o)], surf, fout(f))
      for (const [a, s] of [[a0, -1], [a1, 1]]) m.poly([fpt(f, a, yt, .05), fpt(f, a, yb, o), fpt(f, a, yb - .28, o)], surf, falong(f).map(x => x * s))
    }
  }
}

function shopSigns(m, f, rs, out, { a0, a1, h, door }) {
  if (rs() < .85) { // a lettered board on the fascia
    const surf = S[pick(PALETTES.sign, rs())], inset = .25 + rs() * Math.max(0, (a1 - a0) * .25 - .25)
    fbox(m, f, a0 + inset, a1 - inset, h - .88, h - .12, .1, .17, lettered(surf, h - .5))
  }
  if (rs() < .28) { // a blade sign hung from a bracket above the door
    const a = door < (a0 + a1) / 2 ? a0 + .25 : a1 - .25, surf = S[pick(PALETTES.sign, rs())]
    fbox(m, f, a - .03, a + .03, h + .9, h + .96, 0, 1.05, S.metalBlack)
    fbox(m, f, a - .04, a + .04, h + .02, h + .86, .22, 1.0, lettered(surf, h + .44))
  }
  if (out && a1 - a0 > 4.5 && rs() < .16) { // café tables on the pavement
    const umb = S[pick(PALETTES.umbrella, rs())]
    for (const a of [a0 + 1.3, a1 - 1.3]) {
      const p = fpt(f, a, 0, 1.55), al = falong(f)
      m.cylinder(p[0], p[2], 0, .72, .05, .05, 6, S.metalBlack, null)
      m.cylinder(p[0], p[2], .72, .76, .42, .42, 10, S.trimWhite)
      for (const s of [-1, 1]) { const q = [p[0] + al[0] * s * .62, p[2] + al[2] * s * .62]; m.box(q[0] - .2, 0, q[1] - .2, q[0] + .2, .45, q[1] + .2, S.metalBlack); m.box(q[0] - .2, .45, q[1] - .2, q[0] + .2, .5, q[1] + .2, S.benchWood) }
      m.cylinder(p[0], p[2], .76, 2.3, .025, .025, 4, S.trimWhite, null)
      m.cylinder(p[0], p[2], 1.95, 2.45, 1.2, 0, 8, umb)
      out.posts.push({ x: p[0], z: p[2], r: .9 })
    }
  }
}

function cornice(m, f, top, surf, big = true) {
  fbox(m, f, f.a0 - (big ? .45 : .25), f.a1 + (big ? .45 : .25), top - (big ? .62 : .35), top - (big ? .3 : .12), -.1, big ? .45 : .25, surf)
  fbox(m, f, f.a0 - .25, f.a1 + .25, top - .3, top, -.1, .25, surf)
}

function parapet(m, b, roofY, top, surf) {
  const t = .3
  m.box(b.x0, roofY, b.z0, b.x1, top, b.z0 + t, surf); m.box(b.x0, roofY, b.z1 - t, b.x1, top, b.z1, surf)
  m.box(b.x0, roofY, b.z0 + t, b.x0 + t, top, b.z1 - t, surf); m.box(b.x1 - t, roofY, b.z0 + t, b.x1, top, b.z1 - t, surf)
}

function waterTank(m, x, z, y) {
  for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) m.box(x + dx * 1.05 - .1, y, z + dz * 1.05 - .1, x + dx * 1.05 + .1, y + 2.2, z + dz * 1.05 + .1, S.metalBlack)
  m.box(x - 1.3, y + 2.1, z - 1.3, x + 1.3, y + 2.3, z + 1.3, S.metalBlack)
  m.cylinder(x, z, y + 2.3, y + 5.0, 1.45, 1.45, 10, S.doorWood, null)
  m.cylinder(x, z, y + 5.0, y + 6.1, 1.6, 0, 10, S.roofTar)
}

function rooftop(m, b, r, roofY) {
  const w = b.x1 - b.x0, d = b.z1 - b.z0
  if (w < 8 || d < 8) return
  const n = 1 + Math.floor(r() * 3)
  for (let k = 0; k < n; k++) {
    const sx = 1.6 + r() * 3.5, sz = 1.4 + r() * 2.8, x = b.x0 + 1.5 + r() * (w - sx - 3), z = b.z0 + 1.5 + r() * (d - sz - 3)
    m.box(x, roofY, z, x + sx, roofY + 1.2 + r() * 1.6, z + sz, S.metalGrey)
  }
  if (r() < .5) m.box(b.x0 + 2, roofY, b.z1 - 4, b.x0 + 4.4, roofY + 2.6, b.z1 - 2, { side: S.brickBrown, top: S.roofTar }) // stair bulkhead
}

function fireEscape(m, f, B, { y0, floors, floorH }) {
  if (B.n < 3) return
  const k = Math.min(B.n - 2, 1), a0 = B.c[k] - B.w * .48, a1 = B.c[k + 1] + B.w * .48
  const metal = S.metalBlack
  for (let j = 0; j < floors; j++) {
    const y = y0 + j * floorH
    fbox(m, f, a0, a1, y - .06, y + .04, .05, 1.25, metal)
    fbox(m, f, a0, a1, y + 1.0, y + 1.05, 1.2, 1.25, metal)
    for (const a of [a0, a1]) fbox(m, f, a - .03, a + .03, y, y + 1.05, .05, 1.25, metal)
    for (let a = a0 + .5; a < a1 - .2; a += .55) fbox(m, f, a - .015, a + .015, y + .04, y + 1.0, 1.21, 1.24, metal)
    if (j < floors - 1) { // stair to the next platform
      const s0 = fpt(f, a0 + .35, y + .04, .65), s1 = fpt(f, a0 + .35 + 2.4, y + floorH + .04, .65)
      const c = [(s0[0] + s1[0]) / 2, (s0[1] + s1[1]) / 2, (s0[2] + s1[2]) / 2], u = [(s1[0] - s0[0]) / 2, (s1[1] - s0[1]) / 2, (s1[2] - s0[2]) / 2]
      const w = fout(f).map(x => x * .3), n = cross(u, w), L = Math.hypot(...n)
      m.obox(c, u, w, n.map(x => x / L * .05), metal)
    }
  }
}

// ── Building types ───────────────────────────────────────────────────────────────────────────

function walkup(m, b, r, out, { stucco = false, stone = false, civic = false } = {}) {
  const type = civic ? 'civic' : stone ? 'podium' : stucco ? 'stucco' : 'walkup', T = TYPES[type]
  const { floors, top } = fitHeight(type, b.h, b.y0 ?? 0)
  const wall = civic ? S.brickBuff : stone ? S.limestone : stucco ? S[pick(PALETTES.stucco, r())] : S[pick(PALETTES.brick, r())]
  const trim = stucco ? S.trimWhite : stone ? S.granite : (wall === S.brickWhite || wall === S.brickBuff ? S.sandstone : S.limestone)
  const depth = .3, roofY = top - T.top, fs = faces(b), y0 = b.y0 ?? 0, rs = y0 ? null : rng((b.seed ^ 0x5bd1e995) >>> 0)
  const glassUp = civic ? S.glassGreen : S.glass
  mass(m, b, y0, roofY, Object.fromEntries(fs.filter(f => f.street).map(f => [f.key, depth])),
    Object.fromEntries(fs.map(f => [f.key, f.street ? glassUp : windowed(wall, T.floor)])), S.roofTar)
  for (const f of fs.filter(f => f.street)) {
    const B = punched(m, f, {
      y0: y0 + T.ground, floors, floorH: T.floor, yTop: top, bay: civic ? 3.4 : stone ? 3.4 : 2.9, winW: civic ? 2.0 : stone ? 2.1 : 1.45,
      sillH: civic ? .8 : .9, winH: civic ? 3.0 : stone ? 2.6 : 2.0, depth, wall, sill: trim, lintel: stucco ? null : trim,
    })
    if (civic) { fbox(m, f, f.a0, f.a1, 0, T.ground, -depth, 0, wall); fbox(m, f, f.a0 - .1, f.a1 + .1, 0, 1.1, -.1, .1, S.sandstone); fbox(m, f, f.a0, f.a1, T.ground - .5, T.ground, -.1, .14, S.sandstone) }
    else shopfront(m, f, r, { h: T.ground, depth, pier: stucco ? S.trimWhite : stone ? S.granite : trim, fascia: stone ? S.granite : S[pick(PALETTES.trim, r())], awnings: !stone || r() < .5, rs, out })
    cornice(m, f, top, stucco ? S.trimWhite : trim, !stucco)
    if (!stucco && !stone && !civic && floors >= 3 && f === fs.filter(x => x.street).sort((p, q) => q.len - p.len)[0] && r() < .6) fireEscape(m, f, B, { y0: y0 + T.ground, floors, floorH: T.floor })
  }
  parapet(m, b, roofY, top, stucco ? wall : S.brickBrown)
  if (civic) civicPortico(m, b, fs, top, out)
  else if (!stucco && r() < .45) waterTank(m, b.x0 + 3 + r() * Math.max(0, b.x1 - b.x0 - 6), b.z0 + 3 + r() * Math.max(0, b.z1 - b.z0 - 6), roofY)
  else rooftop(m, b, r, roofY)
}

function civicPortico(m, b, fs, top, out) {
  const f = fs.filter(x => x.street).sort((p, q) => q.len - p.len)[0]
  if (!f) return
  const c = (f.a0 + f.a1) / 2, half = 6, o = 3.2, h = 8.2
  m.box(...boxPts(f, c - half - .6, c + half + .6, 0, .6, 0, o + .6), S.granite) // steps
  m.box(...boxPts(f, c - half - .6, c + half + .6, .6, .9, 0, o + .3), S.granite)
  for (let i = 0; i < 6; i++) {
    const a = c - half + i * (2 * half / 5), p = fpt(f, a, 0, o - .3)
    m.cylinder(p[0], p[2], .9, h, .45, .4, 12, S.limestone, null)
    out.posts.push({ x: p[0], z: p[2], r: .5 })
  }
  out.boxes.push(boxXZ(f, c - half - .6, c + half + .6, 0, o + .6))
  fbox(m, f, c - half - .6, c + half + .6, h, h + 1.0, 0, o + .2, S.limestone)
  const p = (a, y, oo) => fpt(f, a, y, oo)
  m.poly([p(c - half - .6, h + 1.0, o + .2), p(c + half + .6, h + 1.0, o + .2), p(c, h + 3.2, o + .2)], S.limestone, fout(f))
  const sl = fout(f)
  m.poly([p(c - half - .6, h + 1.0, o + .2), p(c, h + 3.2, o + .2), p(c, h + 3.2, 0), p(c - half - .6, h + 1.0, 0)], S.slate, [sl[0] * 0 - falong(f)[0], 1, -falong(f)[2]])
  m.poly([p(c + half + .6, h + 1.0, o + .2), p(c + half + .6, h + 1.0, 0), p(c, h + 3.2, 0), p(c, h + 3.2, o + .2)], S.slate, [falong(f)[0], 1, falong(f)[2]])
  // A cupola with a clock face on the roof.
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2
  m.box(cx - 2, top - 1.2, cz - 2, cx + 2, top + 3, cz + 2, { side: S.stuccoWhite, top: S.copper })
  m.cylinder(cx, cz, top + 3, top + 6.5, 2.2, 0, 8, S.copper)
}
const boxPts = (f, a0, a1, y0, y1, o0, o1) => {
  const p0 = f.plane + f.side * o0, p1 = f.plane + f.side * o1
  return f.axis === 'x' ? [Math.min(p0, p1), y0, a0, Math.max(p0, p1), y1, a1] : [a0, y0, Math.min(p0, p1), a1, y1, Math.max(p0, p1)]
}
const boxXZ = (f, a0, a1, o0, o1) => { const q = boxPts(f, a0, a1, 0, 1, o0, o1); return { x0: q[0], x1: q[3], z0: q[2], z1: q[5] } }

function midrise(m, b, r, out) {
  const T = TYPES.midrise, { floors, top } = fitHeight('midrise', b.h), roofY = top - T.top
  const wall = S[pick(PALETTES.concrete, r())], glass = r() < .5 ? S.glass : S.glassDark, depth = .4, fs = faces(b), rs = rng((b.seed ^ 0x5bd1e995) >>> 0)
  mass(m, b, 0, roofY, Object.fromEntries(fs.filter(f => f.street).map(f => [f.key, depth])),
    Object.fromEntries(fs.map(f => [f.key, f.street ? glass : windowed(wall, T.floor)])), S.roofGravel)
  const balconyFace = fs.filter(f => f.street).sort((p, q) => q.len - p.len)[0]
  for (const f of fs.filter(f => f.street)) {
    shopfront(m, f, r, { h: T.ground, depth, pier: wall, fascia: S.trimBlack, awnings: r() < .4, rs, out })
    for (let j = 0; j <= floors; j++) {
      const y = T.ground + j * T.floor
      fbox(m, f, f.a0, f.a1, y - .35, j === floors ? top : y + .75, -depth, .06, wall) // spandrel with the slab edge
    }
    const B = bays(f, 6.5, 0)
    for (let i = 0; i <= B.n; i++) { const a = f.a0 + i * B.w; fbox(m, f, Math.max(f.a0, a - .3), Math.min(f.a1, a + .3), T.ground, top, -depth, .02, wall) }
    if (f === balconyFace && r() < .6) for (let j = 0; j < floors; j++) for (let i = 0; i < B.n; i += 2) {
      const a0 = f.a0 + i * B.w + .6, a1 = f.a0 + (i + 1) * B.w - .6, y = T.ground + (j + 1) * T.floor - T.floor + .75
      fbox(m, f, a0, a1, y - .2, y, .06, 1.5, wall)
      fbox(m, f, a0, a1, y, y + 1.05, 1.44, 1.5, S.metalGrey)
      for (const a of [a0, a1 - .06]) fbox(m, f, a, a + .06, y, y + 1.05, .06, 1.5, S.metalGrey)
    }
  }
  parapet(m, b, roofY, top, wall)
  rooftop(m, b, r, roofY)
}

function tower(m, b, r) {
  const T = TYPES.tower, y0 = b.y0 ?? 0, { floors, top } = fitHeight('tower', b.h, y0)
  const curtain = { ...S[pick(PALETTES.curtain, r())], floor: T.floor }, fin = r() < .5 ? S.metalGrey : S.concreteCool, fs = faces(b)
  const crownY = top - T.top
  if (y0 === 0) { // recessed glass lobby under the tower
    mass(m, b, 0, T.ground, Object.fromEntries(fs.map(f => [f.key, f.street ? 2.2 : 0])), Object.fromEntries(fs.map(f => [f.key, S.glassShop])), null)
    for (const f of fs.filter(f => f.street)) { const B = bays(f, 6, 1); for (const c of B.c) fbox(m, f, c - .4, c + .4, 0, T.ground, -.9, -.1, fin) }
  }
  const yb = y0 === 0 ? T.ground : y0
  mass(m, b, yb, crownY, {}, Object.fromEntries(fs.map(f => [f.key, curtain])), S.roofGravel, y0 === 0 ? fin : null)
  for (const f of fs) {
    const B = bays(f, 3.2, 0)
    for (let i = 0; i <= B.n; i++) { const a = f.a0 + i * B.w; fbox(m, f, Math.max(f.a0, a - .12), Math.min(f.a1, a + .12), yb, crownY, 0, .38, fin) }
    for (let j = 0; j <= floors; j += 4) { const y = yb + j * T.floor; fbox(m, f, f.a0, f.a1, y, y + .45, 0, .2, fin) }
  }
  // Crown: a setback screen and, on the tallest, a mast.
  const i = Math.min(2.5, (b.x1 - b.x0) * .15), k = Math.min(2.5, (b.z1 - b.z0) * .15)
  m.box(b.x0 + i, crownY, b.z0 + k, b.x1 - i, top, b.z1 - k, { side: { ...S.metalGrey, floor: 0 }, top: S.roofTar })
  if (top > 60 && r() < .7) m.cylinder((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, top, top + 14, .35, .12, 6, S.metalGrey)
}

function rowhouses(m, b, r, out) {
  const T = TYPES.rowhouse, fs = faces(b)
  const f = fs.filter(x => x.street).sort((p, q) => q.len - p.len)[0] ?? fs[0]
  const depthAll = f.axis === 'x' ? b.x1 - b.x0 : b.z1 - b.z0, D = Math.min(depthAll, 12)
  let a = f.a0
  while (a < f.a1 - 3) {
    const w = Math.min(f.a1 - a, 5 + r() * 2), floors = 2 + (r() < .45 ? 1 : 0), h = T.ground + (floors - 1) * T.floor + .4
    const wall = r() < .3 ? S[pick(PALETTES.brick, r())] : S[pick(PALETTES.stucco, r())], roof = r() < .5 ? S.slate : S.terracottaTile
    const trim = wall.mat === 1 ? S.trimWhite : S[pick(['trimWhite', 'trimCream', 'trimGreen'], r())]
    const unit = { ...b, ...(f.axis === 'x' ? { z0: a, z1: a + w, x0: f.side > 0 ? f.plane - D : f.plane, x1: f.side > 0 ? f.plane : f.plane + D } : { x0: a, x1: a + w, z0: f.side > 0 ? f.plane - D : f.plane, z1: f.side > 0 ? f.plane : f.plane + D }) }
    m.box(unit.x0, 0, unit.z0, unit.x1, h, unit.z1, { side: windowed(wall, T.floor), top: null })
    const ridge = f.axis === 'x' ? 'z' : 'x', o = .35
    // Gable ends sit 1 cm inside the party walls so neighbouring ends never fight for depth.
    const e = .01
    m.gable(unit.x0 - (ridge === 'z' ? o : -e), unit.z0 - (ridge === 'x' ? o : -e), unit.x1 + (ridge === 'z' ? o : -e), unit.z1 + (ridge === 'x' ? o : -e), h, D * .32, ridge, roof, wall)
    const uf = { ...f, a0: a, a1: a + w, len: w }
    fbox(m, uf, a, a + w, h - .35, h, -.05, .3, trim) // eaves cornice
    const door = r() < .5 ? a + .6 : a + w - 1.7
    fbox(m, uf, door, door + 1.1, .75, 3.0, -.05, .06, S[pick(PALETTES.door, r())])
    fbox(m, uf, door - .2, door + 1.3, 3.0, 3.25, -.05, .14, trim)
    for (let k = 0; k < 3; k++) fbox(m, uf, door - .25, door + 1.35, 0, .25 * (k + 1), 0, 1.15 - k * .35, S.granite)
    out.boxes.push(boxXZ(uf, door - .25, door + 1.35, 0, 1.15))
    if (r() < .55) { // a bay window on the upper floors
      const c0 = door < a + w / 2 ? a + w - 3.1 : a + .5
      fbox(m, uf, c0, c0 + 2.6, T.ground - .2, h - .6, 0, .75, { side: windowed(trim, T.floor), top: roof })
    }
    m.box(...boxPts(uf, a + w - 1.2, a + w - .4, h + D * .2, h + D * .32 + 1.4, -D * .55, -D * .45), S.brickBrown) // chimney
    a += w
  }
  // The block behind the terrace front is a garden wall.
  if (depthAll > D + 1) {
    const back = f.axis === 'x' ? (f.side > 0 ? { x0: b.x0, x1: b.x1 - D } : { x0: b.x0 + D, x1: b.x1 }) : (f.side > 0 ? { z0: b.z0, z1: b.z1 - D } : { z0: b.z0 + D, z1: b.z1 })
    m.box(back.x0 ?? b.x0, 0, back.z0 ?? b.z0, back.x1 ?? b.x1, 2.2, back.z1 ?? b.z1, { side: S.brickBrown, top: S.lawn })
  }
}

function shed(m, b, r) {
  const T = TYPES.shed, along = b.x1 - b.x0 > b.z1 - b.z0 ? 'x' : 'z', fs = faces(b)
  const wall = S.metalGreen, roof = r() < .5 ? S.copper : S.metalGrey
  m.box(b.x0, 0, b.z0, b.x1, T.ground, b.z1, { side: wall, top: null })
  const span = along === 'x' ? b.z1 - b.z0 : b.x1 - b.x0
  m.gable(b.x0 - (along === 'z' ? .6 : .4), b.z0 - (along === 'x' ? .6 : .4), b.x1 + (along === 'z' ? .6 : .4), b.z1 + (along === 'x' ? .6 : .4), T.ground, span * .28, along, roof, wall)
  for (const f of fs) {
    const long = (f.axis === 'z') === (along === 'x')
    if (long) { // stall canopies along the long sides
      const n = Math.max(1, Math.round(f.len / 5))
      for (let i = 0; i < n; i++) {
        const a0 = f.a0 + i * f.len / n + .15, a1 = f.a0 + (i + 1) * f.len / n - .15, surf = striped(S[pick(PALETTES.awning, r())])
        m.poly([fpt(f, a0, 3.8, 0), fpt(f, a1, 3.8, 0), fpt(f, a1, 3.0, 2.4), fpt(f, a0, 3.0, 2.4)], surf, fout(f).map((x, k) => k === 1 ? 1 : x))
        fbox(m, f, a0 + .5, a1 - .5, 0, 2.8, 0, .05, S.doorWood) // stall shutters
      }
    } else fbox(m, f, (f.a0 + f.a1) / 2 - 3, (f.a0 + f.a1) / 2 + 3, 0, 4.2, 0, .1, { ...S.metalGrey })
  }
}

function arcade(m, b, r, out) {
  const T = TYPES.arcade, { floors, top } = fitHeight('arcade', b.h), roofY = top - T.top, fs = faces(b), depth = .3
  const wall = S.limestone
  const front = fs.filter(f => f.street)
  // Ground floor set back behind a colonnade; upper floors punched in stone.
  mass(m, b, 0, T.ground, Object.fromEntries(front.map(f => [f.key, 3.0])), Object.fromEntries(fs.map(f => [f.key, f.street ? S.glassShop : wall])), null)
  mass(m, b, T.ground, roofY, Object.fromEntries(front.map(f => [f.key, depth])), Object.fromEntries(fs.map(f => [f.key, f.street ? S.glass : windowed(wall, T.floor)])), S.terracottaTile)
  for (const f of front) {
    fbox(m, f, f.a0, f.a1, T.ground - .8, T.ground, -3.0, 0, wall)
    const n = Math.max(2, Math.round(f.len / 3.6))
    for (let i = 0; i <= n; i++) { const p = fpt(f, f.a0 + .4 + i * (f.len - .8) / n, 0, -.45); m.cylinder(p[0], p[2], 0, T.ground - .8, .32, .28, 10, wall, null) }
    punched(m, f, { y0: T.ground, floors, floorH: T.floor, yTop: top, bay: 3.0, winW: 1.3, sillH: .9, winH: 2.1, depth, wall, sill: S.granite, lintel: null })
    cornice(m, f, top, wall)
  }
  parapet(m, b, roofY, top, wall)
}

function garage(m, b, r) {
  const T = TYPES.garage, top = T.ground + T.top, fs = faces(b), wall = S.brickRed
  m.box(b.x0, 0, b.z0, b.x1, T.ground, b.z1, { side: windowed(wall, 0), top: S.roofTar })
  for (const f of fs) {
    fbox(m, f, f.a0, f.a1, T.ground, top, -.1, .05, wall)
    fbox(m, f, f.a0, f.a1, 0, .8, -.05, .08, S.concreteDark)
    // High industrial windows.
    const B = bays(f, 4.5, 1.5)
    for (const c of B.c) { fbox(m, f, c - 1.6, c + 1.6, 3.9, 6.4, -.05, .02, S.glassGreen); fbox(m, f, c - 1.75, c + 1.75, 3.75, 3.9, -.05, .12, S.concreteWarm) }
  }
  const f = fs.find(x => x.key === (b.front ?? 'pz'))
  const c = (f.a0 + f.a1) / 2
  fbox(m, f, c - 6.4, c + 6.4, 0, 4.9, -.05, .12, S.trimBlack)
  fbox(m, f, c - 6, c + 6, 0, 4.5, .1, .16, { ...S.metalGrey, floor: 0 })
  fbox(m, f, c - 5, c + 5, 5.3, 6.6, .05, .2, S.awningMustard) // sign board
  parapet(m, b, T.ground, top, wall)
}

/**
 * Emit one building into a mesh builder. Collision extras (stoops, porticos) go to `out`.
 * The builder may be a null builder (collision only).
 */
export function buildBuilding(m, b, out = { boxes: [], posts: [] }) {
  const r = rng(b.seed ?? 1)
  switch (b.type) {
    case 'stucco': walkup(m, b, r, out, { stucco: true }); break
    case 'podium': walkup(m, b, r, out, { stone: true }); break
    case 'civic': walkup(m, b, r, out, { civic: true }); break
    case 'midrise': midrise(m, b, r, out); break
    case 'tower': tower(m, b, r); break
    case 'rowhouse': rowhouses(m, b, r, out); break
    case 'shed': shed(m, b, r); break
    case 'arcade': arcade(m, b, r, out); break
    case 'garage': garage(m, b, r); break
    default: walkup(m, b, r, out)
  }
  return out
}

/** A builder that records nothing: for collecting collision extras without geometry. */
export function nullBuilder() {
  const no = () => {}
  return { poly: no, box: no, obox: no, gable: no, cylinder: no, blob: no, vertices: 0, triangles: 0, finish: () => null }
}
