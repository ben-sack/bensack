// Graphite City: builds the three.js scene from the layout in city.mjs. Everything is made with
// the surface builder (mesh.mjs), so every vertex carries its graphite tone and its colour.
// Buildings, street furniture and parked cars are merged per block (frustum-culled chunks, each
// parked car baked in with its own paint); lamps and trees are instanced.

import * as THREE from 'three'
import { surfaceMaterial, surfaceGeometry, graphiteMaterial, PAPER } from './graphite.mjs'
import { createMeshBuilder } from './mesh.mjs'
import { buildBuilding } from './architecture.mjs'
import { SURFACES as S, MAT, CAR_PAINTS } from './surfaces.mjs'
import { CAR_TYPES, buildCarShape, buildStreetItem } from './street.mjs'
import { KERB, roadLine } from './city.mjs'

export function buildCityScene(city, shared, { shadows = true } = {}) {
  const scene = new THREE.Scene()
  const world = surfaceMaterial(shared), far = surfaceMaterial(shared, { fog: false, side: THREE.DoubleSide })
  const marksMat = surfaceMaterial(shared)
  Object.assign(marksMat, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 })
  const owned = [], stats = { triangles: 0, meshes: 0 }
  const add = (m, { material = world, cast = true, receive = true, name } = {}) => {
    if (!m.vertices) return null
    const data = m.finish(), g = surfaceGeometry(data)
    const mesh = new THREE.Mesh(g, material)
    mesh.castShadow = cast && shadows; mesh.receiveShadow = receive && shadows; if (name) mesh.name = name
    owned.push(g); stats.triangles += data.index.length / 3; stats.meshes++
    scene.add(mesh); return mesh
  }
  const { size, bounds, pier, seawall } = city
  const quad = (m, x0, z0, x1, z1, y, surf) => m.poly([[x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0]], surf, [0, 1, 0])

  // Ground: asphalt to the seawall (one quad; the shader draws its wear).
  const ground = createMeshBuilder()
  quad(ground, bounds.x0 - 80, bounds.z0 - 60, seawall, bounds.z1 + 80, 0, S.asphalt)
  add(ground, { cast: false, name: 'ground' })

  // Markings: dashed yellow centre lines, zebra crossings, stop lines.
  const marks = createMeshBuilder(), y = .015
  for (let k = 0; k <= size.n; k++) for (let j = 0; j < size.n; j++) {
    const line = roadLine(k), a0 = roadLine(j) + size.road / 2, a1 = a0 + size.block
    for (let a = a0 + 5; a < a1 - 5; a += 6) { quad(marks, line - .08, a, line + .08, a + 3, y, S.markYellow); quad(marks, a, line - .08, a + 3, line + .08, y, S.markYellow) }
    for (const [axis, end, dir] of [['z', a0, 1], ['z', a1, -1], ['x', a0, 1], ['x', a1, -1]]) {
      for (let s = -size.road / 2 + 1; s < size.road / 2 - .5; s += 1.1) {
        if (axis === 'z') quad(marks, line + s, end + dir * .4, line + s + .6, end + dir * 2.9, y, S.markWhite)
        else quad(marks, end + dir * .4, line + s, end + dir * 2.9, line + s + .6, y, S.markWhite)
      }
      // Stop line across the approaching lane.
      if (axis === 'z') quad(marks, dir > 0 ? line : line - size.road / 2 + .3, end + dir * 3.3, dir > 0 ? line + size.road / 2 - .3 : line, end + dir * 3.7, y, S.markWhite)
      else quad(marks, end + dir * 3.3, dir > 0 ? line - size.road / 2 + .3 : line, end + dir * 3.7, dir > 0 ? line : line + size.road / 2 - .3, y, S.markWhite)
    }
  }
  for (const h of city.street.manholes) {
    const pts = []
    for (let k = 0; k < 10; k++) pts.push([h.x + Math.cos(k / 10 * Math.PI * 2) * .36, y, h.z - Math.sin(k / 10 * Math.PI * 2) * .36])
    marks.poly(pts, S.manhole, [0, 1, 0])
  }
  add(marks, { material: marksMat, cast: false, name: 'marks' })

  // Street level, sorted into the block chunks (cars on a road join the block beside them).
  const carShape = Object.fromEntries(Object.keys(CAR_TYPES).map(k => { const b = createMeshBuilder(); buildCarShape(b, b, k); return [k, b.finish()] }))
  const chunkOf = (x, z) => { const c = v => Math.min(size.n - 1, Math.max(0, Math.floor((v + size.half) / size.pitch))); return `${c(x)},${c(z)}` }
  const streetBy = new Map()
  for (const o of [...city.street.items, ...city.street.parked]) { const k = chunkOf(o.x, o.z); if (!streetBy.has(k)) streetBy.set(k, []); streetBy.get(k).push(o) }

  // Blocks: kerbed pavement, then whatever stands on it, one chunk per block.
  const inBlock = (b, q) => { const cx = (q.x0 + q.x1) / 2, cz = (q.z0 + q.z1) / 2; return cx > b.x0 && cx < b.x1 && cz > b.z0 && cz < b.z1 }
  const placed = new Set()
  for (const b of city.blocks) {
    const m = createMeshBuilder(), cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2
    m.box(b.x0, 0, b.z0, b.x1, KERB, b.z1, { side: S.kerb, top: b.kind === 'park' ? null : S.paving })
    if (b.kind === 'park') {
      const s = size.sidewalk
      quad(m, b.x0, b.z0, b.x1, b.z0 + s, KERB, S.paving); quad(m, b.x0, b.z1 - s, b.x1, b.z1, KERB, S.paving)
      quad(m, b.x0, b.z0 + s, b.x0 + s, b.z1 - s, KERB, S.paving); quad(m, b.x1 - s, b.z0 + s, b.x1, b.z1 - s, KERB, S.paving)
      quad(m, b.x0 + s, b.z0 + s, b.x1 - s, b.z1 - s, KERB, S.lawn)
      quad(m, cx - 1.5, b.z0 + s, cx + 1.5, b.z1 - s, KERB + .01, S.roofGravel) // a gravel path
    }
    if (b.kind === 'court') {
      const x0 = cx - 9, x1 = cx + 17, z0 = cz - 8, z1 = cz + 8
      quad(m, x0, z0, x1, z1, KERB + .01, S.court)
      for (const [a, c, d, e] of [[x0, z0, x1, z0 + .12], [x0, z1 - .12, x1, z1], [x0, z0, x0 + .12, z1], [x1 - .12, z0, x1, z1], [(x0 + x1) / 2 - .06, z0, (x0 + x1) / 2 + .06, z1]]) quad(m, a, c, d, e, KERB + .02, S.markWhite)
      for (const hx of [x0 + 1.2, x1 - 1.2]) { m.cylinder(hx, cz, KERB, KERB + 3.05, .08, .08, 6, S.metalBlack, null); m.box(hx - .05, KERB + 2.9, cz - .9, hx + .05, KERB + 3.95, cz + .9, S.trimWhite) }
    }
    for (const p of city.props.filter(p => p.x > b.x0 && p.x < b.x1 && p.z > b.z0 && p.z < b.z1)) {
      if (p.type === 'fountain') {
        m.cylinder(p.x, p.z, KERB, KERB + .7, 5.2, 5, 28, S.limestone, S.water)
        m.cylinder(p.x, p.z, KERB + .7, KERB + 3.3, .9, .6, 12, S.limestone)
        m.cylinder(p.x, p.z, KERB + 2.6, KERB + 2.9, 1.8, 1.4, 16, S.limestone)
      }
      if (p.type === 'pavilion') {
        for (const [dx, dz] of [[-5, -3], [5, -3], [-5, 3], [5, 3]]) m.box(p.x + dx - .18, KERB, p.z + dz - .18, p.x + dx + .18, KERB + 3.2, p.z + dz + .18, S.trimGreen)
        m.box(p.x - 6, KERB + 3.2, p.z - 4, p.x + 6, KERB + 3.5, p.z + 4, S.trimWhite)
        m.gable(p.x - 6.2, p.z - 4.2, p.x + 6.2, p.z + 4.2, KERB + 3.5, 2.0, 'x', S.copper, S.trimWhite)
      }
    }
    for (const bl of city.buildings) if (!placed.has(bl) && inBlock(b, bl)) { buildBuilding(m, bl); placed.add(bl) }
    for (const o of streetBy.get(`${b.i},${b.j}`) ?? []) {
      if (o.paint !== undefined) m.place(carShape[o.type], o.x, 0, o.z, o.yaw, { mat: MAT.paint, color: CAR_PAINTS[o.paint] })
      else buildStreetItem(m, o, KERB)
    }
    add(m, { name: `block-${b.i}-${b.j}` })
  }
  // Buildings outside the grid (the edges) on their pavements, in chunks.
  let edge = createMeshBuilder()
  for (const w of city.walks) edge.box(w.x0, 0, w.z0, w.x1, KERB, w.z1, { side: S.kerb, top: S.paving })
  for (const bl of city.buildings) if (!placed.has(bl)) { buildBuilding(edge, bl); placed.add(bl); if (edge.vertices > 60000) { add(edge, { name: 'edge' }); edge = createMeshBuilder() } }
  add(edge, { name: 'edge' })

  // Streetlights (instanced): pole, arm, lamp.
  const lampT = createMeshBuilder()
  lampT.cylinder(0, 0, 0, .5, .16, .14, 8, S.lampPost); lampT.cylinder(0, 0, .5, 6.6, .09, .07, 8, S.lampPost)
  lampT.box(0, 6.45, -.05, 1.9, 6.55, .05, S.lampPost); lampT.box(1.45, 6.3, -.16, 2.1, 6.5, .16, { side: S.lampPost, top: S.lampPost, bottom: S.lampHead })
  const lampGeo = surfaceGeometry(lampT.finish()); owned.push(lampGeo)
  const lamps = new THREE.InstancedMesh(lampGeo, world, city.lights.length)
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s3 = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0)
  city.lights.forEach((l, i) => lamps.setMatrixAt(i, m4.compose(v.set(l.x, KERB, l.z), q.setFromAxisAngle(UP, l.facing), s3.set(1, 1, 1))))
  lamps.castShadow = lamps.receiveShadow = shadows; scene.add(lamps)

  // Trees (instanced): trunk, and a crown of three lobes in a varied green.
  const trunkT = createMeshBuilder(); trunkT.cylinder(0, 0, 0, 1, .2, .13, 7, S.trunk, null)
  const crownT = createMeshBuilder()
  crownT.blob(0, 0, 0, 1, 1, 1, S.leaf, 8); crownT.blob(.62, -.22, .18, .72, .72, .72, S.leaf, 8); crownT.blob(-.48, -.3, -.4, .66, .66, .66, S.leaf, 8)
  const trunkGeo = surfaceGeometry(trunkT.finish()), crownGeo = surfaceGeometry(crownT.finish()); owned.push(trunkGeo, crownGeo)
  const trunks = new THREE.InstancedMesh(trunkGeo, world, city.trees.length), crowns = new THREE.InstancedMesh(crownGeo, world, city.trees.length)
  const tint = new THREE.Color()
  city.trees.forEach((t, i) => {
    trunks.setMatrixAt(i, m4.compose(v.set(t.x, KERB, t.z), q.identity(), s3.set(1, t.h * .55, 1)))
    const r = 2.1 * t.s
    crowns.setMatrixAt(i, m4.compose(v.set(t.x, KERB + t.h * .55 + r * .7, t.z), q.setFromAxisAngle(UP, i * 1.7), s3.set(r, r * 1.15, r)))
    const k = .82 + ((i * 7919) % 100) / 100 * .36 // instance colour multiplies the leaf colour (colour mode only)
    crowns.setColorAt(i, tint.setRGB(k * (.95 + (i % 3) * .05), k, k * (.92 + (i % 2) * .1)))
  })
  for (const im of [trunks, crowns]) { im.castShadow = im.receiveShadow = shadows; scene.add(im) }

  // Elevated highway: deck, parapets, columns, lamps.
  const hwB = createMeshBuilder(), hw = city.highway
  hwB.box(hw.x0, hw.y - .65, hw.z - hw.width / 2, hw.x1, hw.y + .65, hw.z + hw.width / 2, { side: S.concreteWarm, top: S.asphalt, bottom: S.concreteDark })
  for (const s of [-1, 1]) hwB.box(hw.x0, hw.y + .65, hw.z + s * (hw.width / 2 - .2) - .18, hw.x1, hw.y + 1.75, hw.z + s * (hw.width / 2 - .2) + .18, S.concreteWarm)
  hwB.box(hw.x0, hw.y - 1.15, hw.z - .8, hw.x1, hw.y - .65, hw.z + .8, { side: S.concreteDark, bottom: S.concreteDark })
  for (const c of hw.columns) { hwB.box(c.x - 1.1, 0, c.z - 1.3, c.x + 1.1, hw.y - 1.15, c.z + 1.3, S.concreteWarm); hwB.box(c.x - 1.4, hw.y - 1.9, c.z - 3.5, c.x + 1.4, hw.y - 1.15, c.z + 3.5, { side: S.concreteWarm, top: S.concreteWarm, bottom: S.concreteDark }) }
  for (let x = hw.x0 + 30; x < hw.x1; x += 60) for (const s of [-1, 1]) hwB.box(x - .1, hw.y + 1.75, hw.z + s * (hw.width / 2 - .2) - .1, x + .1, hw.y + 7.5, hw.z + s * (hw.width / 2 - .2) + .1, S.lampPost)
  add(hwB, { name: 'highway' })

  // Harbour: seawall, pier, lighthouse; water.
  const hb = createMeshBuilder()
  hb.box(seawall, -2.1, bounds.z0 - 80, seawall + 2, .1, bounds.z1 + 80, { side: S.granite, top: S.granite })
  hb.box(pier.x0, -.7, pier.z0, pier.x1 + 2, 0, pier.z1, { side: S.concreteDark, top: S.doorWood })
  for (let x = pier.x0 + 6; x < pier.x1; x += 8) for (const z of [pier.z0 + .8, pier.z1 - .8]) hb.cylinder(x, z, -2.7, -.7, .3, .3, 8, S.trunk, null)
  for (let x = pier.x0 + 2; x <= pier.x1 + 1; x += 3) for (const z of [pier.z0 - 1, pier.z1 + 1]) hb.box(x - .06, 0, z - .06, x + .06, 1.1, z + .06, S.trimWhite)
  for (const z of [pier.z0 - 1, pier.z1 + 1]) hb.box(pier.x0, 1.02, z - .05, pier.x1 + 1.5, 1.1, z + .05, S.trimWhite)
  const lh = city.lighthouse
  for (let k = 0; k < 4; k++) { const y0 = k * lh.h / 4, y1 = (k + 1) * lh.h / 4; hb.cylinder(lh.x, lh.z, y0, y1, 2.4 - .8 * k / 4, 2.4 - .8 * (k + 1) / 4, 16, k % 2 ? S.lighthouseBand : S.lighthouse, null) }
  hb.cylinder(lh.x, lh.z, lh.h, lh.h + .5, 2.5, 2.5, 16, S.metalBlack)
  hb.cylinder(lh.x, lh.z, lh.h + .5, lh.h + 2.9, 1.3, 1.3, 10, S.glass, null)
  hb.cylinder(lh.x, lh.z, lh.h + 2.9, lh.h + 4.8, 1.7, 0, 10, S.lighthouseBand)
  add(hb, { name: 'harbour' })
  const wb = createMeshBuilder(); quad(wb, seawall + 1, -1600, seawall + 3200, 1600, -1.2, S.water)
  add(wb, { cast: false, receive: false, name: 'water' })

  // Far scenery, beyond the fog: a ridge all round and a bridge across the harbour.
  const fb = createMeshBuilder(), segs = 96, R = 1500
  const hgt = a => 70 + 90 * (.5 + .5 * Math.sin(a * 3 + 1)) * (.6 + .4 * Math.sin(a * 11 + 2)) + 25 * Math.sin(a * 23)
  for (let i = 0; i < segs; i++) {
    const a0 = i / segs * Math.PI * 2, a1 = (i + 1) / segs * Math.PI * 2, p = (a, yy) => [Math.cos(a) * R, yy, Math.sin(a) * R]
    fb.poly([p(a0, -2), p(a1, -2), p(a1, hgt(a1)), p(a0, hgt(a0))], S.ridge, [-Math.cos((a0 + a1) / 2), 0, -Math.sin((a0 + a1) / 2)])
  }
  const bx = seawall + 760
  fb.box(bx - 7, 41, -390, bx + 7, 43, 510, S.bridge)
  for (const z of [-140, 260]) { fb.box(bx - 2.5, 0, z - 4, bx + 2.5, 130, z + 4, S.bridge); fb.box(bx - 8, 118, z - 3, bx + 8, 122, z + 3, S.bridge) }
  for (const [z0, z1, kind] of [[-490, -140, 'up'], [-140, 260, 'sag'], [260, 610, 'down']]) {
    const pts = []
    for (let k = 0; k <= 24; k++) { const t = k / 24, sag = kind === 'sag' ? 4 * t * (1 - t) : kind === 'up' ? t * t : (1 - t) * (1 - t); pts.push([bx, kind === 'sag' ? 128 - 82 * sag : 44 + 84 * sag, z0 + (z1 - z0) * t]) }
    for (let k = 0; k < 24; k++) {
      const a = pts[k], b = pts[k + 1]
      fb.obox([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], [(b[0] - a[0]) / 2, (b[1] - a[1]) / 2, (b[2] - a[2]) / 2], [.8, 0, 0], [0, .8, 0], S.bridge)
    }
  }
  add(fb, { material: far, cast: false, receive: false, name: 'far' })

  // Light: a soft sky and a sun from the south-west, shadows following the car.
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd8d4cc, 1.5))
  const sun = new THREE.DirectionalLight(0xffffff, 2.15)
  const sunDir = new THREE.Vector3(-.55, .78, .32).normalize()
  sun.castShadow = shadows
  if (shadows) {
    sun.shadow.mapSize.set(2048, 2048)
    Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 1, far: 400 })
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = .04
  }
  scene.add(sun, sun.target)
  scene.fog = new THREE.Fog(new THREE.Color(...PAPER), 90, 520)

  // Shadows follow a point (the car), snapped to whole shadow texels so edges do not crawl.
  const basisR = new THREE.Vector3().crossVectors(UP, sunDir).normalize(), basisU = new THREE.Vector3().crossVectors(sunDir, basisR)
  const texel = 140 / 2048, tmp = new THREE.Vector3()
  function followSun(x, z) {
    tmp.set(x, 0, z)
    const r = Math.round(tmp.dot(basisR) / texel) * texel, u = Math.round(tmp.dot(basisU) / texel) * texel, f = tmp.dot(sunDir)
    tmp.copy(basisR).multiplyScalar(r).addScaledVector(basisU, u).addScaledVector(sunDir, f)
    sun.target.position.copy(tmp); sun.position.copy(tmp).addScaledVector(sunDir, 200)
  }

  return {
    scene, sun, followSun, stats, materials: { world, far, marks: marksMat },
    dispose() {
      for (const g of owned) g.dispose()
      world.dispose(); far.dispose(); marksMat.dispose()
      for (const o of [lamps, trunks, crowns]) o.dispose()
      sun.shadow.map?.dispose()
    },
  }
}

/** Car materials by exported class name (manifest `materials`). */
export function carMaterials(shared) {
  const out = {}
  for (const k of ['body', 'glass', 'chrome', 'trim', 'black', 'lights', 'lens', 'rim', 'rubber', 'plate']) out[k] = graphiteMaterial(shared, k)
  return out
}
