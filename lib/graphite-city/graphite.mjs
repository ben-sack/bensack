// Graphite City: the drawn look in real time, ready for colour.
//
// Surfaces use three.js Lambert/Phong lighting (so shadows, fog and instancing keep working)
// with the final colour replaced by the approved Graphite tone treatment (the 3D session's
// v13 look, graphite-3d/LOOKDEV.md):
//   tone = base·(lift + (1−lift)·diffuse^γ) + spec·glossy, × facing-ratio form darkening,
//   + surface-attached grain weighted toward mid-tones, with a faint warm tint.
// World surfaces add sparse pencil hatching in shade and drawn material detail (brick courses,
// mullions, planks…), all attached to the surface (no swimming).
//
// Every surface also carries its real colour (surfaces.mjs). The same lighting, detail, hatching
// and grain shade that colour; `uColor` and a reveal sphere (origin, radius, ragged edge) blend
// graphite → colour per pixel. Lines (post.mjs) stay graphite in both. Colours are
// display-referred throughout.

import * as THREE from 'three'
import { MAT, CAR_COLORS } from './surfaces.mjs'

export const PAPER = [0.953, 0.945, 0.925]
/** Street lamps that light the ground at night: the nearest ones, chosen each frame. */
export const LAMPS = 24
export const TINT = [1.012, 1, 0.985]
const L = { lift: 0.38, gamma: 1.15, spec: 0, grain: 0.14, form: 0.3 }

// Car classes: tones from lookdev_930.json (defaults filled in); colours from surfaces.mjs.
export const CLASSES = {
  body: { base: 0.76, spec: 0.12, shininess: 40 },
  glass: { base: 0.58, lift: 0.6, spec: 0.15, shininess: 90, grain: 0.18, form: 0 },
  chrome: { base: 0.66, spec: 0.18, shininess: 60 },
  trim: { base: 0.36, grain: 0.08, lift: 0.5, form: 0.15 },
  black: { base: 0.32, grain: 0.07, lift: 0.55, form: 0.1 },
  lights: { base: 0.62, spec: 0.18, shininess: 80, lamp: true },
  lens: { base: 0.6, spec: 0.25, shininess: 90, lamp: true }, // lights on cars whose lenses cover their lamps (vehicles.mjs litLens)
  rim: { base: 0.8, spec: 0.12, shininess: 40 },
  rubber: { base: 0.27, lift: 0.55, spec: 0.05, shininess: 10, grain: 0.08, form: 0.15 },
  plate: { base: 0.85, grain: 0.08 },
}

/** Uniforms shared by every graphite material: time, light normalisation and the colour reveal. */
export function createShared() {
  const shared = {
    uTime: { value: 0 }, uLightRef: { value: 1 },
    // Time of day (daylight.mjs): exposure, sun and shade tints, night (lamps, windows, headlamps).
    uExposure: { value: 1 }, uSunTint: { value: new THREE.Vector3(1.04, 1, .93) }, uShadeTint: { value: new THREE.Vector3(.88, .93, 1.03) },
    uSunTintG: { value: new THREE.Vector3(1, 1, 1) }, uNight: { value: 0 },
    uLamps: { value: Array.from({ length: LAMPS }, () => new THREE.Vector4(0, -100, 0, 0)) },
    uHeadPos: { value: new THREE.Vector3() }, uHeadDir: { value: new THREE.Vector3(0, 0, 1) }, uHeadSide: { value: new THREE.Vector3() }, uHeadOn: { value: 0 },
    uColor: { value: 0 }, uRevealO: { value: new THREE.Vector3() }, uRevealR: { value: 1e6 }, uSoft: { value: 9 },
  }
  // The render style every material compiles for (STYLES; 'graphite' is the approved look).
  Object.defineProperty(shared, 'look', { value: { style: 'graphite' }, enumerable: false })
  return shared
}

const MAT_DEFINES = Object.entries(MAT).map(([k, v]) => `#define M_${k.toUpperCase()} ${v}.0`).join('\n')

const VERT_PARS = /* glsl */`
varying vec3 vGWorld; varying vec3 vGNormal; varying vec3 vGLocal;
#ifdef G_SURF
attribute vec3 aSurf; varying vec3 vSurf;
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
  #ifdef G_SURF
  vSurf = aSurf;
  #endif
}
`

const FRAG_PARS = /* glsl */`
${MAT_DEFINES}
uniform float uBase, uLift, uGamma, uSpec, uGrain, uForm, uHatch, uTime, uLightRef, uColor, uRevealR, uSoft;
uniform vec3 uAlbedo, uRevealO;
uniform float uExposure, uNight, uHeadOn; uniform vec3 uSunTint, uShadeTint, uSunTintG, uHeadPos, uHeadDir, uHeadSide; uniform vec4 uLamps[${LAMPS}];
#ifdef G_LAMP
uniform float uHead, uBrake, uLensGlow; uniform vec4 uLampBand; uniform vec3 uHeadC;
#endif
varying vec3 vGWorld; varying vec3 vGNormal; varying vec3 vGLocal;
#ifdef G_SURF
varying vec3 vSurf;
#endif
const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
const vec3 SKY = vec3(0.80, 0.86, 0.90);
bool isMat(float m, float id) { return abs(m - id) < 0.5; }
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
// 1 where a pattern along coordinate s (in periods) is resolvable, fading to 0 as it turns sub-pixel.
float gLod(float s) { return 1.0 - smoothstep(0.18, 0.45, fwidth(s)); }
// Anti-aliased 0/1 band a < x < b, with filter width w.
float gBand(float x, float a, float b, float w) { return smoothstep(a - w, a + w, x) * (1.0 - smoothstep(b - w, b + w, x)); }
`

// The coordinate along a wall that runs to the right of someone facing it. `gU` follows world z or
// x whatever the face's direction, so on faces looking +x or −z it runs to the reader's left: text
// drawn along it read mirrored (Ben, 2026-12-17). Lettering uses this; tested for every facing.
export const READING_U = '  float gRead = gAbs.x > gAbs.z ? -sign(gN.x) * vGWorld.z : sign(gN.z) * vGWorld.x;'
const FRAG_MAIN = /* glsl */`
{
  vec3 gN = normalize(vGNormal);
  vec3 gV = normalize(cameraPosition - vGWorld);
  float gLum = dot(outgoingLight, LUMA) / uLightRef;
  float gGloss = 0.0;
  #ifdef G_SPEC
  gGloss = dot(reflectedLight.directSpecular, LUMA) / uLightRef;
  gLum -= gGloss;
  #endif
  float gD = pow(clamp(gLum, 0.0, 1.0), uGamma);
  vec3 gAbs = abs(gN);
  bool wallFace = gAbs.y < 0.5;
  // Planar coordinates on the dominant face (world space) and the coordinate along a wall.
  vec2 gUV = gAbs.y > max(gAbs.x, gAbs.z) ? vGWorld.xz : (gAbs.x > gAbs.z ? vec2(vGWorld.z, vGWorld.y) : vec2(vGWorld.x, vGWorld.y));
  float gU = gAbs.x > gAbs.z ? vGWorld.z : vGWorld.x, gY = vGWorld.y;
${READING_U}
  float facing = clamp(abs(dot(gN, gV)), 0.0, 1.0), fres = pow(1.0 - facing, 3.0);

  #ifdef G_SURF
  float mat = vSurf.x, base = vSurf.y, param = vSurf.z; vec3 albedo = vColor.rgb;
  float lift = 0.46, form = 0.15, grain = 0.12, hatchW = 1.0;
  if (isMat(mat, M_GLASS) || isMat(mat, M_CURTAIN)) { lift = 0.55; form = 0.0; grain = 0.05; hatchW = 0.3; }
  else if (isMat(mat, M_FOLIAGE)) { lift = 0.42; form = 0.35; grain = 0.2; hatchW = 1.2; }
  else if (isMat(mat, M_MARKING) || isMat(mat, M_WATER) || isMat(mat, M_LAMP)) { lift = 0.7; form = 0.0; grain = 0.05; hatchW = 0.0; }
  else if (isMat(mat, M_FAR)) { lift = 0.75; form = 0.0; grain = 0.04; hatchW = 0.0; }
  else if (isMat(mat, M_ASPHALT) || isMat(mat, M_PAVING) || isMat(mat, M_LAWN)) { lift = 0.5; form = 0.0; grain = 0.1; hatchW = 0.6; }
  else if (isMat(mat, M_SIGN)) { form = 0.0; grain = 0.06; hatchW = 0.3; }
  #else
  float mat = -1.0, base = uBase, param = 0.0; vec3 albedo = uAlbedo;
  float lift = uLift, form = uForm, grain = uGrain, hatchW = uHatch;
  #endif

  // Drawn material detail: a tone offset for graphite, a multiplier for colour. Graphite indicates
  // texture only in patches, as a drawing does; colour carries it everywhere.
  float dTone = 0.0; vec3 cMul = vec3(1.0);
  float gEmit = 0.0; // lit windows and lamps, shown as night falls
  float patchK = smoothstep(0.5, 0.68, gNoise(vGWorld * 0.18));
  if (isMat(mat, M_BRICK) && wallFace) {
    float row = gY / 0.15, v = gU / 0.45 + 0.5 * mod(floor(row), 2.0), lod = gLod(row);
    float mortar = max(gStripes(row, 0.1), gStripes(v, 0.05)) * lod;
    vec3 brick = vec3(0.86 + 0.24 * gHash(vec3(floor(v), floor(row), 1.0)));
    cMul = mix(vec3(1.0), mix(brick, vec3(1.4), mortar), lod);
    dTone -= mortar * 0.09 * patchK;
  } else if (isMat(mat, M_STONE) && wallFace) {
    float row = gY / 0.62, v = gU / 1.25 + 0.5 * mod(floor(row), 2.0), lod = gLod(row);
    float joint = max(gStripes(row, 0.04), gStripes(v, 0.025)) * lod;
    cMul = vec3(0.94 + 0.1 * gHash(vec3(floor(v), floor(row), 2.0))) * (1.0 - 0.16 * joint);
    dTone -= joint * 0.07 * (0.4 + 0.6 * patchK);
  } else if (isMat(mat, M_CONCRETE)) {
    float joint = max(gStripes(gU / 3.0, 0.015), gStripes(gY / 1.75, 0.02)) * gLod(gU / 3.0) * (wallFace ? 1.0 : 0.0);
    cMul = vec3(0.92 + 0.14 * gNoise(vGWorld * 0.45)) * (1.0 - 0.12 * joint);
    dTone -= joint * 0.05;
  } else if (isMat(mat, M_GLASS) || isMat(mat, M_CURTAIN)) {
    bool cw = isMat(mat, M_CURTAIN);
    float fh = param > 0.5 ? param : 3.6, pu = gU / (cw ? 1.5 : 1.2), pv = gY / (cw ? fh : 1.9);
    float pane = gHash(vec3(floor(pu), floor(pv), 3.0));
    float sheen = smoothstep(0.82, 0.97, fract((gU + gY) * 0.11 + pane * 0.2));
    float refl = clamp(fres * 0.9 + pane * 0.18 + sheen * 0.12, 0.0, 1.0);
    // Lit rooms: shops mostly, upper floors in patches, offices by the floor in long runs.
    float lit = cw ? gNoise(vec3(gU * 0.06, floor(gY / fh) * 3.7, 9.0)) : gNoise(vec3(gU * 0.33, floor(gY / 3.3) * 3.7, 9.0));
    float th = gY < 4.4 ? 0.36 : 0.6;
    gEmit = smoothstep(th, th + 0.05, lit) * (0.6 + 0.3 * gNoise(vec3(gU * 0.7, gY * 0.5, 5.0))) * (0.82 + 0.18 * fract(gY / (cw ? fh : 3.3)));
    dTone += refl * 0.3;
    cMul = mix(vec3(1.0), SKY / max(albedo, vec3(0.05)), refl * 0.65);
    if (cw && wallFace) {
      float lod = gLod(pu);
      float mull = max(gStripes(pu, 0.05), gStripes(pv, 0.04)) * lod;
      float spand = (1.0 - smoothstep(0.17, 0.2, fract(pv))) * gLod(pv);
      dTone += spand * 0.12 - mull * 0.14;
      cMul = mix(cMul, vec3(1.25), spand * 0.8) * (1.0 - 0.4 * mull);
    }
  } else if (isMat(mat, M_METAL)) {
    float s = (wallFace ? gU : (gAbs.x > gAbs.z ? vGWorld.z : vGWorld.x)) / 0.24;
    float rib = gStripes(s, 0.3) * gLod(s);
    dTone -= rib * 0.03; cMul = vec3(0.94 + 0.1 * rib);
  } else if (isMat(mat, M_ROOF)) {
    cMul = vec3(0.88 + 0.22 * gNoise(vGWorld * 2.5));
  } else if (isMat(mat, M_TILES)) {
    float row = gY / 0.22, course = gStripes(row, 0.14) * gLod(row);
    cMul = vec3(0.9 + 0.18 * gHash(vec3(floor(gU / 0.3 + 0.5 * mod(floor(row), 2.0)), floor(row), 4.0))) * (1.0 - 0.25 * course);
    dTone -= course * 0.07;
  } else if (isMat(mat, M_FABRIC)) {
    if (param > 0.5) { float st = step(0.5, fract(gU / 0.55)); albedo = mix(albedo, vec3(0.95, 0.93, 0.86), st); dTone += st * 0.14; }
  } else if (isMat(mat, M_WOOD)) {
    float plank = gStripes(gU / 0.14, 0.08) * gLod(gU / 0.14);
    dTone -= plank * 0.05; cMul = vec3(1.0 - 0.22 * plank);
  } else if (isMat(mat, M_SIGN) && param > 0.0 && wallFace) {
    // A line of lettering: block glyphs built from strokes picked per letter, with word gaps. It runs
    // along gRead (to the reader's right on every face), so no sign reads mirrored.
    float ly = (gY - param) / 0.2, cu = gRead / 0.27, cell = floor(cu), fu = fract(cu), w = fwidth(cu);
    float h1 = gHash(vec3(cell, floor(param * 7.0), 11.0)), h2 = gHash(vec3(cell, 2.0, 13.0)), h3 = gHash(vec3(cell, 3.0, 17.0));
    float wy = fwidth(ly), inY = gBand(ly, -1.0, 1.0, wy), inX = gBand(fu, 0.15, 0.85, w);
    float g = gBand(fu, 0.15, 0.3, w) * inY;
    g = max(g, gBand(fu, 0.7, 0.85, w) * inY * step(0.35, h2));
    g = max(g, gBand(ly, 0.72, 1.0, wy) * inX * step(0.45, h3));
    g = max(g, gBand(ly, -0.14, 0.14, wy) * inX * step(h3, 0.6));
    g = max(g, gBand(ly, -1.0, -0.72, wy) * inX * step(0.3, h2 * 0.6 + h3 * 0.5));
    g *= step(0.16, h1);
    float lod = gLod(cu * 4.0);
    g = mix(0.3 * inY, g, lod);
    vec3 ink = dot(albedo, LUMA) > 0.5 ? vec3(0.13) : vec3(0.96, 0.93, 0.85);
    cMul = mix(vec3(1.0), ink / max(albedo, vec3(0.03)), g);
    dTone += g * (base > 0.6 ? -0.42 : 0.38);
  } else if (isMat(mat, M_ASPHALT)) {
    float n = gNoise(vec3(vGWorld.xz * 0.07, 1.0)), n2 = gNoise(vec3(vGWorld.xz * 0.6, 2.0));
    dTone -= smoothstep(0.62, 0.8, n) * 0.035;
    cMul = vec3(0.94 + 0.08 * n + 0.03 * n2);
  } else if (isMat(mat, M_PAVING)) {
    float j = max(gStripes(vGWorld.x / 1.5, 0.03), gStripes(vGWorld.z / 1.5, 0.03)) * gLod(vGWorld.x / 1.5) * (wallFace ? 0.0 : 1.0);
    dTone -= j * 0.06; cMul = vec3((1.0 - 0.2 * j) * (0.95 + 0.08 * gHash(vec3(floor(vGWorld.xz / 1.5), 5.0))));
  } else if (isMat(mat, M_LAWN) || isMat(mat, M_FOLIAGE)) {
    float n = gNoise(vGWorld * 0.5) * 0.6 + gNoise(vGWorld * 2.1) * 0.4;
    cMul = vec3(0.82 + 0.34 * n); dTone += (n - 0.5) * 0.06;
  }

  // Shader-drawn windows on walls seen only obliquely (param = floor height).
  if (param > 0.5 && wallFace && !isMat(mat, M_GLASS) && !isMat(mat, M_CURTAIN) && !isMat(mat, M_FABRIC) && !isMat(mat, M_SIGN)) {
    float fy = gY / param, fu = gU / 2.7;
    float wy = smoothstep(0.30, 0.33, fract(fy)) * (1.0 - smoothstep(0.86, 0.89, fract(fy)));
    float wu = smoothstep(0.22, 0.25, fract(fu)) * (1.0 - smoothstep(0.75, 0.78, fract(fu)));
    float win = wy * wu * step(param, gY) * gLod(fu);
    float cellR = gHash(vec3(floor(fu), floor(fy), 7.0));
    float refl = clamp(fres + step(0.8, cellR) * 0.4, 0.0, 1.0);
    base = mix(base, 0.46 + refl * 0.25, win * 0.9); dTone *= 1.0 - win;
    albedo = mix(albedo, mix(vec3(0.3, 0.37, 0.43), SKY, refl * 0.6), win); cMul = mix(cMul, vec3(1.0), win);
    gEmit = max(gEmit, win * step(0.7, gHash(vec3(floor(fu), floor(fy), 11.0))) * (0.55 + 0.35 * cellR));
  }

  float shade = lift + (1.0 - lift) * gD;
  float tone = (base + dTone) * shade + uSpec * gGloss;
  // Colour is lit warm by the sun and cool by the sky: shade turns slightly blue, sunlight cream.
  float gSunlit = smoothstep(0.2, 0.85, gD);
  vec3 gLight = mix(uShadeTint, uSunTint, gSunlit);
  vec3 col = albedo * cMul * shade * gLight + vec3(uSpec * gGloss * 0.9);
  // Form: faces turning away from the eye darken toward their silhouettes.
  float formK = 1.0 - form * pow(1.0 - facing, 2.5);
  tone *= formK; col *= formK;

  if (isMat(mat, M_WATER)) {
    float far = smoothstep(30.0, 160.0, length(cameraPosition.xz - vGWorld.xz));
    float s = vGWorld.z * 0.9 + gNoise(vec3(vGWorld.x * 0.05, vGWorld.z * 0.4, uTime * 0.15)) * 2.6;
    float dash = smoothstep(0.35, 0.6, gNoise(vec3(vGWorld.x * 0.22, vGWorld.z * 0.9, uTime * 0.1)));
    float stroke = gStripes(s, 0.08) * dash * (1.0 - far * 0.6);
    tone -= 0.16 * stroke; col = mix(col, SKY * 0.9, fres * 0.5) * (1.0 - 0.25 * stroke);
  }

  // Pencil hatching in shade, attached to the surface: light single strokes, a cross only in
  // the darkest tones. Strokes run straight with a slight drift so they read as drawn.
  if (hatchW > 0.0) {
    float dark = clamp((0.62 - tone) * 2.4, 0.0, 1.0) * hatchW;
    float wob = (gNoise(vec3(gUV * 0.6, 3.0)) - 0.5) * 0.35;
    float h1 = gStripes((gUV.x + gUV.y) * 5.5 + wob, 0.07 + 0.1 * dark);
    float h2 = gStripes((gUV.x - gUV.y) * 5.9 - wob, 0.06 + 0.06 * dark);
    float hatch = h1 * smoothstep(0.08, 0.5, dark) + h2 * smoothstep(0.75, 1.0, dark) * 0.7;
    tone -= hatch * 0.075; col *= 1.0 - hatch * 0.3;
  }

  // Grain: tooth and mottle attached to the surface, strongest in the mid-tones.
  float t = clamp(tone, 0.0, 1.0);
  vec3 gp = !wallFace && hatchW > 0.0 ? vGWorld * 45.0 : vGLocal * 110.0; // ground: world; walls and the car: their own space
  float tooth = gNoise(gp) * 0.75 + gNoise(gp * 0.27) * 0.25;
  float fine = 1.0 - smoothstep(0.4, 1.2, fwidth(gp.x) + fwidth(gp.y) + fwidth(gp.z)); // fade where sub-pixel
  float gr = (tooth - 0.5) * 2.0 * t * (1.0 - t) * 4.0 * grain * fine;
  tone = t + gr; col *= 1.0 + gr * 0.45; // colour keeps the tooth, but quieter than the pencil

  // Time of day: exposure, then the night's own light: pools under the nearest street lamps and
  // the car's headlamp beams. Light is the only colour in the graphite drawing.
  tone *= uExposure; col *= uExposure;
  float gGlow = 0.0;
  if (uNight > 0.001) {
    for (int i = 0; i < ${LAMPS}; i++) {
      vec4 Lp = uLamps[i];
      if (Lp.w <= 0.0) continue;
      vec3 d = Lp.xyz - vGWorld; float dist = length(d);
      float fall = (1.0 - smoothstep(3.0, 12.0, dist)) * 1.25 / (1.0 + dist * dist * 0.012);
      gGlow += Lp.w * fall * (0.25 + 0.75 * max(dot(gN, d / dist), 0.0));
    }
    // Low beams, one from each headlamp (uHeadPos ± uHeadSide): about ±17° wide fading out by ±30°,
    // cut off just below the lamps' horizon (a little spill above), lighting the road from just
    // ahead of the bumper out to ~45 m.
    if (uHeadOn > 0.0) {
      vec3 hF = normalize(vec3(uHeadDir.x, 0.0, uHeadDir.z)), hS = vec3(hF.z, 0.0, -hF.x);
      for (int k = 0; k < 2; k++) {
        vec3 hd = vGWorld - uHeadPos - (k == 0 ? uHeadSide : -uHeadSide); float hl = max(length(hd), 1e-3); vec3 hn = hd / hl;
        float hf = dot(hn, hF);
        if (hf <= 0.0) continue;
        float spread = 1.0 - smoothstep(0.3, 0.52, abs(atan(dot(hn, hS), hf)));
        float cut = mix(0.1, 1.0, 1.0 - smoothstep(-0.03, -0.006, hn.y));
        float reach = smoothstep(0.4, 2.2, hl) * (1.0 - smoothstep(14.0, 48.0, hl));
        gGlow += uHeadOn * spread * cut * reach * (0.3 + 0.7 * max(dot(gN, -hn), 0.0)) * 0.95;
      }
    }
    gGlow = min(gGlow, 1.0) * uNight;
  }
  const vec3 LAMP_C = vec3(1.0, 0.82, 0.56);
  float gE = gEmit * uNight;
  #ifdef G_SURF
  if (isMat(mat, M_LAMP)) gE = uNight; // lamp heads and lit signal lenses glow in their own colour
  vec3 gEmitC = isMat(mat, M_LAMP) ? min(albedo * 1.15, vec3(1.0)) : vec3(1.0, 0.78, 0.48);
  #else
  vec3 gEmitC = vec3(1.0, 0.78, 0.48);
  #endif

  // Graphite → colour: a global amount, limited to a sphere with a ragged, drawn edge.
  float rev = uColor;
  if (rev > 0.0) {
    float d = length(vGWorld - uRevealO) + (gNoise(vGWorld * 0.3) - 0.5) * uSoft;
    rev *= 1.0 - smoothstep(uRevealR - uSoft, uRevealR, d);
  }
  vec3 gGraph = clamp(tone + gGlow * base * 0.85, 0.0, 1.0) * vec3(${TINT.join(', ')}) * mix(vec3(1.0), uSunTintG, gSunlit);
  gGraph *= mix(vec3(1.0), LAMP_C, gGlow * 0.18);
  vec3 gColr = clamp(col + albedo * cMul * LAMP_C * gGlow * 0.9, 0.0, 1.0);
  #ifdef G_SURF
  gGraph = mix(gGraph, isMat(mat, M_LAMP) ? gEmitC : vec3(1.0, 0.94, 0.8), clamp(gE * 1.1, 0.0, 1.0));
  #else
  gGraph = mix(gGraph, vec3(1.0, 0.94, 0.8), clamp(gE * 1.1, 0.0, 1.0));
  #endif
  gColr = mix(gColr, gEmitC * (0.6 + 0.4 * gE), clamp(gE * 1.15, 0.0, 1.0));
  vec3 gCol = mix(gGraph, gColr, rev);
  #ifdef G_LAMP
  // Light is the only colour in the Graphite art: cream headlamps, red-orange brake lamps, keeping
  // a little of the drawn tone (lookdev lamps.keep_tone). Per car (uLampBand): headlamps are the
  // buckets ahead of z and above y; brake lamps behind z and outboard of |x|.
  float gKeep = 0.55 + 0.45 * clamp(tone, 0.0, 1.0);
  float gHead = step(uLampBand.x, vGLocal.z) * step(uLampBand.y, vGLocal.y) * uHead, gBulb = 0.0;
  if (uLensGlow > 0.5) {
    // A lit headlamp seen through its lens: the reflector bowl glows under the glass, brightest at
    // the bulb and when looking into the beam; toward the rim the drawn lens and bezel show through.
    float r = length(vec2(abs(vGLocal.x) - uHeadC.x, vGLocal.y - uHeadC.y)) / uHeadC.z;
    float into = smoothstep(-0.2, 0.9, dot(normalize(cameraPosition - vGWorld), normalize(vec3(uHeadDir.x, 0.0, uHeadDir.z))));
    float bowl = 1.0 - smoothstep(0.3, 1.0, r);
    gBulb = (1.0 - smoothstep(0.0, 0.32, r)) * into * gHead;
    gHead *= clamp(bowl * (0.5 + 0.35 * into) + gBulb * 0.4, 0.0, 1.0);
  }
  gCol = mix(gCol, gKeep * vec3(1.0, 0.95, 0.82), gHead);
  gCol = mix(gCol, vec3(1.0, 0.98, 0.93), gBulb * 0.55);
  gCol = mix(gCol, gKeep * vec3(1.0, 0.4, 0.26), step(vGLocal.z, uLampBand.z) * step(uLampBand.w, abs(vGLocal.x)) * uBrake);
  #endif
  gl_FragColor = vec4(gCol, diffuseColor.a);
}
`

// `fixed`: a style variant's own style (restyle); otherwise the shared look decides.
function patch(m, own, shared, surf, fixed) {
  m.userData.graphite = own
  PATCHED.set(m, { own, shared, surf })
  const look = fixed ? { style: fixed } : shared.look ?? { style: 'graphite' }
  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, own, shared)
    const style = STYLE_FRAG[look.style] ? look.style : 'graphite'
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_PARS)
      .replace('#include <project_vertex>', '#include <project_vertex>\n' + VERT_MAIN)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAG_PARS)
      .replace('#include <color_fragment>', '') // albedo belongs to the treatment, not to the lighting
      .replace('#include <opaque_fragment>', style === 'graphite' ? FRAG_MAIN : styleMain(style))
      .replace('#include <tonemapping_fragment>', '')
      .replace('#include <colorspace_fragment>', '')
    // Other styles fog in their own composite (post.mjs), toward their own sky.
    if (style !== 'graphite') shader.fragmentShader = shader.fragmentShader.replace('#include <fog_fragment>', '')
  }
  m.customProgramCacheKey = () => 'graphite-v2' + (surf ? '-surf' : '') + (STYLE_FRAG[look.style] ? '-' + look.style : '')
  return m
}

const PATCHED = new WeakMap()
/**
 * A copy of a graphite material drawn in another style, sharing its uniforms (paint, lamps, time of
 * day), so meshes can swap between styles per pass without recompiling. The original stays the
 * approved drawing.
 */
export function restyle(base, style) {
  const p = PATCHED.get(base)
  if (!p) throw Error('graphite: not a graphite material')
  const v = base.clone(); v.defines = { ...base.defines }; v.userData = {}
  patch(v, p.own, p.shared, p.surf, style)
  v.userData.gBase = base
  return v
}
/** Whether a material is drawn by graphite.mjs, and how (for real-style counterparts). */
export const patchedInfo = m => PATCHED.get(m)

// ── Render styles (development exploration) ─────────────────────────────────────────────────
// Each style replaces only the drawing's last line: it reads what the approved treatment has
// already worked out (lighting gD with shadows, gloss, the material id, real colour and drawn
// detail, night light gGlow/gE) and draws it its own way. 'graphite' keeps FRAG_MAIN verbatim.
export const STYLES = ['graphite', 'ink', 'blueprint', 'poster', 'watercolour', 'watercolour-v2', 'clay']
const FINAL = 'gl_FragColor = vec4(gCol, diffuseColor.a);'
// The car's own surface coordinates (it moves), the world's planar ones otherwise.
const STYLE_COMMON = /* glsl */`
  bool sWorld = mat > -0.5;
  vec3 sP = sWorld ? vGWorld : vGLocal * 2.5;
  vec2 sUV = sWorld ? gUV : (abs(gN.y) > 0.6 ? vGLocal.xz : vec2(vGLocal.x + vGLocal.z, vGLocal.y)) * 2.5;
  vec3 sAlb = albedo * cMul;
  float sGloss = uSpec * gGloss;
  vec3 sCol;
`
// Lamps keep their light in every style: head, bulb and brake, in the style's own colours.
const styleLamps = (head, brake) => /* glsl */`
  #ifdef G_LAMP
  sCol = mix(sCol, ${head}, gHead); sCol = mix(sCol, vec3(1.0, 0.99, 0.95), gBulb * 0.55);
  sCol = mix(sCol, ${brake}, step(vGLocal.z, uLampBand.z) * step(uLampBand.w, abs(vGLocal.x)) * uBrake);
  #endif
  gl_FragColor = vec4(sCol, diffuseColor.a);
`
const STYLE_FRAG = {
  // Pen and ink: white paper, no tone; light is the absence of ink. Hatching attached to the
  // surface builds up in three layers as light falls (shade, cast shadow, night); highlights and
  // lit windows stay paper. Contours come from the composite.
  ink: /* glsl */`
  float v = (0.55 + 0.45 * base) * (0.35 + 0.65 * gD) * mix(1.0, uExposure, 0.6) + sGloss * 1.6 + gGlow * 0.55 + gE * 0.9;
  if (!sWorld) sUV *= 0.64; // the car: coarser hatching, so its curves don't moiré
  float w = (gNoise(vec3(sUV * 0.6, 3.0)) - 0.5) * 0.3;
  float k1 = gStripes((sUV.x + sUV.y) * 6.5 + w, 0.1), k2 = gStripes((sUV.x - sUV.y) * 6.9 - w, 0.09), k3 = gStripes(sUV.x * 7.3 + sUV.y * 0.3 + w, 0.08);
  float ink = k1 * smoothstep(0.6, 0.5, v) + k2 * smoothstep(0.42, 0.32, v) + k3 * smoothstep(0.24, 0.15, v);
  sCol = mix(vec3(0.975, 0.97, 0.955), vec3(0.11, 0.1, 0.1), clamp(ink, 0.0, 1.0));
  ` + styleLamps('vec3(0.99, 0.98, 0.93)', 'vec3(0.72, 0.16, 0.1)'),
  // Blueprint: Prussian sheet, white-cyan linework from the composite; surfaces carry only a
  // trace of light, a drafting grid on the ground and floor lines on walls.
  blueprint: /* glsl */`
  vec3 bp = vec3(0.09, 0.22, 0.42), ln = vec3(0.84, 0.93, 1.0);
  sCol = bp * (0.93 + 0.1 * gNoise(sP * 0.05)) + ln * (0.05 * gD * uExposure + 0.035 * facing);
  if (sWorld && !wallFace) {
    float g1 = max(gStripes(vGWorld.x, 0.025), gStripes(vGWorld.z, 0.025)) * gLod(vGWorld.x);
    float g5 = max(gStripes(vGWorld.x / 5.0, 0.014), gStripes(vGWorld.z / 5.0, 0.014)) * gLod(vGWorld.x / 5.0);
    sCol = mix(sCol, ln, g1 * 0.07 + g5 * 0.2);
  }
  if (sWorld && wallFace && param > 0.5) sCol = mix(sCol, ln, gStripes(gY / param, 0.025) * gLod(gY / param) * 0.22);
  sCol = mix(sCol, vec3(1.0, 0.93, 0.72), clamp(gE, 0.0, 1.0) * 0.45) + ln * (gGlow * 0.12 + sGloss * 0.25);
  ` + styleLamps('vec3(0.95, 0.98, 1.0)', 'vec3(1.0, 0.55, 0.4)'),
  // Poster: flat colour in three light bands (cool shadow, mid, warm sun), drawn detail mostly
  // dropped, world colours drawn toward a mid-century print palette; a hard highlight on the car.
  poster: /* glsl */`
  vec3 a = albedo * mix(vec3(1.0), cMul, 0.25);
  float band = 0.5 * smoothstep(0.2, 0.24, gD) + 0.5 * smoothstep(0.6, 0.64, gD);
  vec3 c = a * (band < 0.5 ? mix(vec3(0.6, 0.62, 0.8), vec3(0.9, 0.9, 0.92), band * 2.0) : mix(vec3(0.9, 0.9, 0.92), vec3(1.07, 1.01, 0.9), band * 2.0 - 1.0));
  if (sWorld) {
    vec3 P[13]; P[12] = vec3(0.38, 0.42, 0.48); P[0] = vec3(0.95, 0.9, 0.78); P[1] = vec3(0.86, 0.74, 0.56); P[2] = vec3(0.78, 0.42, 0.3); P[3] = vec3(0.62, 0.3, 0.24);
    P[4] = vec3(0.88, 0.66, 0.3); P[5] = vec3(0.56, 0.64, 0.5); P[6] = vec3(0.24, 0.48, 0.5); P[7] = vec3(0.56, 0.72, 0.8);
    P[8] = vec3(0.16, 0.22, 0.34); P[9] = vec3(0.2, 0.2, 0.22); P[10] = vec3(0.64, 0.61, 0.56); P[11] = vec3(0.46, 0.5, 0.55);
    vec3 best = P[0]; float bd = 1e9;
    for (int i = 0; i < 13; i++) { vec3 d = (c - P[i]) * vec3(0.9, 1.2, 0.7); float e = dot(d, d); if (e < bd) { bd = e; best = P[i]; } }
    c = mix(c, best, 0.6);
  }
  c = mix(c, vec3(0.98, 0.96, 0.9), step(0.18, sGloss) * 0.85);
  c *= mix(vec3(1.0), vec3(0.42, 0.46, 0.78), uNight) * mix(1.0, uExposure, 0.5);
  c = mix(c, vec3(1.0, 0.8, 0.38), step(0.3, gE)) + a * vec3(1.0, 0.82, 0.5) * step(0.22, gGlow) * 0.55;
  sCol = c;
  ` + styleLamps('vec3(1.0, 0.95, 0.78)', 'vec3(0.9, 0.2, 0.12)'),
  // Watercolour: transparent washes over the paper, an ultramarine shadow glaze, uneven density
  // and pigment granulation in shade; highlights left as paper. Edges, pooling, bleeding and the
  // pencil underdrawing are the composite's.
  watercolour: /* glsl */`
  vec3 a = albedo * mix(vec3(1.0), cMul, 0.45);
  float n1 = gNoise(sP * 0.3), n2 = gNoise(sP * 1.7);
  float sh = smoothstep(0.08, 0.8, gD);
  vec3 c = a * mix(vec3(0.56, 0.6, 0.8), vec3(1.04, 1.0, 0.93), sh);
  c = mix(c, vec3(0.97, 0.955, 0.93), 0.28 + 0.1 * (n1 - 0.5));
  c *= (1.0 - smoothstep(0.55, 0.9, gNoise(sP * 9.0)) * (1.0 - sh) * (sWorld ? 0.12 : 0.0)) * (0.96 + 0.08 * n2);
  c = mix(c, vec3(0.97, 0.955, 0.93), clamp(sGloss * 3.0, 0.0, 1.0));
  c *= mix(1.0, uExposure, 0.9) * mix(vec3(1.0), vec3(0.6, 0.66, 0.95), uNight * 0.6);
  sCol = mix(c, vec3(1.0, 0.84, 0.5), clamp(gE, 0.0, 1.0) * 0.8) + a * vec3(1.0, 0.85, 0.55) * gGlow * 0.6;
  ` + styleLamps('vec3(1.0, 0.95, 0.8)', 'vec3(0.86, 0.2, 0.12)'),
  // Watercolour v2 (kept for comparison; Ben preferred the first, 2026-12-17): paint on paper. Light is simplified into three washes whose borders wander
  // (attached to the surfaces, so they hold still); colour is transparent pigment over the paper,
  // uneven in density, denser in shade under an ultramarine glaze; the palest sunlit passages and
  // glossy highlights are left as the white of the paper, in broken strokes. Bleeding, wet edges,
  // granulation, the paper and the pencil underdrawing are the composite's.
  'watercolour-v2': /* glsl */`
  vec3 paperW = vec3(0.975, 0.962, 0.935);
  float wob = (gNoise(sP * 0.45) - 0.5) * 0.24 + (gNoise(sP * 2.3) - 0.5) * 0.07;
  float l = clamp(gD + wob, 0.0, 1.0);
  float w1 = smoothstep(0.15, 0.19, l), w2 = smoothstep(0.5, 0.54, l);
  float lightK = 0.12 + 0.4 * w1 + 0.48 * w2;
  vec3 pig = albedo * mix(vec3(1.0), cMul, 0.22);
  float dens = mix(0.96, 0.5, lightK) * (0.86 + 0.26 * gNoise(sP * 0.7));
  vec3 c = mix(paperW, pig, clamp(dens, 0.0, 1.0));
  c *= mix(vec3(0.56, 0.59, 0.84), vec3(1.0), smoothstep(0.3, 0.72, lightK));
  float pale = smoothstep(0.6, 0.85, dot(albedo, LUMA)) * w2 * smoothstep(0.42, 0.66, gNoise(sP * 1.5));
  c = mix(c, paperW, clamp(sGloss * 3.5 + pale * 0.85, 0.0, 1.0));
  c *= mix(1.0, uExposure, 0.85) * mix(vec3(1.0), vec3(0.58, 0.64, 0.95), uNight * 0.6);
  sCol = mix(c, vec3(1.0, 0.84, 0.5), clamp(gE, 0.0, 1.0) * 0.8) + pig * vec3(1.0, 0.85, 0.55) * gGlow * 0.6;
  ` + styleLamps('vec3(1.0, 0.95, 0.8)', 'vec3(0.86, 0.2, 0.12)'),
  // Clay: an architectural model; one warm matte clay, acrylic glazing, untextured; soft sky
  // light and (in the composite) heavy ambient occlusion. The car keeps its paint, matte.
  clay: /* glsl */`
  vec3 clay = vec3(0.88, 0.86, 0.82), a = clay;
  if (!sWorld) a = mix(albedo, clay, 0.22);
  else if (isMat(mat, M_GLASS) || isMat(mat, M_CURTAIN) || isMat(mat, M_WATER)) a = vec3(0.72, 0.78, 0.82);
  else if (isMat(mat, M_FOLIAGE) || isMat(mat, M_LAWN)) a = vec3(0.8, 0.81, 0.74);
  else if (isMat(mat, M_ASPHALT)) a = vec3(0.76, 0.75, 0.73);
  else if (isMat(mat, M_LAMP)) a = vec3(0.95, 0.93, 0.88);
  sCol = a * (0.42 + 0.5 * gD + 0.16 * (0.5 + 0.5 * gN.y)) + vec3(sGloss * 0.5);
  sCol = sCol * uExposure + vec3(1.0, 0.84, 0.55) * (clamp(gE, 0.0, 1.0) * 0.6 + gGlow * 0.35);
  ` + styleLamps('vec3(1.0, 0.96, 0.84)', 'vec3(0.9, 0.22, 0.14)'),
}
function styleMain(style) {
  if (!FRAG_MAIN.includes(FINAL)) throw Error('graphite: the treatment no longer ends where styles expect')
  return FRAG_MAIN.replace(FINAL, STYLE_COMMON + STYLE_FRAG[style])
}

/** A car class's full graphite tone (defaults filled in): what a paint overrides on the body. */
export function classTone(cls) {
  const P = { ...L, hatch: 0, ...CLASSES[cls] }
  return { base: P.base, lift: P.lift, gamma: P.gamma, spec: P.spec ?? 0, grain: P.grain, form: P.form, shininess: P.shininess ?? 40 }
}

/** A car-class material (lookdev tone + colour). Lighting runs in three.js; the output is drawn. */
export function graphiteMaterial(shared, cls, { side = THREE.FrontSide } = {}) {
  const P = { ...L, hatch: 0, ...CLASSES[cls] }
  const spec = (P.spec ?? 0) > 0
  const m = spec
    ? new THREE.MeshPhongMaterial({ color: 0xffffff, specular: 0xffffff, shininess: P.shininess ?? 40, side })
    : new THREE.MeshLambertMaterial({ color: 0xffffff, side })
  m.defines = { ...(spec ? { G_SPEC: '' } : {}), ...(P.lamp ? { G_LAMP: '' } : {}) }
  const own = {
    uBase: { value: P.base }, uLift: { value: P.lift }, uGamma: { value: P.gamma }, uSpec: { value: P.spec ?? 0 },
    uGrain: { value: P.grain }, uForm: { value: P.form }, uHatch: { value: P.hatch ?? 0 },
    uAlbedo: { value: new THREE.Vector3(...(CAR_COLORS[cls] ?? [.5, .5, .5])) },
    ...(P.lamp ? { uHead: { value: 0 }, uBrake: { value: 0 }, uLensGlow: { value: 0 }, uLampBand: { value: new THREE.Vector4(1.5, -1e3, -1.7, 0) }, uHeadC: { value: new THREE.Vector3(0, 0, 1) } } : {}),
  }
  patch(m, own, shared, false)
  m.userData.gClass = cls // what the car part is (real.mjs gives it its real material)
  return m
}

/** The world material: tone, colour and material id come from each vertex (mesh.mjs). */
export function surfaceMaterial(shared, { side = THREE.FrontSide, fog = true } = {}) {
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, side, fog })
  m.defines = { G_SURF: '' }
  const own = {
    uBase: { value: .8 }, uLift: { value: L.lift }, uGamma: { value: L.gamma }, uSpec: { value: 0 }, uGrain: { value: .12 },
    uForm: { value: .15 }, uHatch: { value: 1 }, uAlbedo: { value: new THREE.Vector3(.5, .5, .5) },
  }
  return patch(m, own, shared, true)
}

/** A three.js geometry from a mesh builder's output (colour as normalised bytes). */
export function surfaceGeometry(data) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(data.position, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(data.normal, 3))
  g.setAttribute('color', new THREE.BufferAttribute(data.color, 3, true))
  g.setAttribute('aSurf', new THREE.BufferAttribute(data.surf, 3))
  g.setIndex(new THREE.BufferAttribute(data.index, 1))
  g.computeBoundingSphere(); g.computeBoundingBox()
  return g
}

/** The approved treatment's shader sources (tests pin them so the default look cannot drift). */
export const SOURCES = { VERT_PARS, VERT_MAIN, FRAG_PARS, FRAG_MAIN }
