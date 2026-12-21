import { SURFACES as S } from '../graphite-city/surfaces.mjs'
import { sides } from './kit.mjs'
import { cable } from './props.mjs'

export function strip(f, m, l, r, a, b, height, lift = 0) {
  const y = height(a) + lift, h = height(b) + lift
  f.face(m, [l,y,a], [l,h,b], [r,h,b], [r,y,a])
}

// Local +z along the street. Slice vertical curves at their breakpoints, including
// the inset rails and markings, so they cannot cut into the road over a crest.
export function street(f, stations, height, half, { tracks = false, walk = 2, edges = true } = {}) {
  f.pave?.(-half-walk, half+walk, stations[0], stations.at(-1))
  for (let i = 1; i < stations.length; i++) {
    const a = stations[i-1], b = stations[i]
    const band = (m, l, r, lift) => strip(f, m, l, r, a, b, height, lift)
    band(S.asphalt, -half, half, 0)
    if (tracks) for (const x of [-1.26, -.71, -.16]) {
      band(S.pitGrate, x-.065, x+.065, .005)
      for (const d of sides) band(S.metalGrey, x+.056*d, x+.028*d, .009)
    }
    for (const d of sides) {
      const x = half*d
      if (edges) band(S.markWhite, x-.46*d, x-.38*d, .008)
      if (!walk) continue
      band(S.paving, x, x+walk*d, .145)
      band(S.kerb, x, x+.17*d, .152)
      f.face(S.concreteCool, [x,height(a),a], [x,height(a)+.145,a], [x,height(b)+.145,b], [x,height(b),b])
      if (i === 1 || i === stations.length-1) {
        for (const z of [a,b]) if (z === stations[0] || z === stations.at(-1)) {
          f.face(S.kerb, [x,height(z),z], [x,height(z)+.145,z], [x+walk*d,height(z)+.145,z], [x+walk*d,height(z),z])
        }
      }
    }
  }
  if (walk) for (let z = stations[0]+1; z < stations.at(-1)-.02; z += 1.32) {
    for (const d of sides) strip(f, S.concreteDark, half*d, (half+walk)*d, z, z+.014, height, .155)
  }
}

export function crossing(f, width, depth = 1.8) {
  const n = Math.floor(width/.775)
  for (let j = 0; j < n; j++) {
    const x = .775*(j-(n-1)/2)
    f.face(S.markWhite, [x-.23,.018,0], [x+.23,.018,0], [x+.23,.018,depth], [x-.23,.018,depth])
  }
}

// A flat junction with openings at both ends of the through street. Leaving
// one arm closed makes a T. Kerbs and tactile pads live on the landward side.
export function junction(f, from, to, half, openings, walk = 2.24) {
  f.pave?.(from, to, -half-walk, half+walk, walk)
  f.box(S.asphalt, (from+to)/2, -.15, 0, to-from, .3, 2*half)
  for (const d of sides) {
    let start = from
    for (const [x,w] of [...openings.filter(o => o[2] === d), [to,0]]) {
      const length = x-w-start
      if (length > 0) {
        const mid = start + length/2
        f.box(S.paving, mid, .062, d*(half+walk/2), length, .166, walk)
        f.box(S.kerb, mid, .072, d*(half+.082), length, .16, .164)
        for (let j = start+1; j < x-w; j += 1.53) f.box(S.kerb, j, .145, d*(half+walk/2), .012, .006, walk)
        if (w) f.box(S.markYellow, x-w-.39, .155, d*(half+.46), .58,.016,.48)
      }
      start = x+w
    }
  }
}

export function wireRun(f, a, b, low = 5.6) {
  for (const [dx, y, sag, width] of [[-.97,8.97,.75,.018],[.54,8.97,.43,.018],[.97,8.97,.75,.018],[0,low,1.06,.035],[0,low+.32,.84,.022]]) {
    const socket = ([x,h,z]) => [x+dx,h+y,z]
    cable(f, socket(a), socket(b), sag, width)
  }
}
