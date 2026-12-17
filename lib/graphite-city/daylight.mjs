// Graphite City: time of day. Three moods, blended smoothly:
//   day      the approved look: high sun, paper sky
//   golden   a low warm sun from the west, down the east–west streets; long shadows; a peach
//            horizon in colour
//   dusk     the sun just set: a darker drawing, a toned sky, street lamps pooling light on the
//            pavement, lit windows and shopfronts, headlamps on
// In graphite, light is the only colour (lamps, lit windows, a faint warmth in golden sunlight);
// in colour, sun and shade take the hour's tints and the sky its gradient.

import * as THREE from 'three'
import { PAPER, TINT, LAMPS } from './graphite.mjs'

const unit = v => { const l = Math.hypot(...v); return v.map(x => x / l) }
const g = (v) => [v * TINT[0], v * TINT[1], v * TINT[2]] // a graphite grey on the page

export const TIMES = {
  day: {
    sunDir: unit([-.55, .78, .32]), sun: 2.15, hemi: 1.5, exposure: 1, night: 0,
    sunTint: [1.04, 1, .93], shadeTint: [.88, .93, 1.03], sunTintG: [1, 1, 1],
    skyGTop: PAPER, skyGHor: PAPER, skyCTop: PAPER, skyCHor: PAPER,
  },
  golden: {
    sunDir: unit([-.93, .33, .15]), sun: 2.35, hemi: 1.1, exposure: .95, night: 0,
    sunTint: [1.16, .93, .7], shadeTint: [.85, .89, 1.04], sunTintG: [1.02, 1, .955],
    skyGTop: g(.86), skyGHor: PAPER, skyCTop: [.56, .68, .84], skyCHor: [.99, .82, .6],
  },
  dusk: {
    sunDir: unit([-.9, .1, .42]), sun: .4, hemi: 1.0, exposure: .52, night: 1,
    sunTint: [1.02, .72, .62], shadeTint: [.64, .7, .96], sunTintG: [1, 1, 1],
    skyGTop: g(.5), skyGHor: g(.8), skyCTop: [.13, .18, .36], skyCHor: [.92, .58, .44],
  },
}
export const TIME_ORDER = ['day', 'golden', 'dusk']
const KEYS = Object.keys(TIMES.day)
const copy = p => Object.fromEntries(KEYS.map(k => [k, Array.isArray(p[k]) ? [...p[k]] : p[k]]))

/**
 * Drives the lights, shared uniforms, fog and sky from the current mood. `lampHeads` are the
 * street lamps' light positions; the nearest LAMPS of them light the ground at night.
 */
export function createDaylight({ built, shared, post, lampHeads }) {
  const { sun, hemi, sunDir, scene } = built
  const cur = copy(TIMES.day)
  let name = 'day', target = TIMES.day, moving = false
  const near = lampHeads.map(p => ({ p, d: 0 }))
  const view = new THREE.Vector3(), cg = new THREE.Color(), cc = new THREE.Color()

  function apply() {
    sunDir.set(...unit(cur.sunDir)); sun.intensity = cur.sun; hemi.intensity = cur.hemi
    shared.uExposure.value = cur.exposure; shared.uNight.value = cur.night
    shared.uSunTint.value.set(...cur.sunTint); shared.uShadeTint.value.set(...cur.shadeTint); shared.uSunTintG.value.set(...cur.sunTintG)
    const u = post.uniforms
    u.uSkyGTop.value.set(...cur.skyGTop); u.uSkyGHor.value.set(...cur.skyGHor); u.uSkyCTop.value.set(...cur.skyCTop); u.uSkyCHor.value.set(...cur.skyCHor)
  }
  apply()

  return {
    get name() { return name },
    set(next, { instant = false } = {}) {
      if (!TIMES[next]) return
      name = next; target = TIMES[next]; moving = true
      if (instant) { Object.assign(cur, copy(target)); moving = false; apply() }
    },
    /** Advance the blend; place the night's lamps around `focus`; sky follows the camera. Returns true while blending. */
    update(dt, { camera, focus }) {
      if (moving) {
        const k = 1 - Math.exp(-dt * 1.6)
        let diff = 0
        for (const key of KEYS) {
          if (Array.isArray(cur[key])) cur[key].forEach((v, i) => { const d = target[key][i] - v; cur[key][i] += d * k; diff = Math.max(diff, Math.abs(d)) })
          else { const d = target[key] - cur[key]; cur[key] += d * k; diff = Math.max(diff, Math.abs(d)) }
        }
        if (diff < 2e-3) { Object.assign(cur, copy(target)); moving = false }
        apply()
      }
      // The sky's colour follows the reveal (whole sky once the sphere has grown past the district).
      const skyMix = shared.uColor.value * THREE.MathUtils.smoothstep(shared.uRevealR.value, 300, 1200)
      post.uniforms.uSkyMix.value = skyMix
      cg.setRGB(...cur.skyGHor); cc.setRGB(...cur.skyCHor); scene.fog.color.copy(cg.lerp(cc, skyMix))
      camera.getWorldDirection(view)
      const pitch = Math.asin(THREE.MathUtils.clamp(view.y, -1, 1)), tanHalf = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)
      post.uniforms.uHorizonY.value = .5 - Math.tan(pitch) / tanHalf * .5
      // Night: the nearest lamps to the focus light the ground, fading out before they are dropped.
      if (cur.night > .001) {
        for (const n of near) n.d = Math.hypot(n.p[0] - focus.x, n.p[2] - focus.z)
        near.sort((a, b) => a.d - b.d)
        const L = shared.uLamps.value
        for (let i = 0; i < LAMPS; i++) {
          const n = near[i]
          if (!n) { L[i].w = 0; continue }
          L[i].set(n.p[0], n.p[1], n.p[2], 1 - THREE.MathUtils.smoothstep(n.d, 60, 85))
        }
      }
      return moving
    },
  }
}
