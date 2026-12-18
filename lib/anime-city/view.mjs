import * as THREE from 'three'
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { CAR_COLORS } from '../graphite-city/surfaces.mjs'
import { VEHICLES, paintFor } from '../graphite-city/vehicles.mjs'
import { surfaceGeometry } from '../graphite-city/graphite.mjs'
import { buildCorner, parking, road } from './corner.mjs'
import { vertex, fragment, screen, outline } from './ink.mjs'
import { lettering } from './lettering.mjs'
import { paintSky, palettes } from './sky.mjs'

const views = {
  street: { eye: [-1.96, 2.26, 6.24], aim: [.11, 2.37, -1.6], fov: 58 },
  chase: { eye: [2.12, 1.47, -6.52], aim: [1.92, 1.99, 2.3], fov: 55 },
  close: { eye: [-1.47, 1.42, 3.91], aim: [2.13, .66, 0], fov: 32 },
}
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

// Static presets have no running clock. Mount, resize and review changes are the only
// invalidations. The dev API can request fresh draws of the same view for timing.
export function createView(canvas, onStatus) {
  const renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance' })
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(54, 1, .1, 175)
  const page = new THREE.Scene(), flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const draw = depthTarget(1, 1, 2), shadow = depthTarget(2048, 2048, 1)
  shadow.depthTexture.compareFunction = THREE.LessEqualCompare
  shadow.depthTexture.minFilter = shadow.depthTexture.magFilter = THREE.LinearFilter
  const inked = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false })
  const aa = new THREE.Scene()
  const fromSun = new THREE.OrthographicCamera(-16, 16, 16, -16, .1, 90)
  const depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide, colorWrite: false })
  const sun = new THREE.Vector3(.18, .92, .57).normalize()
  fromSun.position.copy(sun).multiplyScalar(49)
  fromSun.lookAt(0, 0, 0)
  fromSun.updateMatrixWorld()
  const sky = new THREE.CanvasTexture(null), letters = new THREE.CanvasTexture(lettering())
  letters.anisotropy = 4
  sky.wrapS = THREE.RepeatWrapping
  sky.minFilter = THREE.LinearFilter
  sky.generateMipmaps = false
  const palette = {
    light: uniform(null), shade: uniform(null), bounce: uniform(null), asphalt: uniform(null),
    mist: uniform(null), ink: uniform(null), haze: uniform(0), glow: uniform(0),
  }
  const common = {
    ...palette, letters: uniform(letters), shadows: uniform(shadow.depthTexture), sun: uniform(sun),
    sunVP: uniform(new THREE.Matrix4().multiplyMatrices(fromSun.projectionMatrix, fromSun.matrixWorldInverse)),
    toCar: uniform(new THREE.Matrix4()),
  }
  const post = {
    ink: palette.ink, haze: palette.haze, sky: uniform(sky), art: uniform(draw.textures[0]),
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
  let cam = 'street', look = 'teal', painted = null
  function project() {
    const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight)
    const ratio = Math.min(2, Math.sqrt(2600000 / (w * h)))
    const width = Math.round(w * ratio), height = Math.round(h * ratio)
    if (draw.width !== width || draw.height !== height) {
      renderer.setSize(width, height, false)
      draw.setSize(width, height)
      inked.setSize(width, height)
    }
    const { eye, aim, fov } = views[cam]
    camera.aspect = w / h
    const tan = Math.tan(fov * Math.PI / 360) * Math.max(1, 1.63 / camera.aspect)
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(tan))
    camera.position.set(...eye)
    camera.lookAt(...aim)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    post.cameraBasis.value.setFromMatrix4(camera.matrixWorld)
    post.lens.value.set(tan * camera.aspect, tan)
    post.pixel.value.set(1 / canvas.width, 1 / canvas.height)
  }
  function applyPalette() {
    if (look === painted) return
    const p = palettes[look]
    for (const k of Object.keys(palette)) palette[k].value = p[k]
    sky.image = paintSky(p, sky.image)
    sky.needsUpdate = true
    painted = look
  }
  function cast() {
    scene.overrideMaterial = depth
    renderer.setRenderTarget(shadow)
    renderer.render(scene, fromSun)
    scene.overrideMaterial = null
  }
  function render() {
    const start = performance.now()
    renderer.setRenderTarget(draw)
    renderer.render(scene, camera)
    renderer.setRenderTarget(inked)
    renderer.render(page, flat)
    renderer.setRenderTarget(null)
    renderer.render(aa, flat)
    renderMs = performance.now() - start
  }
  function frame() {
    if (ready && !disposed && !document.hidden && !lost) render()
  }
  function refresh() {
    if (!ready || disposed || document.hidden || lost) return
    applyPalette()
    project()
    frame()
  }
  function setView(nextLook, nextCam) {
    look = Object.hasOwn(palettes, nextLook) ? nextLook : 'teal'
    cam = Object.hasOwn(views, nextCam) ? nextCam : 'street'
    refresh()
  }
  function contextLost(event) {
    event.preventDefault(); lost = true
    onStatus('Waiting for WebGL…')
  }
  function restore() {
    lost = false
    if (ready) { cast(); renderer.setRenderTarget(null); refresh(); onStatus('') }
  }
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
    const city = buildCorner()
    const geometry = surfaceGeometry(city)
    geometry.setAttribute('uv', new THREE.BufferAttribute(city.uv, 2))
    scene.add(vehicle, new THREE.Mesh(geometry, material()))
    applyPalette()
    project()
    await Promise.all([renderer.compileAsync(scene, camera), renderer.compileAsync(page, flat), renderer.compileAsync(aa, flat)])
    if (disposed) return
    // ANGLE finishes building the pipeline on first draw. Exercise every pass and
    // wait for that one pixel before exposing the canvas or starting measurements.
    ready = true
    if (!lost) {
      cast()
      render()
      const gl = renderer.getContext()
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
    }
    if (process.env.NODE_ENV !== 'production') canvas.__animeCity = {
      frame, setView, inspect: () => ({
        cam, palette: painted, renderMs, programs: renderer.info.programs.length, triangles: city.index.length / 3,
      }),
    }
    if (!lost) onStatus('')
  }
  function dispose() {
    if (disposed) return
    disposed = true
    ctl.abort()
    observer.disconnect()
    document.removeEventListener('visibilitychange', refresh)
    canvas.removeEventListener('webglcontextlost', contextLost)
    canvas.removeEventListener('webglcontextrestored', restore)
    delete canvas.__animeCity
    release(scene); release(page); release(aa)
    depth.dispose(); draw.dispose(); shadow.dispose(); inked.dispose()
    for (const map of [sky, letters]) {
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
  return { setView, dispose }
}
