// Graphite City: street level. Kerbside furniture (hydrants, bins, benches, news boxes, post boxes,
// bus shelters), street trees, traffic signals with street-name blades, manholes in the road.
// (Parked cars were tried and removed: without full detail they cheapened the street.)
//
// The layout is pure and deterministic (shared by the renderer and the collision world). Builders
// emit surfaces through the mesh builder, so everything draws in graphite or in colour.
//
// Conventions: a street runs along `axis` on road line k; `side` (±1) is which kerb. Traffic keeps
// right (the player's spawn lane). Furniture stands in the kerbside strip (within 1.5 m of the
// kerb), clear of lamps, stoops and porticos.

import { SURFACES as S, lettered } from './surfaces.mjs'

function rng(seed) {
  let a = seed >>> 0
  return () => { a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
}

/** Yaw that turns an item's local +z toward the road from this kerb. */
const toRoadYaw = (axis, side) => axis === 'z' ? -side * Math.PI / 2 : (side > 0 ? Math.PI : 0)

/**
 * Street layout. `size` is the city's size record, `lights` its streetlights, `extras` the
 * buildings' collision extras (stoops, porticos, café tables) so furniture keeps clear of them.
 * Returns furniture items, street trees, manholes, and their colliders.
 */
export function streetLayout({ seed, size, lights, extras }) {
  const rand = rng((seed * 2654435761) >>> 0), r = (a, b) => a + (b - a) * rand()
  const { half: H, pitch: P, road: R, block: B, n } = size
  const line = k => -H + k * P
  const items = [], trees = [], manholes = [], boxes = [], posts = []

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

      // A bus stop on some avenues.
      const bus = axis === 'z' && k % 2 === 1 && (m === 1 || m === 4) && side === ((k + m) % 2 ? 1 : -1)
      const busA = a0 + 24
      if (bus) {
        const p = at(axis, k, side, busA, 1.75)
        items.push({ type: 'shelter', ...p, yaw })
        boxes.push(axis === 'z' ? { x0: p.x - .8, x1: p.x + .8, z0: p.z - 2.1, z1: p.z + 2.1 } : { x0: p.x - 2.1, x1: p.x + 2.1, z0: p.z - .8, z1: p.z + .8 })
        taken.push({ x: p.x, z: p.z, r: 2.6 })
        const s = at(axis, k, side, busA + 3, .45); place({ type: 'busSign', ...s, yaw }, .2)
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
  return { items, trees, manholes, boxes, posts }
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

/** Emit one furniture item. `y0` is the pavement height. */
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
