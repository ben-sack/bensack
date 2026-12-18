// A side elevation of Anime City. Home's water is sampled on the sloping
// foreshore in the same camera as the street. The approved figures stay
// in a transparent 2D canvas, at their authored scale, until out of shot.
import { CanvasTexture, LinearFilter, Matrix4, MirroredRepeatWrapping, Vector2, Vector3 } from 'three'
import { WorldAssets, coastalRenderer } from '../world/assets.mjs'
import { CoastRenderer, coastalAssetURLs, coastalClouds, coastalObjects, coastalScene } from '../world/coastal.mjs'
import { projection, canvasSize } from '../world/projection.mjs'
import { departureFiles, departureFrame } from '../between-worlds/departure.mjs'
import { PX_PER_M } from '../between-worlds/world.mjs'
import { loadHeadings, ignitionFrames } from './coast-car.mjs'
import { low, bay } from './route.mjs'
import { boardwalk } from './boardwalk.mjs'
import { between, blend, coastAt, origin, swap, travelTime } from './coast-route.mjs'
import { arrivalAt, cue, logX, pickupTimeline, shoreLife } from './coast-home.mjs'
import { sandDrawing, brakingSand } from './coast-sand.mjs'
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

export async function loadCoast(canvas,intro,signal,chrome,from) {
  const assets = new WorldAssets({signal})
  signal.addEventListener('abort',()=>assets.dispose(),{once:true})
  const [M,sea,graphite,dog,traversal,up,down,expression] = await Promise.all([source+'manifest.json',
    ...['coastal','graphite','dog','traversal','mantle-up','mantle-down','expression'].map(folder=>root+folder+'/manifest.json')]
    .map(file=>assets.manifest(file)))
  const sheets = {graphite,dog,traversal,up,down,sea,expression}
  const coast = coastalRenderer(CoastRenderer,sea,coastalAssetURLs(sea,root+'coastal/'),assets)
  const images = {}
  const files = ['nature/grass-light.webp','nature/rocks-light.webp','nature/boulder-light.webp',
    'ambient/cloud-small-light.webp','ambient/cloud-large-light.webp']
  const load = (dir,file) => assets.image(dir+file).then(image=>{ images[file] = image })
  const [frames,headings] = await Promise.all([beachFrames(signal,sheets),loadHeadings(signal),
    coast.ensure('light'),...files.map(f=>load(root,f)),
    ...departureFiles(M).map(f=>load(source+'assets/',f))])
  assets.live()
  const sand = sandDrawing()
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
  let life = shoreLife(sheets,layout,from)
  let take = null, braking = null
  function reset() { take = null; braking = null }
  function explore(time) {
    take = cue(life,time,canvas.parentElement.clientWidth,M,T)
    braking = brakingSand(take.arrival)
  }
  const scale = M.siteScale, ppm = PX_PER_M*scale
  const point = new Vector3()
  const clock = intro.querySelector('time')
  const format = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles', hour:'numeric', minute:'2-digit', second:'2-digit', hour12:true,
  })
  let epoch = Date.now(), second = -1
  let width=0, height=0, view, offset=0, lastWater=-1, hidden=false
  const uniforms = {
    props:uniform(props), surf:uniform(texture), invView:uniform(new Matrix4()), home:uniform(new Vector2()),
    wash:uniform(0), depthMix:uniform(0), hero:uniform(0), pencil:uniform(0), lift:uniform(0), reframe:uniform(0), screenH:uniform(0),
  }
  function sample(seconds) {
    if (!take && layout!==canvas.parentElement.clientWidth) {
      layout = canvas.parentElement.clientWidth
      life = shoreLife(sheets,layout,from)
    }
    const end = take ? take.start+travelTime : Infinity
    const time = Math.min(end,Math.max(0,seconds))
    const drive = take ? time-take.start : -1
    const shot = coastAt(Math.max(0,drive))
    const now = (take?.time ?? 0)+time
    const ben = !take ? life.ben(time) : time<take.exit.end ? take.exit.at(time) : null
    const andy = take ? take.ride.at(time) : life.andy(time)
    return { ...shot,time,drive,home:!take,ben,andy,mesh:!!take && time>=take.start+swap,
      done:time>=end,index:0,life:now,ignition:take ? time-take.ignition : -1,fidelity:shot.colour }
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
    coast.background(waves,'light',time,{ridge:true,ground:true},.25,view)
    waves.translate(-view.x,0)
    waves.strokeStyle='rgba(104,104,104,.42)'
    waves.setLineDash([1.3,5.5])
    for(let i=0;i<18;i++){
      const x = (i*.618%1)*width, y = 368+i%4*18+2*Math.sin(.8*time+i)
      waves.beginPath();waves.moveTo(x,y);waves.quadraticCurveTo(x+33,y+4,x+66,y);waves.stroke()
    }
    waves.setLineDash([])
    texture.needsUpdate = true
  }

  // Homogeneous w is 1 in the elevation, depth / pivotDistance in the chase.
  // The axle centre stays registered while the lens gains perspective.
  function project(camera,shot,target) {
    resize(target)
    if (!view) return
    if (shot.drive===undefined) {
      // A skip can reach the city before the last coast frame was drawn.
      uniforms.wash.value = uniforms.hero.value = uniforms.depthMix.value = uniforms.reframe.value = 1
      uniforms.pencil.value = 0
      if (!hidden) { hidden=true; chrome(true) }
      if (!canvas.hidden) { canvas.hidden=true; intro.style.opacity='0' }
      return
    }
    const { drive,car,swing } = shot
    offset = take ? logX(width)+take.stop-width/2 : 0
    uniforms.home.value.set(width/ppm,origin-offset/ppm)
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
      const x = 2*(offset-pan+(shot.sand.sway ?? 0))/width*(1-between(drive,swap,4.96))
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
    if (swing<.86) foam(shot.life)
    paint(camera,shot)
  }

  function departure(shot,x,y) {
    g.save()
    if (shot.drive>=.46) {
      const k = scale*shot.sand.zoom
      g.translate(x,y);g.scale(k,k)
      headings.draw(g,shot)
      g.restore()
      return
    }
    const ms = shot.ignition>=0 ? T.ignitionStart+shot.ignition*1000 :
      Math.max(T.walkMs,(shot.time-take.approach)*1000)
    const frame = departureFrame(M,T,ms,shot.distance*PX_PER_M)
    g.translate(x,y);g.scale(scale,scale);g.translate(-171,-M.groundAnchor[1])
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
    g.drawImage(f.image,-f.anchor.x,-f.anchor.y)
    g.restore()
  }
  function arrival(shot) {
    const x = logX(width), y = height*.88
    if (take) {
      const car = arrivalAt(take.arrival,shot.time)
      const frame = departureFrame(M,T,T.ignitionStart,car.distance/scale)
      g.save()
      g.translate(x+take.stop,y)
      braking(g,shot.time)
      g.translate(car.gap,0)
      g.scale(scale,scale)
      g.translate(-171,-M.groundAnchor[1])
      engine.draw(g,{wheel:frame.wheel},T.ignitionStart,car)
      g.restore()
    }
    g.save()
    g.translate(x+shot.ben.x,y+shot.ben.y)
    actor(shot.ben)
    g.restore()
  }
  function paint(camera,shot) {
    const {drive,life:time,swing} = shot
    const fade = between(drive,-.63,2.22)
    if (fade<1 && second!==Math.floor(time)) {
      second = Math.floor(time)
      if (!second) epoch = Date.now()
      clock.textContent = format.format(epoch+1000*second).toLowerCase()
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
    g.clearRect(0,0,width,height)
    g.imageSmoothingQuality='high'
    // The camera sees small paper props on the foreshore. Project their
    // ground anchors, retaining the same scale in both axes.
    function at(px,py,z,draw) {
      const k0 = uniforms.reframe.value
      if (!k0) {
        g.save();g.translate(px,.88*height-py);draw();g.restore()
        return
      }
      const worldX = origin+(px-width/2-offset)/ppm, worldY = low+py/ppm
      point.set(worldX,worldY,z).project(camera)
      const x = (1+point.x)*width/2, y = (1-point.y)*height/2
      const screenX = blend(px,x,k0)
      if (point.z>1 || point.z< -1 || screenX< -270 || screenX>width+270) return
      const k = (point.set(worldX,worldY+1,z).project(camera).y*height/2+y-height/2)/ppm
      if (k<=0) return
      const size = blend(1,k,k0)
      g.save();g.translate(screenX,blend(.88*height-py,y,k0));g.scale(size,size);draw();g.restore()
    }
    for (const [name,x,y,h] of coastalClouds) at(width*x/900,490-y,-54,()=>{
      const im = images['ambient/'+name+'-light.webp'], w = h*im.width/im.height
      g.globalAlpha = .68;g.drawImage(im,-w/2,-h,w,h)
    })
    for (let i=0;i<2;i++) {
      const x = (width*(.54+i*.116)+time*(5+i*1.3)+112)%(width+224)-112
      at(x,404-54*i+4*Math.sin(time+i),-48,()=>{
        coast.gull(g,'light',{x:0,y:0,flip:false},time+i)
      })
      const flight = between(drive,-1.23,1.48)
      at(x-47+flight*17,430-52*i+10*Math.sin(time+i),-49,()=>{
        if (flight>.5) coast.gull(g,'light',{x:0,y:0,flip:false},time+i+.56)
        g.save();g.scale(1-flight,1-flight)
        g.strokeStyle='#999';g.lineWidth=1
        for(let n=0;n<3;n++){g.rotate(Math.PI/3);g.beginPath();g.moveTo(0,-4);g.lineTo(0,4);g.stroke()}
        g.restore()
      })
    }
    for(const [name,x,,h,alpha,flip] of [...coastalScene.ground,...coastalObjects]){
      at(name==='driftwood' ? logX(width) : x/900*width,0,shore,()=>{
        if(name==='coast-grass') coast.grass(g,'light',0,0,h,alpha,flip,time,.25)
        else if(name==='driftwood') coast.log(g,'light',[name,0,0,h,alpha,flip])
        else {
          const im = images['nature/'+name+'-light.webp'], w = h*im.width/im.height
          g.globalAlpha = alpha;g.drawImage(im,-w/2,-h,w,h)
        }
      })
    }
    if (shot.andy) at(logX(width)+shot.andy.x,-shot.andy.y,shore+.13,()=>actor(shot.andy))
    sand.paint(g,camera,shot,width,height,false)
    if (mesh) props.needsUpdate = true
    if (g !== glass) {
      glass.setTransform(canvas.width/width,0,0,canvas.height/height,0,0)
      glass.clearRect(0,0,width,height)
    }
    g = glass
    g.imageSmoothingQuality='high'
    if (shot.ben) arrival(shot)
    else if (!mesh) {
      point.set(shot.car.x,low,shot.car.z).project(camera)
      departure(shot,(1+point.x)*width/2,(1-point.y)*height/2)
    }
    sand.paint(g,camera,shot,width,height,true)
  }
  function dispose() {
    reset()
    assets.dispose()
    frames.dispose()
    headings.dispose()
    engine.dispose()
    sand.dispose()
    texture.dispose(); props.dispose()
    scenery.width = scenery.height = 0
    canvas.width=canvas.height=water.width=water.height=0
    chrome(false)
  }
  return { sample,project,uniforms,shader,boardwalk,dispose,reset,explore,
    arrivalSpin:coastAt(travelTime).car.wheelSpin,
    get start() { return take?.start }, get duration() { return take && take.start+travelTime },
    get startTime() { return take?.time ?? 0 },
    get cues() { return take?.cues } }
}

const shader = /* glsl */ `
  ${inkFunctions}
  uniform mat4 invView;
  uniform sampler2D surf, props;
  uniform vec2 home;
  uniform float depthMix, wash, hero, pencil, lift, reframe, screenH;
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
  // Camera-relative graphite on the actual mesh. Keep the window wash,
  // dark tyres and pencil grain as the car leaves the illustrated beach.
  float drawing(vec2 uv) {
    vec4 sampleN = texture2D(normals,uv);
    if (sampleN.a<.79 || sampleN.a>.99) return .67;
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
    return v;
  }
  void main() {
    // The paper beach is a plane in world space that falls away to the bay.
    // At zero perspective it projects to the exact height of Home's waves.
    vec3 coast = paper;
    float beachY = 0.;
    if (depthMix<.86) {
      vec3 o = unprojectPoint(-1.), v = unprojectPoint(1.)-o;
      float slope = .094*(1.-depthMix);
      float denom = v.y+slope*v.z;
      float t = (${low}-o.y+slope*(${shore}-o.z))/denom;
      vec3 p = o+t*v;
      float y = (${shore}-p.z)*(.094+lift)*${PX_PER_M*.5};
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
    bool car = d<1. && tag>.79;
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
      bool strand = reframe<1. && beachY>0. && unprojectPoint(2.*d-1.).x>121.;
      float outline = smoothstep(.0,.035,depthMix);
      float fill = smoothstep(.016,.14,depthMix);
      painted = strand ? coast : mix(paper,colour,max(outline*line,fill));
    } else if (!car) {
      // Finish lifting the wave marks before colouring in the bay.
      painted = depthMix<.42 ? mix(coast,paper,smoothstep(.14,.42,depthMix))
        : mix(paper,colour,smoothstep(.42,.8,depthMix));
    }
    if (depthMix<.93 && !car) {
      vec4 art = texture2D(props,st);
      painted = mix(painted,art.rgb,art.a);
    }
    gl_FragColor = vec4(painted,1.);
  }
`
