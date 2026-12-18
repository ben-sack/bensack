import * as THREE from 'three'
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { CAR_COLORS } from '../graphite-city/surfaces.mjs'
import { VEHICLES, paintFor } from '../graphite-city/vehicles.mjs'
import { surfaceGeometry } from '../graphite-city/graphite.mjs'
import { buildMap } from './map.mjs'
import { flyView, loopLength, lapSeconds, parking, road, views } from './route.mjs'
import { vertex, fragment, screen, outline } from './ink.mjs'
import { attitude, createDrive, follow, telemetry } from './drive.mjs'
import { buildLife, traffic, flight } from './life.mjs'
import { tourAt, endTime, legs, anchors } from './tour.mjs'
import { stops } from './tour-content.mjs'
import { printPanels } from './panels.mjs'
import { lettering } from './lettering.mjs'
import { lightingAt, paintSky, palettes, presets } from './sky.mjs'

const car = VEHICLES['993-turbo']
const silver = paintFor(car, 'arctic-silver')
const parts = { body: 1, glass: 2, chrome: 3, lens: 4, lights: 4, rim: 5, trim: 6, rubber: 6, black: 6 }
const uniform = value => ({ value })
const depthTarget = (w, h, count) => new THREE.WebGLRenderTarget(w, h, {
  count, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthTexture: new THREE.DepthTexture(w, h),
})

function release(group) {
  group.traverse(o => {
    if (!o.isMesh) return
    o.geometry.dispose()
    o.material.dispose()
  })
}

// Tour, drive and district review share a single clock and render pipeline.
export function createView(canvas, onStatus, onUpdate) {
  const renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance' })
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(54, 1, .1, 175)
  const page = new THREE.Scene(), flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const draw = depthTarget(1, 1, 2), shadow = depthTarget(2048, 2048, 1)
  shadow.texture.format = THREE.RedFormat
  shadow.depthTexture.compareFunction = THREE.LessEqualCompare
  shadow.depthTexture.minFilter = shadow.depthTexture.magFilter = THREE.LinearFilter
  const inked = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false })
  const aa = new THREE.Scene()
  const fromSun = new THREE.OrthographicCamera(-52, 52, 52, -52, .1, 184)
  const depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide, colorWrite: false })
  const sun = new THREE.Vector3(), centre = new THREE.Vector3(-28, 2, 1)
  const skies = Object.values(palettes).map(p => {
    const map = new THREE.CanvasTexture(paintSky(p))
    map.wrapS = THREE.RepeatWrapping
    map.minFilter = THREE.LinearFilter
    map.generateMipmaps = false
    return map
  })
  const letters = new THREE.CanvasTexture(lettering())
  const panels = new THREE.CanvasTexture(printPanels())
  panels.anisotropy = letters.anisotropy = 4
  const palette = {
    light: uniform(null), shade: uniform(null), bounce: uniform(null), asphalt: uniform(null),
    mist: uniform(null), ink: uniform(null), haze: uniform(0), glow: uniform(0),
  }
  const common = {
    ...palette, clock: uniform(0), panels: uniform(panels), letters: uniform(letters), shadows: uniform(shadow.depthTexture), sun: uniform(sun),
    sunVP: uniform(new THREE.Matrix4()),
    toCar: uniform(new THREE.Matrix4()),
  }
  const post = {
    ink: palette.ink, haze: palette.haze, weights: uniform(null), timeOfDay: uniform(0),
    daySky: uniform(skies[0]), duskSky: uniform(skies[1]), nightSky: uniform(skies[2]), art: uniform(draw.textures[0]),
    normals: uniform(draw.textures[1]), depth: uniform(draw.depthTexture),
    cameraBasis: uniform(new THREE.Matrix3()), pixel: uniform(new THREE.Vector2()), lens: uniform(new THREE.Vector2()),
  }
  page.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: post, vertexShader: screen, fragmentShader: outline, depthTest: false, depthWrite: false,
  })))
  aa.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    ...FXAAShader, uniforms: { tDiffuse: uniform(inked.texture), resolution: post.pixel },
    depthTest: false, depthWrite: false,
  })))
  function material(name) {
    const color = name === 'body' ? silver.color : CAR_COLORS[name]
    return new THREE.ShaderMaterial({
      uniforms: { ...common, part: uniform(name ? parts[name] : 0), carColor: uniform(color ?? [0,0,0]) },
      vertexShader: vertex, fragmentShader: fragment, side: name ? THREE.FrontSide : THREE.DoubleSide,
    })
  }
  const ctl = new AbortController()
  let ready = false, disposed = false, lost = false, renderMs = 0
  const batches = [], frustum = new THREE.Frustum(), vp = new THREE.Matrix4()
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  let cam = 'street', district = 'hill', timeOfDay = 0, painted = -1
  let progress = 0, playing = false, previous = null, raf = 0
  let mode = 'review', route = tourAt(0), elapsed = 0, lastUI = ''
  let vehicle, drive, triangles = 0, bytes = 0
  const wheels = [], movers = [], birds = []
  const parked = { ...parking, y:road(parking.z), yaw:0, steer:0, wheelSpin:0, speed:0, throttle:0, slip:0 }
  const carState = () => mode==='review' ? parked : mode==='drive' ? drive.s : route.car
  function report() {
    const index = route.index, quiet = reduced.matches
    const key = [mode,index,playing,quiet].join()
    if (key===lastUI) return
    lastUI = key
    onUpdate({ mode,playing,quiet,index,stop:stops[index],total:stops.length })
  }
  function project() {
    const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight)
    const ratio = Math.min(2, Math.sqrt(1720000 / (w * h)))
    const width = Math.round(w * ratio), height = Math.round(h * ratio)
    if (draw.width !== width || draw.height !== height) {
      renderer.setSize(width, height, false)
      draw.setSize(width, height)
      inked.setSize(width, height)
    }
    camera.aspect = w / h
    post.pixel.value.set(1 / canvas.width, 1 / canvas.height)
  }
  function pose() {
    const { eye, aim, fov } = mode==='review'
      ? cam==='fly' ? flyView(progress*loopLength) : views[cam==='street'?district:cam]
      : mode==='drive' ? follow(drive.s,reduced.matches) : route.rig
    const tan = Math.tan(fov * Math.PI / 360) * Math.max(1, 1.63 / camera.aspect)
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(tan))
    camera.position.set(...eye)
    camera.lookAt(...aim)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    post.cameraBasis.value.setFromMatrix4(camera.matrixWorld)
    post.lens.value.set(tan * camera.aspect, tan)
    frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
  }
  function applyLight() {
    if (painted===timeOfDay) return
    const p = lightingAt(timeOfDay)
    for (const k of Object.keys(palette)) palette[k].value = p[k]
    post.weights.value = p.weights
    post.timeOfDay.value = timeOfDay
    sun.fromArray(p.sun).normalize()
    fromSun.position.copy(centre).addScaledVector(sun,92)
    fromSun.lookAt(centre)
    fromSun.updateMatrixWorld()
    common.sunVP.value.multiplyMatrices(fromSun.projectionMatrix, fromSun.matrixWorldInverse)
    painted = timeOfDay
  }
  function place(mesh,p) {
    mesh.position.set(p.x,p.y,p.z)
    mesh.rotation.set(p.pitch??0,p.yaw,0)
  }
  function animate() {
    common.clock.value = elapsed
    const s = carState()
    if (mode==='review') place(vehicle,parked)
    else place(vehicle,{ ...s,...attitude(s) })
    for (const { node,rate,front } of wheels) node.rotation.set(s.wheelSpin*rate,front ? s.steer : 0,0,'YXZ')
    vehicle.updateMatrixWorld()
    common.toCar.value.copy(vehicle.matrixWorld).invert()
    movers.forEach((mesh,i)=>place(mesh,traffic[i](mode==='drive' ? drive.times[i] : elapsed)))
    birds.forEach((mesh,i)=>place(mesh,flight(i,elapsed)))
  }
  function render(warm = false) {
    const start = performance.now()
    animate()
    applyLight()
    pose()
    // Keep moving shadows in the same sun projection as the architecture.
    for (const mesh of batches) mesh.visible = true
    scene.overrideMaterial = depth
    renderer.setRenderTarget(shadow)
    renderer.render(scene, fromSun)
    scene.overrideMaterial = null
    for (const mesh of batches) mesh.visible = warm || frustum.intersectsBox(mesh.geometry.boundingBox)
    renderer.setRenderTarget(draw)
    renderer.render(scene, camera)
    renderer.setRenderTarget(inked)
    renderer.render(page, flat)
    renderer.setRenderTarget(null)
    renderer.render(aa, flat)
    renderMs = performance.now() - start
  }
  const active = () => ready && !disposed && !document.hidden && !lost
  function frame() {
    if (active()) render()
  }
  function setRoute(seconds) {
    route = tourAt(seconds,reduced.matches)
    if (!reduced.matches) elapsed = route.time
    mode = route.done ? 'offer' : 'tour'
    timeOfDay = route.timeOfDay
    if (route.done || reduced.matches) playing = false
    report()
  }
  function tick(now) {
    raf = 0
    if (!active() || !playing) return
    const dt = previous===null ? 0 : Math.min(.1,(now-previous)/1000)
    previous = now
    if (mode==='tour') setRoute(route.time+dt)
    else {
      if (!reduced.matches || mode==='review') elapsed += dt
      if (mode==='drive') drive.step(dt,reduced.matches)
      if (mode==='review' && cam==='fly') progress = (progress+dt/lapSeconds)%1
    }
    render()
    if (playing) raf = requestAnimationFrame(tick)
  }
  function schedule() {
    previous = null
    if (raf) cancelAnimationFrame(raf)
    raf = active() && playing ? requestAnimationFrame(tick) : 0
  }
  function play(value) {
    playing = value && mode!=='offer' && !(mode==='tour' && reduced.matches)
    if (!playing) drive?.clear()
    schedule()
    report()
  }
  function command(action) {
    drive?.clear()
    if (action==='tour') {
      playing = !reduced.matches
      elapsed = 0
      setRoute(reduced.matches ? legs[0].arrive : 0)
    } else if (action==='drive') {
      if (mode!=='offer') elapsed = reduced.matches ? 0 : endTime
      mode = 'drive'
      timeOfDay = 1
      drive?.reset(elapsed)
      playing = true
    } else if (action==='skip') setRoute(endTime)
    else if (action==='next' && mode==='tour') {
      setRoute(legs.find(l=>l.arrive>route.time+.001)?.arrive ?? endTime)
    } else if (action==='reset' && mode==='drive') drive.reset()
    else if (action==='pause') return play(!playing)
    report()
    frame()
    schedule()
  }
  function motion() {
    if (reduced.matches) {
      if (mode==='tour') setRoute(legs[route.index].arrive)
      else if (mode==='review') playing = false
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

  async function load() {
    async function fetchAsset(file) {
      const res = await fetch(car.asset+file,{signal:ctl.signal})
      if (!res.ok) throw Error('993 '+file+' '+res.status)
      return res
    }
    const [bytes993,manifest] = await Promise.all([
      fetchAsset('car.glb').then(r=>r.arrayBuffer()),fetchAsset('manifest.json').then(r=>r.json()),
    ])
    if (disposed) return
    const gltf = await new GLTFLoader().parseAsync(bytes993,car.asset)
    if (disposed) { release(gltf.scene); return }
    drive = createDrive(manifest)
    drive.reset(elapsed)
    vehicle = gltf.scene
    for (const [name,[,radius]] of Object.entries(manifest.hubs)) {
      const node = vehicle.getObjectByName(name)
      wheels.push({ node,rate:manifest.hubs.wheel_FL[1]/radius,front:name.startsWith('wheel_F') })
    }
    vehicle.traverse(o => {
      if (!o.isMesh) return
      const old = o.material
      o.material = material(old.name.replace(/\.\d+$/, ''))
      old.dispose()
    })
    scene.add(vehicle)
    function makeMesh(data) {
      const geometry = surfaceGeometry(data)
      geometry.setAttribute('uv', new THREE.BufferAttribute(data.uv, 2))
      const mesh = new THREE.Mesh(geometry, material())
      scene.add(mesh)
      triangles += data.index.length/3
      bytes += Object.values(data).reduce((sum, a) => sum+a.byteLength,0)
      return mesh
    }
    for (const { id, data } of buildMap()) {
      const mesh = makeMesh(data)
      mesh.name = id
      mesh.frustumCulled = false
      batches.push(mesh)
    }
    const [parkingLot,cable,quay,downtown,gull] = buildLife()
    makeMesh(parkingLot)
    movers.push(...[cable,quay,downtown].map(makeMesh))
    const bird = makeMesh(gull)
    birds.push(bird)
    for (let i=1;i<5;i++) {
      const copy = bird.clone()
      scene.add(copy)
      birds.push(copy)
    }
    project()
    pose()
    await Promise.all([renderer.compileAsync(scene, camera), renderer.compileAsync(page, flat), renderer.compileAsync(aa, flat)])
    if (disposed) return
    // ANGLE finishes building the pipeline on first draw. Exercise every pass and
    // wait for that one pixel before exposing the canvas or starting measurements.
    ready = true
    if (!lost) {
      vehicle.traverse(o => { o.frustumCulled = false })
      render(true)
      vehicle.traverse(o => { o.frustumCulled = true })
      const gl = renderer.getContext()
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
    }
    schedule()
    if (process.env.NODE_ENV !== 'production') canvas.__animeCity = {
      frame, setView, seek, play, command,
      seekTour(t) { if (Number.isFinite(t)) { play(false); setRoute(t); frame() } },
      inspect: () => ({
        mode, elapsed, time:route.time, index:route.index, holding:route.holding, legs, endTime,
        car:telemetry(carState()), framesScheduled:!!raf, memory:{ ...renderer.info.memory },
        cam, district, timeOfDay: painted, playing, progress, lapSeconds, anchors,
        renderMs, programs: renderer.info.programs.length, triangles, bytes,
        batches: batches.filter(mesh => mesh.visible).map(mesh => mesh.name),
      }),
    }
    if (!lost) onStatus('')
  }
  function dispose() {
    if (disposed) return
    disposed = true
    schedule()
    reduced.removeEventListener('change', motion)
    ctl.abort()
    observer.disconnect()
    document.removeEventListener('visibilitychange', refresh)
    canvas.removeEventListener('webglcontextlost', contextLost)
    canvas.removeEventListener('webglcontextrestored', restore)
    delete canvas.__animeCity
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
  return { setView, play, command, dispose,
    press(action,id) { if (active() && playing && mode==='drive') drive.press(action,id) },
    release(action,id) { drive?.release(action,id) },
    carState:()=>drive ? telemetry(carState()) : null,
  }
}
