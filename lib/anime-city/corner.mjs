import { SURFACES as S } from '../graphite-city/surfaces.mjs'
import { kit, sides } from './kit.mjs'
import { cable, mirror, pole, streetBlade } from './props.mjs'
import { cornerShop, paintedLady } from './buildings.mjs'

export const grade = .195
export const road = z => grade * (Math.min(z, 3) + Math.max(z - 9, 0))
export const parking = { x: 2.15, z: 0, pitch: -Math.atan(grade) }
const kerb = 3.68, walk = z => road(z) + .145

function street(f) {
  const { face, box } = f
  function strip(m, l, r, start, end, lift = 0) {
    face(m, [l,road(start)+lift,start], [l,road(end)+lift,end], [r,road(end)+lift,end], [r,road(start)+lift,start])
  }
  for (const [start, end] of [[-17,3], [3,9], [9,24]]) {
    strip(S.asphalt, -kerb, kerb, start, end)
    // A single cable-car track with inset steel rails, flangeways and centre slot.
    for (const x of [-1.26, -.71, -.16]) {
      strip(S.pitGrate, x - .065, x + .065, start, end, .005)
      for (const d of sides) strip(S.metalGrey, x + .056 * d, x + .028 * d, start, end, .009)
    }
    if (start === 3) {
      strip(S.asphalt, -28, -kerb, start, end)
      strip(S.asphalt, kerb, 28, start, end)
      for (let i = -4; i <= 4; i++) strip(S.markWhite, i * .774 - .228, i * .774 + .228, 3.05, 4.81, .018)
      for (const d of sides) {
        const x = d * (kerb + .12)
        box(S.markYellow, x, walk(3), 2.82, .46, .03, .33)
        for (let i = 0; i < 7; i++) strip(S.markWhite, d * 4.01, d * 5.75, 3.35 + i * .796, 3.8 + i * .796, .008)
      }
      continue
    }
    for (const d of sides) {
      const edge = kerb * d, outer = d * 6.1
      strip(S.markWhite, d * 3.18, d * 3.28, start, end, .008)
      strip(S.paving, edge, outer, start, end, .145)
      strip(S.kerb, edge, edge + d * .215, start, end, .151)
      face(S.concreteCool, [edge,road(start),start], [edge,walk(start),start], [edge,walk(end),end], [edge,road(end),end])
      for (let z = start + 1; z < end; z += 1.3) strip(S.concreteDark, edge, outer, z, z + .014, .155)
      for (const z of [start, end]) face(S.kerb, [edge,road(z),z], [edge,walk(z),z], [outer,walk(z),z], [outer,road(z),z])
      const z = start === 9 ? start : end
      box(S.paving, d * 16.9, road(z) + .061, z + (z === 9 ? 1 : -1), 21.6, .145, 2)
    }
  }
  // Beyond the slope the rails turn left along the flat waterfront.
  const quay = road(-17)
  box(S.asphalt, 0, quay - .14, -20.65, 53, .28, 7.3)
  for (const r of [2.42, 2.97, 3.52]) {
    const p = (i, d) => [-kerb + (r+d) * Math.cos(i*Math.PI/40), quay + .007, -17 - (r+d) * Math.sin(i*Math.PI/40)]
    for (let i = 0; i < 20; i++) face(S.pitGrate, p(i,.065), p(i,-.065), p(i+1,-.065), p(i+1,.065))
    box(S.pitGrate, -15.09, quay, -17-r, 22.82, .016, .13)
  }
  box(S.kerb, 0, quay, -24.36, 53, .5, .51)
  for (let x = -24; x <= 24; x += 1.5) box(S.trimGreen, x, quay+.59, -24.36, .069, .87, .07)
  for (const y of [.51, .99]) box(S.trimGreen, 0, quay+y, -24.36, 48.1, .069, .08)
  for (const x of [-3, 2, 7]) {
    box(S.metalGrey, x, quay+.76, -24.05, .062, 1.49, .06)
    box(S.markYellow, x, quay+1.36, -23.98, .68, .62, .08)
    for (const d of sides) face(S.metalBlack, [x-.27,quay+1.36,-23.93], [x,quay+1.36,-23.93],
      [x+.26,quay+1.36+d*.26,-23.93], [x-.01,quay+1.36+d*.26,-23.93])
  }
  strip(S.markWhite, -3.26, -.78, 2.46, 2.68, .014)
  strip(S.markWhite, -.64, 3.26, 2.46, 2.68, .014)
  for (const z of [-7, 1.84, 11]) {
    strip(S.manhole, 3.31, 3.63, z, z + .56, .009)
    for (let i = 0; i < 8; i++) strip(S.metalBlack, 3.33, 3.61, z + i * .064 + .02, z + i * .064 + .053, .012)
  }
}

// One painted steel span out in the bay. The hills and water are on the sky dome.
function span(f) {
  const { box, pipe } = f
  box(S.bridge, 0, -1.9, 0, 135, .55, 2.9)
  box(S.bridge, 0, -1.46, 0, 135, .088, 2.86)
  for (const x of [-1.8, 20]) {
    box(S.ridge, x, -10, 0, 2, 11, 5.8)
    for (const d of sides) {
      const tower = x + .81 * d
      box(S.bridge, tower, 2.42, 0, .39, 13.98, .91)
      box(S.bridge, tower, 9.59, 0, .29, .41, .69)
    }
    for (const y of [-3, .1, 2.84, 5.56, 8.22]) box(S.bridge, x, y, 0, 1.94, .38, .78)
  }
  for (const [a,b] of [[-29,-1.8],[-1.8,20],[20,47]]) {
    const y = t => 9.41 - (a === -1.8 ? 10.35 * 4 * t * (1 - t) : 11 * (1 - (a < -1.8 ? t : 1 - t) ** 2))
    for (let i = 0; i < 24; i++) {
      const x = a + i * (b - a) / 24, h = y(i / 24)
      pipe(S.bridge, [x,h,1.44], [x + (b-a)/24,y((i+1)/24),1.44], .103)
      if (h > -1.4) pipe(S.bridge, [x,-1.47,1.44], [x,h,1.44], .034, 4)
    }
  }
}

function rail(f, x, start, end) {
  const low = z => [x, walk(z), z], high = z => [x, walk(z) + .87, z]
  for (let i = start; i <= end; i += 1.5) f.pipe(S.trimGreen, low(i), high(i), .043)
  f.pipe(S.trimGreen, high(start), high(end), .046)
  f.pipe(S.trimGreen, [x,walk(start)+.37,start], [x,walk(end)+.37,end], .027)
}

function wires(f) {
  const posts = [[-4.32,1.46], [4.73,2.82], [4.14,-9.2], [-4.1,-12.34], [-4.1,10], [4.1,20]]
  for (const [i, [x,z]] of posts.entries()) pole(f.at(x, walk(z), z), i === 0 || i === 2 || i === 4)
  function run(from, to, y, dx, sag, width) {
    const socket = ([x,z]) => [x + dx,walk(z) + y,z]
    cable(f, socket(posts[from]), socket(posts[to]), sag, width)
  }
  for (const [from,to] of [[0,3],[1,2],[0,4],[1,5]]) {
    for (const dx of [-.97, .54, .97]) run(from, to, 8.97, dx, Math.abs(dx) * .76, .018)
    // The low bundle passes below the projecting shop sign on the downhill side.
    const low = from === 1 && to === 2 ? 5.02 : 5.6
    run(from, to, low, 0, 1.06, .035)
    run(from, to, low + .32, 0, .84, .022)
  }
  for (const [from,to] of [[0,1], [3,2], [4,5]]) {
    run(from, to, 7.55, 0, .82, .022)
    run(from, to, 7.72, -.54, .59, .017)
  }
  streetBlade(f.at(-4.32, walk(1.46) + 2.76, 1.46, -.25))
  mirror(f.at(4.19, walk(9.5), 9.5, -2.72))
}

export function buildCorner() {
  const f = kit()
  street(f)
  for (const [z, wall, trim, door] of [
    [2.58, S.stuccoSage, S.trimCream, S.doorRed],
    [-4.54, S.stuccoRose, S.trimWhite, S.doorGreen],
    [16.57, S.stuccoButter, S.trimCream, S.doorBlack],
  ]) paintedLady(f.at(-5.78, walk(z), z - 3.425, Math.PI / 2), wall, trim, door)
  cornerShop(f.at(5.74, walk(2.55), -1.45, -Math.PI / 2))
  cornerShop(f.at(5.74, walk(17.49), 13.49, -Math.PI / 2), true)
  rail(f, 5.88, -17, -5.5)
  rail(f, -5.88, -17, -11.5)
  wires(f)
  span(f.at(0, 0, -68, -.13))
  return f.finish()
}
