// Graphite 3D pack runtime shared by the 3D lab and the Between Worlds lab: the
// vehicle list, image loading, view/steer selection, and the per-view compositing
// steps (crops, buffers, wheel tiles, body parameters, wheel phase). The pure
// pixel operations live in compose.mjs; this module adds the DOM image loading
// and the pack-manifest conventions. Neither lab depends on the other's runtime.

import { crop, writeChanged, displacement, suspend } from './compose.mjs'

// Vehicles the labs can load: one Graphite 3D pack each, served from public/graphite-3d/<id>/.
export const VEHICLES = Object.freeze([
  Object.freeze({ id: '993-turbo', label: '993 Turbo', pack: '/graphite-3d/993-turbo/' }),
  Object.freeze({ id: '993-turbo-el0', label: '993 Turbo · 0°', pack: '/graphite-3d/993-turbo-el0/' }),
  Object.freeze({ id: '993-turbo-el5', label: '993 Turbo · 5°', pack: '/graphite-3d/993-turbo-el5/' }),
  // SACK plate (Explore on Home's car); the labs' defaults stay as they are.
  Object.freeze({ id: '993-turbo-sack', label: '993 Turbo · SACK', pack: '/graphite-3d/993-turbo-sack/' }),
  Object.freeze({ id: '993-turbo-sack-el0', label: '993 Turbo · SACK · 0°', pack: '/graphite-3d/993-turbo-sack-el0/' }),
  Object.freeze({ id: '993-turbo-sack-el5', label: '993 Turbo · SACK · 5°', pack: '/graphite-3d/993-turbo-sack-el5/' }),
])

export const mod = (n, m) => ((n % m) + m) % m
const angleGap = (a, b) => Math.abs(mod(a - b + 180, 360) - 180)
const rad = d => d * Math.PI / 180

/** Nearest pre-rendered view for a continuous angle (Garage heading convention). */
export function nearestView(views, angle) {
  let best = views[0]
  for (const v of views) if (angleGap(v.heading, angle) < angleGap(best.heading, angle)) best = v
  return best
}

/** Nearest rendered steer angle (0 = straight, no patch). */
export function nearestSteer(angles, deg) {
  let best = 0
  for (const a of angles) if (Math.abs(a - deg) < Math.abs(best - deg)) best = a
  return best
}

/** Decode an image; rejects with an AbortError if `signal` aborted meanwhile. */
export async function decode(url, signal) {
  const image = new Image(); image.src = url
  await image.decode()
  if (signal.aborted) throw Object.assign(new Error('disposed'), { name: 'AbortError' })
  return image
}

/** Pixel array of a decoded image ({data, width, height}). */
export function pixels(image) {
  const c = document.createElement('canvas'); c.width = image.naturalWidth; c.height = image.naturalHeight
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(image, 0, 0)
  const d = g.getImageData(0, 0, c.width, c.height); c.width = c.height = 0
  return { data: d.data, width: d.width, height: d.height }
}

// Fetch, decode and read back one image in a dedicated worker: the same 2D-canvas readback as
// `pixels`, but the decode and the (tens of MB) getImageData happen off the main thread, and the
// buffer is transferred back. Used for atlases warmed while an animation plays.
const PIXELS_WORKER = `onmessage=async e=>{try{const r=await fetch(e.data);if(!r.ok)throw Error(e.data+' '+r.status)
const b=await createImageBitmap(await r.blob()),c=new OffscreenCanvas(b.width,b.height),g=c.getContext('2d',{willReadFrequently:true})
g.drawImage(b,0,0);b.close();const d=g.getImageData(0,0,c.width,c.height);c.width=c.height=0
postMessage({data:d.data,width:d.width,height:d.height},[d.data.buffer])}catch(x){postMessage({error:String(x)})}}`

/**
 * Like `decode` + `pixels`, off the main thread where supported; rejects with an AbortError if
 * `signal` aborts. Any other worker failure (creation, fetch, decode, readback) falls back to the
 * main-thread path, so the atlas is still delivered.
 */
export async function pixelsOffThread(url, signal) {
  const mainThread = async () => pixels(await decode(url, signal))
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') return mainThread()
  try { return await workerPixels(url, signal) } catch (e) {
    if (e?.name === 'AbortError' || signal.aborted) throw e
    return mainThread()
  }
}

async function workerPixels(url, signal) {
  const src = URL.createObjectURL(new Blob([PIXELS_WORKER], { type: 'text/javascript' }))
  let worker; try { worker = new Worker(src) } finally { URL.revokeObjectURL(src) }
  return new Promise((resolve, reject) => {
    const abort = () => done(null, Object.assign(new Error('disposed'), { name: 'AbortError' }))
    const done = (value, error) => { worker.terminate(); signal.removeEventListener('abort', abort); error ? reject(error) : resolve(value) }
    if (signal.aborted) return abort()
    signal.addEventListener('abort', abort)
    worker.onmessage = ({ data }) => data.error ? done(null, Error(data.error)) : done(data)
    worker.onerror = e => { e.preventDefault(); done(null, Error(e.message || 'pixels worker failed')) }
    worker.postMessage(new URL(url, location.href).href)
  })
}

/** Wheel roll phase (frame index) after rolling `distance` px: one period (e.g. 72° for 5 spokes) spans `phases` frames. */
export function wheelPhase(wheels, distance) {
  return Math.floor(mod(distance / (2 * Math.PI * wheels.rollingRadiusPx * wheels.periodDeg / 360), 1) * wheels.phases + 1e-9) % wheels.phases
}

/** Base and body crops of a view, cached in `crops` (a Map by heading). `px` holds the decoded atlases. */
export function cropsOf(crops, px, v) {
  let c = crops.get(v.heading)
  if (!c) { c = { base: crop(px.views, v.rect), body: px.body ? crop(px.body, v.rect) : null }; crops.set(v.heading, c) }
  return c
}

/** Grow the shared compose buffers (`buf`) to hold `n` pixels. */
export function ensureBuf(buf, n) {
  if (buf.size < n) Object.assign(buf, { size: n, a: new Uint8ClampedArray(n * 4), b: new Uint8ClampedArray(n * 4), unsprung: new Uint8Array(n), disp: new Float32Array(n) })
}

/** Write the rear and front wheel tiles for roll phase `k` and rendered steer `steer` over `out` (marks unsprung). */
export function writeWheels(out, base, W, px, wheels, wv, k, steer, unsprung) {
  for (const id of [wv.rear[k], wv.front[String(steer)][k]]) if (id >= 0) writeChanged(out, base, W, px.wheels, wheels.tiles[id], unsprung)
}

/** The pack body's geometry as `displacement` expects it. */
export function bodyOf(manifest) {
  const b = manifest.body
  return { longHalf: b.longHalf, latHalf: b.latHalf, ppu: b.nativePxPerUnit, cosEl: Math.cos(rad(manifest.camera.elevationDeg)) }
}

/**
 * Apply the suspension `sus` ({heave, pitch, roll}) to the composed `out` using the body map.
 * Returns the displaced pixels (a view of buf.b) or `out` itself when nothing moves.
 */
export function suspendView(buf, manifest, body, out, unsprung, W, H, sus) {
  const n = W * H
  const disp = body && (sus.heave || sus.pitch || sus.roll) &&
    displacement(body, W, H, sus, bodyOf(manifest), unsprung, buf.disp.subarray(0, n))
  return { disp, painted: disp ? suspend(out, buf.b.subarray(0, n * 4), disp, W, H) : out }
}
