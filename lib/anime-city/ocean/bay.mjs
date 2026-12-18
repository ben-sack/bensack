import * as THREE from 'three'
import { SURFACES } from '../../graphite-city/surfaces.mjs'
import { low } from '../route.mjs'
import { size, frames, period } from './bake.mjs'

async function loadLoop(signal) {
  const response = await fetch(new URL('./zerolang/ocean.wasm', import.meta.url), { signal })
  if (!response.ok) throw Error('Ocean solver '+response.status)
  const bytes = await response.arrayBuffer()
  signal.throwIfAborted()
  const worker = new Worker(new URL('./bake.worker.js', import.meta.url))
  let abort
  try {
    return await new Promise((resolve, reject) => {
      abort = () => reject(signal.reason)
      signal.addEventListener('abort', abort, { once:true })
      worker.onmessage = ({ data }) => {
        data.error ? reject(Error(data.error)) : resolve(data)
      }
      worker.onerror = e => { e.preventDefault(); reject(Error(e.message)) }
      worker.postMessage(bytes, [bytes])
    })
  } finally {
    signal.removeEventListener('abort', abort)
    worker.terminate()
  }
}

// One continuous grid across the join at x=87. Spend rows near the road.
// The flat slabs are still present during loading and on any load failure.
export function bayGrid(coast) {
  const width = coast ? 376 : 260
  const grid = new THREE.PlaneGeometry(width, 116, width/2, 64).rotateX(-Math.PI/2)
  const p = grid.attributes.position
  const surf = new Float32Array(p.count*3), color = new Uint8Array(p.count*3)
  const water = SURFACES.water
  for (let i=0; i<p.count; i++) {
    const v = (58-p.getZ(i))/116
    p.setXYZ(i, p.getX(i)+width/2-173, low-1.79, -33-116*v*(.45+.55*v))
    surf[3*i] = water.mat
    surf[3*i+1] = water.tone
    for (let j=0; j<3; j++) color[3*i+j] = Math.round(255*water.color[j])
  }
  grid.setAttribute('aSurf', new THREE.BufferAttribute(surf,3))
  grid.setAttribute('color', new THREE.BufferAttribute(color,3,true))
  grid.computeBoundingSphere()
  grid.boundingSphere.radius += .5
  return grid
}

export function removeSlab(geometry) {
  const index = geometry.index, surface = geometry.attributes.aSurf
  let count = 0
  for (const i of index.array) {
    if (surface.getX(i)!==SURFACES.water.mat) index.array[count++] = i
  }
  geometry.setDrawRange(0,count)
  index.needsUpdate = true
}

const field = /* glsl */ `
  uniform highp sampler3D waves;
  uniform float phase;
  vec4 sampleBay(vec2 p) {
    // Stretch crests along the quay. Keep the waves anchored in world space.
    return texture(waves,vec3(p*vec2(.011,.021),phase))-.5;
  }
`
const vertexShader = /* glsl */ `
  ${field}
  varying vec3 world;
  void main() {
    world = position;
    float openWater = smoothstep(0.,12.,-33.-position.z);
    world.y += sampleBay(position.xz).r * .98 * openWater;
    gl_Position = projectionMatrix * viewMatrix * vec4(world,1.);
  }
`
const fragmentShader = /* glsl */ `
  ${field}
  varying vec3 world;
  uniform vec3 weights, mist;
  uniform float haze;
  layout(location=1) out vec4 normals;
  vec3 palette(vec3 day, vec3 dusk, vec3 night) {
    return day*weights.x + dusk*weights.y + night*weights.z;
  }
  void main() {
    vec2 p = world.xz;
    vec3 ray = world-cameraPosition;
    float dist = length(ray);
    vec4 swell = sampleBay(p);
    float chop = sampleBay(p*vec2(3.2,4.1)+swell.r*.08).b;
    float nearWater = 1.-smoothstep(23.,85.,dist);
    float face = swell.g + .54*swell.r + .42*chop*nearWater;
    vec3 deep = palette(vec3(.055,.405,.51), vec3(.36,.28,.51), vec3(.063,.08,.31));
    vec3 bay = palette(vec3(.105,.637,.665), vec3(.71,.408,.54), vec3(.145,.155,.48));
    vec3 sky = palette(vec3(.40,.84,.76), vec3(1.,.675,.53), vec3(.28,.32,.71));
    vec3 foam = palette(vec3(.86,1.,.9), vec3(1.,.84,.68), vec3(.57,.69,.93));
    vec3 c = mix(deep,bay,smoothstep(-.098,-.077,face));
    c = mix(c,sky,smoothstep(.09,.112,face));
    // The solver's Jacobian marks the compressed side of a breaking crest.
    float breaker = swell.a + .28*swell.r + .23*chop;
    c = mix(c,foam,smoothstep(.32,.359,breaker)*(.35+.65*nearWater));
    // Broken ribbon below the painted sun / moon disc in skyAt.
    float path = smoothstep(.963,1.,dot(normalize(ray.xz),vec2(.103,-.99468)));
    float flash = smoothstep(.34,.405,chop+.56*swell.g+.21*path);
    c = mix(c,vec3(1.,.973,.795),flash*(.35+.65*path));
    float fog = 1.-exp(-haze*max(0.,dist-7.));
    gl_FragColor = vec4(mix(c,mist,fog),1.);
    // Preserve the post pass's sea tag and avoid outlining every ripple.
    normals = vec4(.5,1.,.5,.5);
  }
`

export async function installBay({ signal, renderer, camera, scene, draw, common, weights, coast, reduced }) {
  const { data, compileMs, bakeMs } = await loadLoop(signal)
  signal.throwIfAborted()
  const waves = new THREE.Data3DTexture(data,size,size,frames)
  waves.format = THREE.RGBAFormat
  waves.wrapS = waves.wrapT = waves.wrapR = THREE.RepeatWrapping
  waves.magFilter = waves.minFilter = THREE.LinearFilter
  waves.needsUpdate = true
  const phase = { value:.5/frames }
  const material = new THREE.ShaderMaterial({
    uniforms:{ waves:{ value:waves }, phase, mist:common.mist, haze:common.haze, weights },
    vertexShader, fragmentShader,
  })
  material.addEventListener('dispose', () => waves.dispose())
  const mesh = new THREE.Mesh(bayGrid(coast), material)
  mesh.name = 'fft-bay'
  mesh.renderOrder = 1 // Let the road and buildings occlude the water first.
  mesh.onBeforeRender = () => {
    if (!reduced.matches) phase.value = common.clock.value/period + .5/frames
  }
  // Three chooses a program for the active render target. Restore the
  // previous target synchronously so the 2D opening can keep drawing.
  function inTarget(fn) {
    const previous = renderer.getRenderTarget()
    renderer.setRenderTarget(draw)
    try { return fn() } finally { renderer.setRenderTarget(previous) }
  }
  const start = performance.now()
  try {
    mesh.frustumCulled = false
    await inTarget(() => renderer.compileAsync(mesh,camera))
    signal.throwIfAborted()
    // Draw into the actual two-attachment target to warm the Metal pipeline.
    inTarget(() => renderer.render(mesh,camera))
    const gl = renderer.getContext()
    if (gl.isContextLost()) throw Error('Context lost warming the ocean')
    gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4))
    mesh.frustumCulled = true
    for (const o of scene.children) {
      if (o.name==='bay' || o.name==='boardwalk') removeSlab(o.geometry)
    }
    mesh.layers.set(1) // Keep the grid out of the sun's depth pass.
    camera.layers.enable(1)
    scene.add(mesh)
    return { compileMs, bakeMs, warmMs:performance.now()-start, bytes:data.byteLength }
  } catch (error) {
    mesh.geometry.dispose()
    material.dispose()
    throw error
  }
}
