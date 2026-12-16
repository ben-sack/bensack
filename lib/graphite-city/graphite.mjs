// Graphite City: the drawn look in real time.
//
// Surfaces use three.js Lambert/Phong lighting (so shadows, fog and instancing keep working)
// with the final colour replaced by the approved Graphite tone treatment (the 3D session's
// v13 look, graphite-3d/LOOKDEV.md):
//   tone = base·(lift + (1−lift)·diffuse^γ) + spec·glossy, × facing-ratio form darkening,
//   + surface-attached grain weighted toward mid-tones, with a faint warm tint.
// World surfaces add sparse pencil hatching in shade, attached to the surface (no swimming).
// Lines come from a post pass: Sobel edges on view normals and linear depth, tone 0.3 at
// alpha 0.7, softened with distance, over a static paper tooth.
//
// Colours are display-referred throughout: the scene renders to a linear target with no
// colour conversion and the composite writes the values straight to the screen.

import * as THREE from 'three'

export const PAPER = [0.953, 0.945, 0.925]
export const TINT = [1.012, 1, 0.985]
const L = { lift: 0.38, gamma: 1.15, spec: 0, grain: 0.14, form: 0.3 }

// Per-class tones from lookdev_930.json (defaults filled in), plus world classes.
export const CLASSES = {
  body: { base: 0.76, spec: 0.12, shininess: 40 },
  glass: { base: 0.58, lift: 0.6, spec: 0.15, shininess: 90, grain: 0.18, form: 0 },
  chrome: { base: 0.66, spec: 0.18, shininess: 60 },
  trim: { base: 0.36, grain: 0.08, lift: 0.5, form: 0.15 },
  black: { base: 0.32, grain: 0.07, lift: 0.55, form: 0.1 },
  lights: { base: 0.62, spec: 0.18, shininess: 80, lamp: true },
  lens: { base: 0.6, spec: 0.25, shininess: 90 },
  rim: { base: 0.8, spec: 0.12, shininess: 40 },
  rubber: { base: 0.27, lift: 0.55, spec: 0.05, shininess: 10, grain: 0.08, form: 0.15 },
  plate: { base: 0.85, grain: 0.08 },
  // world
  road: { base: 0.8, lift: 0.5, form: 0, grain: 0.1, hatch: 0.6 },
  walk: { base: 0.9, lift: 0.46, form: 0, grain: 0.1, hatch: 0.6 },
  mark: { base: 0.97, lift: 0.7, form: 0, grain: 0.06 },
  wall: { base: 0.9, form: 0.12, grain: 0.12, hatch: 1, windows: true },
  roof: { base: 0.86, form: 0.1, grain: 0.1, hatch: 0.8 },
  concrete: { base: 0.84, form: 0.2, grain: 0.12, hatch: 1 },
  dark: { base: 0.42, lift: 0.5, form: 0.15, grain: 0.1, hatch: 0.6 },
  foliage: { base: 0.7, lift: 0.42, form: 0.35, grain: 0.2, hatch: 1.2 },
  water: { base: 0.86, lift: 0.7, form: 0, grain: 0.05, water: true },
  far: { base: 0.9, lift: 0.75, form: 0, grain: 0.04 },
}

/** Uniforms shared by every graphite material (time, light normalisation). */
export function createShared() {
  return { uTime: { value: 0 }, uLightRef: { value: 1 } }
}

const VERT_PARS = /* glsl */`
varying vec3 vGWorld; varying vec3 vGNormal; varying vec3 vGLocal;
#ifdef G_STYLE
attribute float aStyle; varying float vStyle;
#endif
`
const VERT_MAIN = /* glsl */`
{
  vec4 gW = vec4(transformed, 1.0);
  vec3 gN = objectNormal;
  #ifdef USE_INSTANCING
  gW = instanceMatrix * gW; gN = mat3(instanceMatrix) * gN;
  #endif
  vGLocal = gW.xyz; // object/instance space: grain sticks to the moving car
  gW = modelMatrix * gW; vGWorld = gW.xyz;
  vGNormal = normalize(mat3(modelMatrix) * gN);
  #ifdef G_STYLE
  vStyle = aStyle;
  #endif
}
`

const FRAG_PARS = /* glsl */`
uniform float uBase, uLift, uGamma, uSpec, uGrain, uForm, uHatch, uTime, uLightRef;
#ifdef G_LAMP
uniform float uHead, uBrake;
#endif
varying vec3 vGWorld; varying vec3 vGNormal; varying vec3 vGLocal;
#ifdef G_STYLE
varying float vStyle;
#endif
float gHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float gNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(gHash(i), gHash(i + vec3(1,0,0)), f.x), mix(gHash(i + vec3(0,1,0)), gHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(gHash(i + vec3(0,0,1)), gHash(i + vec3(1,0,1)), f.x), mix(gHash(i + vec3(0,1,1)), gHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
// Anti-aliased stripes along s with half-width t (0..1 of the period); fades to mean coverage when too fine.
float gStripes(float s, float t) {
  float w = fwidth(s) * 1.2, d = abs(fract(s) - 0.5) * 2.0;
  float m = 1.0 - smoothstep(t - w, t + w, d);
  return mix(m, t, smoothstep(0.25, 0.7, w));
}
`

const FRAG_MAIN = /* glsl */`
{
  vec3 gN = normalize(vGNormal);
  vec3 gV = normalize(cameraPosition - vGWorld);
  float gLum = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722)) / uLightRef;
  #ifdef G_SPEC
  float gGloss = dot(reflectedLight.directSpecular, vec3(0.2126, 0.7152, 0.0722)) / uLightRef;
  gLum -= gGloss;
  #else
  float gGloss = 0.0;
  #endif
  float gD = pow(clamp(gLum, 0.0, 1.0), uGamma);
  float base = uBase;
  vec3 gAbs = abs(gN);
  // Planar coordinates on the dominant face (world space): hatching and facade patterns.
  vec2 gUV = gAbs.y > max(gAbs.x, gAbs.z) ? vGWorld.xz : (gAbs.x > gAbs.z ? vec2(vGWorld.z, vGWorld.y) : vec2(vGWorld.x, vGWorld.y));

  #ifdef G_WINDOWS
  if (gAbs.y < 0.5) {
    float u = gAbs.x > gAbs.z ? vGWorld.z : vGWorld.x;
    float floorH = 3.4 + vStyle * 0.25, bay = vStyle > 1.5 ? 1.8 : 2.6 + vStyle * 0.6;
    float fy = vGWorld.y / floorH, fu = u / bay;
    float wy = smoothstep(0.30, 0.34, fract(fy)) * (1.0 - smoothstep(0.80, 0.84, fract(fy)));
    float wu = smoothstep(0.16, 0.2, fract(fu)) * (1.0 - smoothstep(0.80, 0.84, fract(fu)));
    float lod = 1.0 - smoothstep(0.2, 0.6, max(fwidth(fy), fwidth(fu)));
    float ground = step(floorH, vGWorld.y);
    float cellR = gHash(vec3(floor(fu), floor(fy), vStyle * 7.0 + floor(u * 0.01)));
    float win = wy * wu * ground * lod;
    // Glass reads darker than the wall; a few panes catch the sky.
    base = mix(base, mix(0.48, 0.72, step(0.82, cellR)), win * 0.85);
    // Shopfronts: a band of wide glazing at street level.
    float shop = (1.0 - ground) * smoothstep(0.6, 0.7, vGWorld.y) * (1.0 - smoothstep(2.6, 2.7, vGWorld.y));
    base = mix(base, 0.55, shop * 0.7 * step(0.12, fract(u / 7.0)));
    // A faint ledge line at each floor.
    base -= 0.06 * (1.0 - smoothstep(0.0, 0.04, abs(fract(fy) - 0.03))) * ground * lod;
  }
  #endif

  float tone = base * (uLift + (1.0 - uLift) * gD) + uSpec * gGloss;
  // Form: faces turning away from the eye darken toward their silhouettes.
  tone *= 1.0 - uForm * pow(1.0 - clamp(abs(dot(gN, gV)), 0.0, 1.0), 2.5);

  #ifdef G_WATER
  {
    float far = smoothstep(30.0, 160.0, length(cameraPosition.xz - vGWorld.xz));
    float s = vGWorld.z * 0.9 + gNoise(vec3(vGWorld.x * 0.05, vGWorld.z * 0.4, uTime * 0.15)) * 2.6;
    float dash = smoothstep(0.35, 0.6, gNoise(vec3(vGWorld.x * 0.22, vGWorld.z * 0.9, uTime * 0.1)));
    tone -= 0.16 * gStripes(s, 0.08) * dash * (1.0 - far * 0.6);
  }
  #endif

  // Pencil hatching in shade, attached to the surface: light single strokes, a cross only in
  // the darkest tones. Strokes run straight with a slight drift so they read as drawn.
  if (uHatch > 0.0) {
    float dark = clamp((0.62 - tone) * 2.4, 0.0, 1.0) * uHatch;
    float wob = (gNoise(vec3(gUV * 0.6, 3.0)) - 0.5) * 0.35;
    float h1 = gStripes((gUV.x + gUV.y) * 5.5 + wob, 0.07 + 0.1 * dark);
    float h2 = gStripes((gUV.x - gUV.y) * 5.9 - wob, 0.06 + 0.06 * dark);
    float hatch = h1 * smoothstep(0.08, 0.5, dark) + h2 * smoothstep(0.75, 1.0, dark) * 0.7;
    tone -= hatch * 0.075;
  }

  // Grain: tooth and mottle attached to the surface, strongest in the mid-tones.
  float t = clamp(tone, 0.0, 1.0);
  vec3 gp = gAbs.y > 0.5 && uHatch > 0.0 ? vGWorld * 45.0 : vGLocal * 110.0; // ground: world; walls and the car: their own space
  float tooth = gNoise(gp) * 0.75 + gNoise(gp * 0.27) * 0.25;
  float fine = 1.0 - smoothstep(0.4, 1.2, fwidth(gp.x) + fwidth(gp.y) + fwidth(gp.z)); // fade where sub-pixel
  tone = t + (tooth - 0.5) * 2.0 * t * (1.0 - t) * 4.0 * uGrain * fine;

  vec3 gCol = clamp(tone, 0.0, 1.0) * vec3(${TINT.join(', ')});
  #ifdef G_LAMP
  // Light is the only colour in the Graphite art: cream headlamps, red-orange brake lamps, keeping
  // a little of the drawn tone (lookdev lamps.keep_tone). Sides split along the car's length.
  float gKeep = 0.55 + 0.45 * clamp(tone, 0.0, 1.0);
  gCol = mix(gCol, gKeep * vec3(1.0, 0.95, 0.82), step(1.5, vGLocal.z) * uHead);
  gCol = mix(gCol, gKeep * vec3(1.0, 0.4, 0.26), step(vGLocal.z, -1.7) * uBrake);
  #endif
  gl_FragColor = vec4(gCol, diffuseColor.a);
}
`

/**
 * A graphite material for a class name or explicit params. Lighting runs in three.js; the
 * fragment output is replaced by the drawn tone. `style` enables a per-instance style attribute.
 */
export function graphiteMaterial(shared, cls, { style = false, side = THREE.FrontSide, transparent = false, opacity = 1 } = {}) {
  const P = { ...L, hatch: 0, ...(typeof cls === 'string' ? CLASSES[cls] : cls) }
  const spec = (P.spec ?? 0) > 0
  const m = spec
    ? new THREE.MeshPhongMaterial({ color: 0xffffff, specular: 0xffffff, shininess: P.shininess ?? 40, side, transparent, opacity })
    : new THREE.MeshLambertMaterial({ color: 0xffffff, side, transparent, opacity })
  m.defines = { ...(spec ? { G_SPEC: '' } : {}), ...(P.windows ? { G_WINDOWS: '' } : {}), ...(P.water ? { G_WATER: '' } : {}), ...(P.lamp ? { G_LAMP: '' } : {}), ...(style || P.windows ? { G_STYLE: '' } : {}) }
  const own = {
    uBase: { value: P.base }, uLift: { value: P.lift }, uGamma: { value: P.gamma }, uSpec: { value: P.spec ?? 0 },
    uGrain: { value: P.grain }, uForm: { value: P.form }, uHatch: { value: P.hatch ?? 0 },
    ...(P.lamp ? { uHead: { value: 0 }, uBrake: { value: 0 } } : {}),
  }
  m.userData.graphite = own
  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, own, shared)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_PARS)
      .replace('#include <project_vertex>', '#include <project_vertex>\n' + VERT_MAIN)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAG_PARS)
      .replace('#include <opaque_fragment>', FRAG_MAIN)
      .replace('#include <tonemapping_fragment>', '')
      .replace('#include <colorspace_fragment>', '')
  }
  m.customProgramCacheKey = () => 'graphite-v1'
  return m
}

// ---------------------------------------------------------------------------------------------
// Post: normals + depth in one override pass, then composite (lines, paper tooth, vignette).

const NORMAL_DEPTH = {
  vertexShader: /* glsl */`
    #include <common>
    varying vec3 vN; varying float vZ;
    void main() {
      #include <beginnormal_vertex>
      #include <defaultnormal_vertex>
      #include <begin_vertex>
      #include <project_vertex>
      vN = normalize(transformedNormal); vZ = -mvPosition.z;
    }`,
  fragmentShader: /* glsl */`
    varying vec3 vN; varying float vZ;
    void main() { gl_FragColor = vec4(normalize(vN) * 0.5 + 0.5, vZ); }`,
}

const COMPOSITE = {
  vertexShader: /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tColor, tND; uniform vec2 uTexel; uniform float uLine, uFogNear, uFogFar, uPx, uVignette;
    uniform vec3 uPaper;
    varying vec2 vUv;
    float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float n21(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
    vec4 nd(vec2 uv) { vec4 s = texture2D(tND, uv); return vec4(s.rgb * 2.0 - 1.0, s.a); }
    void main() {
      vec3 col = texture2D(tColor, vUv).rgb;
      // A slow wobble so lines read as drawn, not plotted.
      vec2 px = gl_FragCoord.xy / uPx;
      vec2 wob = (vec2(n21(px * 0.045), n21(px * 0.045 + 17.0)) - 0.5) * 1.4 * uTexel;
      vec2 o = uTexel * uLine, uv = vUv + wob;
      vec4 c = nd(uv), l = nd(uv - vec2(o.x, 0.0)), r = nd(uv + vec2(o.x, 0.0)), d = nd(uv - vec2(0.0, o.y)), u = nd(uv + vec2(0.0, o.y));
      float z = c.a;
      float edge = 0.0;
      if (z > 0.0) {
        // Inverse depth is affine across a plane, so its second difference is zero on flat
        // surfaces and large at silhouettes and folds.
        float ic = 1.0 / z, il = l.a > 0.0 ? 1.0 / l.a : 0.0, ir = r.a > 0.0 ? 1.0 / r.a : 0.0, id = d.a > 0.0 ? 1.0 / d.a : 0.0, iu = u.a > 0.0 ? 1.0 / u.a : 0.0;
        float dz = max(abs(il + ir - 2.0 * ic), abs(id + iu - 2.0 * ic)) / ic;
        float depthEdge = smoothstep(0.02, 0.06, dz);
        float nEdge = smoothstep(0.3, 0.6, max(max(1.0 - dot(c.rgb, l.rgb), 1.0 - dot(c.rgb, r.rgb)), max(1.0 - dot(c.rgb, d.rgb), 1.0 - dot(c.rgb, u.rgb))));
        edge = max(depthEdge, nEdge);
        // Distance softens lines toward the paper, a little behind the tone fog.
        edge *= 1.0 - 0.85 * smoothstep(uFogNear * 0.8, uFogFar, z);
      } else {
        // Sky next to geometry: the silhouette against the page.
        float m = max(max(l.a, r.a), max(d.a, u.a));
        edge = m > 0.0 ? 1.0 - 0.85 * smoothstep(uFogNear * 0.8, uFogFar, m) : 0.0;
      }
      float stroke = 1.0 - 0.25 * n21(px * vec2(0.9, 0.12)); // uneven pressure along the line
      col = mix(col, vec3(0.3), clamp(edge, 0.0, 1.0) * 0.7 * stroke);
      // Paper tooth: graphite catches on the ridges, so darker tone breaks up more.
      float tooth = n21(px * 0.9) * 0.6 + n21(px * 0.33) * 0.4;
      float cover = clamp(1.0 - dot(col, vec3(0.333)) / dot(uPaper, vec3(0.333)), 0.0, 1.0);
      col = mix(col, uPaper, cover * (tooth - 0.5) * 0.22);
      // The page: the drawing fades a little toward its edges.
      vec2 q = vUv - 0.5;
      col = mix(col, uPaper, smoothstep(0.42, 0.75, length(q * vec2(1.0, 0.8))) * uVignette);
      gl_FragColor = vec4(col, 1.0);
    }`,
}

/** The post pipeline: scene → (colour, normal+depth) → composite to screen. */
export function createPost(renderer, { line = 1, fogNear = 90, fogFar = 520 } = {}) {
  const opts = { type: THREE.HalfFloatType, depthBuffer: true, colorSpace: THREE.NoColorSpace }
  const color = new THREE.WebGLRenderTarget(1, 1, opts)
  const nd = new THREE.WebGLRenderTarget(1, 1, { ...opts, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter })
  const ndMat = new THREE.ShaderMaterial({ ...NORMAL_DEPTH })
  const comp = new THREE.ShaderMaterial({
    ...COMPOSITE, depthTest: false, depthWrite: false,
    uniforms: {
      tColor: { value: color.texture }, tND: { value: nd.texture }, uTexel: { value: new THREE.Vector2() }, uLine: { value: line },
      uFogNear: { value: fogNear }, uFogFar: { value: fogFar }, uPx: { value: 1 }, uVignette: { value: 1 },
      uPaper: { value: new THREE.Vector3(...PAPER) },
    },
  })
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), comp)
  quad.frustumCulled = false
  const postScene = new THREE.Scene(); postScene.add(quad)
  const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const clearND = new THREE.Color(0.5, 0.5, 1), paper = new THREE.Color(...PAPER)

  return {
    setSize(w, h, pixelRatio) {
      const W = Math.max(1, Math.round(w * pixelRatio)), H = Math.max(1, Math.round(h * pixelRatio))
      color.setSize(W, H); nd.setSize(W, H)
      comp.uniforms.uTexel.value.set(1 / W, 1 / H); comp.uniforms.uPx.value = pixelRatio
      comp.uniforms.uLine.value = Math.max(1, pixelRatio * line)
    },
    /** `skipND`: objects drawn in colour only (soft overlays that must not make lines). */
    render(scene, camera, skipND = []) {
      renderer.setRenderTarget(color); renderer.setClearColor(paper, 1); renderer.clear(); renderer.render(scene, camera)
      // Normals + depth: alpha 0 marks the sky.
      scene.overrideMaterial = ndMat
      for (const o of skipND) o.visible = false
      const prevShadow = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false
      renderer.setRenderTarget(nd); renderer.setClearColor(clearND, 0); renderer.clear()
      renderer.render(scene, camera)
      renderer.shadowMap.autoUpdate = prevShadow
      scene.overrideMaterial = null
      for (const o of skipND) o.visible = true
      renderer.setRenderTarget(null); renderer.render(postScene, postCam)
    },
    uniforms: comp.uniforms,
    dispose() { color.dispose(); nd.dispose(); ndMat.dispose(); comp.dispose(); quad.geometry.dispose() },
  }
}

/**
 * A soft footprint under the car (lookdev ground: body footprint plus tyre contacts), so the car
 * sits on the road in shade as well as in sun. Drawn in colour only.
 */
export function contactShadow({ length = 4.26, width = 1.8, front = 2.04, rear = 2.22, hubs = [] } = {}) {
  const geo = new THREE.PlaneGeometry(width + 1.6, length + 1.6).rotateX(-Math.PI / 2).translate(0, .02, (front - rear) / 2)
  const tyres = hubs.map(h => new THREE.Vector2(h[0], h[2]))
  while (tyres.length < 4) tyres.push(new THREE.Vector2(99, 99))
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    uniforms: { uHalf: { value: new THREE.Vector2(width * .5, length * .5) }, uMid: { value: (front - rear) / 2 }, uTyres: { value: tyres }, uStrength: { value: .26 } },
    vertexShader: `varying vec2 vP; void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec2 uHalf; uniform float uMid, uStrength; uniform vec2 uTyres[4]; varying vec2 vP;
      float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
      void main() {
        float body = 1.0 - smoothstep(-0.35, 0.55, box(vP - vec2(0.0, uMid), uHalf * vec2(0.92, 0.96), 0.5));
        float tyre = 0.0;
        for (int i = 0; i < 4; i++) tyre = max(tyre, 1.0 - smoothstep(0.0, 0.3, box(vP - uTyres[i], vec2(0.12, 0.22), 0.1)));
        gl_FragColor = vec4(vec3(0.18, 0.17, 0.16), clamp(body * uStrength + tyre * 0.55, 0.0, 0.85));
      }`,
  })
  const mesh = new THREE.Mesh(geo, mat); mesh.renderOrder = -1; mesh.name = 'contact'
  return { mesh, dispose() { geo.dispose(); mat.dispose() } }
}
