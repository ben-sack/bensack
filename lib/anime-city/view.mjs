import * as THREE from 'three'
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { CAR_COLORS } from '../graphite-city/surfaces.mjs'
import { VEHICLES, paintFor } from '../graphite-city/vehicles.mjs'
import { surfaceGeometry } from '../graphite-city/graphite.mjs'
import { buildMap, anchors } from './map.mjs'
import { flyView, loopLength, lapSeconds, parking, road, views } from './route.mjs'
import { vertex, fragment, screen, outline } from './ink.mjs'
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

// Static review holds a frame. Only fly mode owns a clock.
export function createView(canvas, onStatus, onPlaying) {
  const renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance' })
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(54, 1, .1, 175)
  const page = new THREE.Scene(), flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const draw = depthTarget(1, 1, 2), shadow = depthTarget(3072, 3072, 1)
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
  letters.anisotropy = 4
  const palette = {
    light: uniform(null), shade: uniform(null), bounce: uniform(null), asphalt: uniform(null),
    mist: uniform(null), ink: uniform(null), haze: uniform(0), glow: uniform(0),
  }
  const common = {
    ...palette, letters: uniform(letters), shadows: uniform(shadow.depthTexture), sun: uniform(sun),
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
  let triangles = 0, bytes = 0
  function project() {
    const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight)
    const ratio = Math.min(2, Math.sqrt(2600000 / (w * h)))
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
    const { eye, aim, fov } = cam === 'fly' ? flyView(progress*loopLength) : views[cam === 'street' ? district : cam]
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
    // The parked 993 and every caster are static. Reuse the whole-map shadow for
    // the entire flythrough, rebuilding only on a change of time or context.
    for (const mesh of batches) mesh.visible = true
    scene.overrideMaterial = depth
    renderer.setRenderTarget(shadow)
    renderer.render(scene, fromSun)
    scene.overrideMaterial = null
    painted = timeOfDay
  }
  function render(warm = false) {
    const start = performance.now()
    applyLight()
    pose()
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
  function tick(now) {
    raf = 0
    if (!active() || !playing) return
    if (previous !== null) progress = (progress + Math.min(now-previous,100)/(1000*lapSeconds)) % 1
    previous = now
    render()
    raf = requestAnimationFrame(tick)
  }
  function schedule() {
    previous = null
    if (raf) cancelAnimationFrame(raf)
    raf = active() && playing ? requestAnimationFrame(tick) : 0
  }
  function play(value) {
    playing = value && cam === 'fly'
    schedule()
    onPlaying(playing)
  }
  function motion() {
    if (reduced.matches) play(false)
  }
  function refresh() {
    if (active()) { project(); render() }
    schedule()
  }
  function setView(value, nextCam, area = 'hill') {
    const changed = cam !== nextCam
    cam = ['street','chase','close','fly'].includes(nextCam) ? nextCam : 'street'
    district = ['hill','waterfront','lane','downtown'].includes(area) ? area : 'hill'
    timeOfDay = Number.isFinite(value) ? Math.max(0,Math.min(value,1)) : presets[value] ?? 0
    if (changed) {
      progress = 0
      play(cam === 'fly' && !reduced.matches)
    }
    frame()
  }
  function seek(value) {
    if (cam !== 'fly' || !Number.isFinite(value)) return
    progress = value - Math.floor(value)
    frame()
  }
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
    const res = await fetch(car.asset + 'car.glb', { signal: ctl.signal })
    if (!res.ok) throw Error('993 GLB ' + res.status)
    const gltf = await new GLTFLoader().parseAsync(await res.arrayBuffer(), car.asset)
    if (disposed) { release(gltf.scene); return }
    const vehicle = gltf.scene
    vehicle.position.set(parking.x, road(parking.z), parking.z)
    vehicle.rotation.x = parking.pitch
    vehicle.updateMatrixWorld()
    common.toCar.value.copy(vehicle.matrixWorld).invert()
    vehicle.traverse(o => {
      if (!o.isMesh) return
      const old = o.material
      o.material = material(old.name.replace(/\.\d+$/, ''))
      old.dispose()
    })
    scene.add(vehicle)
    for (const { id, data } of buildMap()) {
      const geometry = surfaceGeometry(data)
      geometry.setAttribute('uv', new THREE.BufferAttribute(data.uv, 2))
      const mesh = new THREE.Mesh(geometry, material())
      mesh.name = id
      mesh.frustumCulled = false
      batches.push(mesh)
      scene.add(mesh)
      triangles += data.index.length/3
      bytes += Object.values(data).reduce((sum, a) => sum+a.byteLength,0)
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
      frame, setView, seek, play, inspect: () => ({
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
    for (const map of [...skies, letters]) {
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
  return { setView, play, dispose }
}
