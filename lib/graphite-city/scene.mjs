// Graphite City: builds the three.js scene from the layout in city.mjs. Few draw calls: the
// ground, kerbs and markings are merged; buildings, lights, trees and columns are instanced.

import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { graphiteMaterial, PAPER } from './graphite.mjs'
import { KERB, roadLine } from './city.mjs'

const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z)
const flat = (w, d, x, z, y = 0.015, rot = 0) => new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).rotateY(rot).translate(x, y, z)
const clean = g => { g.deleteAttribute('uv'); return g }
const merge = gs => mergeGeometries(gs.map(g => g.index ? clean(g.toNonIndexed()) : clean(g)), false)

export function buildCityScene(city, shared, { shadows = true } = {}) {
  const scene = new THREE.Scene()
  const mats = {}, mat = (k, o) => (mats[k + (o ? JSON.stringify(o) : '')] ??= graphiteMaterial(shared, k, o))
  const owned = [] // geometries to dispose
  const add = (geo, material, { cast = true, receive = true, name } = {}) => {
    const m = new THREE.Mesh(geo, material); m.castShadow = cast && shadows; m.receiveShadow = receive && shadows; if (name) m.name = name
    owned.push(geo); scene.add(m); return m
  }
  const { size, bounds, pier, seawall } = city
  const H = size.half

  // Ground (roads) up to the seawall; markings; kerbed blocks.
  const g0 = { x0: bounds.x0 - 80, x1: seawall, z0: bounds.z0 - 60, z1: bounds.z1 + 80 }
  add(flat(g0.x1 - g0.x0, g0.z1 - g0.z0, (g0.x0 + g0.x1) / 2, (g0.z0 + g0.z1) / 2, 0), mat('road'), { cast: false, name: 'ground' })

  const kerbs = [], lawns = [], marks = []
  for (const b of city.blocks) {
    const w = b.x1 - b.x0, d = b.z1 - b.z0, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2
    kerbs.push(box(w, KERB, d, cx, KERB / 2, cz))
    if (b.kind === 'park') lawns.push(flat(w - 2 * size.sidewalk, d - 2 * size.sidewalk, cx, cz, KERB + 0.01))
    if (b.kind === 'court') { // court lines
      for (const [ww, dd, x, z] of [[26, .15, cx, cz - 7], [26, .15, cx, cz + 7], [.15, 14, cx - 13, cz], [.15, 14, cx + 13, cz], [.15, 14, cx, cz]]) marks.push(flat(ww, dd, x + 4, z, KERB + 0.02))
    }
  }
  // Centre dashes, stop lines and crossings.
  for (let k = 0; k <= size.n; k++) for (let m = 0; m < size.n; m++) {
    const line = roadLine(k), a0 = roadLine(m) + size.road / 2, a1 = a0 + size.block
    for (let a = a0 + 4; a < a1 - 4; a += 6) {
      marks.push(flat(.16, 3, line, a + 1.5)); marks.push(flat(3, .16, a + 1.5, line))
    }
    for (const [axis, end, dir] of [['z', a0, 1], ['z', a1, -1], ['x', a0, 1], ['x', a1, -1]]) {
      for (let s = -size.road / 2 + 1; s < size.road / 2 - .5; s += 1.1) { // zebra
        if (axis === 'z') marks.push(flat(.55, 2.6, line + s + .3, end + dir * 1.6))
        else marks.push(flat(2.6, .55, end + dir * 1.6, line + s + .3))
      }
    }
  }
  add(merge(kerbs), mat('walk'), { cast: false, name: 'kerbs' })
  if (lawns.length) add(merge(lawns), mat('roof'), { cast: false })
  const markMat = mat('mark'); markMat.polygonOffset = true; markMat.polygonOffsetFactor = -1; markMat.polygonOffsetUnits = -2
  add(merge(marks), markMat, { cast: false, name: 'marks' })

  // Buildings, instanced, with a per-instance facade style.
  const unit = new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0); clean(unit)
  const bs = city.buildings
  const style = new Float32Array(bs.length)
  unit.setAttribute('aStyle', new THREE.InstancedBufferAttribute(style, 1))
  const towers = new THREE.InstancedMesh(unit, mat('wall'), bs.length)
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s3 = new THREE.Vector3()
  bs.forEach((b, i) => {
    m4.compose(v.set((b.x0 + b.x1) / 2, 0, (b.z0 + b.z1) / 2), q.identity(), s3.set(b.x1 - b.x0, b.h, b.z1 - b.z0))
    towers.setMatrixAt(i, m4); style[i] = b.style
  })
  towers.castShadow = towers.receiveShadow = shadows; towers.name = 'buildings'
  owned.push(unit); scene.add(towers)

  // Rooftop clutter: plant rooms and tanks on some roofs (silhouette interest).
  const roofBits = []
  bs.forEach((b, i) => {
    if (b.edge || b.h < 10 || (i * 7919) % 5 > 2) return
    const w = Math.min(b.x1 - b.x0, b.z1 - b.z0)
    roofBits.push(box(w * .3, 2.2, w * .25, b.x0 + (b.x1 - b.x0) * .35, b.h + 1.1, b.z0 + (b.z1 - b.z0) * .6))
    if (i % 3 === 0) roofBits.push(new THREE.CylinderGeometry(1.2, 1.2, 2.4, 10).translate(b.x1 - 3, b.h + 3.2, b.z0 + 3), box(.2, 2, .2, b.x1 - 3.8, b.h + 1, b.z0 + 2.2), box(.2, 2, .2, b.x1 - 2.2, b.h + 1, b.z0 + 3.8))
    roofBits.push(box(b.x1 - b.x0, .6, .3, (b.x0 + b.x1) / 2, b.h + .3, b.z0 + .15), box(b.x1 - b.x0, .6, .3, (b.x0 + b.x1) / 2, b.h + .3, b.z1 - .15))
  })
  if (roofBits.length) add(merge(roofBits), mat('concrete'), { name: 'roofs' })

  // Streetlights: pole, arm over the road, lamp head.
  const lampGeo = merge([new THREE.CylinderGeometry(.08, .11, 6.6, 6).translate(0, 3.3, 0), box(1.9, .1, .12, .95, 6.5, 0), box(.6, .16, .3, 1.75, 6.42, 0)])
  const lamps = new THREE.InstancedMesh(lampGeo, mat('dark'), city.lights.length)
  city.lights.forEach((l, i) => { lamps.setMatrixAt(i, m4.compose(v.set(l.x, KERB, l.z), q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, l.facing), s3.set(1, 1, 1))) })
  lamps.castShadow = lamps.receiveShadow = shadows; owned.push(lampGeo); scene.add(lamps)

  // Trees: trunk and a faceted canopy.
  const trunkGeo = clean(new THREE.CylinderGeometry(.14, .2, 1, 6).translate(0, .5, 0))
  // A crown of three overlapping faceted lobes reads as foliage rather than a ball.
  const crownGeo = merge([new THREE.IcosahedronGeometry(1, 1), new THREE.IcosahedronGeometry(.72, 1).translate(.62, -.22, .18), new THREE.IcosahedronGeometry(.66, 1).translate(-.48, -.3, -.4)])
  const trunks = new THREE.InstancedMesh(trunkGeo, mat('dark'), city.trees.length)
  const crowns = new THREE.InstancedMesh(crownGeo, mat('foliage'), city.trees.length)
  city.trees.forEach((t, i) => {
    trunks.setMatrixAt(i, m4.compose(v.set(t.x, KERB, t.z), q.identity(), s3.set(1, t.h * .55, 1)))
    const r = 2.1 * t.s
    crowns.setMatrixAt(i, m4.compose(v.set(t.x, KERB + t.h * .55 + r * .7, t.z), q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, i * 1.7), s3.set(r, r * 1.15, r)))
  })
  for (const im of [trunks, crowns]) { im.castShadow = im.receiveShadow = shadows; scene.add(im) }
  owned.push(trunkGeo, crownGeo)

  // Elevated highway: deck, parapets, columns.
  const hw = city.highway, hl = hw.x1 - hw.x0, hx = (hw.x0 + hw.x1) / 2
  add(merge([box(hl, 1.3, hw.width, hx, hw.y, hw.z), box(hl, 1.1, .35, hx, hw.y + 1.2, hw.z - hw.width / 2 + .2), box(hl, 1.1, .35, hx, hw.y + 1.2, hw.z + hw.width / 2 - .2),
    box(hl, .5, 1.6, hx, hw.y - .9, hw.z)]), mat('concrete'), { name: 'highway' })
  const colGeo = clean(box(2.2, 1, 2.6, 0, .5, 0))
  const cols = new THREE.InstancedMesh(colGeo, mat('concrete'), hw.columns.length)
  hw.columns.forEach((c, i) => cols.setMatrixAt(i, m4.compose(v.set(c.x, 0, c.z), q.identity(), s3.set(1, hw.y - .6, 1))))
  cols.castShadow = cols.receiveShadow = shadows; owned.push(colGeo); scene.add(cols)

  // Harbour: seawall, water, pier, lighthouse.
  add(merge([box(2, 2.2, bounds.z1 - bounds.z0 + 160, seawall + 1, -1.0, (bounds.z0 + bounds.z1) / 2)]), mat('concrete'), { name: 'seawall' })
  const water = add(flat(3200, 3200, seawall + 1600, 0, -1.2), mat('water'), { cast: false, name: 'water' })
  water.receiveShadow = false
  const pierParts = [box(pier.x1 - pier.x0 + 2, .7, pier.z1 - pier.z0, (pier.x0 + pier.x1) / 2 + 1, -.35, 0)]
  for (let x = pier.x0 + 6; x < pier.x1; x += 8) for (const z of [pier.z0 + .8, pier.z1 - .8]) pierParts.push(box(.6, 2.4, .6, x, -1.5, z))
  for (let x = pier.x0 + 2; x <= pier.x1 + 1; x += 3) for (const z of [pier.z0 - 1, pier.z1 + 1]) pierParts.push(box(.12, 1.1, .12, x, .55, z))
  pierParts.push(box(pier.x1 - pier.x0 + 3, .08, .1, (pier.x0 + pier.x1) / 2 + 1, 1.05, pier.z0 - 1), box(pier.x1 - pier.x0 + 3, .08, .1, (pier.x0 + pier.x1) / 2 + 1, 1.05, pier.z1 + 1))
  add(merge(pierParts), mat('concrete'), { name: 'pier' })
  const lh = city.lighthouse
  add(merge([new THREE.CylinderGeometry(1.6, 2.4, lh.h, 14).translate(lh.x, lh.h / 2, lh.z), new THREE.CylinderGeometry(2.4, 2.4, .5, 14).translate(lh.x, lh.h + .25, lh.z),
    new THREE.CylinderGeometry(1.3, 1.3, 2.4, 10).translate(lh.x, lh.h + 1.7, lh.z), new THREE.ConeGeometry(1.7, 1.8, 10).translate(lh.x, lh.h + 3.8, lh.z)].map(clean)), mat('wall'), { name: 'lighthouse' })

  // Props: fountain, pavilion, garage door.
  const props = []
  for (const p of city.props) {
    if (p.type === 'fountain') props.push(new THREE.CylinderGeometry(5, 5.2, .7, 28).translate(p.x, KERB + .35, p.z), new THREE.CylinderGeometry(.6, .9, 3.2, 10).translate(p.x, KERB + 1.6, p.z), new THREE.CylinderGeometry(1.8, 1.4, .3, 16).translate(p.x, KERB + 2.6, p.z))
    if (p.type === 'pavilion') { for (const [dx, dz] of [[-5, -3], [5, -3], [-5, 3], [5, 3]]) props.push(box(.35, 3.2, .35, p.x + dx, KERB + 1.6, p.z + dz)); props.push(box(12, .35, 8, p.x, KERB + 3.35, p.z)) }
    if (p.type === 'garage-door') props.push(box(p.w, 4.4, .3, p.x, 2.2, p.z + .1))
  }
  if (props.length) add(merge(props.map(clean)), mat('concrete'), { name: 'props' })

  // Far scenery, beyond the fog: a ridge all round and a bridge across the harbour.
  const ridge = [], segs = 96
  for (let i = 0; i < segs; i++) {
    const a0 = i / segs * Math.PI * 2, a1 = (i + 1) / segs * Math.PI * 2, R = 1500
    const h = a => 70 + 90 * (.5 + .5 * Math.sin(a * 3 + 1)) * (.6 + .4 * Math.sin(a * 11 + 2)) + 25 * Math.sin(a * 23)
    const p = (a, y) => [Math.cos(a) * R, y, Math.sin(a) * R]
    ridge.push(...p(a0, -2), ...p(a1, -2), ...p(a1, h(a1)), ...p(a0, -2), ...p(a1, h(a1)), ...p(a0, h(a0)))
  }
  const ridgeGeo = new THREE.BufferGeometry(); ridgeGeo.setAttribute('position', new THREE.Float32BufferAttribute(ridge, 3)); ridgeGeo.computeVertexNormals()
  const far = mat('far', { side: THREE.DoubleSide }); far.fog = false
  add(ridgeGeo, far, { cast: false, receive: false, name: 'ridge' })
  const bx = seawall + 760, bridge = [box(14, 1.6, 900, bx, 42, 60)]
  for (const z of [-140, 260]) bridge.push(box(5, 130, 8, bx, 65, z), box(5, 4, 16, bx, 120, z))
  for (const [z0, z1] of [[-490, -140], [-140, 260], [260, 610]]) {
    const pts = []; for (let k = 0; k <= 24; k++) { const t = k / 24, z = z0 + (z1 - z0) * t, sag = z0 === -140 ? 4 * t * (1 - t) : (z0 < -140 ? t * t : (1 - t) * (1 - t)); pts.push(new THREE.Vector3(bx, z0 === -140 ? 128 - 82 * sag : 44 + 84 * sag, z)) }
    bridge.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, .8, 4, false))
  }
  add(merge(bridge.map(clean)), far, { cast: false, receive: false, name: 'bridge' })

  // Light: a soft sky and a sun from the south-west, shadows following the car.
  const hemi = new THREE.HemisphereLight(0xffffff, 0xd8d4cc, 1.5); scene.add(hemi)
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
  const basisR = new THREE.Vector3().crossVectors(THREE.Object3D.DEFAULT_UP, sunDir).normalize(), basisU = new THREE.Vector3().crossVectors(sunDir, basisR)
  const texel = 140 / 2048, tmp = new THREE.Vector3()
  function followSun(x, z) {
    tmp.set(x, 0, z)
    const r = Math.round(tmp.dot(basisR) / texel) * texel, u = Math.round(tmp.dot(basisU) / texel) * texel, f = tmp.dot(sunDir)
    tmp.copy(basisR).multiplyScalar(r).addScaledVector(basisU, u).addScaledVector(sunDir, f)
    sun.target.position.copy(tmp); sun.position.copy(tmp).addScaledVector(sunDir, 200)
  }

  return {
    scene, sun, followSun, materials: mats,
    dispose() {
      for (const g of owned) g.dispose()
      for (const m of Object.values(mats)) m.dispose()
      for (const o of [towers, lamps, trunks, crowns, cols]) o.dispose()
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
