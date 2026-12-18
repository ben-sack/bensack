// Metres. Each facade gets local coordinates with +x to the reader's right and +z out.
// Each district batches its architecture and lettering into a single City mesh.
import { createMeshBuilder } from '../graphite-city/mesh.mjs'
import { SURFACES as S } from '../graphite-city/surfaces.mjs'

export const add = (a, b) => a.map((x, i) => x + b[i])
const sub = (a, b) => a.map((x, i) => x - b[i])
const mul = (a, k) => a.map(x => x * k)
const cross = ([x, y, z], [u, v, w]) => [y * w - z * v, z * u - x * w, x * v - y * u]
const unit = a => mul(a, 1 / Math.hypot(...a))
export const TAU = Math.PI * 2
export const sides = [-1, 1]

export function kit() {
  const mesh = createMeshBuilder(), labels = []
  function frame(origin, yaw) {
    const c = Math.cos(yaw), s = Math.sin(yaw)
    const rotate = ([x, y, z]) => [c * x + s * z, y, c * z - s * x]
    const point = p => add(origin, rotate(p))
    const at = (x, y, z, turn = 0) => frame(point([x, y, z]), yaw + turn)
    const face = (m, ...points) => mesh.poly(points.map(point), m)
    function box(m, x, y, z, width, height, depth) {
      mesh.obox(point([x, y, z]), rotate([width / 2, 0, 0]), rotate([0, 0, depth / 2]), [0, height / 2, 0], m)
    }
    function drum(m, x, y, z, height, r, top = r, n = 12) {
      const [u, v, w] = point([x, y, z])
      mesh.cylinder(u, w, v, v + height, r, top, n, m)
    }
    // Tubes between arbitrary sockets. A circular cap is optional on the exposed end.
    function pipe(m, a, b, radius, n = 6, cap = false) {
      const axis = unit(sub(b, a))
      const u = unit(cross(axis, Math.abs(axis[1]) > .98 ? [1, 0, 0] : [0, 1, 0]))
      const v = cross(axis, u)
      const rim = Array.from({ length: n }, (_, i) => {
        const t = i * TAU / n
        return add(mul(u, radius * Math.cos(t)), mul(v, radius * Math.sin(t)))
      })
      for (let i = 0; i < n; i++) {
        const p = rim[i], q = rim[(i + 1) % n]
        face(m, add(a, p), add(a, q), add(b, q), add(b, p))
        if (cap) face(m, b, add(b, p), add(b, q))
      }
    }
    function label(id, x, y, z, width, height, m = S.signCream) {
      labels.push([mesh.vertices, id])
      const l = x - width / 2, r = x + width / 2, b = y - height / 2, t = y + height / 2
      face(m, [l,b,z], [r,b,z], [r,t,z], [l,t,z])
    }
    // The spare City surface parameter carries the attachment height for free hems.
    const cloth = (m,top) => ({ ...m, floor: 32+origin[1]+top })
    return { at, box, face, drum, pipe, label, cloth }
  }
  return {
    ...frame([0, 0, 0], 0),
    get vertices() { return mesh.vertices },
    finish() {
      const data = mesh.finish()
      const uv = new Float32Array(mesh.vertices * 2)
      // Atlas of 4 × 6 tiles. A half-percent inset keeps mipmaps off adjacent labels.
      for (const [i, id] of labels) {
        const [tile,cols,rows] = id<24 ? [id,4,6] : [id-24,2,4]
        const l = (tile%cols+.005)/cols, r = l+.99/cols
        const t = 1-(Math.floor(tile/cols)+.005)/rows, b = t-.99/rows
        uv.set([l,b, r,b, r,t, l,t], i * 2)
      }
      return { ...data, uv }
    },
  }
}
