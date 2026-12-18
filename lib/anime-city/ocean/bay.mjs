import * as THREE from 'three'
import { SURFACES } from '../../graphite-city/surfaces.mjs'
import { flatWater } from '../ink.mjs'
import { low } from '../route.mjs'
import { size, frames, period } from './bake.mjs'

// One continuous grid across the join at x=87. Spend rows near the road.
// The flat slabs are still present during loading and on any load failure.
export function bayGrid(coast, compact = false) {
  const width = coast ? 376 : 260
  const grid = new THREE.PlaneGeometry(width, 116, compact ? Math.ceil(width/3) : width/2, compact ? 48 : 64).rotateX(-Math.PI/2)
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

// Keep the slab triangles at the end, so switching back needs no re-upload.
export function prepareSlab(geometry) {
  const index = geometry.index, surface = geometry.attributes.aSurf
  const water = []
  let count = 0
  for (const i of index.array) {
    if (surface.getX(i)!==SURFACES.water.mat) index.array[count++] = i
    else water.push(i)
  }
  index.array.set(water,count)
  index.needsUpdate = true
  return flat => geometry.setDrawRange(0,flat ? index.count : count)
}

const field = /* glsl */ `
  uniform highp sampler3D waves;
  uniform float phase, amount;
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
    world.y += sampleBay(position.xz).r * .98 * openWater * amount;
    gl_Position = projectionMatrix * viewMatrix * vec4(world,1.);
  }
`
const fragmentShader = /* glsl */ `
  ${field}
  varying vec3 world;
  uniform vec3 weights, mist;
  uniform float haze, clock, glow;
  ${flatWater}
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
    if (amount<1.) c = mix(flatWater(world,normalize(-ray),clock,glow),c,amount);
    float fog = 1.-exp(-haze*max(0.,dist-7.));
    gl_FragColor = vec4(mix(c,mist,fog),1.);
    // Preserve the post pass's sea tag and avoid outlining every ripple.
    normals = vec4(.5,1.,.5,.5);
  }
`

// Install before the city's compile and warm draw. A late worker fills the
// preallocated volume during the illustrated walk or fades in on the same
// simulation clock if the visitor has already skipped to the bay.
export function installBay({ renderer, camera, scene, common, weights, coast, request }) {
  const compact = renderer.domElement.clientWidth<=600
  const waves = new THREE.Data3DTexture(null,size,size,frames)
  waves.format = THREE.RGBAFormat
  waves.wrapS = waves.wrapT = waves.wrapR = THREE.RepeatWrapping
  waves.magFilter = waves.minFilter = THREE.LinearFilter
  waves.source.dataReady = false
  waves.needsUpdate = true
  const phase = { value:.5/frames }, amount = { value:0 }
  const { clock, glow, mist, haze } = common
  const material = new THREE.ShaderMaterial({
    uniforms:{ waves:{ value:waves }, phase, amount, clock, glow, mist, haze, weights },
    vertexShader, fragmentShader,
  })
  material.addEventListener('dispose', () => waves.dispose())
  const mesh = new THREE.Mesh(bayGrid(coast, compact), material)
  mesh.name = 'fft-bay'
  mesh.renderOrder = 1
  mesh.layers.set(1) // Keep the grid out of the sun's depth pass.
  camera.layers.enable(1)
  scene.add(mesh)
  const slabs = scene.children.filter(o=>o.name==='bay' || o.name==='boardwalk')
    .map(o=>prepareSlab(o.geometry))
  let active = false, since = null, stats = null

  function update(warm, reduced, playing) {
    if (!stats && request.result && !reduced) {
      const { data, compileMs, bakeMs } = request.result
      waves.image.data = data
      waves.source.dataReady = true
      waves.needsUpdate = true
      renderer.initTexture(waves)
      stats = { compileMs, bakeMs, bytes:data.byteLength, triangles:mesh.geometry.index.count/3 }
      since = warm || !playing ? null : clock.value
    }
    const show = !!stats && !reduced
    if (show!==active) {
      for (const setFlat of slabs) setFlat(!show)
      active = show
    }
    mesh.frustumCulled = !warm
    mesh.visible = warm || active
    phase.value = clock.value/period + .5/frames
    if (since!==null && (clock.value<since || clock.value>=since+.65)) since = null
    amount.value = !active ? 0 : since===null ? 1 : THREE.MathUtils.smoothstep(clock.value-since,0,.65)
  }
  return { update, inspect:()=> stats && { ...stats, amount:amount.value } }
}
