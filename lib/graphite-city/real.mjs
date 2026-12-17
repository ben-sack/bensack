// Graphite City: the 'real' style (development exploration): as close to photoreal as real-time
// three.js allows here, with no stylised filter. Loaded only when chosen (game.mjs imports it on
// demand; its sky images are fetched only from here).
//
//   Materials  every graphite material gets a physically based counterpart: the world's surfaces
//              keep their real colours (surfaces.mjs) and drawn detail (brick courses, panes,
//              lettering, lit rooms) and add roughness, metalness and procedural relief per material
//              id; the car gets clear-coated paint (metallic flake per paint), dark glass, chrome,
//              rubber, lit lenses.
//   Light      image-based lighting from a CC0 sky (Poly Haven, 1k RGBE) per time of day, turned so
//              its sun stands where the scene's sun does. Its sun is clipped out of the image and
//              given back as the scene's shadow-casting sun with the energy it carried; the lower
//              hemisphere becomes the ground's bounce. Exposure is metered from the sky's own
//              horizontal illuminance (+ an EV bias per hour).
//   Finish     (composite) the sky behind the city, aerial haze, ambient occlusion, bloom on lamps
//              and the sun, ACES filmic tone mapping, sRGB.
//
// What it reaches, honestly: lighting, materials and the car read as real; the city's geometry is
// the procedural boxes and blobs it always was (no window reveals, cornices, kerb bevels, leaves),
// so close-ups of buildings and trees read as a clean architectural render rather than a photo.

import * as THREE from 'three'
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js'
import { SOURCES, patchedInfo, LAMPS } from './graphite.mjs'

export const ENV_BASE = '/graphite-city/env/'
// Skies per time of day: CC0 from polyhaven.com (credit appreciated, not required).
//   ev     exposure bias in stops (dusk is exposed as dusk, not as day)
//   haze   aerial extinction per metre; bloom how much of the overbright glows
export const REAL_TIMES = Object.freeze({
  day: Object.freeze({ sky: 'kloofendal_48d_partly_cloudy_puresky_1k.hdr', ev: 0, haze: 1 / 4200, bloom: .05 }),
  golden: Object.freeze({ sky: 'table_mountain_1_puresky_1k.hdr', ev: 0, haze: 1 / 3000, bloom: .08 }),
  dusk: Object.freeze({ sky: 'qwantani_dusk_2_puresky_1k.hdr', ev: -2, haze: 1 / 2600, bloom: .22 }),
})

/**
 * Prepares a sky image (RGBA float rows, top row first, equirectangular) for lighting the scene:
 * finds its sun (the brightest pixel), clips it out above `clip`× the sky's median and measures the
 * irradiance it carried, turns the image so the sun's azimuth matches `sunDir` (three.js
 * equirectangular convention), and replaces the lower hemisphere with the ground's bounce.
 * Pure: returns a new array.
 */
export function prepareSky(data, W, H, { sunDir, clip = 40, ground = .12 } = {}) {
  const lum = i => .2126 * data[i] + .7152 * data[i + 1] + .0722 * data[i + 2]
  let peak = 0, pi = 0
  const upper = new Float32Array(W * H / 2)
  for (let i = 0; i < W * H; i++) { const l = lum(i * 4); if (l > peak) { peak = l; pi = i } if (i < W * H / 2) upper[i] = l }
  const median = upper.sort()[upper.length >> 1]
  const T = Math.max(median * clip, 1)
  const px = pi % W, py = Math.floor(pi / W)
  const want = Math.atan2(sunDir[2], sunDir[0]) / (2 * Math.PI) + .5
  const shift = ((Math.round((want - (px + .5) / W) * W) % W) + W) % W
  const out = new Float32Array(W * H * 4)
  let sunE = 0, sr = 0, sg = 0, sb = 0, skyE = 0
  for (let y = 0; y < H; y++) {
    const th = (y + .5) / H * Math.PI, dO = Math.sin(th) * (Math.PI / H) * (2 * Math.PI / W), c = Math.cos(th)
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4, o = (y * W + (x + shift) % W) * 4
      let r = data[i], g = data[i + 1], b = data[i + 2]
      const l = lum(i)
      if (l > T) { const k = T / l, e = (l - T) * dO; sunE += e; sr += r * (1 - k) * dO; sg += g * (1 - k) * dO; sb += b * (1 - k) * dO; r *= k; g *= k; b *= k }
      if (c > 0) skyE += (.2126 * r + .7152 * g + .0722 * b) * c * dO
      out[o] = r; out[o + 1] = g; out[o + 2] = b; out[o + 3] = 1
    }
  }
  // Below the horizon: the city's ground lit by sky and sun (Lambert: albedo · E / π), meeting
  // the sky's own horizon over a few degrees.
  const sunUp = Math.max(0, sunDir[1] / Math.hypot(...sunDir))
  const groundL = ground * (skyE + sunE * sunUp) / Math.PI
  const half = H / 2, blend = Math.max(1, Math.round(H / 60))
  for (let y = Math.floor(half); y < H; y++) {
    const k = Math.min(1, (y - half + .5) / blend)
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4, h = ((Math.floor(half) - 1) * W + x) * 4
      for (let ch = 0; ch < 3; ch++) out[o + ch] = out[h + ch] * (1 - k) + groundL * k
    }
  }
  const sl = sr + sg + sb || 1
  return { data: out, sunE, sunColor: sunE > 0 ? [sr / sl * 3, sg / sl * 3, sb / sl * 3] : [1, 1, 1], skyE, groundL, shift, sunAt: { x: px, y: py, elevation: 90 - (py + .5) / H * 180 }, median }
}

/** Exposure for a sky: a grey card under its horizontal illuminance lands at mid grey, plus the hour's bias. */
export const meterExposure = (skyE, sunE, sunUp, ev = 0) => Math.PI / Math.max(1e-4, skyE + sunE * Math.max(0, sunUp)) * 2 ** ev

// ── Materials ───────────────────────────────────────────────────────────────────────────────
const { VERT_PARS, VERT_MAIN, FRAG_PARS, FRAG_MAIN } = SOURCES
// The approved treatment's surface reading, verbatim: planar coordinates, material id, real colour,
// drawn detail (courses, panes, lettering, shader windows) and lit rooms (gEmit). It ends before
// any tone is worked out.
const DETAIL_FROM = '  vec3 gAbs = abs(gN);', DETAIL_TO = '  float shade = lift'
if (!FRAG_MAIN.includes(DETAIL_FROM) || !FRAG_MAIN.includes(DETAIL_TO)) throw Error('real: the treatment no longer reads surfaces where expected')
export const DETAIL = FRAG_MAIN.slice(FRAG_MAIN.indexOf(DETAIL_FROM), FRAG_MAIN.indexOf(DETAIL_TO))

const REAL_PARS = /* glsl */`
uniform float uLampRad, uPoolE;
vec3 rLin(vec3 c) { return pow(clamp(c, 0.0, 1.0), vec3(2.2)); }
// Relief from a height field by its screen derivatives (three.js perturbNormalArb).
vec3 rBump(vec3 pos, vec3 n, float h, float faceDir) {
  vec2 dH = vec2(dFdx(h), dFdy(h));
  vec3 px = dFdx(pos), py = dFdy(pos);
  if (dot(px, px) < 1e-14 || dot(py, py) < 1e-14) return n;
  vec3 sx = normalize(px), sy = normalize(py);
  vec3 r1 = cross(sy, n), r2 = cross(n, sx);
  float det = dot(sx, r1) * faceDir;
  if (abs(det) < 1e-5) return n; // edge-on: no relief (and no NaN)
  return normalize(abs(det) * n - sign(det) * (dH.x * r1 + dH.y * r2));
}
`
// World surfaces: after the colour and detail, before lighting.
const REAL_SURF = /* glsl */`
{
  vec3 gN = normalize(vGNormal);
  vec3 gV = normalize(cameraPosition - vGWorld);
${DETAIL}
  vec3 rA = albedo * cMul;
  float rRough = 0.86, rMetal = 0.0, rH = 0.0;
  float mpp = length(fwidth(vGWorld)); // metres per pixel
  float fineK = 1.0 - smoothstep(0.004, 0.03, mpp), midK = 1.0 - smoothstep(0.02, 0.15, mpp);
  vec3 rEmit = vec3(0.0);
  if (isMat(mat, M_BRICK) && wallFace) {
    float row = gY / 0.15, v = gU / 0.45 + 0.5 * mod(floor(row), 2.0), lod = gLod(row);
    float mortar = max(gStripes(row, 0.1), gStripes(v, 0.05)) * lod;
    rA = mix(albedo * (0.82 + 0.26 * gHash(vec3(floor(v), floor(row), 1.0))), vec3(0.6, 0.58, 0.54), mortar);
    rH = -mortar * 0.5 + gNoise(vGWorld * 14.0) * 0.12 * fineK; rRough = 0.9;
  } else if (isMat(mat, M_STONE) && wallFace) {
    float row = gY / 0.62, v = gU / 1.25 + 0.5 * mod(floor(row), 2.0);
    float joint = max(gStripes(row, 0.04), gStripes(v, 0.025)) * gLod(row);
    rH = -joint * 0.5 + gNoise(vGWorld * 6.0) * 0.18 * midK; rRough = 0.82;
  } else if (isMat(mat, M_STONE)) {
    rH = gNoise(vGWorld * 8.0) * 0.15 * midK; rRough = 0.8;
  } else if (isMat(mat, M_CONCRETE)) {
    float joint = max(gStripes(gU / 3.0, 0.015), gStripes(gY / 1.75, 0.02)) * gLod(gU / 3.0) * (wallFace ? 1.0 : 0.0);
    rH = -joint * 0.4 + (gNoise(vGWorld * 3.0) * 0.6 + gNoise(vGWorld * 17.0) * 0.4) * 0.14 * midK; rRough = 0.9;
  } else if (isMat(mat, M_GLASS) || isMat(mat, M_CURTAIN)) {
    // Glass: the sky's reflection does the work (the drawing's painted sheen is left out). Panes
    // tilt a little each, as real glazing does.
    bool cw = isMat(mat, M_CURTAIN);
    float fh = param > 0.5 ? param : 3.6, pu = gU / (cw ? 1.5 : 1.2), pv = gY / (cw ? fh : 1.9);
    float pane = gHash(vec3(floor(pu), floor(pv), 3.0));
    rA = albedo * 0.32; rRough = 0.03 + 0.03 * pane;
    rH = (fract(pu) * (pane - 0.5) + fract(pv) * (gHash(vec3(floor(pu), floor(pv), 8.0)) - 0.5)) * 0.06;
    if (cw && wallFace) {
      float lod = gLod(pu);
      float mull = max(gStripes(pu, 0.05), gStripes(pv, 0.04)) * lod;
      float spand = (1.0 - smoothstep(0.17, 0.2, fract(pv))) * gLod(pv);
      rA = mix(rA, albedo * 0.5, spand); rRough = mix(rRough, 0.25, spand);
      rA = mix(rA, vec3(0.55, 0.56, 0.57), mull); rMetal = mull * 0.85; rRough = mix(rRough, 0.35, mull);
    }
  } else if (isMat(mat, M_METAL)) {
    float s = (wallFace ? gU : (gAbs.x > gAbs.z ? vGWorld.z : vGWorld.x)) / 0.24;
    float bright = dot(albedo, LUMA);
    rH = gStripes(s, 0.3) * gLod(s) * 0.5; rMetal = bright > 0.45 ? 0.75 : 0.2; rRough = bright > 0.45 ? 0.38 : 0.5;
  } else if (isMat(mat, M_ROOF)) {
    rH = gNoise(vGWorld * 9.0) * 0.4 * midK; rRough = 0.95;
  } else if (isMat(mat, M_TILES)) {
    float row = gY / 0.22; rH = (fract(row) - 0.5) * 0.25 * gLod(row) + gNoise(vGWorld * 7.0) * 0.1 * midK; rRough = 0.78;
  } else if (isMat(mat, M_FABRIC)) {
    rRough = 0.92; rH = gNoise(vGWorld * 30.0) * 0.05 * fineK;
  } else if (isMat(mat, M_WOOD)) {
    float pl = gU / 0.14; rH = -gStripes(pl, 0.08) * gLod(pl) * 0.4 + gNoise(vec3(gU * 3.0, gY * 40.0, 1.0)) * 0.08 * fineK; rRough = 0.72;
  } else if (isMat(mat, M_ASPHALT)) {
    // Aggregate in a worn, sun-bleached binder; patched repairs; sealed cracks (tar snakes).
    float n = gNoise(vec3(vGWorld.xz * 0.07, 1.0)), n2 = gNoise(vec3(vGWorld.xz * 0.5, 4.0)), agg = gNoise(vGWorld * 38.0), agg2 = gNoise(vGWorld * 11.0);
    float patchy = smoothstep(0.6, 0.63, gNoise(vec3(vGWorld.xz * 0.045, 7.0)));
    float cr = abs(gNoise(vec3(vGWorld.xz * 0.32, 3.0)) * 0.7 + gNoise(vec3(vGWorld.xz * 1.3, 5.0)) * 0.3 - 0.5);
    float tar = (1.0 - smoothstep(0.004, 0.012 + mpp * 0.6, cr)) * smoothstep(0.45, 0.6, gNoise(vec3(vGWorld.xz * 0.11, 9.0))) * midK;
    rA = albedo * (1.02 + 0.22 * (n - 0.5) + 0.12 * (n2 - 0.5) + 0.2 * (agg - 0.5) * fineK) * (1.0 - 0.22 * patchy) * (1.0 - 0.55 * tar);
    rH = (agg * fineK * 0.6 + agg2 * midK * 0.4) * 0.35 - tar * 0.2; rRough = mix(0.84 + 0.1 * agg2 - 0.05 * patchy, 0.45, tar);
  } else if (isMat(mat, M_PAVING)) {
    float j = max(gStripes(vGWorld.x / 1.5, 0.03), gStripes(vGWorld.z / 1.5, 0.03)) * gLod(vGWorld.x / 1.5) * (wallFace ? 0.0 : 1.0);
    rH = -j * 0.5 + gNoise(vGWorld * 12.0) * 0.12 * fineK; rRough = 0.84;
  } else if (isMat(mat, M_LAWN)) {
    rA = albedo * (0.7 + 0.4 * gNoise(vGWorld * 0.9)); rH = gNoise(vGWorld * 25.0) * 0.4 * fineK; rRough = 0.96;
  } else if (isMat(mat, M_FOLIAGE)) {
    rA = albedo * (0.62 + 0.4 * gNoise(vGWorld * 1.3)); rH = (gNoise(vGWorld * 4.0) * 0.7 + gNoise(vGWorld * 13.0) * 0.3) * 1.4 * midK; rRough = 0.78;
  } else if (isMat(mat, M_WATER)) {
    float t = uTime;
    rH = (gNoise(vec3(vGWorld.x * 0.9 + t * 0.3, vGWorld.z * 0.35, t * 0.2)) * 0.6 + gNoise(vec3(vGWorld.xz * 2.7, t * 0.5)) * 0.4) * 0.35 * midK;
    rA = vec3(0.07, 0.11, 0.12); rRough = 0.04;
  } else if (isMat(mat, M_MARKING)) {
    rRough = 0.6; rH = gNoise(vGWorld * 30.0) * 0.08 * fineK;
  } else if (isMat(mat, M_TRIM)) {
    rRough = 0.5;
  } else if (isMat(mat, M_SIGN)) {
    rRough = 0.45;
  } else if (isMat(mat, M_LAMP)) {
    // Lamp heads light at night; signal lenses are lit by day too.
    float sat = max(albedo.r, max(albedo.g, albedo.b)) - min(albedo.r, min(albedo.g, albedo.b));
    rRough = 0.25; rEmit = rLin(albedo) * uLampRad * (sat > 0.15 ? 0.35 : uNight);
  } else if (isMat(mat, M_FAR)) {
    rRough = 0.95;
  } else {
    rH = gNoise(vGWorld * 5.0) * 0.08 * midK + gNoise(vGWorld * 23.0) * 0.05 * fineK; // render and paint
  }
  // Shader windows on walls seen obliquely (the drawing's): glass there.
  if (param > 0.5 && wallFace && !isMat(mat, M_GLASS) && !isMat(mat, M_CURTAIN) && !isMat(mat, M_FABRIC) && !isMat(mat, M_SIGN)) {
    float fy = gY / param, fu = gU / 2.7;
    float win = smoothstep(0.30, 0.33, fract(fy)) * (1.0 - smoothstep(0.86, 0.89, fract(fy))) * smoothstep(0.22, 0.25, fract(fu)) * (1.0 - smoothstep(0.75, 0.78, fract(fu))) * step(param, gY) * gLod(fu);
    rA = mix(rA, vec3(0.1, 0.12, 0.14), win); rRough = mix(rRough, 0.04, win); rH *= 1.0 - win;
  }
  diffuseColor.rgb = rLin(rA) * 0.92;
  roughnessFactor = rRough; metalnessFactor = rMetal;
  normal = rBump(-vViewPosition, normal, rH * 0.012, faceDirection);
  // Lit rooms and shopfronts as night falls (the drawing's gEmit), warm.
  totalEmissiveRadiance += rEmit + vec3(1.0, 0.7, 0.4) * gEmit * gEmit * uNight * uLampRad * 0.1;
}
`
// Reflections that would show the street and the buildings opposite (not in the sky image) are
// dimmed: a horizon occlusion on world surfaces.
const REAL_SPEC_OCC = /* glsl */`
#if defined( RE_IndirectSpecular )
{
  vec3 rR = reflect(-normalize(cameraPosition - vGWorld), normalize(vGNormal));
  radiance = mix(iblIrradiance * 0.1, radiance, mix(0.25, 1.0, smoothstep(-0.02, 0.3, rR.y))); // the city opposite, roughly
}
#endif
`
// Night light: pools under the nearest street lamps and the low beams (the drawing's shapes, as
// irradiance on the physical surface).
const REAL_NIGHT = /* glsl */`
if (uNight > 0.001) {
  vec3 rNw = normalize(vGNormal); float rGlow = 0.0;
  for (int i = 0; i < ${LAMPS}; i++) {
    vec4 Lp = uLamps[i];
    if (Lp.w <= 0.0) continue;
    vec3 d = Lp.xyz - vGWorld; float dist = length(d);
    rGlow += Lp.w * (1.0 - smoothstep(3.0, 14.0, dist)) * 1.6 / (1.0 + dist * dist * 0.03) * max(dot(rNw, d / dist), 0.0);
  }
  if (uHeadOn > 0.0) {
    vec3 hF = normalize(vec3(uHeadDir.x, 0.0, uHeadDir.z)), hS = vec3(hF.z, 0.0, -hF.x);
    for (int k = 0; k < 2; k++) {
      vec3 hd = vGWorld - uHeadPos - (k == 0 ? uHeadSide : -uHeadSide); float hl = max(length(hd), 1e-3); vec3 hn = hd / hl;
      float hf = dot(hn, hF);
      if (hf <= 0.0) continue;
      float spread = 1.0 - smoothstep(0.3, 0.52, abs(atan(dot(hn, hS), hf)));
      float cut = mix(0.08, 1.0, 1.0 - smoothstep(-0.03, -0.006, hn.y));
      rGlow += uHeadOn * spread * cut * smoothstep(0.4, 2.2, hl) * 6.0 / (1.0 + hl * hl * 0.06) * max(dot(rNw, -hn), 0.0);
    }
  }
  reflectedLight.directDiffuse += vec3(1.0, 0.8, 0.56) * rGlow * uNight * uPoolE * BRDF_Lambert(material.diffuseColor);
}
`
// The car: paint flake (metallic paints) on the base layer under a smooth clear coat; lamps.
const REAL_CAR = /* glsl */`
{
  #ifdef R_FLAKE
  if (uFlake > 0.0) {
    vec3 fc = vGLocal * 420.0;
    float lod = 1.0 - smoothstep(0.35, 1.0, length(fwidth(fc)));
    vec3 fl = vec3(gHash(floor(fc)), gHash(floor(fc) + 7.1), gHash(floor(fc) + 3.7)) - 0.5;
    normal = normalize(normal + fl * 0.35 * uFlake * lod);
    roughnessFactor = mix(roughnessFactor + 0.06 * uFlake, roughnessFactor, lod);
  }
  #endif
  #ifdef G_LAMP
  // Head lamps ahead of the band, tail and brake lamps behind it (red lenses; the centre strip is
  // a red reflector, dark).
  float rHeadZ = step(uLampBand.x, vGLocal.z) * step(uLampBand.y, vGLocal.y), rRear = step(vGLocal.z, uLampBand.z);
  float rOuter = rRear * step(uLampBand.w, abs(vGLocal.x));
  if (rRear > 0.5) { diffuseColor.rgb = vec3(0.32, 0.008, 0.006); roughnessFactor = 0.08; metalnessFactor = 0.0; }
  float rBowl = 1.0, rBulb = 0.0;
  if (uLensGlow > 0.5) {
    float r = length(vec2(abs(vGLocal.x) - uHeadC.x, vGLocal.y - uHeadC.y)) / uHeadC.z;
    float into = smoothstep(-0.2, 0.9, dot(normalize(cameraPosition - vGWorld), normalize(vec3(uHeadDir.x, 0.0, uHeadDir.z))));
    rBowl = 1.0 - smoothstep(0.35, 1.0, r); rBulb = (1.0 - smoothstep(0.0, 0.3, r)) * into;
  }
  totalEmissiveRadiance += vec3(1.0, 0.93, 0.82) * rHeadZ * uHead * (rBowl * 0.6 + rBulb * 3.0) * uLampRad;
  totalEmissiveRadiance += vec3(1.0, 0.06, 0.03) * rOuter * (uBrake * 1.2 + uHead * 0.25) * uLampRad;
  #endif
}
`

// Car parts: physically based stand-ins for the drawn classes (paint is set per paint).
const CAR = {
  body: { color: 0x9e1410, roughness: .38, metalness: 0, clearcoat: 1, clearcoatRoughness: .03 },
  glass: { color: 0x14191c, roughness: .03, metalness: 0, clearcoat: 0 },
  chrome: { color: 0xf2f2f2, roughness: .07, metalness: 1 },
  trim: { color: 0x0b0b0b, roughness: .5, metalness: 0 },
  black: { color: 0x060606, roughness: .7, metalness: 0 },
  lights: { color: 0xe8e8e8, roughness: .06, metalness: .6, lamp: true },
  lens: { color: 0xdcdcdc, roughness: .05, metalness: .5, lamp: true },
  rim: { color: 0xc8cacc, roughness: .22, metalness: 1 },
  rubber: { color: 0x0f0f0f, roughness: .82, metalness: 0 },
  plate: { color: 0xe8e4d8, roughness: .4, metalness: 0 },
}

/**
 * The real style for a running city. `materialFor(graphiteMaterial)` gives its counterpart;
 * `enter()`/`exit()` bracket a real pass (its lights); `ready` once the hour's sky is in.
 */
export function createRealStyle({ renderer, built, shared, post, time = 'day', onReady = () => {}, onError = () => {} }) {
  const { sun, hemi, sunDir } = built
  const U = { uLampRad: { value: 4 }, uPoolE: { value: 1 }, uFlake: { value: 0 } }
  const mats = new Set()
  const skies = new Map() // file → { tex, env, meta } (bounded: the hours' three skies)
  const loader = new HDRLoader().setDataType(THREE.FloatType)
  const pmrem = new THREE.PMREMGenerator(renderer)
  let current = null, previous = null, fade = 1, wanted = time, shown = null, disposed = false, active = false, saved = null, ready = false
  const ctl = new AbortController()
  const rig = { sunE: 0, sunColor: new THREE.Color(1, 1, 1), exposure: 1, haze: 1 / 4000, bloom: .1 }

  function load(name) {
    const T = REAL_TIMES[name], file = T.sky
    if (skies.has(file)) return skies.get(file).promise
    const entry = { promise: null, sky: null }
    entry.promise = fetch(ENV_BASE + file, { signal: ctl.signal }).then(r => { if (!r.ok) throw Error(file + ' ' + r.status); return r.arrayBuffer() }).then(buf => {
      if (disposed) return null
      const t = loader.parse(buf)
      const sky = prepareSky(t.data, t.width, t.height, { sunDir: sunDirFor(name) })
      const half = new Uint16Array(sky.data.length)
      for (let i = 0; i < half.length; i++) half[i] = THREE.DataUtils.toHalfFloat(sky.data[i])
      const tex = new THREE.DataTexture(half, t.width, t.height, THREE.RGBAFormat, THREE.HalfFloatType)
      Object.assign(tex, { flipY: true, mapping: THREE.EquirectangularReflectionMapping, colorSpace: THREE.LinearSRGBColorSpace, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, wrapS: THREE.RepeatWrapping, needsUpdate: true })
      const env = pmrem.fromEquirectangular(tex)
      entry.sky = { tex, env, meta: { ...sky, data: undefined } }
      return entry.sky
    })
    skies.set(file, entry)
    return entry.promise
  }
  const sunDirFor = name => { const d = { day: [-.55, .78, .32], golden: [-.93, .33, .15], dusk: [-.9, .1, .42] }[name]; const l = Math.hypot(...d); return d.map(v => v / l) }

  function use(name, { instant = false } = {}) {
    wanted = name
    load(name).then(sky => {
      if (!sky || disposed || wanted !== name) return
      if (current !== sky) { previous = current; current = sky; fade = previous && !instant ? 0 : 1 }
      const T = REAL_TIMES[name], m = sky.meta, up = sunDirFor(name)[1]
      rig.sunE = m.sunE; rig.sunColor.setRGB(...m.sunColor); rig.exposure = meterExposure(m.skyE, m.sunE, up, T.ev); rig.haze = T.haze; rig.bloom = T.bloom
      U.uLampRad.value = 3.5 / rig.exposure; U.uPoolE.value = 2.2 / rig.exposure
      for (const mat of mats) mat.envMap = current.env.texture
      const pu = post.uniforms
      pu.tRSky.value = current.tex; pu.tRSkyPrev.value = (previous ?? current).tex
      pu.uRExposure.value = rig.exposure; pu.uRHaze.value = rig.haze; pu.uRBloom.value = rig.bloom
      pu.uRSunE.value = m.sunE; pu.uRSunC.value.copy(rig.sunColor)
      shown = name
      if (!ready) { ready = true; onReady() }
    }).catch(err => { if (!disposed && err?.name !== 'AbortError') onError(err) })
  }

  // ── Composite (post.addStyle): sky, haze, occlusion, bloom, tone mapping ──────────────────
  const bloomOpts = { type: THREE.HalfFloatType, depthBuffer: false, colorSpace: THREE.NoColorSpace }
  const b1 = new THREE.WebGLRenderTarget(1, 1, bloomOpts), b2 = new THREE.WebGLRenderTarget(1, 1, bloomOpts)
  const quadVert = `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`
  const bright = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, vertexShader: quadVert,
    uniforms: { tColor: { value: post.targets.color.texture }, uTexel: { value: new THREE.Vector2() }, uExp: { value: 1 } },
    fragmentShader: `uniform sampler2D tColor; uniform vec2 uTexel; uniform float uExp; varying vec2 vUv;
      void main() {
        vec3 c = vec3(0.0);
        for (int i = 0; i < 4; i++) { vec2 o = (vec2(float(i / 2), float(i - (i / 2) * 2)) - 0.5) * uTexel * 2.0; c += texture2D(tColor, vUv + o).rgb; }
        c = c * 0.25 * uExp; float l = max(c.r, max(c.g, c.b));
        if (!(l < 1e5)) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; } // one bad pixel must not bloom into a box
        gl_FragColor = vec4(c * smoothstep(0.9, 2.5, l) / max(l, 1e-3) * min(l, 16.0), 1.0);
      }`,
  })
  const blur = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, vertexShader: quadVert,
    uniforms: { tIn: { value: null }, uDir: { value: new THREE.Vector2() } },
    fragmentShader: `uniform sampler2D tIn; uniform vec2 uDir; varying vec2 vUv;
      void main() {
        vec3 c = texture2D(tIn, vUv).rgb * 0.227;
        c += (texture2D(tIn, vUv + uDir * 1.38).rgb + texture2D(tIn, vUv - uDir * 1.38).rgb) * 0.316;
        c += (texture2D(tIn, vUv + uDir * 3.23).rgb + texture2D(tIn, vUv - uDir * 3.23).rgb) * 0.07;
        gl_FragColor = vec4(c, 1.0);
      }`,
  })
  let bSize = [1, 1]
  const camWorld = new THREE.Matrix4()
  post.addStyle('real', {
    uniforms: {
      tRSky: { value: null }, tRSkyPrev: { value: null }, uRFade: { value: 1 }, tRBloom: { value: b1.texture },
      uRCamWorld: { value: camWorld }, uRTan: { value: new THREE.Vector2(1, 1) }, uRExposure: { value: 1 }, uRHaze: { value: 1 / 4000 },
      uRBloom: { value: .1 }, uRSunDir: { value: new THREE.Vector3(0, 1, 0) }, uRSunE: { value: 0 }, uRSunC: { value: new THREE.Color(1, 1, 1) },
    },
    fragmentShader: /* glsl */`
      uniform sampler2D tColor, tND, tAO, tRSky, tRSkyPrev, tRBloom; uniform vec2 uAoTexel, uRTan; uniform float uAO, uPx;
      uniform mat4 uRCamWorld; uniform float uRFade, uRExposure, uRHaze, uRBloom, uRSunE; uniform vec3 uRSunDir, uRSunC;
      varying vec2 vUv;
      float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float occlusion(vec2 uv, float z) {
        float s = 0.0, w = 0.0;
        for (int i = 0; i < 4; i++) for (int j = 0; j < 4; j++) {
          vec2 a = texture2D(tAO, uv + (vec2(float(i), float(j)) - 1.5) * uAoTexel).rg;
          float k = exp(-abs(a.g - z) / max(z, 0.5) * 60.0);
          s += a.r * k; w += k;
        }
        return w > 1e-4 ? s / w : 1.0;
      }
      vec2 equirect(vec3 d) { return vec2(atan(d.z, d.x) * 0.15915494 + 0.5, asin(clamp(d.y, -1.0, 1.0)) * 0.31830989 + 0.5); }
      vec3 sky(vec3 d, float lod) { vec2 uv = equirect(d); return mix(textureLod(tRSkyPrev, uv, lod).rgb, textureLod(tRSky, uv, lod).rgb, uRFade); }
      vec3 RRTAndODTFit(vec3 v) { vec3 a = v * (v + 0.0245786) - 0.000090537; vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081; return a / b; }
      vec3 aces(vec3 c) {
        const mat3 IN = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
        const mat3 OUT = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
        return clamp(OUT * RRTAndODTFit(IN * (c / 0.6)), 0.0, 1.0);
      }
      vec3 srgb(vec3 c) { return mix(1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, 12.92 * c, step(c, vec3(0.0031308))); }
      void main() {
        vec3 col = texture2D(tColor, vUv).rgb;
        float zc = texture2D(tND, vUv).a;
        vec3 ray = vec3((vUv * 2.0 - 1.0) * uRTan, -1.0);
        vec3 dir = normalize(mat3(uRCamWorld) * ray);
        if (zc <= 0.0) {
          col = sky(dir, 0.0);
          // The sun's disc, given back from the clipped sky (0.53° across).
          float cs = dot(dir, normalize(uRSunDir));
          col += uRSunC * uRSunE / 6.8e-5 * smoothstep(0.999955, 0.999968, cs) * step(0.0, uRSunDir.y);
        } else {
          if (uAO > 0.0) col *= mix(1.0, occlusion(vUv, zc), 0.6 * min(uAO / 0.75, 1.0));
          // Aerial perspective toward the horizon's own light in that direction.
          float dist = zc * length(ray);
          vec3 hz = sky(normalize(vec3(dir.x, 0.04, dir.z)), 5.0);
          col = mix(hz, col, exp(-dist * uRHaze));
        }
        col = col * uRExposure + texture2D(tRBloom, vUv).rgb * uRBloom;
        col = srgb(aces(col));
        col += (h21(gl_FragCoord.xy) - 0.5) / 255.0; // dither: no banding in the sky
        gl_FragColor = vec4(col, 1.0);
      }`,
    before({ camera }) {
      const pu = post.uniforms, ty = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)
      pu.uRTan.value.set(ty * camera.aspect, ty); camWorld.copy(camera.matrixWorld); pu.uRSunDir.value.copy(sunDir)
      pu.uRFade.value = fade
      // Bloom: overbright light (lamps, the sun, glints) at quarter resolution, blurred twice.
      bright.uniforms.uExp.value = rig.exposure; bright.uniforms.uTexel.value.set(1 / post.size.W, 1 / post.size.H)
      post.pass(bright, b1)
      for (const s of [1, 2.5]) {
        blur.uniforms.tIn.value = b1.texture; blur.uniforms.uDir.value.set(s / bSize[0], 0); post.pass(blur, b2)
        blur.uniforms.tIn.value = b2.texture; blur.uniforms.uDir.value.set(0, s / bSize[1]); post.pass(blur, b1)
      }
    },
    setSize(W, H) { bSize = [Math.max(1, Math.round(W / 4)), Math.max(1, Math.round(H / 4))]; b1.setSize(...bSize); b2.setSize(...bSize) },
    dispose() { b1.dispose(); b2.dispose(); bright.dispose(); blur.dispose() },
  })

  // ── Materials ─────────────────────────────────────────────────────────────────────────────
  const vert = vs => vs.replace('#include <common>', '#include <common>\n' + VERT_PARS).replace('#include <project_vertex>', '#include <project_vertex>\n' + VERT_MAIN)
  function materialFor(base) {
    const info = patchedInfo(base)
    if (!info) throw Error('real: not a graphite material')
    let m
    if (info.surf) {
      m = new THREE.MeshStandardMaterial({ vertexColors: true, side: base.side, fog: false })
      Object.assign(m, { polygonOffset: base.polygonOffset, polygonOffsetFactor: base.polygonOffsetFactor, polygonOffsetUnits: base.polygonOffsetUnits })
      m.defines = { G_SURF: '' }
      m.onBeforeCompile = shader => {
        Object.assign(shader.uniforms, info.own, info.shared, U)
        shader.vertexShader = vert(shader.vertexShader)
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\n' + FRAG_PARS + REAL_PARS)
          .replace('#include <color_fragment>', '')
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + REAL_SURF)
          .replace('#include <lights_fragment_end>', REAL_SPEC_OCC + '#include <lights_fragment_end>\n' + REAL_NIGHT)
      }
      m.customProgramCacheKey = () => 'graphite-real-surf'
    } else {
      const cls = base.userData.gClass ?? 'body', P = CAR[cls] ?? CAR.body
      m = new THREE.MeshPhysicalMaterial({ color: P.color, roughness: P.roughness, metalness: P.metalness, clearcoat: P.clearcoat ?? 0, clearcoatRoughness: P.clearcoatRoughness ?? 0, side: base.side })
      m.defines = { ...(P.lamp ? { G_LAMP: '' } : {}), ...(cls === 'body' ? { R_FLAKE: '' } : {}) }
      m.onBeforeCompile = shader => {
        Object.assign(shader.uniforms, info.own, info.shared, U)
        shader.vertexShader = vert(shader.vertexShader)
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\n' + FRAG_PARS + REAL_PARS + 'uniform float uFlake;\n')
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + REAL_CAR)
          .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + REAL_NIGHT)
      }
      m.customProgramCacheKey = () => 'graphite-real-' + cls
      if (cls === 'body') bodies.add(m)
    }
    if (current) m.envMap = current.env.texture
    m.userData.gBase = base
    mats.add(m)
    return m
  }
  const bodies = new Set()
  let paint = null
  function setPaint(p) {
    paint = p
    if (!p) return
    const metallic = /metallic/i.test(p.name)
    for (const m of bodies) {
      m.color.setRGB(...p.color, THREE.SRGBColorSpace)
      m.metalness = metallic ? .6 : 0; m.roughness = metallic ? .27 : .4
    }
    U.uFlake.value = metallic ? 1 : 0
  }

  use(time)
  return {
    get ready() { return ready },
    materialFor: base => { const m = materialFor(base); if (paint && bodies.has(m)) setPaint(paint); return m },
    setPaint, setTime: use,
    /** A real pass: the sun carries the sky's clipped energy and casts softer shadows; the sky light replaces the hemisphere. */
    enter() {
      if (!active) saved = { sun: sun.intensity, color: sun.color.clone(), hemi: hemi.intensity, radius: sun.shadow.radius }
      active = true
      sun.intensity = rig.sunE; sun.color.copy(rig.sunColor); hemi.intensity = 0; sun.shadow.radius = 2.5
    },
    exit() {
      if (!active) return
      active = false
      sun.intensity = saved.sun; sun.color.copy(saved.color); hemi.intensity = saved.hemi; sun.shadow.radius = saved.radius
    },
    update(dt) { if (fade < 1) { fade = Math.min(1, fade + dt / 1.2); if (fade >= 1) previous = null } },
    inspect: () => ({ ready, time: shown, sky: current && { ...current.meta }, exposure: rig.exposure, sunE: rig.sunE, materials: mats.size, skies: [...skies.keys()] }),
    dispose() {
      disposed = true; ctl.abort()
      for (const m of mats) m.dispose(); mats.clear()
      for (const e of skies.values()) { e.sky?.tex.dispose(); e.sky?.env.dispose() }
      skies.clear(); pmrem.dispose()
    },
  }
}
