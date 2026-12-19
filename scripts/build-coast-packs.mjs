// Coast subsets of the three SACK 993 packs (Ben approved 2026-12-19).
// The beach turn draws only a few headings and steers of each pack
// (lib/anime-city/coast-car.mjs). This slices exactly those native crops
// out of the approved PNGs into smaller atlases: no re-render, no
// resampling, raw RGBA copied byte-for-byte. The full packs are only read.
//
//   node scripts/build-coast-packs.mjs          writes public/graphite-coast/
//   node scripts/build-coast-packs.mjs --check  exits 1 if the output differs
//
// Deterministic: fixed packing order, fixed filters and zlib level.
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { deflateSync, inflateSync, crc32 } from 'node:zlib'

const root = new URL('../', import.meta.url)
const sha = b => createHash('sha256').update(b).digest('hex')

// The coast-car turn: pack directory, coast heading range and steers it draws.
// Home's coastal run reads the pack headings directly; the alpine run
// reflects them (packHeading(h,true) = (540-h)%360). Each scene gets its own
// subset, so a visit fetches only the half it draws.
export const STEER_LIMIT = 15
const ELEVATIONS = [
  { id: '993-turbo-sack-el0', first: 170, last: 180 },
  { id: '993-turbo-sack-el5', first: 140, last: 180 },
  { id: '993-turbo-sack', first: 130, last: 220 },
]
export const SCENES = { coastal: false, alpine: true }
export const SUBSETS = Object.entries(SCENES).flatMap(([scene, right]) =>
  ELEVATIONS.map(e => ({ ...e, of: e.id, scene, right, dir: scene + '/' + e.id })))
export const SOURCE = 'public/graphite-3d/'
export const TARGET = 'public/graphite-coast/'
export const packHeading = (heading, right) => right ? (540 - heading) % 360 : heading
export const covers = ({ first, last, right }, h) => {
  const a = packHeading(h, right)
  return a >= first && a <= last
}

// 8-bit RGBA, non-interlaced PNG.
export function decode(buffer) {
  let i = 8, ihdr, idat = []
  while (i < buffer.length) {
    const len = buffer.readUInt32BE(i), type = buffer.toString('ascii', i + 4, i + 8)
    const data = buffer.subarray(i + 8, i + 8 + len)
    if (type === 'IHDR') ihdr = data; else if (type === 'IDAT') idat.push(data)
    i += 12 + len
  }
  const width = ihdr.readUInt32BE(0), height = ihdr.readUInt32BE(4)
  if (ihdr[8] !== 8 || ihdr[9] !== 6 || ihdr[12] !== 0) throw new Error('expected 8-bit RGBA, non-interlaced')
  const stride = width * 4, raw = inflateSync(Buffer.concat(idat))
  const out = new Uint8Array(width * height * 4), row = new Uint8Array(stride), prev = new Uint8Array(stride)
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)], line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1))
    for (let x = 0; x < stride; x++) {
      const a = x >= 4 ? row[x - 4] : 0, b = prev[x], c = x >= 4 ? prev[x - 4] : 0
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c)
      row[x] = (line[x] + (f === 0 ? 0 : f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255
    }
    out.set(row, y * stride); prev.set(row)
  }
  return { width, height, data: out }
}

function chunk(type, data) {
  const head = Buffer.alloc(8), tail = Buffer.alloc(4)
  head.writeUInt32BE(data.length, 0); head.write(type, 4, 'ascii')
  tail.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, 'ascii'), data])) >>> 0, 0)
  return Buffer.concat([head, data, tail])
}

// Per row, the filter with the smallest sum of absolute residuals.
export function encode({ width, height, data }) {
  const stride = width * 4, raw = Buffer.alloc((stride + 1) * height), cand = Array.from({ length: 5 }, () => Buffer.alloc(stride))
  const zero = new Uint8Array(stride)
  for (let y = 0; y < height; y++) {
    const row = data.subarray(y * stride, (y + 1) * stride), prev = y ? data.subarray((y - 1) * stride, y * stride) : zero
    let best = 0, bestSum = Infinity
    for (let f = 0; f < 5; f++) {
      const out = cand[f]
      let sum = 0
      for (let x = 0; x < stride; x++) {
        const a = x >= 4 ? row[x - 4] : 0, b = prev[x], c = x >= 4 ? prev[x - 4] : 0
        let pred = 0
        if (f === 1) pred = a; else if (f === 2) pred = b; else if (f === 3) pred = (a + b) >> 1
        else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); pred = pa <= pb && pa <= pc ? a : pb <= pc ? b : c }
        const v = (row[x] - pred) & 255
        out[x] = v; sum += v < 128 ? v : 256 - v
      }
      if (sum < bestSum) { bestSum = sum; best = f }
    }
    raw[y * (stride + 1)] = best
    cand[best].copy(raw, y * (stride + 1) + 1)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8; ihdr[9] = 6
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9, memLevel: 9 })), chunk('IEND', Buffer.alloc(0))])
}

export const crop = (img, [x, y, w, h]) => {
  const o = new Uint8Array(w * h * 4)
  for (let r = 0; r < h; r++) o.set(img.data.subarray(((y + r) * img.width + x) * 4, ((y + r) * img.width + x + w) * 4), r * w * 4)
  return o
}

// Shelf packing in the given order, 1 px apart (as the full packs are).
function shelves(sizes, maxWidth) {
  let x = 0, y = 0, shelf = 0, width = 0
  const at = sizes.map(([w, h]) => {
    if (x && x + w > maxWidth) { y += shelf + 1; x = 0; shelf = 0 }
    const p = [x, y]
    x += w + 1; shelf = Math.max(shelf, h); width = Math.max(width, x - 1)
    return p
  })
  return { at, width, height: y + shelf }
}

function atlas(sources, rects, order, maxWidth) {
  const { at, width, height } = shelves(order.map(i => rects[i].slice(2)), maxWidth)
  const out = sources.map(() => ({ width, height, data: new Uint8Array(width * height * 4) }))
  const placed = new Array(rects.length)
  order.forEach((i, k) => {
    const [, , w, h] = rects[i], [x, y] = at[k]
    placed[i] = [x, y, w, h]
    sources.forEach((src, s) => {
      const pixels = crop(src, rects[i])
      for (let r = 0; r < h; r++) out[s].data.set(pixels.subarray(r * w * 4, (r + 1) * w * 4), ((y + r) * width + x) * 4)
    })
  })
  return { images: out, placed }
}

export function buildSubset(spec) {
  const from = SOURCE + spec.of + '/', read = f => readFileSync(new URL(from + f, root))
  const full = JSON.parse(read('manifest.json'))
  const views = decode(read(full.views.atlas)), body = decode(read(full.body.atlas))
  const wheels = decode(read(full.wheels.atlas)), lamps = decode(read(full.lamps.atlas))
  const list = full.views.list.filter(v => covers(spec, v.heading))
  const keys = list.map(v => String(v.heading))
  const steers = full.wheels.steers.filter(a => Math.abs(a) <= STEER_LIMIT)

  // Views and body share one layout: four crops per row.
  const vAt = atlas([views, body], list.map(v => v.rect), list.map((_, i) => i), 4 * 381)

  // Wheel tiles in the order the coast reads them; ids renumbered densely.
  const wheelIds = [], wheelMap = new Map()
  for (const k of keys) {
    const e = full.wheels.views[k]
    for (const id of [...e.rear, ...steers.flatMap(a => e.front[String(a)])])
      if (id >= 0 && !wheelMap.has(id)) { wheelMap.set(id, wheelIds.length); wheelIds.push(id) }
  }
  const wRects = wheelIds.map(id => full.wheels.tiles[id].src)
  const byHeight = wheelIds.map((_, i) => i).sort((a, b) => wRects[b][3] - wRects[a][3] || a - b)
  const wAt = atlas([wheels], wRects, byHeight, 1024)
  const remap = ids => ids.map(id => id < 0 ? id : wheelMap.get(id))
  const pick = (o, f) => Object.fromEntries(keys.map(k => [k, f(o[k])]))
  const steerPick = e => ({ rear: e.rear, front: Object.fromEntries(steers.map(a => [String(a), e.front[String(a)]])) })

  // Lamp tiles for the kept headings, so the subset stays a complete pack.
  const lampIds = [], lampMap = new Map()
  const states = Object.fromEntries(Object.entries(full.lamps.states).map(([state, per]) => [state,
    Object.fromEntries(keys.filter(k => per[k]).map(k => {
      const t = per[k].tile
      if (!lampMap.has(t)) { lampMap.set(t, lampIds.length); lampIds.push(t) }
      return [k, { ...per[k], tile: lampMap.get(t) }]
    }))]))
  const lRects = lampIds.map(id => full.lamps.tiles[id].src)
  const lAt = atlas([lamps], lRects, lampIds.map((_, i) => i), 1024)

  const files = {
    'views.png': encode(vAt.images[0]), 'body.png': encode(vAt.images[1]),
    'wheels.png': encode(wAt.images[0]), 'lamps.png': encode(lAt.images[0]),
  }
  const { integrity, plate, ...meta } = full
  const manifest = {
    ...meta,
    vehicleId: spec.id,
    displayName: `${full.displayName} · ${spec.scene} coast subset`,
    approval: `development candidate: pixel-identical ${spec.scene} coast subset of ${spec.of} (Ben approved building it, 2026-12-19). ` +
      'Only the headings and steers the beach turn draws, sliced from the approved PNGs; every crop and tile decodes to the same RGBA.',
    subset: {
      of: spec.of, ofIntegrity: integrity,
      scene: spec.scene, coastRange: [spec.first, spec.last],
      headingMap: spec.right ? 'coast heading = (540 - pack heading) % 360' : 'coast heading = pack heading',
      headings: list.map(v => v.heading), steers,
      generator: 'scripts/build-coast-packs.mjs',
      note: 'tile ids are renumbered; src rects point into this pack\'s atlases, dst and anchors are unchanged',
    },
    views: { ...full.views, list: list.map((v, i) => ({ ...v, rect: vAt.placed[i] })) },
    wheels: {
      ...full.wheels, steers,
      tiles: wheelIds.map((id, i) => ({ ...full.wheels.tiles[id], src: wAt.placed[i] })),
      views: pick(full.wheels.views, e => { const s = steerPick(e); return { rear: remap(s.rear), front: Object.fromEntries(Object.entries(s.front).map(([a, ids]) => [a, remap(ids)])) } }),
      rgbaSha256: pick(full.wheels.rgbaSha256, steerPick),
    },
    lamps: { ...full.lamps, tiles: lampIds.map((id, i) => ({ ...full.lamps.tiles[id], src: lAt.placed[i] })), states },
    integrity: Object.fromEntries(Object.entries(files).map(([f, b]) => [f, sha(b)])),
    plate: { ...plate, regions: Object.fromEntries(Object.entries(plate.regions).filter(([k]) => keys.includes(k))) },
  }
  files['manifest.json'] = Buffer.from(JSON.stringify(manifest, null, 1) + '\n')
  return files
}

// The billboard's side render (lib/anime-city/panels.mjs) draws el0's 180°
// crop, scaled. A sheet in the full sheet's geometry holding only that crop
// samples identically on the GPU too; a different sheet size does not.
export const SIDE = { of: '993-turbo-sack-el0', heading: 180, path: 'billboard/993-turbo-sack-el0-side.png' }
export function buildSide() {
  const dir = SOURCE + SIDE.of + '/', full = JSON.parse(readFileSync(new URL(dir + 'manifest.json', root)))
  const sheet = decode(readFileSync(new URL(dir + full.views.atlas, root)))
  const rect = full.views.list.find(v => v.heading === SIDE.heading).rect, [x, y, w, h] = rect
  const out = { width: sheet.width, height: sheet.height, data: new Uint8Array(sheet.data.length) }, pixels = crop(sheet, rect)
  for (let r = 0; r < h; r++) out.data.set(pixels.subarray(r * w * 4, (r + 1) * w * 4), ((y + r) * sheet.width + x) * 4)
  return encode(out)
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const check = process.argv.includes('--check')
  let differs = false, total = 0
  for (const spec of SUBSETS) {
    const files = buildSubset(spec), dir = new URL(TARGET + spec.dir + '/', root)
    if (!check) mkdirSync(dir, { recursive: true })
    for (const [f, b] of Object.entries(files)) {
      total += b.length
      const path = new URL(f, dir)
      if (check) { if (!existsSync(path) || !readFileSync(path).equals(b)) { differs = true; console.error('differs: ' + spec.dir + '/' + f) } }
      else writeFileSync(path, b)
    }
    console.log(spec.dir, Object.entries(files).map(([f, b]) => `${f} ${(b.length / 1024).toFixed(0)} KB`).join(', '))
  }
  const side = buildSide(), path = new URL(TARGET + SIDE.path, root)
  if (check) { if (!existsSync(path) || !readFileSync(path).equals(side)) { differs = true; console.error('differs: ' + SIDE.path) } }
  else { mkdirSync(new URL('.', path), { recursive: true }); writeFileSync(path, side) }
  console.log(SIDE.path, `${(side.length / 1024).toFixed(0)} KB`)
  console.log(`total ${(total / 1048576).toFixed(2)} MB`)
  if (differs) process.exit(1)
}
