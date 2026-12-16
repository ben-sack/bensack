// Graphite City: street level. Parked cars along the kerbs, kerbside furniture (hydrants, bins,
// benches, news boxes, post boxes, bus shelters), street trees and traffic signals with street-name
// blades, manholes in the road.
//
// The layout is pure and deterministic (shared by the renderer and the collision world). Builders
// emit surfaces through the mesh builder, so everything draws in graphite or in colour. Parked
// cars are built once per shape and instanced; their paint takes a colour per car.
//
// Conventions: a street runs along `axis` on road line k; `side` (±1) is which kerb. Traffic keeps
// right (the player's spawn lane), so parked cars face the way their lane flows. Furniture stands
// in the kerbside strip (within 1.5 m of the kerb), clear of lamps, stoops and porticos.

import { SURFACES as S, PALETTES, pick, lettered, CAR_PAINTS } from './surfaces.mjs'

function rng(seed) {
  let a = seed >>> 0
  return () => { a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
}

/** Parked car shapes: length, width, body (bottom, top), cabin profile (z, y) rear→front, wheel radius, wheelbase. */
export const CAR_TYPES = {
  sedan: { L: 4.6, W: 1.8, body: [.24, .84], cabin: [[-1.95, .84], [-1.3, 1.4], [.35, 1.42], [1.15, .86]], wheel: .32, base: 2.7, weight: .4 },
  hatch: { L: 3.95, W: 1.74, body: [.24, .86], cabin: [[-1.85, .86], [-1.72, 1.46], [.2, 1.48], [.95, .88]], wheel: .3, base: 2.45, weight: .25 },
  wagon: { L: 4.75, W: 1.82, body: [.24, .86], cabin: [[-2.27, .86], [-2.17, 1.45], [.3, 1.47], [1.1, .88]], wheel: .32, base: 2.8, weight: .2 },
  van: { L: 4.95, W: 1.96, body: [.26, 1.04], cabin: [[-2.45, 1.04], [-2.45, 2.05], [1.05, 2.05], [1.78, 1.08]], wheel: .34, base: 3.0, weight: .15 },
}
const CAR_KEYS = Object.keys(CAR_TYPES)

/** Yaw of a car driving with the traffic on this kerb (nose +z at yaw 0, heading (sin, cos)). */
const trafficYaw = (axis, side) => axis === 'z' ? (side > 0 ? Math.PI : 0) : (side > 0 ? Math.PI / 2 : -Math.PI / 2)
/** Yaw that turns an item's local +z toward the road from this kerb. */
const toRoadYaw = (axis, side) => axis === 'z' ? -side * Math.PI / 2 : (side > 0 ? Math.PI : 0)

/**
 * Street layout. `size` is the city's size record, `lights` its streetlights, `extras` the
 * buildings' collision extras (stoops, porticos, café tables) so furniture keeps clear of them.
 * Returns parked cars, furniture items, street trees, manholes, and their colliders.
 */
export function streetLayout({ seed, size, lights, extras }) {
  const rand = rng((seed * 2654435761) >>> 0), r = (a, b) => a + (b - a) * rand()
  const { half: H, pitch: P, road: R, block: B, n } = size
  const line = k => -H + k * P
  const parked = [], items = [], trees = [], manholes = [], boxes = [], posts = []

  // Where something already stands (lamps, building extras, placed items): circles in the plane.
  const taken = [...lights.map(l => ({ x: l.x, z: l.z, r: .9 })), ...extras.posts.map(p => ({ ...p, r: p.r + .5 }))]
  const takenBoxes = extras.boxes.map(b => ({ x0: b.x0 - .6, x1: b.x1 + .6, z0: b.z0 - .6, z1: b.z1 + .6 }))
  const free = (x, z, rad) => !taken.some(t => Math.hypot(t.x - x, t.z - z) < t.r + rad) &&
    !takenBoxes.some(b => x + rad > b.x0 && x - rad < b.x1 && z + rad > b.z0 && z - rad < b.z1)
  const at = (axis, k, side, a, o) => { const p = line(k) + side * (R / 2 + o); return axis === 'z' ? { x: p, z: a } : { x: a, z: p } }
  const place = (it, rad, collider = 'post') => {
    items.push(it); taken.push({ x: it.x, z: it.z, r: rad })
    if (collider === 'post') posts.push({ x: it.x, z: it.z, r: rad })
  }

  for (const axis of ['z', 'x']) for (let k = 0; k <= n; k++) for (let m = 0; m < n; m++) {
    const a0 = line(m) + R / 2, a1 = a0 + B
    // Manholes in the lanes.
    for (let c = 0; c < 2; c++) if (rand() < .6) { const a = r(a0 + 8, a1 - 8), off = (rand() < .5 ? -1 : 1) * r(1.5, 4.5); manholes.push(axis === 'z' ? { x: line(k) + off, z: a } : { x: a, z: line(k) + off }) }

    for (const side of [-1, 1]) {
      if (axis === 'x' && k === 0 && side < 0) continue // under the highway
      if (axis === 'z' && k === n && side > 0) continue // the promenade's sea side
      const yaw = toRoadYaw(axis, side)

      // A bus stop on some avenues: the kerb in front stays clear of parked cars.
      const bus = axis === 'z' && k % 2 === 1 && (m === 1 || m === 4) && side === ((k + m) % 2 ? 1 : -1)
      const busA = a0 + 24
      if (bus) {
        const p = at(axis, k, side, busA, 1.75)
        items.push({ type: 'shelter', ...p, yaw })
        boxes.push(axis === 'z' ? { x0: p.x - .8, x1: p.x + .8, z0: p.z - 2.1, z1: p.z + 2.1 } : { x0: p.x - 2.1, x1: p.x + 2.1, z0: p.z - .8, z1: p.z + .8 })
        taken.push({ x: p.x, z: p.z, r: 2.6 })
        const s = at(axis, k, side, busA + 3, .45); place({ type: 'busSign', ...s, yaw }, .2)
      }

      // Parked cars: the kerb lane, clear of junction corners and the bus stop.
      for (let a = a0 + 9; a <= a1 - 9; a += 6.3) {
        if (bus && Math.abs(a - busA) < 8) continue
        if (rand() > .36) continue
        let u = rand(), type = CAR_KEYS[0]
        for (const key of CAR_KEYS) { if (u < CAR_TYPES[key].weight) { type = key; break } u -= CAR_TYPES[key].weight }
        const T = CAR_TYPES[type], along = a + r(-.45, .45), off = line(k) + side * (R / 2 - .28 - T.W / 2 - r(0, .12))
        const c = axis === 'z' ? { x: off, z: along } : { x: along, z: off }
        parked.push({ type, ...c, yaw: trafficYaw(axis, side) + r(-.015, .015), paint: Math.floor(rand() * CAR_PAINTS.length) })
        const hw = T.W / 2, hl = T.L / 2
        boxes.push(axis === 'z' ? { x0: c.x - hw, x1: c.x + hw, z0: c.z - hl, z1: c.z + hl } : { x0: c.x - hl, x1: c.x + hl, z0: c.z - hw, z1: c.z + hw })
      }

      // Kerbside furniture.
      const tryItem = (type, a, o, rad, collider) => { const p = at(axis, k, side, a, o); if (free(p.x, p.z, rad)) { place({ type, ...p, yaw }, rad, collider); return true } return false }
      if (rand() < .45) tryItem('hydrant', a0 + r(5, 8), .55, .3)
      if (rand() < .5) tryItem('bin', a1 - r(5, 9), .6, .35)
      if (rand() < .3) tryItem('bench', r(a0 + 18, a1 - 18), 1.2, 1.0, 'box') && boxes.push(rotRect(items.at(-1), 1.0, .35))
      if (rand() < .2) tryItem('news', r(a0 + 12, a1 - 12), .65, .8, 'box') && boxes.push(rotRect(items.at(-1), .8, .3))
      if (rand() < .14) tryItem('postbox', r(a0 + 12, a1 - 12), .6, .35)

      // Street trees on some kerbs, in pits, between the lamps.
      if (rand() < .34) {
        const h = r(7, 8.5)
        for (let a = a0 + 15; a < a1 - 12; a += r(10.5, 12.5)) {
          const p = at(axis, k, side, a, 1.05)
          if (!free(p.x, p.z, 1.3)) continue
          trees.push({ ...p, h: h + r(-.4, .4), s: r(.66, .76), street: true })
          items.push({ type: 'pit', ...p, yaw }); taken.push({ x: p.x, z: p.z, r: 1.3 }); posts.push({ x: p.x, z: p.z, r: .35 })
        }
      }
    }
  }

  // Traffic signals at the inner junctions: one pole per corner, its arm over the lanes arriving
  // on its right, the lenses facing them. Street-name blades on two corners.
  for (let i = 1; i < n; i++) for (let j = 1; j < n; j++) {
    const X = line(i), Z = line(j), c = R / 2 + .5
    const corners = [
      { sx: 1, sz: 1, arm: [-1, 0], face: [0, 1] }, { sx: -1, sz: -1, arm: [1, 0], face: [0, -1] },
      { sx: 1, sz: -1, arm: [0, 1], face: [1, 0] }, { sx: -1, sz: 1, arm: [0, -1], face: [-1, 0] },
    ]
    corners.forEach((q, ci) => {
      const it = { type: 'signal', x: X + q.sx * c, z: Z + q.sz * c, arm: q.arm, face: q.face, go: q.face[0] === 0, names: ci < 2 }
      items.push(it); posts.push({ x: it.x, z: it.z, r: .2 })
    })
  }
  return { parked, items, trees, manholes, boxes, posts }
}

/** An item's footprint (half-length along the kerb, half-depth toward the road) as an axis box. */
function rotRect(it, hl, hd) {
  const alongX = Math.abs(Math.cos(it.yaw)) > .5 // local x runs along world x when yaw is 0 or π
  return alongX ? { x0: it.x - hl, x1: it.x + hl, z0: it.z - hd, z1: it.z + hd } : { x0: it.x - hd, x1: it.x + hd, z0: it.z - hl, z1: it.z + hl }
}

// ── Builders ────────────────────────────────────────────────────────────────────────────────

/** A transform for an item: local (x along the kerb, z toward the road) → world; yaw in quarter turns. */
function frame(it, y0) {
  const c = Math.round(Math.cos(it.yaw)), s = Math.round(Math.sin(it.yaw))
  const w = (lx, lz) => [it.x + c * lx + s * lz, it.z - s * lx + c * lz]
  return {
    box(m, lx0, y_0, lz0, lx1, y_1, lz1, surf) { const p = w(lx0, lz0), q = w(lx1, lz1); m.box(Math.min(p[0], q[0]), y0 + y_0, Math.min(p[1], q[1]), Math.max(p[0], q[0]), y0 + y_1, Math.max(p[1], q[1]), surf) },
    cyl(m, lx, lz, y_0, y_1, r0, r1, sides, surf, cap) { const p = w(lx, lz); m.cylinder(p[0], p[1], y0 + y_0, y0 + y_1, r0, r1, sides, surf, cap) },
  }
}

/** Emit one furniture item (not parked cars). `y0` is the pavement height. */
export function buildStreetItem(m, it, y0) {
  const F = frame(it, y0)
  switch (it.type) {
    case 'hydrant':
      F.cyl(m, 0, 0, 0, .08, .2, .2, 8, S.hydrant)
      F.cyl(m, 0, 0, .08, .62, .14, .14, 8, S.hydrant, null)
      F.cyl(m, 0, 0, .62, .78, .17, .05, 8, S.hydrant)
      F.box(m, -.26, .38, -.06, .26, .5, .06, S.hydrant)
      F.box(m, -.06, .36, 0, .06, .5, .24, S.hydrant)
      break
    case 'bin':
      F.cyl(m, 0, 0, 0, .9, .28, .3, 10, S.binGreen, null)
      F.cyl(m, 0, 0, .9, .98, .32, .32, 10, S.binGreen, S.metalBlack)
      break
    case 'bench':
      for (const x of [-.75, .75]) F.box(m, x - .05, 0, -.25, x + .05, .44, .25, S.metalBlack)
      F.box(m, -.95, .42, -.22, .95, .48, .24, S.benchWood)
      F.box(m, -.95, .55, -.3, .95, .92, -.24, S.benchWood)
      break
    case 'news': {
      const kinds = [S.newsBlue, S.newsYellow, S.postBox, S.trimGreen]
      for (let i = 0; i < 3; i++) {
        const x = -.62 + i * .62, surf = kinds[(Math.round(it.x * 7 + it.z * 3) + i) & 3]
        F.box(m, x - .25, 0, -.22, x + .25, .62, .22, S.metalBlack)
        F.box(m, x - .27, .62, -.24, x + .27, 1.12, .24, surf)
      }
      break
    }
    case 'postbox':
      F.cyl(m, 0, 0, 0, 1.25, .26, .26, 12, S.postBox, null)
      F.cyl(m, 0, 0, 1.25, 1.42, .3, .2, 12, S.postBox)
      F.box(m, -.14, .95, .2, .14, 1.0, .29, S.trimBlack)
      break
    case 'pit':
      F.box(m, -.6, 0, -.6, .6, .015, .6, S.pitGrate)
      break
    case 'busSign':
      F.cyl(m, 0, 0, 0, 2.7, .04, .04, 6, S.metalGrey, null)
      F.box(m, -.04, 2.05, -.28, .04, 2.6, .28, lettered(S.signRed, y0 + 2.33))
      break
    case 'shelter': {
      // Open to the road (+z): glass back and one glass end, an advertising panel at the other.
      for (const [x, z] of [[-1.95, -.7], [1.95, -.7], [-1.95, .7], [1.95, .7]]) F.box(m, x - .04, 0, z - .04, x + .04, 2.45, z + .04, S.metalGrey)
      F.box(m, -1.95, .12, -.72, 1.95, 2.3, -.68, S.glass)
      F.box(m, -1.97, .12, -.66, -1.93, 2.3, .66, S.glass)
      F.box(m, 1.9, .1, -.66, 1.98, 2.3, .66, S.posterBlue)
      F.box(m, -2.1, 2.45, -.85, 2.1, 2.58, .9, { side: S.metalGrey, top: S.roofTar, bottom: S.metalGrey })
      F.box(m, -1.6, .42, -.62, 1.6, .47, -.25, S.benchWood)
      for (const x of [-1.4, 1.4]) F.box(m, x - .04, 0, -.55, x + .04, .42, -.3, S.metalBlack)
      F.box(m, -1.6, 2.58, .78, 1.6, 2.86, .84, lettered(S.signWhite, y0 + 2.72))
      break
    }
    case 'signal': {
      const [ax, az] = it.arm, [fx, fz] = it.face, top = 5.6, reach = 4.4
      const bx = (x0, y_0, z0, x1, y_1, z1, surf) => m.box(it.x + Math.min(x0, x1), y0 + y_0, it.z + Math.min(z0, z1), it.x + Math.max(x0, x1), y0 + y_1, it.z + Math.max(z0, z1), surf)
      m.cylinder(it.x, it.z, y0, y0 + .4, .16, .13, 8, S.signalBox)
      m.cylinder(it.x, it.z, y0 + .4, y0 + top + .1, .09, .08, 8, S.signalBox)
      bx(ax ? 0 : -.06, top - .08, az ? 0 : -.06, ax ? ax * reach : .06, top + .06, az ? az * reach : .06, S.signalBox) // the arm
      // Heads: one at the arm's end over the lanes, one on the pole at eye level; red or green lit.
      for (const [hx, hz, hy] of [[ax * (reach - .5), az * (reach - .5), top - 1.25], [0, 0, 2.3]]) {
        const pw = fx ? .18 : .2, pd = fz ? .18 : .2
        bx(hx - pw, hy, hz - pd, hx + pw, hy + 1.05, hz + pd, S.signalBox)
        const lens = [[hy + .78, it.go ? S.lensRedDim : S.lensRed], [hy + .5, S.lensAmber], [hy + .22, it.go ? S.lensGreenLit : S.lensGreen]]
        for (const [ly, surf] of lens) {
          const ox = hx + fx * (pw + .03), oz = hz + fz * (pd + .03)
          bx(ox - (fx ? .03 : .11), ly - .11, oz - (fz ? .03 : .11), ox + (fx ? .03 : .11), ly + .11, oz + (fz ? .03 : .11), surf)
        }
      }
      if (it.names) { // two street-name blades, crossed, on top of the pole
        bx(-.04, top + .15, -.55, .04, top + .42, .55, lettered(S.streetSign, y0 + top + .285))
        bx(-.55, top + .48, -.04, .55, top + .75, .04, lettered(S.streetSign, y0 + top + .615))
      }
      break
    }
  }
}

/** Emit a parked car shape (local frame, nose +z) into one builder; or into two, paint and the rest. */
export function buildCarShape(paint, rest = paint, type) {
  const T = CAR_TYPES[type], hw = T.W / 2, hl = T.L / 2, [yb, yt] = T.body, R = T.wheel
  const ya = 2 * R + .04 // top of the wheel arches
  const wz = [-T.base / 2 - .05, T.base / 2 - .05]
  // Upper body: a chamfered prism over the full length.
  const prof = [[-hl, ya], [-hl, yt - .08], [-hl + .22, yt], [hl - .4, yt - .02], [hl, yt - .2], [hl, ya]]
  prism(paint, prof, -hw, hw, S.paint)
  // Lower body between and beyond the wheel arches; a dark well behind so the arches read.
  const segs = [[-hl, wz[0] - R - .08], [wz[0] + R + .08, wz[1] - R - .08], [wz[1] + R + .08, hl]]
  for (const [z0, z1] of segs) paint.box(-hw, yb, z0, hw, ya, z1, S.paint)
  rest.box(-hw + .26, yb, -hl + .1, hw - .26, ya, hl - .1, S.bumper)
  // Cabin: glass sides and screens, painted roof; sides lean in (tumblehome).
  const c0 = [T.cabin[0][0], yt - .03], [, c1, c2] = T.cabin, c3 = [T.cabin[3][0], yt - .05], ylo = Math.min(c0[1], c3[1]), yhi = Math.max(c1[1], c2[1])
  const xw = y => hw - .06 - .18 * (y - ylo) / (yhi - ylo)
  const P = (s, [z, y]) => [s * xw(y), y, z]
  for (const s of [-1, 1]) rest.poly([P(s, c0), P(s, c1), P(s, c2), P(s, c3)], S.carGlass, [s, 0, 0])
  rest.poly([P(-1, c1), P(1, c1), P(1, c0), P(-1, c0)], S.carGlass, [0, .4, -1])
  rest.poly([P(-1, c2), P(-1, c3), P(1, c3), P(1, c2)], S.carGlass, [0, .5, 1])
  paint.poly([P(-1, c1), P(-1, c2), P(1, c2), P(1, c1)], S.paint, [0, 1, 0])
  // Bumpers, lamps, plates, mirrors.
  rest.box(-hw - .02, yb + .04, hl - .08, hw + .02, yb + .26, hl + .05, S.bumper)
  rest.box(-hw - .02, yb + .04, -hl - .05, hw + .02, yb + .26, -hl + .08, S.bumper)
  for (const s of [-1, 1]) {
    rest.poly([[s * (hw - .12), yt - .38, hl + .002], [s * (hw - .12), yt - .24, hl + .002], [s * (hw - .48), yt - .24, hl + .002], [s * (hw - .48), yt - .38, hl + .002]], S.lampHead, [0, 0, 1])
    rest.poly([[s * (hw - .1), yt - .34, -hl - .002], [s * (hw - .1), yt - .18, -hl - .002], [s * (hw - .42), yt - .18, -hl - .002], [s * (hw - .42), yt - .34, -hl - .002]], S.tailLamp, [0, 0, -1])
    rest.box(s * hw - .04, c3[1] + .05, c3[0] - .25, s * (hw + .14), c3[1] + .17, c3[0] - .12, S.bumper)
  }
  rest.poly([[-.26, yb + .3, -hl - .003], [-.26, yb + .42, -hl - .003], [.26, yb + .42, -hl - .003], [.26, yb + .3, -hl - .003]], S.trimWhite, [0, 0, -1])
  // Wheels: tyres with a rim disc on the outside.
  for (const z of wz) for (const s of [-1, 1]) wheel(rest, s * (hw - .26), s * (hw - .03), R, z, R)
}

/** Extrude a convex (z, y) profile across x from x0 to x1; the bottom edge (last→first) is left open. */
function prism(m, prof, x0, x1, surf) {
  m.poly(prof.map(([z, y]) => [x1, y, z]), surf, [1, 0, 0])
  m.poly(prof.map(([z, y]) => [x0, y, z]), surf, [-1, 0, 0])
  for (let i = 0; i < prof.length - 1; i++) {
    const [za, ya] = prof[i], [zb, yb] = prof[i + 1] // the loop runs rear → over the top → front, so outward is left of travel
    m.poly([[x0, ya, za], [x1, ya, za], [x1, yb, zb], [x0, yb, zb]], surf, [0, zb - za, -(yb - ya)])
  }
}

/** A wheel on the x axis between xIn and xOut, centred at (y, z). */
function wheel(m, xIn, xOut, y, z, r, n = 8) {
  const s = Math.sign(xOut - xIn), p = (a, x, rr = r) => [x, y + Math.cos(a) * rr, z + Math.sin(a) * rr]
  for (let k = 0; k < n; k++) {
    const a0 = k / n * Math.PI * 2, a1 = (k + 1) / n * Math.PI * 2, am = (a0 + a1) / 2
    m.poly([p(a0, xIn), p(a1, xIn), p(a1, xOut), p(a0, xOut)], S.tyre, [0, Math.cos(am), Math.sin(am)])
    m.poly([[xOut, y, z], p(a0, xOut), p(a1, xOut)], S.tyre, [s, 0, 0])
    m.poly([[xOut + s * .006, y, z], p(a0, xOut + s * .006, r * .6), p(a1, xOut + s * .006, r * .6)], S.chrome, [s, 0, 0])
  }
}
