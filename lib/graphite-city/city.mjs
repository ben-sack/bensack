// Graphite City: the district layout (pure and deterministic; shared by the renderer and the
// collision world). A small grid of blocks between a ridge and a harbour: a taller core, a low
// edge, a park, a plaza, an elevated highway along the north side and a promenade by the water.
//
// World frame: y up, metres. Streets run along x and z. The harbour lies beyond +x.
//
// Each building records its architecture: type, seed, which faces front a street (those get real
// facade geometry) and a height fitted to whole floors. See architecture.mjs.

import { buildBuilding, fitHeight, nullBuilder } from './architecture.mjs'
import { streetLayout } from './street.mjs'

export const BLOCK = 66, ROAD = 14, SIDEWALK = 3.5, PITCH = BLOCK + ROAD
export const N = 7 // blocks per side
const HALF = N * PITCH / 2

function rng(seed) { // mulberry32
  let a = seed >>> 0
  return () => { a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
}

/** Road centre lines: index 0..N on each axis. */
export const roadLine = i => -HALF + i * PITCH

/** Block bounds (inside the kerbs) for block (i, j), i along x, j along z. */
export function blockBounds(i, j) {
  const x0 = roadLine(i) + ROAD / 2, z0 = roadLine(j) + ROAD / 2
  return { x0, x1: x0 + BLOCK, z0, z1: z0 + BLOCK }
}

// Named places. Arrival is quiet: a caption, nothing to collect.
const SPECIAL = {
  '3,3': 'plaza', '1,4': 'park', '1,5': 'park', '5,1': 'garage', '6,3': 'market', '2,1': 'school', '4,5': 'court',
}

export function createCity({ seed = 930 } = {}) {
  const rand = rng(seed), r = (a, b) => a + (b - a) * rand()
  const buildings = [], posts = [], trees = [], lights = [], places = [], blocks = [], props = []
  const centre = (N - 1) / 2

  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const b = blockBounds(i, j), kind = SPECIAL[`${i},${j}`] ?? 'built'
    blocks.push({ i, j, kind, ...b })
    const inner = { x0: b.x0 + SIDEWALK, x1: b.x1 - SIDEWALK, z0: b.z0 + SIDEWALK, z1: b.z1 - SIDEWALK }
    const core = 1 - Math.min(1, Math.hypot(i - centre, j - centre) / 3.6) // 1 downtown → 0 at the edge
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2

    if (kind === 'park') {
      for (let k = 0; k < 26; k++) trees.push({ x: r(inner.x0 + 3, inner.x1 - 3), z: r(inner.z0 + 3, inner.z1 - 3), h: r(5, 9), s: r(.8, 1.25) })
      if (j === 4) { places.push({ id: 'park', name: 'Ridge Park', x: cx, z: cz + BLOCK / 2, r: 30 }); props.push({ type: 'pavilion', x: cx, z: b.z1 - 6 }) }
      continue
    }
    if (kind === 'plaza') {
      places.push({ id: 'plaza', name: 'Fountain Plaza', x: cx, z: cz, r: 24 })
      props.push({ type: 'fountain', x: cx, z: cz })
      posts.push({ x: cx, z: cz, r: 5.2 })
      for (let k = 0; k < 4; k++) { // a low colonnade on two sides
        buildings.push({ x0: inner.x0 + k * 15, x1: inner.x0 + k * 15 + 11, z0: inner.z0, z1: inner.z0 + 9, h: 10 + (k % 2) * 3.6, type: 'arcade' })
      }
      buildings.push({ x0: inner.x1 - 14, x1: inner.x1, z0: inner.z1 - 24, z1: inner.z1, h: 38, type: 'tower' })
      for (const [dx, dz] of [[-14, 10], [14, 10], [-14, -6], [14, -6]]) trees.push({ x: cx + dx, z: cz + dz + 6, h: 6, s: .9 })
      continue
    }
    if (kind === 'garage') {
      places.push({ id: 'garage', name: 'The Garage', x: cx, z: b.z1 + 2, r: 20 })
      buildings.push({ x0: inner.x0 + 8, x1: inner.x1 - 8, z0: inner.z0 + 4, z1: inner.z1 - 22, h: 8, type: 'garage', front: 'pz' })
      continue
    }
    if (kind === 'market') { // the harbour market: long, low sheds with gaps to drive through
      places.push({ id: 'market', name: 'Harbour Market', x: cx, z: cz, r: 26 })
      // Two long sheds with an open market square between them, open at both ends to drive through.
      buildings.push({ x0: inner.x0 + 4, x1: inner.x1 - 4, z0: inner.z0 + 2, z1: inner.z0 + 15, h: 6, type: 'shed' })
      buildings.push({ x0: inner.x0 + 4, x1: inner.x1 - 4, z0: inner.z1 - 15, z1: inner.z1 - 2, h: 6, type: 'shed' })
      continue
    }
    if (kind === 'court') { // a sunken basketball court behind low walls: something to find between towers
      places.push({ id: 'court', name: 'The Court', x: cx, z: cz, r: 20 })
      props.push({ type: 'court', x: cx, z: cz })
      buildings.push({ x0: inner.x0, x1: inner.x0 + 18, z0: inner.z0, z1: inner.z1, h: 44, type: 'tower' })
      buildings.push({ x0: inner.x1 - 16, x1: inner.x1, z0: inner.z0, z1: inner.z0 + 26, h: 22, type: 'midrise' })
      continue
    }

    // Built blocks: lots around the perimeter, an open courtyard, an alley on one side.
    const tall = kind === 'school' ? 0 : core
    const split = (a0, a1, n) => { const cuts = [a0]; for (let k = 1; k < n; k++) cuts.push(a0 + (a1 - a0) * (k + r(-.18, .18)) / n); cuts.push(a1); return cuts }
    const xs = split(inner.x0, inner.x1, 2 + (rand() < .55 ? 1 : 0)), zs = split(inner.z0, inner.z1, 2 + (rand() < .55 ? 1 : 0))
    const alleyX = rand() < .5
    for (let a = 0; a < xs.length - 1; a++) for (let c = 0; c < zs.length - 1; c++) {
      const edge = a === 0 || c === 0 || a === xs.length - 2 || c === zs.length - 2
      if (!edge && rand() < .7) continue // courtyard
      if (rand() < .1) { if (rand() < .6) trees.push({ x: (xs[a] + xs[a + 1]) / 2, z: (zs[c] + zs[c + 1]) / 2, h: r(5, 8), s: 1 }); continue }
      const gap = 1.2
      const box = { x0: xs[a] + (a ? gap : 0), x1: xs[a + 1] - (a < xs.length - 2 ? gap : 0), z0: zs[c] + (c ? gap : 0), z1: zs[c + 1] - (c < zs.length - 2 ? gap : 0) }
      if (alleyX && a === 0 && xs.length > 3) box.x1 -= 4
      if (!alleyX && c === 0 && zs.length > 3) box.z1 -= 4
      const base = kind === 'school' ? r(11, 15) : 7 + tall * tall * r(20, 58) + r(0, 9)
      const u = rand()
      if (kind === 'school') buildings.push({ ...box, h: base, type: 'civic' })
      else if (base > 30 && u < .5) { // a tower stepping back above a stone podium
        const ix = (box.x1 - box.x0) * .2, iz = (box.z1 - box.z0) * .2
        buildings.push({ ...box, h: r(10, 15), type: 'podium' })
        buildings.push({ x0: box.x0 + ix, x1: box.x1 - ix, z0: box.z0 + iz, z1: box.z1 - iz, h: base * r(1.15, 1.45), type: 'tower', onPodium: true })
      } else buildings.push({ ...box, h: base, type: base > 30 ? 'tower' : base > 17 ? (u < .55 ? 'midrise' : 'walkup') : (u < .62 ? 'walkup' : 'stucco') })
    }
    if (kind === 'school') places.push({ id: 'school', name: 'Drawing School', x: cx, z: cz, r: 30 })
  }

  // Streetlights along every street, alternating sides; trees between them on the quieter streets.
  for (let k = 0; k <= N; k++) for (let m = 0; m < N; m++) for (const axis of ['x', 'z']) {
    const line = roadLine(k), a0 = roadLine(m) + ROAD / 2, a1 = a0 + BLOCK
    for (let t = 0; t < 3; t++) {
      const along = a0 + 10 + t * (BLOCK - 20) / 2, side = (t + m) % 2 ? 1 : -1
      const off = line + side * (ROAD / 2 + .9)
      const p = axis === 'x' ? { x: along, z: off } : { x: off, z: along }
      // Skip the north road where the highway columns stand, and the promenade's sea side.
      if (axis === 'x' && k === 0 && side < 0) continue
      if (axis === 'z' && k === N && side > 0) continue
      lights.push({ ...p, facing: axis === 'x' ? (side > 0 ? Math.PI : 0) : (side > 0 ? -Math.PI / 2 : Math.PI / 2), axis })
      posts.push({ ...p, r: .22 })
    }
  }
  for (const t of trees) posts.push({ x: t.x, z: t.z, r: .35 })

  // Elevated highway along the north edge (z < first road), on columns: a silhouette to drive beside.
  const highway = { z: roadLine(0) - 11, y: 9, width: 16, x0: -HALF - 60, x1: HALF + 40, columns: [] }
  for (let x = highway.x0 + 10; x < highway.x1; x += 24) { highway.columns.push({ x, z: highway.z }); posts.push({ x, z: highway.z, r: 1.3 }) }

  // Promenade and harbour beyond the east road; a pier to drive out on.
  const seawall = roadLine(N) + ROAD / 2 + 12
  const pier = { x0: seawall, x1: seawall + 90, z0: -9, z1: 9 }
  places.push({ id: 'pier', name: 'The Pier', x: pier.x1 - 12, z: 0, r: 16 })
  const lighthouse = { x: pier.x1 - 4, z: 0, h: 18 }
  posts.push({ x: lighthouse.x, z: lighthouse.z, r: 2.6 })
  for (let z = pier.z0; z <= pier.z1; z += 3) posts.push({ x: pier.x1 + .6, z, r: .3 })

  // A ridge road loop west of the grid would be later work; for now the ridge is scenery.
  const bounds = { x0: -HALF - 14, x1: seawall, z0: highway.z - 14, z1: HALF + 14 }
  // Pavements in front of the edge terraces (west and south), out to the outer roads' kerbs.
  const walks = [
    { x0: bounds.x0, x1: -HALF - ROAD / 2, z0: -HALF - ROAD / 2, z1: bounds.z1 },
    { x0: -HALF - ROAD / 2, x1: HALF + ROAD / 2, z0: HALF + ROAD / 2, z1: bounds.z1 },
  ]
  // The seawall itself is the bound, except where the pier opens; pier edges are walls.
  const walls = [
    { x0: seawall, x1: seawall + 2, z0: bounds.z0, z1: pier.z0 }, { x0: seawall, x1: seawall + 2, z0: pier.z1, z1: bounds.z1 },
    { x0: pier.x0, x1: pier.x1 + 1, z0: pier.z0 - 2, z1: pier.z0 }, { x0: pier.x0, x1: pier.x1 + 1, z0: pier.z1, z1: pier.z1 + 2 },
    { x0: pier.x1 + 1, x1: pier.x1 + 3, z0: pier.z0 - 2, z1: pier.z1 + 2 },
  ]
  // Edges of the district: low-rise backs west and south, a cutting under the highway north.
  for (let k = 0; k < N + 1; k++) {
    const a = roadLine(k) - PITCH / 2
    if (k) buildings.push({ x0: bounds.x0 - 24, x1: bounds.x0, z0: a + 3, z1: a + PITCH - 3, h: 10, type: 'rowhouse', edge: true, street: { px: true } })
    if (k) buildings.push({ x0: a + 3, x1: a + PITCH - 3, z0: bounds.z1, z1: bounds.z1 + 24, h: 10, type: 'rowhouse', edge: true, street: { nz: true } })
  }
  // Architecture: street faces, seeds, whole-floor heights (a podium's tower starts on its roof).
  buildings.forEach((b, n) => {
    b.seed = (Math.imul(seed, 7919) + Math.imul(n + 1, 104729)) >>> 0
    if (!b.street) {
      const bl = blocks.find(q => (b.x0 + b.x1) / 2 > q.x0 && (b.x0 + b.x1) / 2 < q.x1 && (b.z0 + b.z1) / 2 > q.z0 && (b.z0 + b.z1) / 2 < q.z1)
      const near = (a, c) => Math.abs(a - c) < .6
      b.street = bl ? { px: near(b.x1, bl.x1 - SIDEWALK), nx: near(b.x0, bl.x0 + SIDEWALK), pz: near(b.z1, bl.z1 - SIDEWALK), nz: near(b.z0, bl.z0 + SIDEWALK) } : {}
    }
    if (b.onPodium) { b.y0 = buildings[n - 1].h; delete b.onPodium }
    b.h = b.type === 'rowhouse' ? 11 : fitHeight(b.type, b.h, b.y0 ?? 0).top
  })

  // The buildings' collision extras (stoops, porticos, café tables), then street level around them.
  const extras = { boxes: [], posts: [] }, none = nullBuilder()
  for (const b of buildings) buildBuilding(none, b, extras)
  const size = { half: HALF, pitch: PITCH, road: ROAD, block: BLOCK, sidewalk: SIDEWALK, n: N }
  const street = streetLayout({ seed, size, lights, extras })
  trees.push(...street.trees)

  // Start in the right-hand lane of the avenue east of the plaza, heading −z toward the highway.
  const spawn = { x: roadLine(4) + ROAD / 4, z: roadLine(4) - PITCH / 2, yaw: Math.PI }

  return {
    seed, blocks, buildings, posts, trees, lights, places, props, highway, seawall, pier, lighthouse, bounds, walls, walks, spawn,
    extras, street, size,
  }
}

/** Obstacles for the collision world: every building footprint and wall, and every post. */
export function cityObstacles(city) {
  // Footprints, walls, the parts of buildings that step onto the pavement (stoops, porticos, café
  // tables), and street level (parked cars, shelters, benches, signals, street trees).
  const { extras, street, bounds, pier } = city
  const boxes = [...city.buildings.map(b => ({ x0: b.x0, x1: b.x1, z0: b.z0, z1: b.z1 })), ...city.walls, ...extras.boxes, ...street.boxes]
  // The driving bound: the district, plus the pier corridor.
  return { boxes, posts: [...city.posts, ...extras.posts, ...street.posts], bounds: { x0: bounds.x0, x1: pier.x1 + 3, z0: bounds.z0, z1: bounds.z1 } }
}

/** The named place the car is in, if any. */
export function placeAt(city, x, z) {
  for (const p of city.places) if (Math.hypot(x - p.x, z - p.z) < p.r) return p
  return null
}

export const KERB = 0.12

/** Ground height at a point: blocks and pavements are raised by the kerb; roads, promenade and pier are at 0. */
export function heightAt(city, x, z) {
  for (const w of city.walks ?? []) if (x > w.x0 && x < w.x1 && z > w.z0 && z < w.z1) return KERB
  const { pitch, road, n } = city.size, h = city.size.half
  const fx = x + h, fz = z + h
  if (fx < 0 || fz < 0 || fx > n * pitch || fz > n * pitch) return 0
  const ux = fx % pitch, uz = fz % pitch
  return ux > road / 2 && ux < pitch - road / 2 && uz > road / 2 && uz < pitch - road / 2 ? KERB : 0
}
