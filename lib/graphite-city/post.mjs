// Graphite City: the post pass (ambient occlusion, lines from normals and depth, paper tooth,
// page vignette) and the car's soft contact footprint.
//
// Ambient occlusion is screen-space, from the same normal + linear-depth buffer the lines use: a
// half-resolution pass with a fixed hemisphere kernel rotated per pixel, blurred with depth-aware
// taps in the composite. It darkens what the sky cannot reach (wall feet, kerbs, under awnings,
// between furniture and pavement) in graphite and in colour alike, fading with distance.

import * as THREE from 'three'
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js'
import { PAPER } from './graphite.mjs'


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

const AO_SAMPLES = 12
const AO = {
  vertexShader: /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tND; uniform vec2 uTan; uniform float uRadius, uFar; uniform vec3 uKernel[${AO_SAMPLES}];
    varying vec2 vUv;
    vec3 viewPos(vec2 uv, float z) { return vec3((uv * 2.0 - 1.0) * uTan * z, -z); }
    // A 4×4 rotation pattern: the composite's 4×4 blur averages it out exactly.
    float bayer4(vec2 p) { vec2 q = mod(floor(p), 4.0); float i = q.x * 4.0 + q.y; return fract(i * 0.4375); } // 7i/16: each of 16 angles once
    void main() {
      vec4 c = texture2D(tND, vUv); float z = c.a;
      if (z <= 0.0 || z > uFar) { gl_FragColor = vec4(1.0, z, 0.0, 1.0); return; }
      vec3 n = normalize(c.rgb * 2.0 - 1.0), P = viewPos(vUv, z) + n * (0.02 + z * 0.0015);
      float a = bayer4(gl_FragCoord.xy) * 6.2831853;
      vec3 rv = vec3(cos(a), sin(a), 0.0), t = rv - n * dot(rv, n);
      t = length(t) < 1e-3 ? normalize(cross(n, vec3(0.0, 0.0, 1.0))) : normalize(t);
      vec3 b = cross(n, t);
      float occ = 0.0;
      for (int i = 0; i < ${AO_SAMPLES}; i++) {
        vec3 k = uKernel[i], S = P + (t * k.x + b * k.y + n * k.z) * uRadius;
        if (S.z > -0.05) continue;
        vec2 suv = S.xy / (-S.z) / uTan * 0.5 + 0.5;
        if (suv.x < 0.0 || suv.y < 0.0 || suv.x > 1.0 || suv.y > 1.0) continue;
        float sz = texture2D(tND, suv).a;
        if (sz <= 0.0) continue; // sky
        float range = smoothstep(0.0, 1.0, uRadius / abs(z - sz));
        occ += step(0.04, -S.z - sz) * range;
      }
      gl_FragColor = vec4(1.0 - occ / float(${AO_SAMPLES}), z, 0.0, 1.0);
    }`,
}

/** A fixed hemisphere kernel (z up): cosine-weighted directions, denser near the centre. */
function aoKernel(n) {
  const out = []
  for (let i = 0; i < n; i++) {
    const u = (i + .5) / n, phi = i * 2.399963, r = Math.sqrt(u), z = Math.sqrt(Math.max(.05, 1 - u))
    const scale = .12 + .88 * ((i + 1) / n) ** 2
    const l = Math.hypot(r, z)
    out.push(new THREE.Vector3(Math.cos(phi) * r / l * scale, Math.sin(phi) * r / l * scale, z / l * scale))
  }
  return out
}

const COMPOSITE = {
  vertexShader: /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tColor, tND, tAO; uniform vec2 uTexel, uAoTexel; uniform float uLine, uFogNear, uFogFar, uPx, uVignette, uAO;
    uniform vec3 uPaper, uSkyGTop, uSkyGHor, uSkyCTop, uSkyCHor; uniform float uSkyMix, uHorizonY;
    varying vec2 vUv;
    float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float n21(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
    vec4 nd(vec2 uv) { vec4 s = texture2D(tND, uv); return vec4(s.rgb * 2.0 - 1.0, s.a); }
    // Occlusion, blurred over the 4×4 half-resolution taps around this pixel that share its depth.
    float occlusion(vec2 uv, float z) {
      float s = 0.0, w = 0.0;
      for (int i = 0; i < 4; i++) for (int j = 0; j < 4; j++) {
        vec2 a = texture2D(tAO, uv + (vec2(float(i), float(j)) - 1.5) * uAoTexel).rg;
        float k = exp(-abs(a.g - z) / max(z, 0.5) * 60.0);
        s += a.r * k; w += k;
      }
      return w > 1e-4 ? s / w : 1.0;
    }
    void main() {
      vec3 col = texture2D(tColor, vUv).rgb;
      float zc = texture2D(tND, vUv).a;
      if (zc <= 0.0) { // the sky behind the drawing: the time of day's gradient, graphite or colour
        float t = clamp((vUv.y - uHorizonY) / 0.65, 0.0, 1.0);
        col = mix(mix(uSkyGHor, uSkyGTop, t), mix(uSkyCHor, uSkyCTop, t), uSkyMix);
      }
      if (uAO > 0.0 && zc > 0.0) {
        float ao = occlusion(vUv, zc);
        ao = mix(1.0, smoothstep(0.0, 1.0, ao), uAO * (1.0 - smoothstep(uFogNear * 0.6, uFogFar * 0.75, zc)));
        col *= ao;
      }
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

// ── Style composites (development exploration; graphite keeps COMPOSITE above verbatim) ──────
// Same inputs and uniforms as COMPOSITE. Materials in these styles skip three.js fog, so each
// composite fogs toward its own sky by depth.
const STYLE_HEAD = /* glsl */`
    uniform sampler2D tColor, tND, tAO; uniform vec2 uTexel, uAoTexel; uniform float uLine, uFogNear, uFogFar, uPx, uVignette, uAO;
    uniform vec3 uPaper, uSkyGTop, uSkyGHor, uSkyCTop, uSkyCHor; uniform float uSkyMix, uHorizonY;
    varying vec2 vUv;
    float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float n21(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
    vec4 nd(vec2 uv) { vec4 s = texture2D(tND, uv); return vec4(s.rgb * 2.0 - 1.0, s.a); }
    float occlusion(vec2 uv, float z) {
      float s = 0.0, w = 0.0;
      for (int i = 0; i < 4; i++) for (int j = 0; j < 4; j++) {
        vec2 a = texture2D(tAO, uv + (vec2(float(i), float(j)) - 1.5) * uAoTexel).rg;
        float k = exp(-abs(a.g - z) / max(z, 0.5) * 60.0);
        s += a.r * k; w += k;
      }
      return w > 1e-4 ? s / w : 1.0;
    }
    // Silhouettes (x) and creases (y) at a stencil of o texels; depth of the centre (z).
    vec3 edges(vec2 uv, vec2 o) {
      vec4 c = nd(uv), l = nd(uv - vec2(o.x, 0.0)), r = nd(uv + vec2(o.x, 0.0)), d = nd(uv - vec2(0.0, o.y)), u = nd(uv + vec2(0.0, o.y));
      float z = c.a;
      if (z <= 0.0) { float m = max(max(l.a, r.a), max(d.a, u.a)); return vec3(m > 0.0 ? 1.0 : 0.0, 0.0, m); }
      float ic = 1.0 / z, il = l.a > 0.0 ? 1.0 / l.a : 0.0, ir = r.a > 0.0 ? 1.0 / r.a : 0.0, id = d.a > 0.0 ? 1.0 / d.a : 0.0, iu = u.a > 0.0 ? 1.0 / u.a : 0.0;
      float dz = max(abs(il + ir - 2.0 * ic), abs(id + iu - 2.0 * ic)) / ic;
      float nE = smoothstep(0.3, 0.6, max(max(1.0 - dot(c.rgb, l.rgb), 1.0 - dot(c.rgb, r.rgb)), max(1.0 - dot(c.rgb, d.rgb), 1.0 - dot(c.rgb, u.rgb))));
      return vec3(smoothstep(0.02, 0.06, dz), nE, z);
    }
    float fade(float z) { return smoothstep(uFogNear * 0.8, uFogFar, z); }
    float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
`
const styleComposite = main => ({ vertexShader: COMPOSITE.vertexShader, fragmentShader: STYLE_HEAD + main })
const STYLE_COMPOSITES = {
  // Ink: weighted contours (heavier silhouettes, finer creases), no tone; ruled sky at night.
  ink: styleComposite(/* glsl */`
    void main() {
      vec3 paper = vec3(0.975, 0.97, 0.955), inkC = vec3(0.11, 0.1, 0.1);
      vec3 col = texture2D(tColor, vUv).rgb;
      float zc = texture2D(tND, vUv).a;
      float dark = clamp(1.0 - luma(uSkyGTop) / luma(uPaper), 0.0, 1.0);
      if (zc <= 0.0) {
        // A ruled sky, drawn only as it darkens, densest overhead.
        float rule = smoothstep(0.75, 0.95, 1.0 - abs(fract(gl_FragCoord.y / uPx / 5.0) - 0.5) * 2.0);
        col = mix(paper, inkC, rule * smoothstep(0.15, 0.6, dark) * clamp(0.35 + 0.65 * (vUv.y - uHorizonY) / 0.6, 0.0, 1.0));
      } else col = mix(col, paper, fade(zc) * 0.9);
      vec2 px = gl_FragCoord.xy / uPx;
      vec2 wob = (vec2(n21(px * 0.05), n21(px * 0.05 + 17.0)) - 0.5) * 0.8 * uTexel;
      vec3 e1 = edges(vUv + wob, uTexel * uLine), e2 = edges(vUv + wob, uTexel * uLine * 2.2);
      float near = 1.0 - fade(max(e1.z, 0.0));
      float line = max(max(e1.x, e2.x * 0.9) * near, e1.y * 0.75 * near);
      if (zc <= 0.0) line = e1.x * (1.0 - fade(e1.z));
      col = mix(col, inkC, clamp(line, 0.0, 1.0) * (0.92 - 0.2 * n21(px * vec2(0.8, 0.1))));
      gl_FragColor = vec4(col, 1.0);
    }`),
  // Blueprint: crisp white linework, a sheet grid behind.
  blueprint: styleComposite(/* glsl */`
    void main() {
      vec3 bp = vec3(0.09, 0.22, 0.42), ln = vec3(0.84, 0.93, 1.0);
      vec3 col = texture2D(tColor, vUv).rgb;
      float zc = texture2D(tND, vUv).a;
      vec2 px = gl_FragCoord.xy / uPx;
      vec3 sheet = bp * (0.95 + 0.08 * n21(px * 0.01)) ;
      if (zc <= 0.0) {
        float g = max(step(fract(px.x / 48.0), 1.0 / 48.0), step(fract(px.y / 48.0), 1.0 / 48.0)) * 0.08 + max(step(fract(px.x / 240.0), 1.0 / 240.0), step(fract(px.y / 240.0), 1.0 / 240.0)) * 0.12;
        col = mix(sheet, ln, g);
      } else col = mix(col, sheet, fade(zc) * 0.85);
      vec3 e = edges(vUv, uTexel * uLine);
      float near = 1.0 - fade(max(e.z, 0.0));
      float line = max(e.x, e.y * 0.8) * near;
      if (zc <= 0.0) line = e.x * (1.0 - fade(e.z));
      col = mix(col, ln, clamp(line * 0.95, 0.0, 1.0));
      gl_FragColor = vec4(col, 1.0);
    }`),
  // Poster: flat sky in three bands, even navy outlines, a faint print grain.
  poster: styleComposite(/* glsl */`
    void main() {
      vec3 col = texture2D(tColor, vUv).rgb;
      float zc = texture2D(tND, vUv).a;
      vec3 top = mix(vec3(0.56, 0.72, 0.8), uSkyCTop, 0.6), hor = mix(vec3(0.95, 0.9, 0.78), uSkyCHor, 0.6);
      float ts = clamp((vUv.y - uHorizonY) / 0.65, 0.0, 1.0), bands = floor(ts * 3.0) / 2.0;
      vec3 sky = mix(hor, top, clamp(bands, 0.0, 1.0));
      if (zc <= 0.0) col = sky; else col = mix(col, hor, floor(fade(zc) * 3.0) / 3.0 * 0.85);
      vec3 e = edges(vUv, uTexel * uLine * 1.5);
      float line = max(e.x, e.y) * (1.0 - fade(max(e.z, 0.0)) * 0.9);
      col = mix(col, vec3(0.13, 0.15, 0.24), clamp(line, 0.0, 1.0) * 0.88);
      vec2 px = gl_FragCoord.xy / uPx;
      col *= 0.985 + 0.03 * h21(floor(px * 0.5));
      gl_FragColor = vec4(col, 1.0);
    }`),
  // Watercolour: washes bleed past a faint pencil underdrawing, pigment pools at the edges of
  // each wash, cold-press paper shows through, blooms lift the wash; the sky is a loose wash.
  watercolour: styleComposite(/* glsl */`
    void main() {
      vec3 paper = vec3(0.97, 0.955, 0.93);
      vec2 px = gl_FragCoord.xy / uPx;
      vec2 bleed = (vec2(n21(px * 0.03), n21(px * 0.03 + 31.0)) - 0.5) * 5.0 * uTexel * uPx;
      vec3 col = texture2D(tColor, vUv + bleed).rgb;
      float zc = texture2D(tND, vUv + bleed).a;
      if (zc <= 0.0) {
        float ts = clamp((vUv.y - uHorizonY) / 0.65, 0.0, 1.0);
        vec3 wash = mix(uSkyCHor, uSkyCTop, ts);
        col = mix(paper, wash, (0.35 + 0.65 * ts) * (0.75 + 0.35 * n21(px * 0.008 + 3.0)));
      } else {
        if (uAO > 0.0) col *= mix(1.0, smoothstep(0.0, 1.0, occlusion(vUv, zc)), 0.55 * uAO);
        col = mix(col, paper, fade(zc) * 0.9);
      }
      // Pigment pooling: a darker rim where one wash meets the next.
      vec3 e3 = edges(vUv + bleed, uTexel * uLine * 3.0);
      float pool = max(e3.x, e3.y * 0.6) * (1.0 - fade(max(e3.z, 0.0)));
      col *= 1.0 - 0.16 * pool;
      // Blooms and paper: low-frequency lifts, tooth in the darker washes.
      float bloom = smoothstep(0.6, 0.85, n21(px * 0.012 + 9.0) * 0.65 + n21(px * 0.045 + 4.0) * 0.35);
      col = min(col * (1.0 + 0.1 * bloom * smoothstep(0.25, 0.7, luma(col))), vec3(1.0));
      float tooth = n21(px * 0.7) * 0.6 + n21(px * 0.25) * 0.4;
      col *= 1.0 - (tooth - 0.5) * 0.08 * (1.0 - luma(col));
      // Pencil underdrawing, faint and true (no bleed).
      vec2 wob = (vec2(n21(px * 0.045), n21(px * 0.045 + 17.0)) - 0.5) * 1.2 * uTexel;
      vec3 e = edges(vUv + wob, uTexel * uLine);
      float pencil = max(e.x, e.y * 0.7) * (1.0 - fade(max(e.z, 0.0)));
      if (zc <= 0.0) pencil = e.x * (1.0 - fade(e.z));
      col = mix(col, vec3(0.36, 0.35, 0.34), clamp(pencil, 0.0, 1.0) * 0.32);
      gl_FragColor = vec4(col, 1.0);
    }`),
  // Watercolour v2 (kept for comparison; the first is the one Ben preferred): paint on cold-press paper. Where a passage was laid wet its colours run into the
  // next; every wash dries with a darker rim; pigment granulates into the paper's hollows; the
  // paper's tooth shows everywhere; a loose pencil underdrawing shows through; the sky is a painted
  // wash with clouds left as paper (attached to the view, so it turns with the camera); the washes
  // stop short of the sheet's edge.
  'watercolour-v2': styleComposite(/* glsl */`
    uniform float uSkyU;
    float paperH(vec2 p) { return n21(p * 0.11) * 0.45 + n21(p * 0.33) * 0.3 + n21(p * 0.9) * 0.25; }
    void main() {
      vec3 paper = vec3(0.975, 0.962, 0.935);
      vec2 px = gl_FragCoord.xy / uPx, tx = uTexel * uPx;
      float wet = smoothstep(0.45, 0.75, n21(px * 0.006 + 2.0) * 0.7 + n21(px * 0.02 + 5.0) * 0.3);
      vec2 flow = (vec2(n21(px * 0.025), n21(px * 0.025 + 31.0)) - 0.5) * (4.0 + 7.0 * wet) * tx;
      vec2 uv = vUv + flow;
      vec3 col = texture2D(tColor, uv).rgb;
      float zc = texture2D(tND, uv).a;
      // Wet-in-wet: a soft gather of the colours alongside.
      if (wet > 0.01) {
        vec3 acc = col; float r = 3.0 + 6.0 * wet;
        for (int i = 0; i < 6; i++) { float a = float(i) * 1.0472 + n21(px * 0.05) * 3.0; acc += texture2D(tColor, uv + vec2(cos(a), sin(a)) * r * tx).rgb; }
        col = mix(col, acc / 7.0, wet * 0.75);
      }
      vec3 cN = texture2D(tColor, uv + vec2(0.0, 2.5) * tx).rgb, cS = texture2D(tColor, uv - vec2(0.0, 2.5) * tx).rgb;
      vec3 cE = texture2D(tColor, uv + vec2(2.5, 0.0) * tx).rgb, cW = texture2D(tColor, uv - vec2(2.5, 0.0) * tx).rgb;
      if (zc <= 0.0) {
        // The painted sky: a graded wash (cerulean by day, the hour's colours later), streaked by
        // the brush, clouds left as paper with a darker rim where the wash met them.
        float ts = clamp((vUv.y - uHorizonY) / 0.4, 0.0, 1.0);
        float dayK = smoothstep(0.85, 0.93, luma(uSkyCTop));
        vec3 top = mix(uSkyCTop, vec3(0.4, 0.6, 0.84), dayK), hor = mix(uSkyCHor, vec3(0.92, 0.88, 0.8), dayK);
        vec2 sp = vec2(px.x + uSkyU, (vUv.y - uHorizonY) / tx.y);
        float cl = n21(sp * vec2(0.0032, 0.008)) * 0.6 + n21(sp * vec2(0.009, 0.02) + 3.0) * 0.3 + n21(sp * 0.035) * 0.1;
        float cloud = smoothstep(0.56, 0.6, cl) * smoothstep(0.02, 0.2, ts);
        float rim = (smoothstep(0.5, 0.56, cl) - cloud) * smoothstep(0.02, 0.2, ts);
        float dens = (0.32 + 0.5 * sqrt(ts)) * (0.82 + 0.3 * n21(sp * vec2(0.0015, 0.05) + 7.0)) * (1.0 - cloud * 0.92) + rim * 0.22;
        vec3 wash = mix(hor, top, ts);
        col = mix(paper, wash, clamp(dens, 0.0, 1.0));
        col = mix(col, mix(paper, vec3(0.72, 0.72, 0.8), 0.5), cloud * smoothstep(0.6, 0.72, cl) * 0.35); // cloud shade
        cN = cS = cE = cW = col;
      } else {
        if (uAO > 0.0) col *= mix(1.0, smoothstep(0.0, 1.0, occlusion(uv, zc)), 0.5 * uAO);
        float f = fade(zc) * 0.9; col = mix(col, paper, f);
        cN = mix(cN, paper, f); cS = mix(cS, paper, f); cE = mix(cE, paper, f); cW = mix(cW, paper, f);
      }
      // Wet edges: pigment collects at the rim of each wash as it dries, on the wash's side.
      float lc = luma(col), ln = (luma(cN) + luma(cS) + luma(cE) + luma(cW)) * 0.25;
      float diff = max(max(abs(luma(cN) - lc), abs(luma(cS) - lc)), max(abs(luma(cE) - lc), abs(luma(cW) - lc)));
      float dens = clamp(1.0 - lc / luma(paper), 0.0, 1.0);
      col *= 1.0 - 0.32 * smoothstep(0.025, 0.12, diff) * mix(0.35, 1.0, step(lc, ln + 0.004)) * (0.35 + 0.65 * dens);
      // Granulation: pigment settles in the paper's hollows, more where the wash is dense.
      float ph = paperH(px);
      col *= 1.0 - dens * (0.1 * smoothstep(0.45, 0.8, 1.0 - ph) + 0.04 * (n21(px * 1.4) - 0.5));
      // Pencil underdrawing, loose: drawn twice by a moving hand, pressing unevenly, with gaps.
      vec2 wA = (vec2(n21(px * 0.018), n21(px * 0.018 + 17.0)) - 0.5) * 2.6 * uTexel;
      vec2 wB = (vec2(n21(px * 0.027 + 41.0), n21(px * 0.027 + 57.0)) - 0.5) * 3.2 * uTexel;
      vec3 e1 = edges(vUv + wA, uTexel * uLine), e2 = edges(vUv + wB, uTexel * uLine);
      float pencil = max(max(e1.x, e1.y * 0.65), max(e2.x, e2.y * 0.65) * 0.5);
      pencil *= zc > 0.0 ? 1.0 - fade(max(e1.z, 0.0)) : 1.0 - fade(e1.z);
      float press = (0.55 + 0.45 * n21(px * vec2(0.08, 0.3))) * smoothstep(0.18, 0.32, n21(px * 0.045 + 9.0));
      col = mix(col, vec3(0.37, 0.36, 0.35), clamp(pencil, 0.0, 1.0) * 0.4 * press);
      // The paper's tooth catches the light from the upper left.
      float pl = paperH(px + vec2(-1.0, 1.0));
      col *= 1.0 + (pl - ph) * 0.14;
      // The washes stop short of the sheet's edge, raggedly.
      vec2 q = abs(vUv - 0.5) * 2.0;
      float border = max(q.x, q.y) + (n21(px * 0.02) - 0.5) * 0.06 + (n21(px * 0.11) - 0.5) * 0.02;
      col = mix(col, paper * (1.0 + (pl - ph) * 0.14), smoothstep(0.93, 0.975, border));
      gl_FragColor = vec4(col, 1.0);
    }`),
  // Clay: soft studio light; heavy ambient occlusion does the drawing, lines barely there.
  clay: styleComposite(/* glsl */`
    void main() {
      vec3 col = texture2D(tColor, vUv).rgb;
      float zc = texture2D(tND, vUv).a;
      float ts = clamp((vUv.y - uHorizonY) / 0.65, 0.0, 1.0);
      vec3 sky = mix(vec3(0.9, 0.895, 0.88), vec3(0.8, 0.81, 0.82), ts) * mix(1.0, 0.55, clamp(1.0 - luma(uSkyGTop) / luma(uPaper), 0.0, 1.0));
      if (zc <= 0.0) col = sky;
      else {
        float ao = uAO > 0.0 ? occlusion(vUv, zc) : 1.0;
        col *= mix(1.0, pow(smoothstep(0.0, 1.0, ao), 1.6), min(1.0, uAO * 1.3) * (1.0 - fade(zc) * 0.7));
        col = mix(col, sky, fade(zc) * 0.9);
      }
      vec3 e = edges(vUv, uTexel * uLine);
      col *= 1.0 - clamp(max(e.x, e.y * 0.6), 0.0, 1.0) * 0.12 * (1.0 - fade(max(e.z, 0.0)));
      vec2 q = vUv - 0.5;
      col *= 1.0 - smoothstep(0.45, 0.85, length(q)) * 0.12;
      gl_FragColor = vec4(col, 1.0);
    }`),
}
export const POST_STYLES = ['graphite', ...Object.keys(STYLE_COMPOSITES)]
/** The approved composite's source (tests pin it). */
export const COMPOSITE_SOURCE = COMPOSITE.fragmentShader

// ── Style blending (development exploration) ────────────────────────────────────────────────
// Two styles at once: each renders and composites whole, then this pass mixes them per pixel by a
// global amount limited to a sphere (origin, radius) with a ragged, drawn edge: the colour reveal's
// idea, measured on the world position rebuilt from the normal + depth buffer. A thin pencil
// stroke runs along the front. The sky turns once the sphere has grown past the district.
const MIX = {
  vertexShader: COMPOSITE.vertexShader,
  fragmentShader: /* glsl */`
    uniform sampler2D tA, tB, tND; uniform vec2 uTan; uniform mat4 uCamWorld; uniform vec3 uOrigin;
    uniform float uAmount, uRadius, uSoft, uSkyK, uStroke;
    varying vec2 vUv;
    float gHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
    float gNoise(vec3 x) {
      vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(mix(gHash(i), gHash(i + vec3(1,0,0)), f.x), mix(gHash(i + vec3(0,1,0)), gHash(i + vec3(1,1,0)), f.x), f.y),
                 mix(mix(gHash(i + vec3(0,0,1)), gHash(i + vec3(1,0,1)), f.x), mix(gHash(i + vec3(0,1,1)), gHash(i + vec3(1,1,1)), f.x), f.y), f.z);
    }
    void main() {
      vec3 a = texture2D(tA, vUv).rgb, b = texture2D(tB, vUv).rgb;
      float z = texture2D(tND, vUv).a, m = uAmount * uSkyK, stroke = 0.0;
      if (z > 0.0) {
        vec3 w = (uCamWorld * vec4((vUv * 2.0 - 1.0) * uTan * z, -z, 1.0)).xyz;
        float d = length(w - uOrigin) + (gNoise(w * 0.3) - 0.5) * uSoft + (gNoise(w * 1.7) - 0.5) * uSoft * 0.22;
        float e = uSoft * 0.18;
        m = uAmount * (1.0 - smoothstep(uRadius - e, uRadius, d));
        float px = max(fwidth(d), 1e-4);
        stroke = uAmount * uStroke * (1.0 - smoothstep(0.6, 1.8, abs(d - uRadius + e * 0.5) / px)) * (1.0 - smoothstep(0.35, 1.0, px / e));
      }
      vec3 c = mix(a, b, m);
      gl_FragColor = vec4(mix(c, vec3(0.3, 0.29, 0.28), stroke * 0.55), 1.0);
    }`,
}

/** The post pipeline: scene → (colour, normal+depth) → composite to screen. */
// The speed effect (see setSpeedFx): camera motion blur from the depth buffer. Each pixel's world point
// (or, for the sky, its direction) is reprojected with the camera's pose a moment earlier, so the blur
// follows its true screen motion: near facades at the sides streak, the distant centre and the car (which
// moves with the camera) stay crisp, and nothing is doubled. Taps nearer than the pixel are refused, so the
// car never smears into what lies behind it. Style accents are faint and kept to the frame's side edges:
// a few strokes along the motion in the drawn styles (ink, or white in blueprint), a slightly longer, soft
// drag in watercolour; real and clay get the true blur alone.
const SPEED_FX = /* glsl */`
  uniform sampler2D tDiffuse, tND; uniform vec2 uTan, uTexel; uniform mat4 uCamWorld, uPrevViewProj; uniform vec3 uCar;
  uniform float uAmount, uMaxPx, uTime; uniform vec4 uKind;
  varying vec2 vUv;
  float hs(float n) { return fract(sin(n * 127.1) * 43758.5453); }
  void main() {
    vec4 base = texture2D(tDiffuse, vUv);
    float z = texture2D(tND, vUv).a;
    vec2 ndc = vUv * 2.0 - 1.0;
    vec4 wp = z > 0.0 ? vec4((uCamWorld * vec4(ndc * uTan * z, -z, 1.0)).xyz, 1.0) : vec4((uCamWorld * vec4(ndc * uTan, -1.0, 0.0)).xyz, 0.0);
    vec4 pc = uPrevViewProj * wp;
    vec2 vel = pc.w > 1e-4 ? (vUv - (pc.xy / pc.w * 0.5 + 0.5)) * uAmount : vec2(0.0);
    if (z > 0.0) vel *= smoothstep(2.4, 4.0, distance(wp.xyz, uCar)); // the car and the road at its wheels
    float px = length(vel / uTexel);
    if (px > uMaxPx) { vel *= uMaxPx / px; px = uMaxPx; }
    float side = smoothstep(0.3, 0.48, abs(vUv.x - 0.5));
    vel *= 1.0 + 0.35 * uKind.z * side; // watercolour: the wash drags a little further at the sides
    vec3 col = base.rgb;
    if (px > 0.75) {
      float jit = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
      vec3 acc = base.rgb; float n = 1.0;
      for (int i = 0; i < 10; i++) {
        vec2 suv = vUv - vel * ((float(i) + jit) / 10.0 - 0.5);
        float zs = texture2D(tND, suv).a;
        // Refuse taps on something much nearer (the car in front of the street, a pole in front of a wall).
        float ok = z > 0.0 ? step(z * 0.8, zs) : step(zs, 0.0) + step(300.0, zs);
        acc += texture2D(tDiffuse, suv).rgb * ok; n += ok;
      }
      col = acc / n;
    }
    // Drawn accents: sparse short strokes along the local motion, only at the side edges, only where it streaks.
    float k = side * smoothstep(6.0, 18.0, px) * (uKind.x + uKind.y);
    if (k > 0.001) {
      vec2 dir = normalize(vel), nrm = vec2(-dir.y, dir.x), q = gl_FragCoord.xy;
      float across = dot(q, nrm) / 9.0, cell = floor(across), along = dot(q, dir) / 70.0 + hs(cell) * 5.0;
      float line = step(0.93, hs(cell + 3.7)) * (1.0 - smoothstep(0.08, 0.22, abs(fract(across) - 0.5))) * step(fract(along), 0.35);
      col = mix(col, vec3(0.16, 0.15, 0.14), line * k * 0.35 * uKind.x);
      col = mix(col, vec3(0.9, 0.94, 1.0), line * k * 0.4 * uKind.y);
    }
    gl_FragColor = vec4(col, base.a);
  }
`

export function createPost(renderer, { line = 1, fogNear = 90, fogFar = 520, ao = .75, aoRadius = 1.2 } = {}) {
  const opts = { type: THREE.HalfFloatType, depthBuffer: true, colorSpace: THREE.NoColorSpace }
  const color = new THREE.WebGLRenderTarget(1, 1, opts)
  const nd = new THREE.WebGLRenderTarget(1, 1, { ...opts, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter })
  const aoTarget = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, colorSpace: THREE.NoColorSpace, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter })
  const ndMat = new THREE.ShaderMaterial({ ...NORMAL_DEPTH })
  const aoMat = new THREE.ShaderMaterial({
    ...AO, depthTest: false, depthWrite: false,
    uniforms: { tND: { value: nd.texture }, uTan: { value: new THREE.Vector2(1, 1) }, uRadius: { value: aoRadius }, uFar: { value: fogFar * .8 }, uKernel: { value: aoKernel(AO_SAMPLES) } },
  })
  const comp = new THREE.ShaderMaterial({
    ...COMPOSITE, depthTest: false, depthWrite: false,
    uniforms: {
      tColor: { value: color.texture }, tND: { value: nd.texture }, tAO: { value: aoTarget.texture }, uTexel: { value: new THREE.Vector2() },
      uAoTexel: { value: new THREE.Vector2() }, uAO: { value: ao }, uLine: { value: line },
      uFogNear: { value: fogNear }, uFogFar: { value: fogFar }, uPx: { value: 1 }, uVignette: { value: 1 },
      uPaper: { value: new THREE.Vector3(...PAPER) },
      uSkyGTop: { value: new THREE.Vector3(...PAPER) }, uSkyGHor: { value: new THREE.Vector3(...PAPER) },
      uSkyCTop: { value: new THREE.Vector3(...PAPER) }, uSkyCHor: { value: new THREE.Vector3(...PAPER) },
      uSkyMix: { value: 0 }, uHorizonY: { value: .5 }, uSkyU: { value: 0 },
    },
  })
  // Style composites share the graphite composite's uniforms (one object), made on first use.
  // Styles added at run time (addStyle: the real style, loaded only when chosen) bring their own
  // uniforms into that object and may run passes of their own first (`before`).
  const styled = new Map(), added = new Map()
  const compFor = style => {
    if (added.has(style)) return added.get(style).material
    if (!STYLE_COMPOSITES[style]) return comp
    if (!styled.has(style)) styled.set(style, new THREE.ShaderMaterial({ ...STYLE_COMPOSITES[style], depthTest: false, depthWrite: false, uniforms: comp.uniforms }))
    return styled.get(style)
  }
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), comp)
  quad.frustumCulled = false
  const postScene = new THREE.Scene(); postScene.add(quad)
  const aoQuad = new THREE.Mesh(quad.geometry, aoMat); aoQuad.frustumCulled = false
  const aoScene = new THREE.Scene(); aoScene.add(aoQuad)
  const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const clearND = new THREE.Color(0.5, 0.5, 1), paper = new THREE.Color(...PAPER)
  let style = 'graphite', size = { W: 1, H: 1, pixelRatio: 1 }

  // Blending: each style's finished frame, then the mix (targets made on first use).
  let tA = null, tB = null, tC = null, mixMat = null
  const blendTarget = () => new THREE.WebGLRenderTarget(size.W, size.H, { depthBuffer: false, colorSpace: THREE.NoColorSpace })
  function blendSetup() {
    if (mixMat) return
    tA = blendTarget(); tB = blendTarget()
    mixMat = new THREE.ShaderMaterial({
      ...MIX, depthTest: false, depthWrite: false,
      uniforms: {
        tA: { value: tA.texture }, tB: { value: tB.texture }, tND: { value: nd.texture }, uTan: { value: new THREE.Vector2(1, 1) }, uCamWorld: { value: new THREE.Matrix4() },
        uOrigin: { value: new THREE.Vector3() }, uAmount: { value: 0 }, uRadius: { value: 1e6 }, uSoft: { value: 6 }, uSkyK: { value: 0 }, uStroke: { value: 1 },
      },
    })
  }

  function sceneColor(scene, camera) { renderer.setRenderTarget(color); renderer.setClearColor(paper, 1); renderer.clear(); renderer.render(scene, camera) }
  function normalsDepth(scene, camera, skipND) {
    // Normals + depth: alpha 0 marks the sky.
    scene.overrideMaterial = ndMat
    for (const o of skipND) o.visible = false
    const prevShadow = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false
    renderer.setRenderTarget(nd); renderer.setClearColor(clearND, 0); renderer.clear()
    renderer.render(scene, camera)
    renderer.shadowMap.autoUpdate = prevShadow
    scene.overrideMaterial = null
    for (const o of skipND) o.visible = true
  }
  function occlusion(camera) {
    if (comp.uniforms.uAO.value > 0) {
      const ty = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)
      aoMat.uniforms.uTan.value.set(ty * camera.aspect, ty)
      renderer.setRenderTarget(aoTarget); renderer.render(aoScene, postCam)
    }
  }
  function composite(name, target, camera) {
    quad.material = compFor(name)
    added.get(name)?.before?.({ camera })
    renderer.setRenderTarget(target); renderer.render(postScene, postCam)
  }
  /** One full-screen pass of `material` into `target` (styles' own passes). */
  function pass(material, target) { const m = quad.material; quad.material = material; renderer.setRenderTarget(target); renderer.render(postScene, postCam); quad.material = m }

  // Optional anti-aliasing of the finished frame (off by default, so the approved frames are untouched):
  // the last pass goes to a target and FXAA copies it to the screen, softening stepped silhouettes and
  // pencil lines (the journey turns it on, where the car meets a soft pre-rendered drawing).
  let aa = null
  // Optional speed effect on the finished frame (the journey's launch; off unless its amount > 0):
  // drawn pencil streaks (graphite and drawn styles), white streaks (blueprint), a wet radial smear
  // (watercolour) and a radial motion blur (clay, real), mixed by `kind`, out from `focus` (the
  // vanishing point ahead), clear around the centre of the frame.
  const fx = { target: null, mat: null, on: false }
  const fxMaterial = () => fx.mat ??= new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false,
    uniforms: { tDiffuse: { value: null }, tND: { value: nd.texture }, uTan: { value: new THREE.Vector2(1, 1) }, uTexel: { value: new THREE.Vector2(1, 1) },
      uCamWorld: { value: new THREE.Matrix4() }, uPrevViewProj: { value: new THREE.Matrix4() }, uCar: { value: new THREE.Vector3() },
      uAmount: { value: 0 }, uMaxPx: { value: 24 }, uTime: { value: 0 }, uKind: { value: new THREE.Vector4(1, 0, 0, 0) } },
    vertexShader: COMPOSITE.vertexShader,
    fragmentShader: SPEED_FX,
  })
  const out = () => fx.on ? fx.target : aa ? aa.target : null
  function finish() {
    if (fx.on) { const u = fx.mat.uniforms; u.tDiffuse.value = fx.target.texture; u.uTexel.value.set(1 / size.W, 1 / size.H); u.uMaxPx.value = 24 * size.pixelRatio; pass(fx.mat, aa ? aa.target : null) }
    if (!aa) return
    aa.mat.uniforms.tDiffuse.value = aa.target.texture; aa.mat.uniforms.resolution.value.set(1 / size.W, 1 / size.H)
    pass(aa.mat, null)
  }

  return {
    setSize(w, h, pixelRatio) {
      const W = Math.max(1, Math.round(w * pixelRatio)), H = Math.max(1, Math.round(h * pixelRatio))
      size = { W, H, pixelRatio }
      color.setSize(W, H); nd.setSize(W, H)
      const aw = Math.max(1, Math.round(W / 2)), ah = Math.max(1, Math.round(H / 2))
      aoTarget.setSize(aw, ah); comp.uniforms.uAoTexel.value.set(1 / aw, 1 / ah)
      comp.uniforms.uTexel.value.set(1 / W, 1 / H); comp.uniforms.uPx.value = pixelRatio
      comp.uniforms.uLine.value = Math.max(1, pixelRatio * line)
      tA?.setSize(W, H); tB?.setSize(W, H); tC?.setSize(W, H); aa?.target.setSize(W, H); fx.target?.setSize(W, H)
      for (const a of added.values()) a.setSize?.(W, H, pixelRatio)
    },
    /** `skipND`: objects drawn in colour only (soft overlays that must not make lines). */
    render(scene, camera, skipND = []) {
      sceneColor(scene, camera)
      normalsDepth(scene, camera, skipND)
      occlusion(camera)
      composite(style, out(), camera)
      finish()
    },
    /**
     * Two styles mixed by a ragged sphere. `prepare(style)` readies the scene for a style (its
     * materials and lights); the shadow map is drawn once, for the first.
     */
    renderBlend(scene, camera, skipND, { from, to, amount, radius, origin, soft = 6, stroke = 1, prepare }) {
      blendSetup()
      prepare(from); sceneColor(scene, camera)
      normalsDepth(scene, camera, skipND)
      occlusion(camera)
      composite(from, tA, camera)
      prepare(to)
      const prevShadow = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false
      sceneColor(scene, camera)
      renderer.shadowMap.autoUpdate = prevShadow
      composite(to, tB, camera)
      const u = mixMat.uniforms, ty = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)
      u.uTan.value.set(ty * camera.aspect, ty); u.uCamWorld.value.copy(camera.matrixWorld)
      u.uOrigin.value.copy(origin); u.uAmount.value = amount; u.uRadius.value = radius; u.uSoft.value = soft; u.uStroke.value = stroke
      u.uSkyK.value = THREE.MathUtils.smoothstep(radius, 300, 1200)
      pass(mixMat, out())
      finish()
    },
    /**
     * Several styles at once (the cascade): `base` everywhere, then each of `layers` ({ style, radius },
     * outermost first, nested) inside its own ragged sphere from `origin`, each folded in by the blend's
     * mix pass (ping-pong through a third target). A layer whose sphere already holds the whole view
     * (radius ≥ `cover`) hides everything beneath it, so neither is rendered. One normals/depth and AO
     * pass serves all (the geometry is shared); each style visible costs its scene colour and composite.
     */
    renderStack(scene, camera, skipND, { base, layers, origin, soft = 6, stroke = 1, cover = 1599, prepare }) {
      blendSetup(); tC ??= blendTarget()
      let first = -1
      for (let i = layers.length - 1; i >= 0; i--) if (layers[i].radius >= cover) { first = i; break }
      const bottom = first >= 0 ? layers[first].style : base, rest = layers.slice(first + 1).filter(l => l.radius > 0)
      prepare(bottom); sceneColor(scene, camera)
      normalsDepth(scene, camera, skipND)
      occlusion(camera)
      composite(bottom, rest.length ? tA : out(), camera)
      if (rest.length) {
        const prevShadow = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false
        const u = mixMat.uniforms, ty = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)
        u.uTan.value.set(ty * camera.aspect, ty); u.uCamWorld.value.copy(camera.matrixWorld); u.uOrigin.value.copy(origin)
        u.uAmount.value = 1; u.uSoft.value = soft; u.uStroke.value = stroke
        let src = tA, dst = tC
        for (let i = 0; i < rest.length; i++) {
          const l = rest[i], last = i === rest.length - 1
          prepare(l.style); sceneColor(scene, camera); composite(l.style, tB, camera)
          u.tA.value = src.texture; u.tB.value = tB.texture; u.uRadius.value = l.radius; u.uSkyK.value = THREE.MathUtils.smoothstep(l.radius, 300, 1200)
          pass(mixMat, last ? out() : dst)
          const swap = src; src = dst; dst = swap
        }
        u.tA.value = tA.texture; u.tB.value = tB.texture // renderBlend's bindings
        renderer.shadowMap.autoUpdate = prevShadow
      }
      finish()
    },
    /** Anti-alias the finished frame (FXAA) or not (the default). */
    setAA(on) {
      if (on && !aa) {
        aa = { target: new THREE.WebGLRenderTarget(size.W, size.H, { depthBuffer: false, colorSpace: THREE.NoColorSpace }),
          mat: new THREE.ShaderMaterial({ uniforms: THREE.UniformsUtils.clone(FXAAShader.uniforms), vertexShader: FXAAShader.vertexShader, fragmentShader: FXAAShader.fragmentShader, depthTest: false, depthWrite: false }) }
      } else if (!on && aa) { aa.target.dispose(); aa.mat.dispose(); aa = null }
    },
    get aa() { return !!aa },
    /**
     * The speed effect (camera motion blur): `amount` (the shutter, a fraction of `prevViewProj`'s interval;
     * 0: no pass at all), `kind` [drawn, blueprint, wet, -] accent weights, `camera` (this frame's),
     * `prevViewProj` (Matrix4: the camera's projection × view a moment earlier), `car` (Vector3: no blur there).
     */
    setSpeedFx({ amount = 0, kind = null, camera = null, prevViewProj = null, car = null, time = 0 } = {}) {
      fx.on = amount > .001
      if (!fx.on) return
      const u = fxMaterial().uniforms
      fx.target ??= new THREE.WebGLRenderTarget(size.W, size.H, { depthBuffer: false, colorSpace: THREE.NoColorSpace })
      u.uAmount.value = amount; u.uTime.value = time
      if (kind) u.uKind.value.set(...kind)
      if (camera) { const ty = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2); u.uTan.value.set(ty * camera.aspect, ty); u.uCamWorld.value.copy(camera.matrixWorld) }
      if (prevViewProj) u.uPrevViewProj.value.copy(prevViewProj)
      if (car) u.uCar.value.copy(car)
    },
    get speedFx() { return fx.on },
    /**
     * Compile the composites of `names`, the blend's mix and the anti-aliasing pass without blocking
     * (KHR_parallel_shader_compile through renderer.compileAsync); they are otherwise made and linked
     * at their first frame.
     */
    async compileAsync(names) {
      blendSetup()
      const tmp = new THREE.Scene()
      for (const m of [...new Set([...names.map(compFor), mixMat, aa?.mat, fxMaterial()].filter(Boolean))]) { const q = new THREE.Mesh(quad.geometry, m); q.frustumCulled = false; tmp.add(q) }
      await renderer.compileAsync(tmp, postCam)
      tmp.clear()
    },
    /** Swap the composite for a render style ('graphite' = the approved one). */
    setStyle(name) { style = name; quad.material = compFor(name) },
    /** A style added at run time: `{ fragmentShader, uniforms, before({ camera }), setSize(W, H, pr), dispose() }`. */
    addStyle(name, def) {
      if (added.has(name)) return
      Object.assign(comp.uniforms, def.uniforms ?? {})
      added.set(name, { ...def, material: new THREE.ShaderMaterial({ vertexShader: COMPOSITE.vertexShader, fragmentShader: def.fragmentShader, depthTest: false, depthWrite: false, uniforms: comp.uniforms }) })
      def.setSize?.(size.W, size.H, size.pixelRatio)
    },
    pass, get size() { return size },
    targets: { color, nd, ao: aoTarget },
    uniforms: comp.uniforms, aoUniforms: aoMat.uniforms,
    dispose() {
      color.dispose(); nd.dispose(); aoTarget.dispose(); ndMat.dispose(); aoMat.dispose(); comp.dispose()
      for (const m of styled.values()) m.dispose(); styled.clear()
      for (const a of added.values()) { a.material.dispose(); a.dispose?.() } added.clear()
      tA?.dispose(); tB?.dispose(); tC?.dispose(); mixMat?.dispose(); fx.target?.dispose(); fx.mat?.dispose(); fx.on = false; aa?.target.dispose(); aa?.mat.dispose(); aa = null
      quad.geometry.dispose()
    },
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
