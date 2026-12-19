import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { crop } from '../lib/graphite-3d/compose.mjs'
import { decodePNG } from './browser/png.mjs'

// The SACK eye-level pack has both flanks. Preserve the ground anchor and
// the lamp's native source-over patch, including all transparent pixels.
export function parkedFrame(scene) {
  const read = file => readFileSync(process.cwd() + '/public/graphite-3d/993-turbo-sack-el0/' + file)
  const { views, lamps } = JSON.parse(read('manifest.json'))
  const heading = scene === 'alpine' ? 0 : 180
  const { rect, ground } = views.list.find(v => v.heading === heading)
  const { src, dst } = lamps.tiles[lamps.states.head[heading].tile]
  const data = gzipSync(Buffer.concat([
    crop(decodePNG(read(views.atlas)), rect),
    crop(decodePNG(read(lamps.atlas)), src),
  ].map(bytes => Buffer.from(bytes.buffer))))
  return { layout: { size: rect.slice(2), ground, lamp: [...dst, ...src.slice(2)] }, data }
}
