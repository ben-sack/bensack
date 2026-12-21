// A side elevation of Anime City. Home's water is sampled on the sloping
// foreshore in the same camera as the street. The approved figures stay
// in a transparent 2D canvas, at their authored scale, until out of shot.
import { CanvasTexture, LinearFilter, Matrix4, MirroredRepeatWrapping, Vector2, Vector3 } from 'three'
import { WorldAssets, coastalRenderer, imageMapRenderer } from '../world/assets.mjs'
import installAmbient from '../world/vendor/ambient.mjs'
import { CoastRenderer, coastalAssetURLs, coastalClouds } from '../world/coastal.mjs'
import { projection, canvasSize } from '../world/projection.mjs'
import { departureFiles, departureFrame } from '../between-worlds/departure.mjs'
import { PX_PER_M } from '../between-worlds/world.mjs'
import { loadHeadings, ignitionFrames } from './coast-car.mjs'
import { low, bay } from './route.mjs'
import { prepareOcean } from './ocean/load.mjs'
import { boardwalk } from './boardwalk.mjs'
import { between, blend, coastAt, origin, runIn, swap, travelTime } from './coast-route.mjs'
import { arrivalAt, brakeTime, cue, holdAt, liveAnchor, logX, openingAt, pickupTimeline, shoreLayout, shoreLife } from './coast-home.mjs'
import { sandDrawing, brakingSand } from './coast-sand.mjs'
import { exitDrive, closing } from './coast-exit.mjs'
import { inkFunctions } from './ink.mjs'

const source = '/graphite-between-worlds/departure-v0.6/'
const root = '/sprite-world/'
const shore = bay-6.85
const uniform = value => ({value})

// Avoid decoding whole sheets again as the lens crosses a scale boundary.
// Keep only the native rectangles used on the beach, without resampling.
async function beachFrames(signal,sheets) {
  const source = new WorldAssets({signal})
  const tiles = []
  const dispose = () => {
    for (const image of tiles) image.width = image.height = 0
    tiles.length = 0
    source.dispose()
  }
  signal.addEventListener('abort',dispose,{once:true})
  function crop(atlas,x,y,w,h) {
    const image = document.createElement('canvas')
    tiles.push(image)
    image.width = w; image.height = h
    image.getContext('2d',{willReadFrequently:true}).drawImage(atlas,x,y,w,h,0,0,w,h)
    return image
  }
  try {
    const poses = {}
    const clips = (sheet,keys)=>keys.flatMap(key=>sheet.animations[key].frames)
    const files = {
      dog:['dog/atlas.webp',clips(sheets.dog,['idle','walk','sitDown','sit','lieDown','sleep','wake','wag','standUp','trot','leap'])],
      expression:['expression/atlas.webp',sheets.expression.animations.stretch.map(p=>p.frame).filter(id=>id!=='stand')],
      graphite:['graphite/atlas.webp',clips(sheets.graphite,['idle','walk','ledgeSitDown','ledgeDangle','ledgeStandUp'])],
      traversal:['traversal/atlas.png',[...sheets.traversal.clips.read,'seat0']],
      up:['mantle-up/atlas.png',Object.keys(sheets.up.frames)],
      down:['mantle-down/atlas.png',Object.keys(sheets.down.frames)],
    }
    await Promise.all(Object.entries(files).map(async ([sheet,[file,ids]])=>{
      const atlas = await source.image(root+file)
      source.live()
      poses[sheet] = {}
      for (const id of new Set(ids)) {
        const {x,y,w,h,anchor} = sheets[sheet].frames[id]
        poses[sheet][id] = {image:crop(atlas,x,y,w,h),anchor}
      }
    }))
    return { poses,dispose }
  } catch (error) {
    dispose()
    throw error
  } finally {
    source.dispose()
  }
}

// Home's own weather model (vendor v0.12, unchanged), ticked on the coast
// clock with the live per-cloud settings scaled by `fade`. Null when dry.
async function liveWeather(registry,ambient,assets,home,scene,clouds) {
  const wet = home.weather?.filter(w=>w.type!=='none' && w.intensity>0) ?? []
  if (!wet.length || !home.layers?.sky) return null
  const { default: install } = await import('../world/vendor/weather.mjs')
  install(registry)
  ambient.scenes[scene] ??= {clouds:[],birds:[]}
  if (scene==='coastal') ambient.scenes.coastal.clouds = clouds
  const model = new registry.SpriteWeather.WeatherWorld(ambient,assets,{[scene]:{trees:[]}})
  let last = -1
  return {
    paint(g,time,fade) {
      const dt = last<0 || time<last ? 0 : Math.min(.1,time-last)
      last = time
      for (const [i,c] of home.clouds.entries()) {
        const w = home.weather[i]
        if (w) model.set(c.id,w.type,w.intensity*Math.max(0,fade))
      }
      model.tick(dt,scene,home.layers)
      model.draw(g,scene,'light',home.layers)
    },
  }
}

/**
 * `from` is a lab preset name, or `{live}`: a promise of Home's hand-over
 * (runtime `exploreState()`: Ben standing on the ground, Andy, the composed
 * scenery, clouds and wind). Artwork loads while Home winds Ben down; the
 * caller passes the live scene as `alpine`.
 * @param {ReturnType<typeof import('./plate.mjs').plateCandidate>} [plate]
 */
export async function loadCoast(canvas,intro,signal,chrome,from,alpine=false,plate=null) {
  const pending = from && typeof from==='object' ? from.live : null
  const ocean = prepareOcean(signal,!pending)
  let home = null
  // Positions follow the live viewport; one stage object, filled on hand-over.
  const stage = pending && {ground:[],rocks:[],clouds:[],anchor:0,base:()=>stage.anchor}
  function liveLife(w,h) {
    const v = projection(w,h), side = alpine ? -1 : 1
    stage.anchor = liveAnchor(w,{...home,alpine},v.x)
    return {alpine,ben:{dir:side*home.ben.facing,elapsed:home.ben.elapsed},base:stage.base,
      andy:{x:side*(v.x+home.andy.x-stage.anchor),dir:side*home.andy.facing,state:home.andy.state,elapsed:home.andy.elapsed}}
  }
  const start = ()=>home ? liveLife(canvas.parentElement.clientWidth,canvas.parentElement.clientHeight) : from
  const assets = new WorldAssets({signal})
  signal.addEventListener('abort',()=>assets.dispose(),{once:true})
  const [M,sea,graphite,dog,traversal,up,down,expression,sky] = await Promise.all([source+'manifest.json',
    ...['coastal','graphite','dog','traversal','mantle-up','mantle-down','expression','ambient'].map(folder=>root+folder+'/manifest.json')]
    .map(file=>assets.manifest(file)))
  const sheets = {graphite,dog,traversal,up,down,sea,expression}
  const coast = coastalRenderer(CoastRenderer,sea,coastalAssetURLs(sea,root+'coastal/'),assets)
  const images = {}
  // Use Home's cloud and flight data without starting a second simulation.
  const registry = {}
  installAmbient(registry)
  const ambient = new registry.SpriteAmbient.AmbientWorld()
  ambient.wind = .25
  let clouds = pending ? [] : coastalClouds.map(args=>ambient.createCloud(...args)), rain = null
  // Live hand-over: the coast's clock continues Home's ambient clock, so water,
  // foam, gull wings, clouds and birds carry on from Home's last frame.
  let clockOffset = 0, birds = null
  function sync(next) {
    home = next
    const t0 = home.ambientTime ?? 0
    clockOffset = t0
    // The forest drifts its own sky from x at time 0: hand it Home's positions
    // wound back to the coast's clock origin.
    Object.assign(stage,{ground:home.ground,rocks:home.rocks,
      clouds:home.clouds.map(c=>({...c,x:c.x-t0*c.rate*home.wind})),
      birds:(home.birds ?? []).map(b=>({...b,x:b.x-t0*b.speed*b.direction}))})
    ambient.wind = home.wind
    // Positions drift from where Home has them at t0 (clouds: wind; birds: flight).
    if (!alpine) {
      const next = home.clouds.map(c=>({...c,live:true,x0:c.x-t0*c.rate*home.wind}))
      clouds.splice(0,clouds.length,...next)
      birds = (home.birds ?? []).map(b=>({...b,live:true,x0:b.x-t0*b.speed*b.direction}))
    }
  }
  const cloudArt = pending ? Object.keys(sky.assets).filter(name=>name.startsWith('cloud-')) : clouds.map(c=>c.name)
  const urls = Object.fromEntries(Object.values(sky.assets).map(a=>[a.light,root+'ambient/'+a.light]))
  const skyArt = imageMapRenderer(registry.SpriteAmbient.AmbientRenderer,sky,urls,assets)
  const files = ['nature/rocks-light.webp','nature/boulder-light.webp']
  const load = (dir,file) => assets.image(dir+file).then(image=>{ images[file] = image })
  const headings = loadHeadings(signal,plate,alpine)
  // The way out (city edges candidate, coastal Home only): the same SACK
  // packs' east-facing views (the alpine coast subset, read as the right
  // flank), created and loaded only when the way out is taken.
  const homewardPossible = !!(pending && !alpine && plate)
  let homeward = null
  const homewardPacks = () => homeward ??= loadHeadings(signal,plate,true)
  const [frames,forest] = await Promise.all([beachFrames(signal,sheets),
    alpine ? import('./coast-alpine.mjs').then(m=>m.loadForest(registry,assets,ambient,skyArt,root,stage)) : null,
    coast.ensure('light'),skyArt.ensure([...cloudArt,'grass'],'light'),...files.map(f=>load(root,f)),
    ...departureFiles(M).map(f=>load(source+'assets/',f))])
  assets.live()
  if (pending) {
    home = await pending
    if (signal.aborted) throw new DOMException('Explore left','AbortError')
    Object.assign(stage,{ground:home.ground,rocks:home.rocks,clouds:home.clouds})
    ambient.wind = home.wind
    // Live clouds are already placed in Home's world coordinates.
    sync(home)
    rain = await liveWeather(registry,ambient,sky.assets,home,alpine ? 'alpine' : 'coastal',clouds)
  }
  const side = forest ? -1 : 1
  const lead = forest?.duration ?? 0
  const sand = sandDrawing(lead)
  const beachOrigin = origin+runIn(lead)-coastAt(swap,lead).distance
  const glass = canvas.getContext('2d')
  const scenery = document.createElement('canvas')
  const props = new CanvasTexture(scenery)
  props.minFilter = LinearFilter; props.generateMipmaps = false
  let g = glass
  const water = document.createElement('canvas'), waves = water.getContext('2d')
  const texture = new CanvasTexture(water)
  texture.generateMipmaps = false
  texture.minFilter = LinearFilter
  texture.wrapS = MirroredRepeatWrapping
  const T = pickupTimeline(M)
  const engine = ignitionFrames(M,T,images)
  let layout = canvas.parentElement.clientWidth
  let life = shoreLife(sheets,layout,start(),alpine)
  let take = null, braking = null, idle = 0
  function reset() { take = null; braking = null; idle = 0 }
  function explore(time) {
    take = cue(life,time,canvas.parentElement.clientWidth,M,T)
    if (!forest) braking = brakingSand(take.arrival)
    idle = 0
    headings.load()
  }
  // The opening clock. The car arrives on the beach drawings alone; if the
  // packs for the turn are still loading at the launch, the opening holds
  // there (Ben in the car, engine running) while water, foam and sky carry
  // on. Null: the packs failed, the caller skips the opening.
  function advance(time,dt) {
    const next = time+dt
    if (!take || headings.ready) return next
    if (headings.failed) return null
    const held = holdAt(time,dt,take.start+(forest?.duration ?? 0)-.05)
    // For the start measurement: the launch waited for the packs.
    if (held.idle && !idle) performance.mark('explore:hold')
    idle += held.idle
    return held.time
  }
  const scale = M.siteScale, ppm = PX_PER_M*scale
  const point = new Vector3()
  const clock = intro.querySelector('time')
  const format = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles', hour:'numeric', minute:'2-digit', second:'2-digit', hour12:true,
  })
  let second = -1
  let width=0, height=0, view, beach, offset=0, lastWater=-1, hidden=false
  const uniforms = {
    side:uniform(side), props:uniform(props), surf:uniform(texture), invView:uniform(new Matrix4()), home:uniform(new Vector2()),
    wash:uniform(0), depthMix:uniform(0), hero:uniform(0), pencil:uniform(0), lift:uniform(0), reframe:uniform(0), screenH:uniform(0),
    // City edges candidate (edges.mjs edgeFade): zero leaves every pixel as it was.
    edgeLine:uniform(new Vector3()), edgeK:uniform(0), edgeDoor:uniform(0), edgeSky:uniform(0), edgeY:uniform(0), edgeLead:uniform(2), edgeDpr:uniform(1), edgeCar:uniform(new Vector3()), edgeDeep:uniform(0),
  }
  function sample(seconds) {
    if (!take && layout!==canvas.parentElement.clientWidth) {
      layout = canvas.parentElement.clientWidth
      life = shoreLife(sheets,layout,start(),alpine)
    }
    const shot = openingAt(seconds,life,take,forest,canvas.parentElement.clientWidth)
    shot.life += idle
    return shot
  }
  function resize(target) {
    const w = canvas.parentElement.clientWidth, h = canvas.parentElement.clientHeight
    if (!w || !h || (width===w && height===h)) return
    // Canvas uploads cannot resize the immutable GPU storage in place.
    if (view) { texture.dispose(); props.dispose() }
    width = w; height = h
    const size = canvasSize(w,h,devicePixelRatio)
    canvas.width = size.width; canvas.height = size.height
    // Only the direct Home drawing needs the full display resolution.
    // During the swing, limit each texture upload to its sampling grid.
    scenery.width = Math.min(target.width, size.width)
    scenery.height = Math.min(target.height, size.height)
    water.width = size.width; water.height = Math.round(216*size.ratio)
    if (view) texture.needsUpdate = props.needsUpdate = true
    view = projection(w,h)
    beach = shoreLayout(view,home && {...home,alpine})
    uniforms.screenH.value = h
    lastWater = -1
  }
  function foam(time) {
    const index = Math.floor(time*12)
    if (lastWater===index) return
    lastWater=index
    waves.setTransform(water.width/width,0,0,water.height/216,0,0)
    waves.fillStyle='#fcfcfc';waves.fillRect(0,0,width,216)
    waves.translate(view.x,-308)
    coast.background(waves,'light',time,{ridge:true,ground:true},ambient.wind,view)
    texture.needsUpdate = true
  }

  // Homogeneous w is 1 in the elevation, depth / pivotDistance in the chase.
  // The axle centre stays registered while the lens gains perspective.
  function project(camera,shot,target,live=true) {
    resize(target)
    if (!view) return
    if (shot.drive===undefined) {
      // A skip can reach the city before the last coast frame was drawn.
      uniforms.wash.value = uniforms.hero.value = uniforms.depthMix.value = uniforms.reframe.value = 1
      uniforms.pencil.value = 0
      if (!live) return
      if (!hidden) { hidden=true; chrome(true) }
      if (!canvas.hidden) { canvas.hidden=true; intro.style.opacity='0' }
      return
    }
    const { drive,car,swing } = shot
    const entry = shot.leg?.target ?? logX(width)+(take?.stop ?? 0)
    offset = take ? entry-width/2 : 0
    uniforms.home.value.set(side*width/ppm,(forest ? beachOrigin : origin)-side*offset/ppm)
    uniforms.reframe.value = shot.sand.reframe
    const lift = shot.sand.lift*Math.PI/180
    const open = shot.sand.perspective
    if (open<1) {
      const {far,aspect} = camera
      const dist = camera.position.distanceTo(point.set(car.x,car.y+.62,car.z))
      const half = blend(height/(2*ppm*shot.sand.zoom),dist*Math.tan(camera.fov*Math.PI/360),open)
      const a = open/dist, b = 1-open
      // Keep the near plane at the virtual eye as the focal length
      // shortens. Clipping at the chase eye cuts off the near pavement.
      const near = camera.near-Math.min(58,b/Math.max(.0001,a))
      const wn = b+near*a, wf = b+far*a, slope = (wf+wn)/(far-near)
      const span = Math.max(0,offset+Math.min(141,width*.11))
      const pan = span*(1-Math.exp(-shot.distance*ppm/Math.max(span,1)))
      const screen = shot.leg ? shot.leg.x-width/2 : offset-pan+(shot.sand.sway ?? 0)
      const x = 2*screen/width*(1-between(drive,swap,4.96))
      const y = (-.76-.105*shot.sand.depth+.62*Math.cos(lift)/half+2*(shot.sand.bob ?? 0)/height)*(1-between(drive,swap,5.65))
      camera.projectionMatrix.set(
        1/(half*aspect),0,-x*a,x*b,
        0,1/half,-y*a,y*b,
        0,0,-slope,-wn-slope*near,
        0,0,-a,b)
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
    }
    uniforms.invView.value.multiplyMatrices(camera.matrixWorld,camera.projectionMatrixInverse)
    uniforms.depthMix.value = swing
    uniforms.wash.value = shot.colour
    uniforms.hero.value = shot.mesh ? 1 : 0
    uniforms.lift.value = Math.sin(lift)
    uniforms.pencil.value = 1-between(drive,swap+.05,swap+.78)
    if (swing<.86 && (shot.mesh || lastWater===-1)) foam(shot.life+clockOffset)
    paint(camera,shot)
  }

  function departure(shot,x,y) {
    g.save()
    if (shot.exit && shot.drive>=.46) {
      // East-facing: the packs' own right flank, never a mirrored render.
      const k = scale*shot.sand.zoom
      g.translate(x,y);g.scale(k,k)
      homeward.draw(g,shot)
      g.restore()
      return
    }
    if (shot.drive>=.46) {
      const k = scale*shot.sand.zoom
      // Use the candidate's native opposite headings to keep SACK legible.
      // The original alpine shot still reflects the left-facing drawing.
      const mirror = forest && !plate
      g.translate(x,y);g.scale(mirror ? -k : k,k)
      const car = shot.car
      headings.draw(g,mirror ? {...shot,car:{...car,steer:-car.steer,roll:-car.roll}} : shot)
      g.restore()
      return
    }
    const ms = shot.ignition>=0 ? T.ignitionStart+shot.ignition*1000 :
      Math.max(T.walkMs,(shot.time-take.approach)*1000)
    const frame = departureFrame(M,T,ms,forest || shot.exit ? shot.car.wheelSpin*23 : shot.distance*PX_PER_M)
    // The way out mirrors the approved drawing, as the alpine opening does.
    g.translate(x,y);g.scale((shot.exit ? -1 : side)*scale,scale);g.translate(-171,-M.groundAnchor[1])
    if (frame.kind==='drive') engine.draw(g,frame,ms,shot.car)
    else {
      g.drawImage(images[frame.car],0,0)
      g.drawImage(images[frame.person],...frame.at)
    }
    g.restore()
  }
  function actor(p) {
    const f = frames.poses[p.sheet][p.id]
    const size = p.sheet==='dog' ? 32/156 : scale
    g.save()
    g.scale(p.dir*size,size)
    // Actors are drawn well below atlas size (Andy at a fifth, Ben at half).
    // Home samples its atlas images smoothly; cropped tiles need high
    // quality to match, or the hand-over shows crisper outlines.
    g.imageSmoothingQuality = 'high'
    g.drawImage(f.image,-f.anchor.x,-f.anchor.y)
    g.restore()
  }
  function arrival(shot,x) {
    const y = height*.88
    if (take) {
      const car = arrivalAt(take.arrival,shot.time)
      const frame = departureFrame(M,T,T.ignitionStart,car.distance/scale)
      g.save()
      g.translate(x+side*take.stop,y)
      g.scale(side,1)
      braking?.(g,shot.time)
      g.translate(car.gap,0)
      g.scale(scale,scale)
      g.translate(-171,-M.groundAnchor[1])
      engine.draw(g,{wheel:frame.wheel},T.ignitionStart,car)
      g.restore()
    }
    g.save()
    g.translate(x+side*shot.ben.x,y+shot.ben.y)
    g.scale(side,1)
    actor(shot.ben)
    g.restore()
  }
  function paint(camera,shot) {
    const {drive,swing} = shot, time = shot.life+clockOffset
    const fade = shot.exit ? 1-shot.copy : between(take ? shot.time-take.start : -1,-.63,2.22)
    const now = Math.floor(Date.now()/1000)
    if (fade<1 && second!==now) {
      second = now
      clock.textContent = format.format(1000*second).toLowerCase()
    }
    intro.style.opacity = String(1-fade)
    if (hidden!==(fade>.24)) { hidden = !hidden; chrome(hidden) }
    if (drive>sand.end && canvas.hidden) return
    canvas.hidden = drive>sand.end
    if (canvas.hidden) return
    if (swing>.93) {
      glass.setTransform(canvas.width/width,0,0,canvas.height/height,0,0)
      glass.clearRect(0,0,width,height)
      sand.paint(glass,camera,shot,width,height,true)
      return
    }
    // The same marks and billboards sit under the drawing, then under
    // the mesh. Exactly one car is visible, even when seeking backwards.
    const { mesh } = shot
    g = mesh ? scenery.getContext('2d') : glass
    g.setTransform(g.canvas.width/width,0,0,g.canvas.height/height,0,0)
    if (mesh) g.clearRect(0,0,width,height)
    else {
      // Draw the flat shore directly at Home's display resolution. The
      // warmed water texture takes over when the lens starts to swing.
      g.fillStyle='#fcfcfc'
      g.fillRect(0,0,width,height)
    }
    // The camera sees small paper props on the foreshore. Project their
    // ground anchors, retaining the same scale in both axes.
    function at(g,px,py,z,draw) {
      const k0 = uniforms.reframe.value
      if (!k0) {
        g.save();g.translate(px,.88*height-py);draw();g.restore()
        return
      }
      const worldX = (forest ? beachOrigin : origin)+side*(px-width/2-offset)/ppm, worldY = low+py/ppm
      if (forest) z = 2*bay-z
      point.set(worldX,worldY,z).project(camera)
      const x = (1+point.x)*width/2, y = (1-point.y)*height/2
      const screenX = blend(px,x,k0)
      if (point.z>1 || point.z< -1 || screenX< -270 || screenX>width+270) return
      const k = (point.set(worldX,worldY+1,z).project(camera).y*height/2+y-height/2)/ppm
      if (k<=0) return
      const size = blend(1,k,k0)
      g.save();g.translate(screenX,blend(.88*height-py,y,k0));g.scale(size,size);draw();g.restore()
    }
    // Sample Home's wrap margins on the view clock so backward seeks
    // restore both the position and the wing phase.
    ambient.time = time
    function wrap(pos,pad) {
      const span = width+2*pad
      return ((pos+pad)%span+span)%span-pad
    }
    function drift(x,speed,pad,live=false) {
      if (live) return wrap(view.x+x+time*speed,pad)
      const span = width+2*pad
      const pos = view.x+view.sceneryX(x)+time*speed+pad
      return (pos%span+span)%span-pad
    }
    const pan = shot.exit ? beach.pan*shot.pan : shot.leg ? shot.leg.remaining*ppm*.76 : take ? beach.pan*between(shot.time,0,brakeTime) : 0
    function beachX(x) {
      if (!forest || !pan) return x+pan
      // Wrap beyond the widest native tuft so no patch pops at an edge.
      return (x+pan+110)%(width+220)-110
    }
    function paintBeach(g,group) {
      if (!mesh && (!group || group==='far' || group==='waves' || group==='shore')) {
        g.save()
        g.translate(view.x,view.y)
        coast.background(g,'light',time,{ridge:true,ground:true},ambient.wind,view,group)
        g.restore()
      }
      if (!group || group==='sky') for (const c of clouds) {
        const {x,y} = ambient.visualCloud(c)
        const px = drift(c.live ? c.x0 : x,c.rate*ambient.wind,100,c.live)
        // Live rain falls from where each cloud is drawn.
        if (c.live) c.x = px-view.x
        at(g,px,490-y,-54,()=>{
          skyArt.drawAsset(g,c.name,'light',0,0,c.h,c.opacity)
        })
      }
      if (!group || group==='birds') for (const b of birds ?? ambient.scenes.meadow.birds) {
        const {x,y,flip} = ambient.birdPose(b)
        at(g,drift(b.live ? b.x0 : x,b.speed*b.direction,40,b.live),490-y,-48,()=>{
          coast.gull(g,'light',{x:0,y:0,flip},time+b.phase)
        })
      }
      for (const [i,[name,x,,h,alpha,flip]] of beach.props.entries()) {
        if (forest && name==='driftwood') continue
        if (group && group!==(name==='driftwood'||name==='boulder' ? 'props' : 'ground')) continue
        at(g,beachX(view.x+x),0,shore,()=>{
          if (name==='coast-grass') {
            g.translate(-x,0)
            coast.grass(g,'light',x,0,h,alpha,flip,time,ambient.wind)
          } else if (name==='grass') {
            skyArt.drawAsset(g,name,'light',0,0,h,alpha,flip,ambient.vegetationFrame(i+11,'ground'))
          } else if (name==='driftwood') coast.log(g,'light',[name,0,0,h,alpha,flip])
          else {
            const im = images['nature/'+name+'-light.webp']
            g.globalAlpha = alpha
            if (name==='boulder') g.drawImage(im,-h*.9-1,-h-1,h*1.8+2,h+2)
            else {
              const w = h*im.width/im.height
              g.drawImage(im,-w/2,-h,w,h)
            }
          }
        })
      }
    }
    if (shot.leg && shot.leg.progress<1) forest.paint(g,view,shot.leg,drift,paintBeach)
    else paintBeach(g)
    // Home's rain or snow, fading out over Ben's walk to the car: clear
    // by the pull-away, before the lens leaves the drawing.
    if (rain && !shot.exit && !mesh && !uniforms.reframe.value) {
      g.save(); g.translate(view.x,view.y)
      rain.paint(g,time,take ? 1-between(shot.time,0,take.start) : 1)
      g.restore()
    }
    const log = shot.leg?.base ?? beach.x+pan
    if (shot.andy) at(g,log+side*shot.andy.x,-shot.andy.y,shore+.13,()=>{
      g.scale(side,1)
      actor(shot.andy)
    })
    sand.paint(g,camera,shot,width,height,false)
    if (mesh) props.needsUpdate = true
    if (g !== glass) {
      glass.setTransform(canvas.width/width,0,0,canvas.height/height,0,0)
      glass.clearRect(0,0,width,height)
    }
    g = glass
    if (shot.closing) closingPaint(shot,log)
    else if (shot.ben) arrival(shot,log)
    else if (shot.leg && drive<0) departure(shot,shot.leg.x,height*.88)
    else if (!mesh) {
      point.set(shot.car.x,low,shot.car.z).project(camera)
      departure(shot,(1+point.x)*width/2,(1-point.y)*height/2)
    }
    sand.paint(g,camera,shot,width,height,true)
  }
  // ---- The way out (city edges candidate) -------------------------------
  // Seconds after the car stops: the lens settles to Home's framing, Ben
  // climbs out (the approved door frames in reverse) and Andy hops down; the
  // empty 993 drives off to the right as it once arrived (the arrival played
  // backwards, mirrored); they walk back to where they stood at Explore and
  // settle into Home's poses, then Home's copy returns.
  const clipAt = (clip,t)=>clip.frames[clip.loop ? Math.floor(t*clip.fps)%clip.frames.length :
    Math.min(clip.frames.length-1,Math.max(0,Math.floor(t*clip.fps)))]
  const clipLength = clip=>clip.frames.length/clip.fps
  let away = null
  function closingPlan() {
    const a = sheets.graphite.animations, d = sheets.dog.animations
    // Ben ends on Home's frozen frame: standing, or mid-step if Explore took
    // him over as he finished his walk (Home resumes from that very frame).
    const still = life.ben(0), live = life.andy(0)
    const benHome = home?.ben?.state==='walk' ? {...still,id:clipAt(a.walk,home.ben.elapsed || 0)} : still
    // Andy settles where she was at Explore, unless she was off screen or on
    // the move then (Explore pressed while she was still arriving or
    // following): then at Home's own follow distance from Ben (46 px, the
    // companion's rest gap), facing him, and Home adopts that spot on return,
    // so she neither runs off and back nor finishes an old walk.
    const onScreen = x => x>0 && x<width
    // Home's follow walks her up to within 51 px of Ben (companion.mjs); mid-
    // welcome her mode is the welcome's, and follow returns after it.
    const following = Math.abs(benHome.x-live.x)>51
    const moving = ['walk','trot','leap','run'].includes(home?.andy?.state)
    const moved = following || moving || !onScreen(beach.x+side*live.x)
    const toward = Math.sign(benHome.x-live.x) || 1
    const andyHome = moved ? {kind:'idle',x:benHome.x-toward*46,y:0,dir:side*toward,sheet:'dog',id:clipAt(d.idle,0)} : live
    const door0 = closing.door[0], doorS = (T.ignitionStart-T.walkMs)/1000/closing.rate
    const out = door0+doorS
    const exitDoor = 2*take.stop-take.door
    const walk = a.walk.stride*scale*a.walk.fps/a.walk.frames.length
    const benWalk = Math.abs(exitDoor-benHome.x)/walk
    const benHomeAt = out+.18+benWalk
    // Andy: down from the passenger seat on the beach side, then home.
    const seat = take.stop-4, landing = seat-95
    const hop = door0+doorS*.55, flight = .72
    const trotSpeed = 32/156*d.trot.stride*d.trot.fps/d.trot.frames.length
    const trot = Math.abs(andyHome.x-landing)/trotSpeed
    const settle = andyHome.kind==='sitDown' || andyHome.kind==='sit' ? 'sitDown'
      : andyHome.kind==='lieDown' || andyHome.kind==='sleep' ? 'lieDown' : null
    const andyHomeAt = hop+flight+trot+(settle ? clipLength(d[settle]) : 0)
    // The empty car pulls away once Ben has stepped clear: the arrival's
    // stop in reverse, to the same point beyond the right edge it came from.
    const off = [out+.45,out+.45+brakeTime]
    const copy0 = Math.max(benHomeAt,andyHomeAt,off[1])-.6
    const end = copy0+1.35
    function ben(u) {
      if (u<out) return null
      if (u<out+.18) return {x:exitDoor,y:0,dir:1,sheet:'graphite',id:clipAt(a.idle,0)}
      if (u<benHomeAt) {
        const k = (u-out-.18)/benWalk, dir = Math.sign(benHome.x-exitDoor) || -1
        return {x:blend(exitDoor,benHome.x,k),y:0,dir,sheet:'graphite',id:clipAt(a.walk,u-out-.18)}
      }
      // Home's own standing pose at Explore, to the frame.
      return benHome
    }
    function andy(u) {
      if (u<hop) return null
      if (u<hop+flight) {
        const k = (u-hop)/flight
        return {x:blend(seat,landing,k),y:-11*(1-k)-156*k*(1-k),dir:-1,sheet:'dog',id:clipAt(d.leap,u-hop)}
      }
      const t = u-hop-flight
      if (t<trot) {
        const dir = Math.sign(andyHome.x-landing) || -1
        return {x:blend(landing,andyHome.x,t/trot),y:0,dir,sheet:'dog',id:clipAt(d.trot,t)}
      }
      if (settle && t<trot+clipLength(d[settle])) return {...andyHome,id:clipAt(d[settle],t-trot)}
      return andyHome
    }
    // Home's coordinates (screen = view.x + x) for the spot it adopts.
    const homeAndy = moved ? {x:beach.x+side*andyHome.x-view.x,facing:andyHome.dir} : null
    return {door0,doorS,out,exitDoor,off,copy0,end,ben,andy,homeAndy}
  }
  function closingPaint(shot,log) {
    const c = shot.closing
    // The 993, mirrored about its own anchor like the drive frames: Ben at
    // the wheel, the door frames, then empty and pulling away to the right.
    if (c.gone<1) {
      const x = log+side*take.stop
      g.save()
      g.translate(x,height*.88)
      if (c.off) {
        const car = arrivalAt(take.arrival,brakeTime*(1-c.gone))
        g.translate(car.gap,0); g.scale(-scale,scale); g.translate(-171,-M.groundAnchor[1])
        const frame = departureFrame(M,T,T.ignitionStart,car.gap/scale)
        engine.draw(g,{wheel:frame.wheel},T.ignitionStart,{...car,rearSpin:0})
      } else {
        g.scale(-scale,scale); g.translate(-171,-M.groundAnchor[1])
        const frame = departureFrame(M,T,c.ms,shot.car.wheelSpin*23)
        if (frame.kind==='drive') engine.draw(g,frame,T.ignitionStart+5000,shot.car)
        else {
          g.drawImage(images[frame.car],0,0)
          // Once out, Ben is drawn on his own (Home's sprite) beside the car.
          if (!c.empty) g.drawImage(images[frame.person],...frame.at)
        }
      }
      g.restore()
    }
    // Ben stands in front of the car he has just left, as he did on the way in.
    if (c.ben) {
      g.save(); g.translate(log+side*c.ben.x,height*.88+c.ben.y); g.scale(side,1); actor(c.ben); g.restore()
    }
  }
  function exitShotAt(u) {
    const {drive,closingAt,life0} = away
    const base = {exit:true,leg:null,home:false,done:false,index:0,ignition:5,life:life0+u,pan:1,copy:0,
      ben:null,andy:null,leaving:true}
    if (u<drive.duration) {
      const shot = drive.at(u)
      const t = shot.opening
      return {...base,...shot,drive:t,time:t,mesh:t>=swap,fidelity:shot.colour}
    }
    const v = u-drive.duration, c = closingAt
    const shot = drive.at(drive.duration)
    const ms = v<c.door0 ? T.ignitionStart : Math.max(T.walkMs,T.ignitionStart-(v-c.door0)*1000*closing.rate)
    const andy = c.andy(v)
    const gone = Math.max(0,Math.min(1,(v-c.off[0])/(c.off[1]-c.off[0])))
    return {...base,...shot,drive:0,time:0,mesh:false,fidelity:0,
      pan:1-between(v,closing.pan[0],closing.pan[1]),
      copy:between(v,c.copy0,c.end-.25),andy,
      closing:{ms,ben:c.ben(v),empty:v>=c.out,off:v>=c.off[0],gone},
      done:v>=c.end}
  }
  function beginExit(from,life0) {
    if (!homewardPossible || !take || forest) return null
    const drive = exitDrive(from,{spin:from.wheelSpin ?? 0})
    away = {drive,life0,closingAt:closingPlan()}
    return {duration:drive.duration+away.closingAt.end,drive:drive.duration}
  }
  function dispose() {
    reset()
    assets.dispose()
    frames.dispose()
    headings.dispose()
    homeward?.dispose()
    engine.dispose()
    sand.dispose()
    forest?.dispose()
    texture.dispose(); props.dispose()
    scenery.width = scenery.height = 0
    canvas.width=canvas.height=water.width=water.height=0
    chrome(false)
  }
  // Re-sync to Home's state at the very frame of the hand-over (before explore).
  function resync(next) {
    if (!home || take) return
    sync(next)
    // The viewport may be unchanged while Ben moves during warm-up. Refresh
    // the beach anchor from the same snapshot as the two live poses.
    if (view) beach = shoreLayout(view,{...home,alpine})
    layout = canvas.parentElement.clientWidth
    life = shoreLife(sheets,layout,start(),alpine)
  }
  return { sample,project,uniforms,shader,ocean,boardwalk:()=>boardwalk(alpine),dispose,reset,explore,resync,advance,
    // The way out (city edges candidate).
    homeward:homewardPossible ? {
      load:()=>homewardPacks().load(),get ready() { return !!homeward?.ready },get failed() { return !!homeward?.failed },
      begin:beginExit,at:exitShotAt,ambient:u=>clockOffset+(away?.life0 ?? 0)+u,
      andy:()=>away?.closingAt.homeAndy ?? null,
      get possible() { return !!take && !forest },
    } : null,
    // Start the turn's packs (idempotent) once the arrival's art is in.
    prefetch:()=>{ headings.load() },
    get waiting() { return !!take && !headings.ready },
    arrivalSpin:coastAt(travelTime,lead).car.wheelSpin,
    get start() { return take?.start }, get duration() { return take && take.start+lead+travelTime },
    get startTime() { return take?.time ?? 0 },
    get cues() { return take?.cues } }
}

const shader = /* glsl */ `
  ${inkFunctions}
  uniform mat4 invView;
  uniform sampler2D surf, props;
  uniform vec2 home;
  uniform float depthMix, wash, hero, pencil, lift, reframe, screenH, side;
  uniform vec3 edgeLine;
  uniform float edgeK, edgeDoor, edgeSky, edgeY, edgeLead, edgeDpr, edgeDeep;
  uniform vec3 edgeCar;
  const vec3 paper = vec3(.9882353);
  vec3 unprojectPoint(float clip) {
    vec4 v = invView*vec4(st*2.-1.,clip,1.);
    return v.xyz/v.w;
  }
  float grain(vec2 xy) {
    vec3 a=fract(vec3(xy.xyx)*vec3(.1031,.1030,.0973));
    a+=dot(a,a.yzx+33.33);
    return fract((a.x+a.y)*a.z)-.5;
  }
  // City edges: one set of pencil strokes (CSS px, along dir, gap apart),
  // each with its own pressure and breaks; more of them where amount is high.
  float hatch(vec2 px, vec2 dir, float gap, float amount) {
    if (amount<=0.) return 0.;
    dir = normalize(dir);
    float u = dot(px,dir)/gap, along = dot(px,vec2(-dir.y,dir.x));
    float row = floor(u);
    float n = grain(vec2(row*7.,floor(along/(16.+10.*fract(row*.37)))));
    float d = abs(fract(u)-.5)*gap, width = .3+.9*amount;
    float ink = 1.-smoothstep(width-.5,width+.5,d);
    return ink*smoothstep(0.,.3,n+1.1*amount-.55)*(.55+.45*amount);
  }
  // A soft, irregular front for the paper (world metres).
  float ragged(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
    return mix(mix(grain(i),grain(i+vec2(1.,0.)),f.x),mix(grain(i+vec2(0.,1.)),grain(i+1.),f.x),f.y);
  }
  // Camera-relative graphite on the actual mesh. Keep the window wash,
  // dark tyres and pencil grain as the car leaves the illustrated beach.
  float drawing(vec2 uv) {
    vec4 sampleN = texture2D(normals,uv);
    if (sampleN.a<.75 || sampleN.a>.99) return .67;
    vec3 N = sampleN.xyz*2.-1.;
    float tone = dot(texture2D(art,uv).rgb,vec3(.28,.54,.18));
    float key = dot(N, vec3(-.54,.62,.57));
    int part = int((1.-sampleN.a)*32.+.5);
    float v = .505+.221*key+.085*smoothstep(.1,.53,N.y)-.07*smoothstep(.65,1.,N.y);
    if (part==2) v = .511+.068*key;
    if (part==3) v = .47+.41*tone;
    if (part==4) v = .56+.13*key;
    if (part==5) v = .355+.43*tone;
    if (part==6) v = .149+.52*tone;
    // The 220° drawing has the plate in shade, the 320° view in light.
    // Carry their face tones through the bounce until the pencil lifts.
    if (part==7) v = side>0. ? .46 : .70;
    return v;
  }
  void main() {
    // The paper beach is a plane in world space that falls away to the bay.
    // At zero perspective it projects to the exact height of Home's waves.
    vec3 coast = paper;
    float beachY = 0.;
    if (depthMix<.86) {
      vec3 o = unprojectPoint(-1.), v = unprojectPoint(1.)-o;
      float shoreZ = ${bay}-side*6.85;
      float slope = side*.094*(1.-depthMix);
      float denom = v.y+slope*v.z;
      float t = (${low}-o.y+slope*(shoreZ-o.z))/denom;
      vec3 p = o+t*v;
      float y = side*(shoreZ-p.z)*(.094+lift)*${PX_PER_M*.5};
      // Keep Home's waterline fixed while the illustrated car grows.
      // Once the camera turns, move the same sample onto the bay plane.
      // On the first mesh frames let the horizon lag behind the foam.
      // At full projection all bands share the same world-space plane.
      float flatY = (st.y-.12)*screenH;
      float lag = .71*smoothstep(0.,170.,flatY)*(1.-reframe);
      vec2 uv = mix(vec2(st.x,flatY),vec2(.5+(p.x-home.y)/home.x,y),
        reframe*vec2(1.-lag,1.));
      beachY = uv.y;
      if (uv.y>=-34. && uv.y<=182.)
        coast = texture2D(surf,vec2(uv.x,(uv.y+34.)/216.)).rgb;
    }
    if (hero<.5) { gl_FragColor = vec4(coast,1.); return; }
    float d = z(st);
    float tag = texture2D(normals,st).a;
    bool car = d<1. && tag>.75;
    bool sea = d<1. && tag>.36 && !car;
    float line = d<1. ? outlineAt(st,d) : 0.;
    vec3 base = d>=1. ? skyAt(st) : texture2D(art,st).rgb;
    float tone = dot(base,vec3(.28,.54,.18));
    float tooth = grain(gl_FragCoord.xy);
    float grey = d>=1. ? .84+.14*tone : .49+.49*tone;
    if (car) {
      grey = .16+.72*tone;
      if (pencil>0.) {
        // Match the filtered ink width on small spokes and window trim
        // using only this frame's mesh samples.
        vec2 dx = vec2(pixel.x,0.), dy = vec2(0.,pixel.y);
        float edges = drawing(st-dx)+drawing(st+dx)+drawing(st-dy)+drawing(st+dy);
        float height = unprojectPoint(2.*d-1.).y-(${low});
        float rocker = .07*(1.-smoothstep(.15,.55,height));
        grey = mix(grey,.56*drawing(st)+.11*edges-rocker+tooth*.083,pencil);
        line *= 1.-.28*pencil;
      }
    }
    float light = pow(max(0.,tone),.74);
    float pigment = smoothstep(.0,1.,wash+.17*wash*(1.-wash)*(light-.45));
    vec3 colour = mix(vec3(grey),base,pigment);
    colour = mix(colour,mix(vec3(.205),ink,pigment),line*.96);
    colour += tooth*mix(.046,.017,pigment);
    vec3 painted = colour;
    if (!car && !sea && d<1.) {
      // The shoreline exposes the road as it recedes. Beyond the open
      // stretch (x <= 121) the rocks and tower enter as solid silhouettes.
      vec3 world = unprojectPoint(2.*d-1.);
      bool strand = side>0. && reframe<1. && beachY>0. && world.x>121.;
      float outline = smoothstep(.0,.035,depthMix);
      float fill = smoothstep(.016,.14,depthMix);
      // From the bay the retreating foam meets the long edge of the
      // inland apron. Keep it off the asphalt as the road comes through.
      vec3 ground = side<0. && world.z>${bay}+4.5 ? coast : paper;
      // Printed panels share the depth reveal but skip the wash and grain.
      vec3 surface = tag>.125 && tag<.36 ? base : colour;
      painted = strand ? coast : mix(ground,surface,max(outline*line,fill));
    } else if (!car) {
      // Finish lifting the wave marks before colouring in the bay.
      painted = depthMix<.42 ? mix(coast,paper,smoothstep(.14,.42,depthMix))
        : mix(paper,colour,smoothstep(.42,.8,depthMix));
    }
    if (edgeK>0. && !car) {
      // City edges: past the line and always ahead of the car (edgeLead
      // metres out) the drawing runs out: colour to pencil, pencil to
      // hatching that thins away, then bare paper. The streets along the
      // bounds stay drawn under the car. The quay band past the east line is
      // the entrance road: kept.
      float q, shadow = 0.;
      bool bare = false;
      vec2 sheetAt = vec2(0.);
      if (d<1.) {
        vec3 w = unprojectPoint(2.*d-1.);
        q = edgeLine.x*w.x+edgeLine.y*w.z-edgeLine.z-edgeLead+5.*ragged(w.xz/7.)+1.5*ragged(w.xz/2.+9.);
        if (edgeDoor>.5) q -= 90.*(1.-smoothstep(${bay+6},${bay+11},w.z));
      } else {
        vec3 o = unprojectPoint(-1.), ray = unprojectPoint(1.)-o;
        if (ray.y<0.) {
          // Ground the city does not draw: past the line it is paper.
          vec3 hit = o+ray*((edgeY-o.y)/ray.y);
          float past = dot(hit.xz,edgeLine.xy)-edgeLine.z;
          if (edgeDoor>.5) past -= 90.*(1.-smoothstep(${bay+6},${bay+11},hit.z));
          q = past>0. ? max(past-edgeLead,24.) : past-edgeLead;
          bare = past>0.; sheetAt = hit.xz;
        } else {
          // The sky ahead follows once the car itself is near the line.
          q = mix(-99.,30.*dot(normalize(ray.xz),edgeLine.xy)-8.+40.*edgeDeep,edgeSky);
        }
      }
      // Out on the paper: a soft pencil contact shadow under the car, on the
      // ground plane it stands on (whatever the city drew there is gone).
      if (edgeDeep>0.) {
        vec3 so = unprojectPoint(-1.), sr = unprojectPoint(1.)-so;
        if (sr.y<0.) {
          vec2 r = (so+sr*((edgeY-so.y)/sr.y)).xz-edgeCar.xy;
          float along = r.x*sin(edgeCar.z)+r.y*cos(edgeCar.z), across = r.x*cos(edgeCar.z)-r.y*sin(edgeCar.z);
          float e = (along/2.6)*(along/2.6)+(across/1.25)*(across/1.25);
          shadow = edgeDeep*exp(-1.8*e)*(.85+.15*tooth*4.);
        }
      }
      vec3 graphite = mix(vec3(grey),vec3(.205),line*.96)+tooth*.046;
      // Hatching follows the drawing's tone (and its lines) and thins with
      // distance, so the city reads as sketched to the last stroke. The
      // geometry is cut (ink.mjs edgeCut) only once it has all gone.
      // The city keeps a sparse sketch until its geometry is cut (q 16);
      // the bare paper beyond keeps a few loose ground strokes.
      vec2 px = gl_FragCoord.xy/edgeDpr;
      float thin = d<1. ? 1.-.65*smoothstep(4.,12.,q)-.35*smoothstep(12.,16.,q) : 0.;
      float dark = clamp((.9-dot(graphite,vec3(.3333)))*1.7+line*.5,0.,1.)*thin;
      float strokes = max(hatch(px,vec2(1.,.62),5.,dark),.85*hatch(px,vec2(-.5,1.),6.,dark*1.4-.6));
      if (bare) {
        // Bare paper is still drawn ground: loose pencil strokes laid along
        // the line on the ground plane, thickest round the car, that recede
        // in perspective and pass under it as it rolls, then give out.
        vec2 n = edgeLine.xy;
        float across = dot(sheetAt,n)/.85, along = dot(sheetAt,vec2(-n.y,n.x));
        float row = floor(across), wide = max(fwidth(across),1e-4);
        float u = (along+row*1.37)/(1.6+.9*fract(row*.61)), seg = floor(u), a = fract(u);
        // A pencil line about a pixel wide, slightly askew per stroke.
        float v = abs(fract(across+.18*(a-.5)*grain(vec2(row,seg+7.)))-.5)/wide;
        float on = step(-.05,grain(vec2(row*3.,seg))+.3*ragged(sheetAt/6.));
        float ink = 1.-smoothstep(.5,1.3,v);
        float near = 1.-smoothstep(6.,30.,length(sheetAt-edgeCar.xy));
        strokes = .55*ink*on*smoothstep(0.,.12,a)*smoothstep(1.,.6,a)*near*(1.-smoothstep(.2,.45,wide));
      }
      vec3 sheet = mix(paper+tooth*.045,vec3(.36)+tooth*.1,.8*strokes);
      painted = mix(painted,graphite,edgeK*smoothstep(-2.,3.,q));
      painted = mix(painted,sheet,edgeK*smoothstep(1.,8.,q));
      painted = mix(painted,vec3(.38)+tooth*.12,.55*shadow*smoothstep(1.,8.,q));
    }
    if (depthMix<.93 && !car) {
      vec4 art = texture2D(props,st);
      painted = mix(painted,art.rgb,art.a);
    }
    gl_FragColor = vec4(painted,1.);
  }
`
