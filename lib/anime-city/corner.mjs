import { SURFACES as S } from '../graphite-city/surfaces.mjs'
import { kit, sides } from './kit.mjs'
import { cable, mirror, pole, streetBlade } from './props.mjs'
import { apartments, cornerShop, paintedLady } from './buildings.mjs'

import { crossing, street, wireRun, strip } from './streets.mjs'
import { city, road } from './route.mjs'
export { grade, road, parking } from './route.mjs'

const kerb = 3.68, walk = z => road(z) + .145

function hill(f, through) {
  const options = { tracks: true, walk: 2.42 }
  street(f, [-22,-19.5,-18.5,-17.5,-16.5,-15.5,1.3,1.7,2.1,2.5,2.8,3], road, kerb, options)
  street(f, [3,9], road, kerb, { tracks: true, walk: 0, edges: false })
  street(f, [9,10,11,18,19,20,21,22,city-5], road, kerb, options)
  crossing(f.at(0,road(3),3.05), 7.36)
  for (const d of sides) {
    if (!through) {
      f.box(S.asphalt, d*(kerb+5.4), road(3)-.1, 6, 10.8, .2, 6)
      for (const z of [2,10]) f.box(S.paving, d*10.28, road(3)+.061, z, 8.36, .145, 2)
    }
    f.box(S.markYellow, d*(kerb+.12), walk(3), 2.82, .46, .03, .33)
    crossing(f.at(d*4.01, road(3), 6, d*Math.PI/2), 6)
    if (through) continue
    const end = f.at(d*14.47,walk(3),6,-d*Math.PI/2)
    end.box(S.kerb,0,-.075,.761,10,.15,1.55)
    apartments(end,3,S.stuccoRose,S.trimGreen)
  }
  strip(f,S.markWhite,-3.26,-.78,2.4,2.6,road,.014)
  strip(f,S.markWhite,-.64,3.26,2.4,2.6,road,.014)
  for (const z of [-7,1.6,11]) {
    strip(f,S.manhole,3.31,3.63,z,z+.56,road,.009)
    for (let i=0; i<8; i++) strip(f,S.metalBlack,3.33,3.61,z+i*.064+.02,z+i*.064+.053,road,.012)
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
  const sockets = posts.map(([x,z]) => [x,walk(z),z])
  for (const [a,b] of [[0,3],[1,2],[0,4],[1,5]]) wireRun(f, sockets[a], sockets[b], a === 1 && b === 2 ? 6.48 : 5.6)
  for (const [a,b] of [[0,1],[3,2],[4,5]]) {
    const socket = ([x,y,z], h) => [x,y+h,z]
    for (const h of [7.55,7.82]) cable(f, socket(sockets[a],h), socket(sockets[b],h), h === 7.55 ? .82 : .59, .02)
  }
  streetBlade(f.at(-4.32, walk(1.46) + 2.76, 1.46, -.25))
  mirror(f.at(4.19, walk(9.5), 9.5, -2.72))
}

export function buildCorner() {
  const f = kit()
  hillDistrict(f)
  return f.finish()
}

export function hillDistrict(f, through = false) {
  hill(f,through)
  for (const [z, wall, trim, door] of [
    [2.58, S.stuccoSage, S.trimCream, S.doorRed],
    [-4.54, S.stuccoRose, S.trimWhite, S.doorGreen],
    [16.57, S.stuccoButter, S.trimCream, S.doorBlack],
  ]) paintedLady(f.at(-5.78, walk(z), z - 3.425, Math.PI / 2), wall, trim, door, walk(z) - walk(z-5.285))
  cornerShop(f.at(5.74, walk(2.55), -1.45, -Math.PI / 2))
  cornerShop(f.at(5.74, walk(17.49), 13.49, -Math.PI / 2), true)
  rail(f, 5.88, -20.5, -5.5)
  rail(f, -5.88, -20.5, -11.5)
  wires(f)
}
