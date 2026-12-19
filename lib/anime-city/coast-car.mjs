// Animate only the native crops used by the beach. The pack supplies the
// wheels, the body weights and each pixel's position relative to the axles.
import { WorldAssets } from '../world/assets.mjs'
import { PX_PER_M } from '../between-worlds/world.mjs'
import { departureFrame, driveTrace, driveIndex } from '../between-worlds/departure.mjs'
import { deform993 } from '../garage/vehicle-compose.mjs'
import { nearestView, nearestSteer, wheelPhase, ensureBuf, suspendView } from '../graphite-3d/pack.mjs'
import { writeChanged } from '../graphite-3d/compose.mjs'
import { turnView } from '../between-worlds/turn.mjs'

const rad = Math.PI/180

// compose.mjs weights heave by .725 - .275 * long/181 to shake the
// rear engine. Undo that bias for the rigid shell's pitch and heave.
export function packMotion(car,body) {
  const heave = -car.heave*PX_PER_M/.725
  return { heave, pitch:-181*Math.sin(car.pitch)-.275*heave,
    roll:.85*body.nativePxPerUnit*Math.sin(car.roll) }
}

function buffer(w,h) {
  const canvas = document.createElement('canvas')
  canvas.width = w; canvas.height = h
  return canvas.getContext('2d',{willReadFrequently:true})
}

// The garage renders both flanks. A right-facing turn passes through 0°
// and ends at 320° instead of mirroring the lettering on the 220° view.
// The same reflection maps a source view back into the coast's range.
export const packHeading = (heading,right)=>right ? (540-heading)%360 : heading

// Read each heavy wheel sheet separately. Keep just the native patches for
// the steering range used here, releasing the full sheet before the next.
async function elevation(signal,base,first,last,right,subset=false) {
  const assets = new WorldAssets({signal})
  const read = buffer(432,210)
  function pixels(image,[x,y,w,h]) {
    read.clearRect(0,0,w,h)
    read.drawImage(image,x,y,w,h,0,0,w,h)
    return read.getImageData(0,0,w,h).data
  }
  try {
    const pack = await assets.manifest(base+'manifest.json')
    const {body,views,wheels} = pack
    const [art,weights,tyres] = await Promise.all([views,body,wheels].map(layer=>assets.image(base+layer.atlas)))
    assets.live()
    const patches = new Map()
    const steers = wheels.steers.filter(a=>Math.abs(a)<=15)
    const list = views.list.filter(v=>{
      const angle = packHeading(v.heading,right)
      return angle>=first && angle<=last
    }).map(v=>{
      const wheel = wheels.views[v.heading]
      for (const id of [...wheel.rear,...steers.flatMap(a=>wheel.front[a])]) {
        if (id<0 || patches.has(id)) continue
        const {src,dst} = wheels.tiles[id], [,,w,h] = src
        const atlas = {data:pixels(tyres,src),width:w}
        patches.set(id,{atlas,rect:{src:[0,0,w,h],dst}})
      }
      return { ...v, wheel, base:pixels(art,v.rect), body:pixels(weights,v.rect) }
    })
    if (subset) complete(list,pack,steers,patches,first,last,right)
    return { list,pack,steers,patches }
  } finally {
    read.canvas.width = read.canvas.height = 0
    assets.dispose()
  }
}

// A coast subset must hold every 10° view of the range, each with its rear
// and every steer's tiles; otherwise the caller falls back to the full pack.
function complete(list,pack,steers,patches,first,last,right) {
  const have = new Set(list.map(v=>packHeading(v.heading,right)))
  for (let h = first; h<=last; h += 10) if (!have.has(h)) throw new Error('coast subset: no view at '+h)
  for (const a of [-15,0,15]) if (!steers.includes(a)) throw new Error('coast subset: no steer '+a)
  for (const v of list) for (const ids of [v.wheel.rear,...steers.map(a=>v.wheel.front[a])]) {
    if (ids?.length!==pack.wheels.phases) throw new Error('coast subset: wheels at '+v.heading)
    for (const id of ids) if (id>=0 && !patches.has(id)) throw new Error('coast subset: tile '+id)
  }
}

// Prefer the coast subset (`plate.coast`); any failure or gap in it loads
// the approved full pack for that elevation instead.
async function either(signal,subset,full,first,last,right) {
  if (subset) try {
    return await elevation(signal,subset,first,last,right,true)
  } catch (error) {
    if (signal.aborted) throw error
    console.warn(error)
  }
  return elevation(signal,full,first,last,right)
}

// The packs are drawn only from the launch on, never for the car's arrival.
// With a plate, the beach reads the coast subsets (~5 MB per scene instead
// of ~44 MB). Nothing is fetched until `load()`: the coast's arrival art
// comes first. The opening holds at the launch until `ready`
// (coast.advance); `draw` is only called after that.
export function loadHeadings(signal,plate,alpine) {
  const base = plate?.drawings ?? '/graphite-3d/993-turbo'
  const right = !!plate && alpine
  const coast = plate?.coast?.[alpine ? 'alpine' : 'coastal']
  const elevate = (suffix,first,last)=>either(signal,coast && coast+suffix,base+suffix,first,last,right)
  let level = null, five = null, ten = null, loading = null, ready = false, failed = false
  function load() {
    // SACK starts the turn at ground level. Preserve the blank comparison's
    // original handoff straight from the door drawing to the 5° pack.
    // In the order the turn draws them, one wheel sheet at a time.
    loading ??= (async () => {
      if (plate) level = await elevate('-el0/',170,180)
      five = await elevate('-el5/',140,180)
      ten = await elevate('/',130,220)
      if (signal.aborted) return
      ready = true
      // For the start measurement (scripts/explore-start-browser.mjs).
      performance.mark('explore:packs')
    })().catch(error => {
      if (signal.aborted) return
      failed = true
      console.error(error)
    })
    return loading
  }
  const out = buffer(432,210)
  const buf = {size:0}, scratch = {}
  ensureBuf(buf,432*210)
  function draw(g,shot) {
    if (!ready) return
    const {car,sand} = shot
    const {list,pack,steers,patches} = level && sand.lift<2.5 ? level : sand.lift<7.5 ? five : ten
    const heading = packHeading(sand.heading,right)
    const v = nearestView(list,heading)
    const [,,w,h] = v.rect
    const n = w*h, rgba = buf.a.subarray(0,4*n), fixed = buf.unsprung.subarray(0,n)
    rgba.set(v.base); fixed.fill(0)
    const {wheels,body} = pack
    const phase = a=>wheelPhase(wheels,a*wheels.rollingRadiusPx)
    const steer = nearestSteer(steers,car.steer/rad)
    for (const id of [v.wheel.rear[phase(car.rearSpin)],v.wheel.front[steer][phase(car.wheelSpin)]]) {
      if (id<0) continue
      const p = patches.get(id)
      writeChanged(rgba,v.base,w,p.atlas,p.rect,fixed)
    }
    const {painted} = suspendView(buf,pack,v.body,rgba,fixed,w,h,packMotion(car,body))
    // Carry the nearest 10° drawing through the remaining few degrees,
    // using the same mapped turn as Between Worlds. Never mix two cars.
    const el = pack.camera.elevationDeg*rad, to = sand.lift*rad
    const unit = body.nativePxPerUnit/127.5
    const img = turnView(painted,v.body,w,h,v.heading,heading,{
      kl:body.longHalf*unit,kt:body.latHalf*unit,sinEl:Math.sin(el),pad:16,
      tilt:{gy:v.ground[1],cosEl:Math.cos(el),sinTo:Math.sin(to),cosTo:Math.cos(to)},
    },scratch)
    out.putImageData(new ImageData(img.data,img.width,img.height),0,0)
    g.drawImage(out.canvas,0,0,img.width,img.height,-v.ground[0]-img.pad,-v.ground[1]-img.pad,img.width,img.height)
  }
  function dispose() {
    for (const p of [level,five,ten]) if (p) { p.list.length = 0; p.patches.clear() }
    out.canvas.width = out.canvas.height = 0
    for (const pool of [buf,scratch]) for (const key of Object.keys(pool)) delete pool[key]
  }
  signal.addEventListener('abort',dispose,{once:true})
  return {draw,dispose,load,get ready() { return ready },get failed() { return failed }}
}

// The approved v0.6 side pose includes its own mask. Keep the driver inside
// the car buffer while the rear-mounted engine catches and the nose lifts.
export function ignitionFrames(M,T,images) {
  const mask = images['suspension-mask.png']
  const w = mask.naturalWidth, h = mask.naturalHeight
  const g = buffer(w,h)
  g.drawImage(mask,0,0)
  const data = g.getImageData(0,0,w,h).data
  const weights = Uint8Array.from({length:w*h},(_,i)=>data[i*4])
  const trace = driveTrace(M,T.idleS+.6,T.idleS)
  const result = new ImageData(w,h)
  function draw(target,frame,ms,car) {
    const shake = trace[driveIndex(ms,T.ignitionStart)]?.heave ?? 0
    g.clearRect(0,0,w,h)
    g.drawImage(images[frame.wheel],0,0)
    if (frame.person && car.rearSpin>0) {
      // The departure drawing has a 23 px tyre radius. Both wheels live
      // on one sheet, so take the rear half from its own rotation phase.
      const rear = departureFrame(M,T,ms,car.rearSpin*23)
      g.clearRect(w/2,0,w/2,h)
      g.drawImage(images[rear.wheel],w/2,0,w/2,h,w/2,0,w/2,h)
    }
    if (frame.person) g.drawImage(images[frame.person],...frame.at)
    deform993(g.getImageData(0,0,w,h).data,result.data,weights,w,h,shake-car.heave*PX_PER_M,-181*Math.sin(car.pitch))
    g.putImageData(result,0,0)
    target.drawImage(g.canvas,0,0)
  }
  return { draw,dispose() { g.canvas.width = g.canvas.height = 0 } }
}
