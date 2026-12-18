import { SURFACES as S } from '../graphite-city/surfaces.mjs'
import { sides } from './kit.mjs'
import { condenser, pot, vending } from './props.mjs'
import { print } from './lettering.mjs'

function sash({ box }, x, y, w, h, trim = S.trimCream, glass = S.glassGreen) {
  box(glass, x, y, .034, w, h, .074)
  for (const dir of sides) {
    box(trim, x + dir * w / 2, y, .09, .095, h + .14, .142)
    box(trim, x, y + dir * h / 2, .09, w + .22, .1, .19)
  }
  box(trim, x, y + h * .098, .088, w, .065, .066)
  box(trim, x, y + h * .3, .088, .041, h * .4, .059)
}

function bay(f, y, wall, trim) {
  // A projecting three-sided bay. The sash and panels wrap the chamfered corners.
  for (const side of [-1, 0, 1]) {
    const p = side ? f.at(side * 1.19, y, .41, side * .7854) : f.at(0, y, .82)
    const w = side ? 1.16 : 1.56
    p.box(wall, 0, 0, -.1, w, 3.21, .2)
    sash(p, 0, .06, w - .29, 1.82, trim)
    p.box(trim, 0, -1.23, .027, w - .28, .34, .055)
    p.box(wall, 0, -1.23, .066, w - .39, .235, .046)
    for (const dir of sides) p.box(trim, dir * (w / 2 - .057), 0, .049, .115, 3.16, .117)
    for (const [dy, h, d] of [[-1.56,.12,.43], [1.26,.12,.32], [1.44,.21,.49]]) {
      p.box(trim, 0, dy, .038, w + d * .48, h, d)
    }
    for (let j = -2; j <= 2; j++) p.box(trim, j * w / 5, 1.15, .105, .08, .16, .135)
  }
  f.box(trim, 0, y - 1.57, .4, 2.4, .13, .87)
  f.box(S.slate, 0, y + 1.5, .41, 2.35, .15, .83)
}

export function paintedLady(f, wall, trim, door) {
  const { box, face, pipe, at } = f
  box(S.concreteWarm, 0, -.83, -3.85, 6.85, 2.74, 7.7)
  box(wall, 0, 3.78, -3.85, 6.85, 6.52, 7.7)
  for (let i = 0; i < 31; i++) box(wall, 0, .68 + .204 * i, .009, 6.8, .035, .026)
  for (const y of [.58, 3.8, 6.91, 7.16]) {
    box(trim, 0, y, -3.89, 7.08, .19, 8.13)
  }
  for (const dir of sides) {
    box(trim, dir * 3.31, 3.8, .046, .19, 6.48, .17)
    const side = at(dir * 3.425, 0, -3.85, dir * Math.PI / 2)
    for (const x of [-2.23, 0, 2.23]) {
      for (const y of [2.2, 5.4]) sash(side, x, y, 1.04, 1.8, trim)
    }
  }
  const front = at(-1.26, 0, 0)
  bay(front, 2.16, wall, trim)
  bay(front, 5.36, wall, trim)
  sash(f, 1.86, 5.42, 1.47, 1.82, trim)
  box(door, 1.86, 1.99, .06, 1.35, 2.63, .15)
  for (const dir of sides) {
    box(trim, 1.86 + dir * .83, 2.12, .11, .19, 2.92, .29)
    box(S.glassDark, 1.86 + dir * .28, 2.43, .153, .44, 1.28, .043)
    box(door, 1.86 + dir * .28, 1.26, .162, .44, .71, .067)
  }
  box(S.signGold, 2.37, 1.76, .209, .074, .28, .109)
  box(trim, 1.86, 3.46, .24, 2.21, .22, .68)
  for (let i = 0; i < 7; i++) {
    const z = .24 + i * .217, y = .74 - i * .18
    box(S.concreteCool, 1.86, y - 1, z, 1.84, 2, .221)
    box(trim, 1.86, y, z, 1.93, .057, .23)
    for (const dx of [-.84, .84]) box(trim, 1.86 + dx, y + .41, z, .072, .83, .072)
  }
  for (const x of [1.02, 2.7]) pipe(door, [x, 1.6, .18], [x, .42, 1.61], .056)
  // Gable with bargeboards, sunburst and a little round attic vent.
  const apex = [-1.26, 9.23, 1.04]
  face(wall, [-3.57,7.2,1.04], [.99,7.2,1.04], apex)
  box(trim, -1.26, 7.18, .48, 4.76, .23, 1.33)
  for (const dir of sides) {
    const eave = [-1.26 + dir * 2.39, 7.13, 1.13]
    face(S.slate, eave, [-1.26,9.28,1.13], [-1.26,9.28,-7.83], [eave[0],7.13,-7.83])
    pipe(trim, eave, [-1.26,9.28,1.13], .135, 8)
    for (let i = 1; i <= 4; i++) pipe(trim, [-1.26,7.3,1.08], [-1.26 + dir * i * .4,9.1 - i * .35,1.08], .039)
  }
  pipe(trim, [-1.26,7.83,1.08], [-1.26,7.83,1.17], .39, 24, true)
  pipe(S.glassDark, [-1.26,7.83,1.17], [-1.26,7.83,1.2], .285, 24, true)
  for (let i = -2; i <= 2; i++) box(trim, -1.26, 7.83 + i * .095, 1.21, .51, .03, .044)
  box(S.brickBrown, 1.74, 7.63, -3, .65, 1.64, .78)
  box(S.brickDark, 1.74, 8.47, -3, .82, .16, .89)
  pot(at(.29, -.73, .65), 1.04)
  pot(at(-.66, -.57, .41), .68, S.copper)
}

function canopy({ face, box, pipe }, w, fabric) {
  for (let i = 0; i < 17; i++) {
    const x = (i / 17 - .5) * w, r = w / 17, m = i % 2 === 0 ? fabric : S.umbrellaCream
    face(m, [x,3,.03], [x,2.43,1.12], [x+r,2.43,1.12], [x+r,3,.03])
    face(m, [x,2.43,1.12], [x,2.22,1.12], [x+r,2.22,1.12], [x+r,2.43,1.12])
    face(m, [x,2.22,1.12], [x + r * .26,2.15,1.12], [x + r * .74,2.15,1.12], [x+r,2.22,1.12])
  }
  box(S.doorWood, 0, 2.42, 1.07, w, .053, .078)
  for (const d of sides) {
    const x = d * w / 2
    pipe(S.metalBlack, [x,1.85,0], [x,2.43,1.09], .022)
    face(fabric, [x,3,.03], [x,2.43,1.12], [x,2.43,.03])
  }
}

function counter(f, bakery) {
  const { box, label } = f
  box(S.glassShop, 0, 1.38, .055, 4.82, 2.68, .12)
  for (let i = -2; i <= 2; i++) {
    box(S.doorWood, i * .96, .31, .123, .95, .54, .093)
    box(S.doorBlack, i * .96, 2.11, .125, .96, .069, .087)
    if (i !== 1) box(S.doorWood, i * .96, .82, .127, .96, .081, .095)
  }
  for (let i = 0; i <= 5; i++) box(S.doorWood, (i - 2.5) * .96, 1.39, .13, .075, 2.74, .116)
  for (const x of [-.96, 0]) {
    const decal = f.at(x, 1.58, .124)
    decal.label(print.emblem, 0, .08, .005, .49, .49, S.signTeal)
    for (const y of [-.28, -.36]) decal.box(S.signCream, 0, y, .001, .38, .024, .009)
  }
  box(S.metalGrey, 1.25, 1.1, .22, .037, .59, .08)
  label(print.door, .96, 1.68, .132, .44, .185)
  label(print.poster, -1.85, 1.39, .126, .6, .81)
  box(S.doorBlack, 0, 3.47, .09, 4.96, 1, .21)
  box(S.signCream, 0, 3.47, .207, 4.79, .87, .08)
  label(bakery ? print.bakery : print.cafe, 0, 3.47, .255, 4.42, .85)
  canopy(f, 5.08, bakery ? S.awningTeal : S.awningRed)
  for (const x of [-1.69, 0, 1.69]) {
    f.pipe(S.metalBlack, [x,4.08,.04], [x,4.08,.58], .027)
    f.drum(S.lampPost, x, 3.92, .57, .176, .18, .046)
    f.drum(S.lampHead, x, 3.878, .57, .052, .115)
  }
}

export function cornerShop(f, bakery = false) {
  const { at, box, pipe } = f
  const finish = bakery ? S.stuccoRose : S.stuccoCream
  box(S.concreteWarm, 0, -1.18, -3.45, 8, 2.4, 6.9)
  box(finish, 0, 3.62, -3.45, 8, 7.2, 6.9)
  box(S.stuccoWhite, 0, 7.21, -3.45, 8.27, .35, 7.2)
  box(S.metalGreen, 0, 7.42, -3.45, 8.33, .091, 7.23)
  box(S.concreteWarm, 1.24, 8, -4.32, 2.67, 1.48, 2.87)
  box(S.stuccoWhite, 1.24, 8.79, -4.32, 2.85, .137, 3.05)
  for (const dir of sides) {
    const side = at(dir * 4, 0, -3.45, dir * Math.PI / 2)
    for (const y of [1.7, 5.67]) for (const x of [-1.67, 1.67]) sash(side, x, y, 2.25, 1.67, S.trimGreen)
    condenser(side.at(1.5, 4.07, .22))
    side.pipe(S.concreteCool, [-3.14,0,.08], [-3.14,7.19,.08], .06)
  }
  for (const x of [-2.53, -.06, 2.41]) sash(f, x, 5.66, 2.11, 1.73, S.trimGreen, S.glass)
  box(S.concreteWarm, 0, 4.47, .275, 7.94, .19, .75)
  for (let j = -13; j <= 13; j++) box(S.lampPost, j * .29, 4.93, .606, .024, .89, .025)
  box(S.lampPost, 0, 5.36, .606, 7.67, .045, .054)
  pipe(S.concreteCool, [3.8,0,.08], [3.8,7.23,.08], .075)
  box(S.concreteWarm, 1.07, -.93, .68, 5.89, 1.88, 1.42)
  box(S.paving, 1.07, -.024, .71, 5.92, .087, 1.46)
  for (let i = 0; i < 2; i++) box(S.kerb, 1.85, -.51-i*.15, 1.55+i*.18, 1.55, .78, .19)
  counter(at(.97, 0, .01), bakery)
  // Keep the back edge of the blade outside the balcony and anchor through to the wall.
  const sign = at(bakery ? 3.52 : -1.76, 5.15, 1.25, Math.PI / 2)
  for (const y of [-1.24,1.24]) sign.box(S.metalBlack, .65, y, 0, 1.36, .09, .125)
  sign.box(S.doorBlack, 0, 0, 0, 1.08, 3.34, .246)
  for (const dir of sides) {
    const panel = sign.at(0, 0, .127 * dir, dir < 0 ? Math.PI : 0)
    panel.box(bakery ? S.signTeal : S.signRed, 0, 0, 0, .994, 3.24, .036)
    panel.label(bakery ? print.emblem : print.blade, 0, 0, .021, .947, bakery ? .947 : 3.16, bakery ? S.signTeal : S.signRed)
  }
  const curb = at(-2.57, -1.04, .54)
  curb.box(S.paving, 0, -.5, 0, 1.75, 1, 1.22)
  if (bakery) vending(curb)
  else {
    pot(curb, 1.09, S.copper)
    pot(curb.at(-.6, 0, .16), .81)
    pot(curb.at(.49, 0, .2), .64)
    vending(at(3.02, .03, .81, .72))
  }
  condenser(at(-2.6, 2.76, .24))
  if (bakery) pot(at(3.15, .026, .77), 1.14, S.copper)
  else pot(at(2.23, .026, 1.07), .59)
  pot(at(-.89, .026, .84), .87)
  if (!bakery) {
    pipe(S.metalBlack, [2.13,2.16,.17], [2.13,2.16,1.18], .016)
    const flag = at(2.13, 1.81, .79, Math.PI / 2)
    flag.box(S.signWhite, 0, 0, 0, .55, .68, .015)
    flag.label(print.flag, 0, 0, .01, .55, .65, S.signWhite)
    flag.at(0, 0, -.01, Math.PI).label(print.flag, 0, 0, 0, .55, .65, S.signWhite)
  }
}
