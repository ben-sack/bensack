import * as THREE from 'three'
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { CAR_COLORS } from '../graphite-city/surfaces.mjs'
import { VEHICLES, paintFor, specFor } from '../graphite-city/vehicles.mjs'
import { surfaceGeometry } from '../graphite-city/graphite.mjs'
import { createFrame } from '../graphite-sound/model.mjs'
import { animeAudio } from './audio.mjs'
import { prepareOcean } from './ocean/load.mjs'
import { installBay } from './ocean/bay.mjs'
import { buildMap } from './map.mjs'
import { extensions, details, batch } from './districts.mjs'
import { localTrain, trainPose } from './rail.mjs'
import { flyView, loopLength, lapSeconds, parking, road, views } from './route.mjs'
import { vertex, fragment, screen, outline } from './ink.mjs'
import { attitude, createDrive, follow, ground, kerbs, openClear, telemetry } from './drive.mjs'
import { streetPlan } from './sidewalks.mjs'
import { createOffer, door, edgeFade, runoutBounds } from './edges.mjs'
import { blendRig } from './coast-exit.mjs'
import { laneZ } from './coast-route.mjs'
import { buildLife, traffic, flight } from './life.mjs'
import { installFleet } from './fleet.mjs'
import { lineup, trafficViews } from './vehicles.mjs'
import { tourAt, endTime, legs, anchors, highlightsAt, highlightLegs, highlightEnd, nearbyPanel, trafficTime } from './tour.mjs'
import { stops, coastPanels, highlights } from './tour-content.mjs'
import { WorldAssets } from '../world/assets.mjs'
import { loadPanels, panelArt, panelSides, pickPanel, panelFrame, reprintPanel } from './panels.mjs'
import { lettering } from './lettering.mjs'
import { lightingAt, paintSky, palettes, presets } from './sky.mjs'

const car = VEHICLES['993-turbo']
const silver = paintFor(car, 'arctic-silver')
const parts = { body: 1, glass: 2, chrome: 3, lens: 4, lights: 4, rim: 5, trim: 6, rubber: 6, black: 6, plate: 7 }
const uniform = value => ({ value })
const depthTarget = (w, h, count) => new THREE.WebGLRenderTarget(w, h, {
  count, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthTexture: new THREE.DepthTexture(w, h),
})

function release(group) {
  group.traverse(o => {
    if (!o.isMesh) return
    if (o.isInstancedMesh) o.dispose()
    o.geometry.dispose()
    o.material.dispose()
  })
}

// Tour, drive and district review share a single clock and render pipeline.
function fetchCity(model,signal) {
  async function fetchAsset(file) {
    const res = await fetch(model+file,{signal})
    if (!res.ok) throw Error('993 '+file+' '+res.status)
    return res
  }
  return Promise.all([fetchAsset('car.glb').then(r=>r.arrayBuffer()),fetchAsset('manifest.json').then(r=>r.json())])
}

/**
 * Explore: start the city's network work (the 993 model and the panel art)
 * alongside the coast, instead of after it. Pass the result as `early`.
 * @param {AbortSignal} signal
 * @param {ReturnType<typeof import('./plate.mjs').plateCandidate>} [plate]
 */
export function prefetchCity(signal,plate) {
  const quiet = promise => { promise.catch(()=>{}); return promise }
  return {
    model:quiet(fetchCity(plate?.model ?? car.asset,signal)),
    // The boards' marks; the car's side render follows the arrival (load).
    panels:quiet(panelArt(signal,plate?.drawings,false)),
  }
}

/** @param {{ sound?: import('../useCarSound').CarSound | null, embedded?: boolean, prototype?: ReturnType<typeof import('./prototype.mjs').createPrototype>,
 *    coast?: Awaited<ReturnType<typeof import('./coast.mjs').loadCoast>>,
 *    plate?: ReturnType<typeof import('./plate.mjs').plateCandidate>,
 *    early?: ReturnType<typeof prefetchCity>, edges?: boolean }} [options] */
export function createView(canvas, onStatus, onUpdate, options = {}) {
  const { sound = null, embedded = false, prototype = null, coast = null } = options
  // City edges candidate (edges-gate.mjs): the door home and the paper edges.
  const edges = !!coast && !!options.edges
  const offering = edges ? createOffer() : null
  let away = ''
  // The way out: seconds into it, the driver's last shot (blended from),
  // whether it began on the paper at a far edge, and a start held for packs.
  let chaseClear
  let exitU = 0, exitFrom = null, exitPaper = false, exitWaiting = false, exitDone = false, exitLength = 0
  const sequence = coast ?? prototype
  const routeLegs = coast ? highlightLegs : legs, routeEnd = coast ? highlightEnd : endTime
  const cards = coast ? highlights : stops
  const inSequence = () => mode==='coast' || mode==='prototype'
  const renderer = new THREE.WebGLRenderer({ canvas, alpha:embedded, powerPreference: 'high-performance' })
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(54, 1, .1, 175)
  const page = new THREE.Scene(), flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const draw = depthTarget(1, 1, prototype ? 3 : 2), shadow = depthTarget(2048, 2048, 1)
  shadow.texture.format = THREE.RedFormat
  shadow.depthTexture.compareFunction = THREE.LessEqualCompare
  shadow.depthTexture.minFilter = shadow.depthTexture.magFilter = THREE.LinearFilter
  const inked = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false })
  const aa = new THREE.Scene()
  const radius = coast ? 96 : 52
  const fromSun = new THREE.OrthographicCamera(-radius, radius, radius, -radius, .1, 184)
  const depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide, colorWrite: false })
  const sun = new THREE.Vector3(), centre = new THREE.Vector3(-28,2,1)
  let shadowMix = -1
  const skies = Object.values(palettes).map(p => {
    const map = new THREE.CanvasTexture(paintSky(p))
    map.wrapS = THREE.RepeatWrapping
    map.minFilter = THREE.LinearFilter
    map.generateMipmaps = false
    return map
  })
  const letters = new THREE.CanvasTexture(lettering())
  const panels = new THREE.CanvasTexture(document.createElement('canvas'))
  panels.anisotropy = letters.anisotropy = 4
  const palette = {
    light: uniform(null), shade: uniform(null), bounce: uniform(null), asphalt: uniform(null),
    mist: uniform(null), ink: uniform(null), haze: uniform(0), glow: uniform(0),
  }
  const common = {
    ...palette, clock: uniform(0), panels: uniform(panels), letters: uniform(letters), shadows: uniform(shadow.depthTexture), sun: uniform(sun),
    sunVP: uniform(new THREE.Matrix4()),
    toCar: uniform(new THREE.Matrix4()),
    // City edges candidate: shared with the coast's paper fade.
    ...(coast ? { edgeLine:coast.uniforms.edgeLine, edgeCut:uniform(1e5) } : {}),
  }
  const post = {
    ...coast?.uniforms,
    ...(prototype ? { ...prototype.uniforms, fills: uniform(draw.textures[2]) } : {}),
    ink: palette.ink, haze: palette.haze, weights: uniform(null), timeOfDay: uniform(0),
    daySky: uniform(skies[0]), duskSky: uniform(skies[1]), nightSky: uniform(skies[2]), art: uniform(draw.textures[0]),
    normals: uniform(draw.textures[1]), depth: uniform(draw.depthTexture),
    lensShift: uniform(new THREE.Vector2()), cameraBasis: uniform(new THREE.Matrix3()), pixel: uniform(new THREE.Vector2()), lens: uniform(new THREE.Vector2()),
  }
  page.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: post, vertexShader: screen, fragmentShader: sequence?.shader ?? outline, depthTest: false, depthWrite: false,
  })))
  // Keep the compositor layer live from the first warm draw. Creating a
  // CSS clip on a dormant canvas during the turn stalls Metal on first use.
  const reveal = uniform(embedded ? 0 : 1)
  const transition = /* glsl */ `
    #define main antialias
    ${FXAAShader.fragmentShader}
    #undef main
    uniform float reveal;
    void main() {
      antialias();
      float aspect = resolution.y/resolution.x;
      vec2 p = (vUv-vec2(.5,.35))*vec2(aspect,1.);
      float edge = length(p)-reveal*length(vec2(aspect*.5,.65));
      float mask = 1.-smoothstep(-.002,.002,edge);
      if (reveal<=0.) mask = 0.;
      if (reveal>=1.) mask = 1.;
      gl_FragColor = vec4(gl_FragColor.rgb*mask,mask);
    }
  `
  aa.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    ...FXAAShader, fragmentShader: embedded ? transition : FXAAShader.fragmentShader,
    uniforms: { tDiffuse: uniform(inked.texture), resolution: post.pixel, reveal },
    depthTest: false, depthWrite: false,
  })))
  function material(name) {
    const color = name === 'body' ? silver.color : CAR_COLORS[name]
    return new THREE.ShaderMaterial({
      uniforms: { ...common, part: uniform(name ? parts[name] : 0), carColor: uniform(color ?? [0,0,0]) },
      defines: prototype ? { PROTOTYPE: 1 } : coast ? { COAST: 1 } : {},
      vertexShader: vertex, fragmentShader: fragment, side: name ? THREE.FrontSide : THREE.DoubleSide,
    })
  }
  const ctl = new AbortController()
  let ready = false, disposed = false, lost = false, renderMs = 0
  const batches = [], frustum = new THREE.Frustum(), vp = new THREE.Matrix4()
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  const ocean = coast ? coast.ocean : embedded || prototype ? null : prepareOcean(ctl.signal,true)
  let bay = null
  if (!coast && ocean) ocean.start().then(() => {
    // The standalone lab can be paused on a still when the worker finishes.
    if (!playing && active()) frame()
  })
  let cam = 'street', district = 'hill', timeOfDay = 0, painted = -1
  let progress = 0, playing = false, previous = null, raf = 0
  let mode = 'review', route = tourAt(0), elapsed = 0, lastUI = ''
  let vehicle, body, drive, spec, triangles = 0, bytes = 0
  let manual = embedded, audioMs = 0, currentRig, driveStarted = -Infinity, offerStarted = -Infinity
  // The coast's end of tour stays live: clock, traffic, sound and a camera
  // easing into the chase until the visitor chooses what to do next.
  const liveOffer = () => !!coast && mode==='offer' && !reduced.matches
  const offerSeconds = () => Math.max(0,(audioMs-offerStarted)/1000)
  const sf = createFrame()
  // Reading freezes the car until the next live frame. A user pause, including
  // opening a panel while already paused, must still silence both buses.
  let readingFromPlay = false
  const interactiveHold = () => readingFromPlay || mode==='offer' || (mode==='tour' && reduced.matches)
  const silence = (interactive = false) => {
    if (sound) { sf.playing = false; sf.reduced = reduced.matches; sound.frame(sf,interactive) }
  }
  const wheels = [], birds = []
  let cableCar, train, admit, updateFleet
  const study = process.env.NODE_ENV !== 'production' && !embedded && !sequence
    ? new URLSearchParams(location.search).get('fleet') : null
  const fleet = study!==null && !Object.hasOwn(trafficViews,study) ? lineup(study) : null
  const streetReview = () => mode==='review' && cam==='street' && district==='hill'
  const showingFleet = () => !!fleet && streetReview()
  // Both the collision hulls and visible fleet inherit the arrival clocks.
  const vehicleTime = i => mode==='drive' || mode==='exit' ? drive.times[i]
    : coast ? trafficTime(i,mode==='coast' ? 0 : route.time+(mode==='offer' ? offerSeconds() : 0)) : elapsed

  const parked = { ...parking, y:road(parking.z), yaw:0, steer:0, wheelSpin:0, speed:0, throttle:0, slip:0 }
  const carState = () => mode==='review' ? (showingFleet() ? { ...parked, ...fleet.hero } : parked) : mode==='drive' || (mode==='exit' && exitWaiting) ? drive.s : route.car
  function report() {
    const index = route.index, quiet = reduced.matches
    const near = coast && mode==='drive' ? nearbyPanel(drive.s) : -1
    const holding = !!coast && mode==='tour' && route.holding
    const reversing = mode==='drive' && drive.s.reversing
    const key = [mode,index,playing,quiet,route.home,near,holding,reversing,away,exitDone,mode==='exit' && route.copy>0].join()
    if (key===lastUI) return
    lastUI = key
    onUpdate({ mode:inSequence() || mode==='exit' ? 'review' : mode,home:!!route.home,playing,quiet,index,holding,
      stop:cards[index],total:cards.length,near:coastPanels[near],reversing,
      ...(edges ? { away:mode==='drive' ? away : mode==='exit' ? (exitDone ? 'home' : route.copy>0 ? 'returning' : 'leaving') : '' } : {}) })
  }
  function project() {
    const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight)
    const ratio = Math.min(2, Math.sqrt(1720000 / (w * h)))
    const width = Math.round(w * ratio), height = Math.round(h * ratio)
    if (draw.width !== width || draw.height !== height) {
      renderer.setSize(width, height, false)
      draw.setSize(width, height)
      // The flat opening samples depth before the next city draw. Allocate
      // its attachments together to avoid reusing the old depth dimensions.
      if (coast && ready) renderer.initRenderTarget(draw)
      inked.setSize(width, height)
    }
    camera.aspect = w / h
    post.pixel.value.set(1 / canvas.width, 1 / canvas.height)
  }
  let reading = false
  const layout = { x:0, y:0, zoom:1 }
  function pose() {
    const trafficRig = streetReview() && Object.hasOwn(trafficViews,study) ? trafficViews[study] : null
    currentRig = trafficRig ? trafficRig : showingFleet() ? fleet.rig : mode==='review'
      ? cam==='fly' ? flyView(progress*loopLength) : views[cam==='street'?district:cam]
      : mode==='drive' ? follow(drive.s,reduced.matches,coast ? route : null,(audioMs-driveStarted)/1000,chaseClear)
      : coast && mode==='offer' ? follow(route.car,reduced.matches,route,offerSeconds())
      : mode==='exit' ? (exitWaiting ? follow(drive.s,reduced.matches,null,0,chaseClear) : exitPaper ? route.rig : blendRig(exitFrom,route.rig,exitU/1.1))
      : route.rig
    const { eye,aim,fov } = currentRig
    let tan = Math.tan(fov * Math.PI / 360) * Math.max(1, 1.63 / camera.aspect)
    // Keep the chase direction. Shift the optical centre for the stop and
    // use the same projection for the sky, raycasts and the shot itself.
    if (coast) {
      const release = mode==='drive' ? 1-THREE.MathUtils.smoothstep(audioMs-driveStarted,0,900)
        : coast && mode==='offer' ? 1-THREE.MathUtils.smoothstep(audioMs-offerStarted,0,900) : 1
      const fit = reading && (mode!=='tour' || !route.holding)
      const amount = fit ? 1 : (route.framing ?? 0)*release
      if (amount) {
        const w = Math.max(1,canvas.clientWidth), h = Math.max(1,canvas.clientHeight)
        panelFrame(w,h,layout,fit)
        tan *= 1+(layout.zoom-1)*amount
        camera.setViewOffset(w,h,layout.x*amount,layout.y*amount,w,h)
        post.lensShift.value.set(2*layout.x*amount/w,-2*layout.y*amount/h)
      } else if (camera.view?.enabled) {
        camera.clearViewOffset()
        post.lensShift.value.set(0,0)
      }
    }
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(tan))
    camera.position.set(...eye)
    camera.lookAt(...aim)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    prototype?.project(camera,route.car)
    // Before the hand-over (review mode, warming up) the coast must not touch
    // Home's intro or chrome: Home is still the visible page.
    coast?.project(camera,route,canvas,mode!=='review')
    post.cameraBasis.value.setFromMatrix4(camera.matrixWorld)
    post.lens.value.set(tan * camera.aspect, tan)
    frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
  }
  let following = false
  const shadowCentre = new THREE.Vector3()
  function applyLight() {
    // Shift coverage from the beach to the pier, then follow the car
    // through the outlying streets once the driver takes over.
    const mix = coast && mode!=='coast' ? THREE.MathUtils.smoothstep(audioMs/1000-coast.duration,0,routeLegs[0].arrive) : 0
    if (painted===timeOfDay && shadowMix===mix && mode!=='drive' && !following) return
    shadowMix = mix
    if (coast) centre.set(65-93*mix,2*mix,-16+17*mix)
    following = mode==='drive'
    if (painted!==timeOfDay) {
      const p = lightingAt(timeOfDay)
      for (const k of Object.keys(palette)) palette[k].value = p[k]
      post.weights.value = p.weights
      post.timeOfDay.value = timeOfDay
      sun.fromArray(p.sun).normalize()
    }
    shadowCentre.copy(centre)
    if (following) shadowCentre.lerp(vehicle.position,coast ? THREE.MathUtils.smoothstep(audioMs-driveStarted,0,1080) : 1)
    // Snap the tracking light in texel space to prevent shadow shimmer.
    fromSun.position.copy(shadowCentre).addScaledVector(sun,92)
    fromSun.lookAt(shadowCentre)
    fromSun.updateMatrixWorld()
    const projection = fromSun.projectionMatrix
    for (const i of [12,13]) {
      const offset = fromSun.matrixWorldInverse.elements[i]/radius
      projection.elements[i] = following ? Math.round(offset*1024)/1024-offset : 0
    }
    common.sunVP.value.multiplyMatrices(projection, fromSun.matrixWorldInverse)
    painted = timeOfDay
  }
  function place(mesh,p) {
    mesh.position.set(p.x,p.y,p.z)
    mesh.rotation.set(p.pitch??0,p.yaw,0)
  }
  function animate(warm) {
    common.clock.value = elapsed
    const s = carState()
    if (mode==='review') place(vehicle,s)
    else place(vehicle,{ ...s,...attitude(s) })
    const ride = mode==='drive' ? drive.ride : null
    if (coast) body.position.y = car.pivot+(s.heave ?? 0)+(ride?.lift ?? 0)
    body.rotation.set((s.pitch && mode!=='review' ? s.pitch : 0)+(ride?.pitch ?? 0),0,(s.roll ?? 0)+(ride?.roll ?? 0),'YXZ')
    for (const { node,rate,front,y } of wheels) {
      if (drive.ride) node.position.y = y+(ride?.wheels[node.name] ?? 0)
      const spin = !front && s.rearSpin!=null ? s.rearSpin : s.wheelSpin*rate
      node.rotation.set(spin,front ? s.steer : 0,0,'YXZ')
    }
    vehicle.updateMatrixWorld()
    common.toCar.value.copy(vehicle.matrixWorld).invert()
    cableCar.visible = warm || !showingFleet()
    place(cableCar,traffic[0](vehicleTime(0)))
    updateFleet(vehicleTime,!warm && showingFleet(),warm)
    place(train,trainPose(elapsed))
    birds.forEach((mesh,i)=>place(mesh,flight(i,prototype ? elapsed+4.55 : elapsed)))
  }
  function render(warm = false) {
    const start = performance.now()
    animate(warm)
    applyLight()
    pose()
    if (edges) {
      const u = coast.uniforms, s = carState()
      const f = mode==='drive' || mode==='exit' ? edgeFade(s.x,s.z) : null
      // On the way out the drawing returns behind the car as it leaves the
      // city; from a far edge it draws itself back in, at the door, first.
      const leaving = mode==='exit' && !exitWaiting
      if (f && leaving) f.k *= 1-THREE.MathUtils.smoothstep(s.x,door.x+4,door.x+24)
      const paperIn = leaving && exitPaper ? 1-THREE.MathUtils.smoothstep(exitU,.2,1.4) : 0
      u.edgeAll.value = paperIn ? 24*paperIn-12 : 0
      u.edgeK.value = paperIn ? 1 : f ? f.k : 0
      common.edgeCut.value = !paperIn && f?.k ? 10-f.shift : 1e5
      if (paperIn) { u.edgeLine.value.set(0,0,0); u.edgeSky.value = 0; u.edgeShift.value = 0; u.edgeDoor.value = 0; u.edgeDeep.value = 0 }
      else
      if (f) {
        u.edgeLine.value.set(f.nx,f.nz,f.c); u.edgeDoor.value = +f.door
        u.edgeSky.value = f.sky; u.edgeShift.value = f.shift; u.edgeY.value = ground(s.x,s.z)
        u.edgeDeep.value = f.deep; u.edgeCar.value.set(s.x,s.z,s.yaw)
        // The coast stops tracking the lens once the city shows; the fade
        // reads world positions through this same matrix.
        if (f.k>0) u.invView.value.multiplyMatrices(camera.matrixWorld,camera.projectionMatrixInverse)
      }
    }
    bay?.update(warm,reduced.matches,playing)
    // Warm every pass once, then skip the hidden city while the coast is flat.
    if (warm || (mode!=='coast' && !(mode==='exit' && !exitWaiting)) || route.mesh) {
      if (!warm && mode==='drive') admit()
      for (const mesh of batches) mesh.visible = true
      scene.overrideMaterial = depth
      renderer.setRenderTarget(shadow)
      renderer.render(scene, fromSun)
      scene.overrideMaterial = null
      for (const mesh of batches) mesh.visible = warm || frustum.intersectsBox(mesh.geometry.boundingBox)
      renderer.setRenderTarget(draw)
      renderer.render(scene, camera)
    }
    renderer.setRenderTarget(inked)
    renderer.render(page, flat)
    renderer.setRenderTarget(null)
    renderer.render(aa, flat)
    if (!manual && sound && !route.home && (mode==='drive' || mode==='tour' || mode==='offer' || mode==='exit' || sequence)) {
      const s = carState()
      animeAudio(sf,{...s,y:vehicle.position.y},currentRig,camera.aspect,audioMs,playing,reduced.matches)
      if (inSequence()) sf.fidelity = route.fidelity
      if (mode==='coast') sf.ignition = route.ignition
      if (playing) readingFromPlay = false
      sound.frame(sf,!playing && interactiveHold())
    }
    renderMs = performance.now() - start
  }
  const active = () => ready && !disposed && !document.hidden && !lost
  function frame() {
    if (active()) render()
  }
  function setRoute(seconds) {
    route = coast ? highlightsAt(seconds,reduced.matches) : tourAt(seconds,reduced.matches)
    if (coast) {
      route.car.wheelSpin = coast.arrivalSpin+(route.distance-routeLegs[0].from)/.322
      elapsed = coast.startTime+coast.duration+route.time
    } else if (!reduced.matches) elapsed = route.time
    audioMs = ((coast?.duration ?? 0)+route.time)*1000
    const ended = route.done && mode!=='offer'
    mode = route.done ? 'offer' : 'tour'
    timeOfDay = route.timeOfDay
    if (ended) offerStarted = audioMs
    if (route.done && liveOffer()) playing = true
    else if (route.done || reduced.matches) { playing = false; silence(true) }
    report()
  }
  function setSequence(seconds) {
    mode = coast ? 'coast' : 'prototype'
    route = sequence.sample(seconds)
    if (coast) {
      if (route.done) return setRoute(reduced.matches ? routeLegs[0].arrive : seconds-route.time)
      timeOfDay = 0
    }
    elapsed = route.life
    audioMs = route.time*1000
    if (route.done) playing = false
    report()
  }
  // The way out holds the car at the door, engine running, until the
  // east-facing packs are in; then its clock runs to Home's frame.
  function startExit() {
    exitWaiting = false
    const s = drive.s
    const from = exitPaper ? { x:door.x+1,z:laneZ,yaw:Math.PI/2,speed:0,wheelSpin:s.wheelSpin }
      : { x:s.x,z:s.z,yaw:s.yaw,speed:Math.max(0,s.vx),wheelSpin:s.wheelSpin }
    exitFrom = currentRig
    const plan = coast.homeward.begin(from,elapsed)
    if (!plan) { exitDone = true; playing = false; report(); return }
    exitLength = plan.duration
    setExit(0)
  }
  function setExit(u) {
    exitU = u
    route = coast.homeward.at(u)
    elapsed = route.life
    if (route.done && !exitDone) { exitDone = true; playing = false; silence() }
    report()
  }
  function tick(now) {
    raf = 0
    if (!active() || !playing) return
    const dt = previous===null ? 0 : Math.min(.1,(now-previous)/1000)
    previous = now
    if (inSequence()) {
      // The coast may hold its opening at the launch while the packs load.
      const next = coast ? coast.advance(route.time,dt) : route.time+dt
      if (next===null) return command('tour')
      setSequence(next)
    } else if (mode==='tour') setRoute(route.time+dt)
    else if (mode==='exit') {
      audioMs += dt*1000
      if (exitWaiting) {
        if (coast.homeward.failed) { exitWaiting = false; exitDone = true; playing = false; report(); return }
        if (coast.homeward.ready) startExit()
      } else setExit(exitU+dt)
    }
    else if (mode==='offer') { audioMs += dt*1000; elapsed += dt }
    else {
      if (!reduced.matches || mode==='review') elapsed += dt
      if (mode==='drive') {
        audioMs += dt*1000
        drive.step(dt,reduced.matches)
        if (offering) away = offering.step(drive.s,dt)
        if (coast) report()
      }
      if (mode==='review' && cam==='fly') progress = (progress+dt/lapSeconds)%1
    }
    render()
    if (playing) raf = requestAnimationFrame(tick)
  }
  function schedule() {
    previous = null
    if (raf) cancelAnimationFrame(raf)
    raf = !manual && active() && playing ? requestAnimationFrame(tick) : 0
  }
  function play(value) {
    if (inSequence() && value && route.done) setSequence(0)
    playing = value && (mode!=='offer' || liveOffer()) && !(mode==='tour' && reduced.matches)
    if (!playing) { drive?.clear(); if (!manual) silence(interactiveHold()) }
    schedule()
    report()
  }
  function command(action) {
    // Development: every command with its caller, for interaction diagnostics.
    if (process.env.NODE_ENV !== 'production' && typeof window !== 'undefined') {
      const trace = window.__viewCommands ??= []
      trace.push({ action, mode, t: Math.round(performance.now()), from: (new Error().stack || '').split('\n').slice(2, 6).join(' | ') })
      if (trace.length > 60) trace.shift()
    }
    drive?.clear()
    if (offering && action!=="pause" && action!=="home" && action!=="stay") { offering.reset(); away = "" }
    if (coast && action==='explore') {
      if (!ready || !route.home) return
      ocean?.start()
      coast.explore(route.time)
      sound?.setMarkers(coast.cues)
      playing = true
      setSequence(0)
    } else if (prototype || (coast && (action==='coast' || action==='replay'))) {
      if (coast) { silence(); coast.reset() }
      prototype?.select(action)
      playing = action==='replay' || !reduced.matches
      setSequence(0)
    } else if (action==='tour') {
      playing = !reduced.matches
      elapsed = 0
      setRoute(reduced.matches ? routeLegs[0].arrive : 0)
    } else if (action==='drive') {
      manual = false
      if (coast) {
        // Take over in place, even halfway round a bend. Keep the light and
        // traffic on the same clocks as the frame the driver just saw.
        // From the end of tour, orbit on from wherever its camera has eased to.
        const after = mode==='offer' ? offerSeconds() : 0
        if (mode==='offer' && currentRig) route = { ...route, rig:currentRig }
        drive.reset(traffic.map((_,i)=>trafficTime(i,route.time+after)),route.car)
        driveStarted = audioMs
      } else {
        if (mode!=='offer') { elapsed = reduced.matches ? 0 : endTime; audioMs = 0 }
        timeOfDay = 1
        drive?.reset(elapsed)
      }
      mode = 'drive'
      playing = true
    } else if (action==='stay') {
      // "Keep exploring": no nagging until the car leaves and comes back.
      if (!offering || mode!=='drive') return
      offering.dismiss(); away = ''
    } else if (action==='home') {
      // The way out (city edges candidate): from the door or a far edge.
      if (!edges || mode!=='drive' || !away || reduced.matches || !coast.homeward?.possible) return
      exitPaper = away==='edge'
      exitFrom = currentRig
      mode = 'exit'
      exitDone = false
      exitWaiting = true
      playing = true
      offering.reset(); away = ''
      coast.homeward.load()
      if (coast.homeward.ready) startExit()
    } else if (action==='skip') setRoute(routeEnd)
    else if (action==='next' && mode==='tour') {
      setRoute(routeLegs.find(l=>l.arrive>route.time+.001)?.arrive ?? routeEnd)
    } else if (action==='reset' && mode==='drive') { driveStarted = -Infinity; drive.reset() }
    else if (action==='pause') return play(!playing)
    report()
    frame()
    schedule()
  }
  // The journey supplies exact poses while it owns the clock. Only the
  // explicit drive command may then start this view's own animation loop.
  function standby() {
    if (!manual) { manual = true; playing = false; drive.clear(); schedule(); silence() }
  }
  function conceal() {
    standby()
    if (reveal.value!==0) { reveal.value = 0; frame() }
  }
  function present(shot,ms,running,amount = 1) {
    standby()
    reveal.value = amount
    route = shot
    mode = route.done ? 'offer' : 'tour'
    playing = running && !route.done
    elapsed = reduced.matches ? 0 : route.time
    audioMs = ms
    timeOfDay = route.timeOfDay
    report()
    frame()
  }
  function motion() {
    if (manual) return
    if (reduced.matches) {
      if (mode==='tour') setRoute(routeLegs[route.index].arrive)
      else if (mode==='review' || inSequence()) { playing = false; silence() }
    }
    report()
    refresh()
  }
  function refresh() {
    if (active()) { project(); render() }
    else drive?.clear()
    schedule()
  }
  function setView(value, nextCam, area = 'hill') {
    const changed = cam!==nextCam || mode!=='review'
    if (mode!=='review') silence()
    mode = 'review'
    cam = ['street','chase','close','fly'].includes(nextCam) ? nextCam : 'street'
    district = ['hill','waterfront','lane','downtown'].includes(area) ? area : 'hill'
    timeOfDay = Number.isFinite(value) ? Math.max(0,Math.min(value,1)) : presets[value] ?? 0
    if (changed) {
      elapsed = progress = 0
      play(cam==='fly' && !reduced.matches)
    }
    frame()
  }
  function seek(value) {
    if (cam!=='fly' || mode!=='review' || !Number.isFinite(value)) return
    progress = value - Math.floor(value)
    frame()
  }
  const actions = { KeyW:'gas',ArrowUp:'gas',KeyS:'brake',ArrowDown:'brake',
    KeyA:'left',ArrowLeft:'left',KeyD:'right',ArrowRight:'right',Space:'handbrake' }
  function key(e) {
    if (!active() || e.metaKey || e.ctrlKey || e.altKey) return
    const action = actions[e.code]
    if (mode==='offer' && e.code==='Enter') {
      if (e.type==='keydown' && !e.repeat) command('drive')
    } else if (mode==='drive' && e.code==='KeyR') {
      if (e.type==='keydown' && !e.repeat) command('reset')
    } else if (mode==='drive' && action) {
      if (e.type==='keyup') drive.release(action,e.code)
      else if (playing) drive.press(action,e.code)
    } else return
    e.preventDefault()
  }
  const clear = () => drive?.clear()
  for (const name of ['keydown','keyup']) canvas.addEventListener(name,key,{signal:ctl.signal})
  canvas.addEventListener('blur',clear,{signal:ctl.signal})
  window.addEventListener('blur',clear,{signal:ctl.signal})
  function contextLost(event) {
    event.preventDefault(); lost = true; schedule()
    onStatus('Waiting for WebGL…')
  }
  function restore() {
    lost = false
    painted = -1
    if (ready) { refresh(); onStatus('') }
  }
  reduced.addEventListener('change', motion)
  const observer = new ResizeObserver(refresh)
  observer.observe(canvas)
  document.addEventListener('visibilitychange', refresh)
  canvas.addEventListener('webglcontextlost', contextLost)
  canvas.addEventListener('webglcontextrestored', restore)

  let late = null
  async function load() {
    const early = options.early, model = options.plate?.model ?? car.asset
    const contents = coast ? coastPanels : stops
    const [[bytes993,manifest],printed] = await Promise.all([
      early?.model ?? fetchCity(model,ctl.signal),
      loadPanels(contents,panels.image,ctl.signal,options.plate?.drawings,early?.panels),
    ])
    // Explore printed the boards without the car's side render: it follows
    // the arrival and its board is reprinted before the city shows. The
    // side-only sheet first (71 KB), the full one (1.8 MB) if it fails.
    if (early) late = () => {
      late = null
      const assets = new WorldAssets({signal:ctl.signal})
      panelSides(options.plate?.drawings ?? '/graphite-3d/993-turbo',options.plate?.side)
        .reduce((next,url) => next.catch(() => assets.image(url)),Promise.reject()).then(side => {
          if (disposed || !reprintPanel(contents,panels.image,{...printed.images,side},'departure',printed.skyline)) return
          panels.needsUpdate = true
        }).catch(() => {}).finally(() => assets.dispose())
    }
    if (disposed) return
    const gltf = await new GLTFLoader().parseAsync(bytes993,model)
    if (disposed) { release(gltf.scene); return }
    spec = specFor(car,manifest)
    // Match City's sprung body and wheel pivots through the handbrake turn.
    vehicle = gltf.scene
    const root = vehicle.getObjectByName(car.root) ?? vehicle
    body = new THREE.Group()
    const shell = new THREE.Group()
    body.position.y = car.pivot; shell.position.y = -car.pivot
    for (const child of [...root.children]) if (!manifest.hubs[child.name]) shell.add(child)
    root.add(body); body.add(shell)
    for (const [name,[,radius]] of Object.entries(manifest.hubs)) {
      const node = vehicle.getObjectByName(name)
      wheels.push({ node,y:node.position.y,rate:manifest.hubs.wheel_FL[1]/radius,front:name.startsWith('wheel_F') })
    }
    vehicle.traverse(o => {
      if (!o.isMesh) return
      const old = o.material
      o.material = material(old.name.replace(/\.\d+$/, ''))
      old.dispose()
    })
    scene.add(vehicle)
    function makeMesh(data, capacity = 0) {
      const geometry = surfaceGeometry(data)
      geometry.setAttribute('uv', new THREE.BufferAttribute(data.uv, 2))
      const mesh = capacity ? new THREE.InstancedMesh(geometry, material(), capacity) : new THREE.Mesh(geometry, material())
      scene.add(mesh)
      triangles += data.index.length/3
      bytes += Object.values(data).reduce((sum, a) => sum+a.byteLength,0)
      return mesh
    }
    const plan = coast ? streetPlan() : null
    const map = buildMap(!!coast,plan)
    map.push(...extensions(!!coast,plan))
    drive = createDrive(manifest,kerbs(plan,edges ? runoutBounds : undefined),edges)
    // The chase camera's clearance (city edges: open past the bounds).
    chaseClear = edges ? openClear(drive.cameraClear) : drive.cameraClear
    drive.reset(elapsed)
    if (coast) map.push(coast.boardwalk())
    function install({id,data}) {
      const mesh = makeMesh(data)
      mesh.name = id
      batches.push(mesh)
    }
    map.forEach(install)
    train = makeMesh(localTrain())
    const pending = [...details]
    // One local batch per frame at most. No new programs, loader, or clock.
    admit = () => {
      for (let i=0;i<pending.length;i++) {
        const {x,z,draw} = pending[i]
        if ((x-drive.s.x)**2+(z-drive.s.z)**2>48**2) continue
        install({id:'detail-'+x,data:batch(draw,plan)})
        pending.splice(i,1)
        break
      }
    }
    const {cable,gull} = buildLife()
    cableCar = makeMesh(cable)
    updateFleet = installFleet(makeMesh,fleet)
    const bird = makeMesh(gull)
    birds.push(bird)
    for (let i=1;i<5;i++) {
      const copy = bird.clone()
      scene.add(copy)
      birds.push(copy)
    }
    project()
    pose()
    if (ocean && !ocean.failed && !reduced.matches) {
      bay = installBay({ renderer, camera, scene, common, weights:post.weights, coast:!!coast, request:ocean })
    }
    // Compile against the actual two-attachment target, including the ocean.
    renderer.setRenderTarget(draw)
    const programs = renderer.compileAsync(scene, camera)
    renderer.setRenderTarget(null)
    await Promise.all([programs, renderer.compileAsync(page, flat), renderer.compileAsync(aa, flat)])
    if (disposed) return
    // ANGLE finishes building the pipeline on first draw. Exercise every pass and
    // wait for that one pixel before exposing the canvas or starting measurements.
    ready = true
    if (!lost) {
      vehicle.traverse(o => { o.frustumCulled = false })
      render(true)
      if (showingFleet()) render()
      vehicle.traverse(o => { o.frustumCulled = true })
      const gl = renderer.getContext()
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
    }
    schedule()
    if (process.env.NODE_ENV !== 'production') canvas.__animeCity = {
      frame, setView, seek, play, command,
      ...(coast ? {
        seekOpening(t) { play(false); setSequence(t); frame() },
        opening:()=>({start:coast.start,duration:coast.duration,home:route.home,waiting:coast.waiting,
          ben:route.ben?.kind,andy:route.andy?.kind,frame:route.ben?.id}),
      } : {}),
      ...(prototype && { seekPrototype(t) { play(false); setSequence(t); frame() } }),
      seekTour(t) { if (Number.isFinite(t)) { play(false); setRoute(t); frame() } },
      // The way out: seek within it once begun (captures).
      seekExit(u) { if (mode==='exit' && !exitWaiting && Number.isFinite(u)) { play(false); setExit(u); frame() } },
      exit:()=>({mode,waiting:exitWaiting,done:exitDone,u:exitU,duration:exitLength,ambient:coast?.homeward?.ambient(exitU),
        ready:coast?.homeward?.ready,closing:route.closing,drive:route.drive,mesh:route.mesh,distance:route.distance}),
      // Captures: put the driven car at a plan position (drive mode only).
      placeCar({x,z,yaw = 0,speed = 0}) {
        if (mode!=='drive') return
        drive.reset([...drive.times],{x,z,yaw,speed,steer:0,wheelSpin:0})
        driveStarted = -Infinity
        offering?.reset(); away = ""
        frame()
      },
      // Captures: drive deterministically for `seconds` holding `keys`
      // (actions: gas, brake, left, right, handbrake), then paint once.
      driveFor(seconds,keys = []) {
        if (mode!=='drive') return
        play(false)
        keys.forEach((k,i)=>drive.press(k,'review'+i))
        for (let t=0;t<seconds;t+=1/60) {
          audioMs += 1000/60; elapsed += 1/60
          drive.step(1/60,false)
          if (offering) away = offering.step(drive.s,1/60)
        }
        drive.clear()
        report()
        frame()
      },
      inspect: () => ({
        mode, elapsed, time:route.time, index:route.index, holding:route.holding, legs:routeLegs, endTime:routeEnd,
        car:telemetry(carState(),sound?.inspect()), framesScheduled:!!raf, memory:{ ...renderer.info.memory },
        ...(mode==='drive' && { drive:{steer:drive.s.steer,brake:drive.s.brake,handbrake:drive.s.handbrake} }),
        cam, district, timeOfDay: painted, playing, progress, lapSeconds, anchors,
        renderMs, programs: renderer.info.programs.length, triangles, bytes,
        ...(edges ? { away, edgeK:coast.uniforms.edgeK.value } : {}),
        ocean:bay?.inspect(),
        batches: batches.filter(mesh => mesh.visible).map(mesh => mesh.name),
      }),
    }
    if (!lost) onStatus('')
    late?.()
  }
  function dispose() {
    if (disposed) return
    disposed = true
    silence()
    schedule()
    reduced.removeEventListener('change', motion)
    ctl.abort()
    ocean?.cancel()
    observer.disconnect()
    document.removeEventListener('visibilitychange', refresh)
    canvas.removeEventListener('webglcontextlost', contextLost)
    canvas.removeEventListener('webglcontextrestored', restore)
    delete canvas.__animeCity
    coast?.dispose()
    release(scene); release(page); release(aa)
    depth.dispose(); draw.dispose(); shadow.dispose(); inked.dispose()
    for (const map of [...skies, letters, panels]) {
      map.dispose()
      if (map.image) map.image.width = map.image.height = 0
    }
    renderer.dispose()
    renderer.forceContextLoss()
    canvas.width = canvas.height = 0
  }
  load().catch(error => {
    if (disposed) return
    console.error(error)
    dispose()
    onStatus('The scene could not load.')
  })
  return { setView, play, command, dispose, conceal, present, get spec() { return spec },
    // A manual stop can be anywhere in the frame, including the far edge.
    // Fit the visible shot beside the panel without turning the chase camera.
    readPanel(value) {
      if (reading===value) return
      reading = value
      if (reading) { readingFromPlay = playing; play(false) }
      frame()
    },
    panelAt(x,y) {
      if (!coast || !active() || inSequence()) return
      const rect = canvas.getBoundingClientRect()
      return pickPanel(scene,camera,(x-rect.left)/rect.width,(y-rect.top)/rect.height)
    },
    press(action,id,value) { if (active() && playing && mode==='drive') drive.press(action,id,value) },
    release(action,id) { drive?.release(action,id) },
    carState:()=>drive ? telemetry(carState(),sound?.inspect()) : null,
    // Whether "head home?" can play the way out here (coastal Home after an
    // opening, motion allowed); otherwise the caller leaves directly.
    homewardPlays:()=>edges && !reduced.matches && !!coast?.homeward?.possible,
    // The coast's ambient clock at the end of the way out (Home catches up).
    exitAmbient:()=>coast?.homeward && mode==='exit' ? coast.homeward.ambient(exitU) : undefined,
    // Where the way out settled Andy, in Home's coordinates, if it moved her.
    exitAndy:()=>coast?.homeward && mode==='exit' ? coast.homeward.andy() : null,
  }
}
