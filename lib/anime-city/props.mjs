import { SURFACES as S } from '../graphite-city/surfaces.mjs'
import { TAU, sides } from './kit.mjs'
import { print } from './lettering.mjs'

export function pot(f, scale, clay = S.terracottaTile) {
  const h = scale * .38, r = scale * .22
  f.drum(clay, 0, 0, 0, h, .72 * r, r)
  f.drum(clay, 0, h * .83, 0, h * .16, r * 1.07)
  f.drum(S.trunk, 0, h, 0, .012, r * .92)
  for (let i = 0; i < 17; i++) {
    const { face } = f.at(0, h, 0, i * 2.4)
    const d = (.44 - i * .018) * scale, y = (.25 + i * .031 + .1 * Math.sin(i * 14)) * scale
    const root = [0, 0, .03], fold = [0, y * .85, d * .54], tip = [0, y, d]
    for (const side of sides) {
      const edge = [side * r * .32, y * .77, d * .5]
      const color = side < 0 ? S.leafDark : i % 3 ? S.leaf : S.leafLight
      face(color, root, fold, edge)
      face(color, fold, tip, edge)
    }
  }
}

export function condenser({ box, pipe }) {
  box(S.concreteWarm, 0, 0, 0, 1.02, .67, .4)
  for (const x of [-.37, .37]) {
    box(S.metalGrey, x, -.36, .01, .07, .07, .5)
    pipe(S.metalGrey, [x, -.34, .16], [x, -.68, -.21], .024)
  }
  pipe(S.metalBlack, [-.14, 0, .19], [-.14, 0, .21], .277, 24, true)
  pipe(S.metalGrey, [-.14, 0, .21], [-.14, 0, .23], .063, 12, true)
  for (let i = -6; i <= 6; i++) {
    const y = i * .041
    box(S.trimWhite, -.14, y, .236, 2 * Math.sqrt(.28 ** 2 - y ** 2), .013, .016)
  }
  box(S.trimWhite, .305, 0, .21, .29, .62, .035)
  box(S.newsBlue, .31, .2, .233, .17, .052, .01)
  for (let i = 0; i < 4; i++) box(S.granite, .31, -.17 + i * .045, .23, .16, .012, .01)
  pipe(S.trimCream, [.5,.05,0], [.68,.05,0], .035)
  pipe(S.trimCream, [.68,.05,0], [.68,1.33,0], .035)
  pipe(S.trimCream, [.68,1.33,0], [.68,1.33,-.24], .035)
}

export function vending({ at, box, drum, label, pipe }) {
  for (const x of [-.4, .4]) box(S.metalBlack, x, .055, 0, .12, .11, .64)
  box(S.postBox, 0, 1, 0, 1.18, 1.84, .63)
  for (const d of sides) {
    const side = at(.593 * d, 1, 0, d * Math.PI / 2)
    side.label(print.soda, 0, .26, 0, .59, .47, S.postBox)
    for (let j = 0; j < 6; j++) side.box(S.lensRedDim, 0, -.74 + .041*j, 0, .45, .018, .01)
  }
  box(S.lensRedDim, 0, 1, .321, 1.14, 1.79, .025)
  box(S.lensRed, 0, 1, .36, 1.16, 1.77, .065)
  box(S.trimCream, 0, 1.425, .405, 1.065, .84, .065)
  box(S.lampHead, 0, 1.42, .44, 1, .78, .018)
  const drinks = [S.newsBlue, S.signRed, S.newsYellow, S.awningTeal, S.signWhite, S.signNavy]
  for (let i = 0; i < 3; i++) {
    const y = 1.05 + .25 * i
    box(S.signWhite, 0, y + .034, .482, 1, .068, .092)
    for (let j = 0; j < 10; j++) {
      const x = -.444 + j * .098, m = drinks[(i * 2 + j + (j >> 1)) % drinks.length]
      const bottle = (i + j) % 3 === 0
      drum(m, x, y + .068, .485, .125, .037, .037, 8)
      drum(S.trimWhite, x, y + .095, .485, .033, .038, .038, 8)
      drum(S.metalGrey, x, y + .193, .485, bottle ? .032 : .009, .037, bottle ? .015 : .037, 8)
      box(S.metalBlack, x, y + .032, .533, .069, .028, .012)
      box(j === 5 ? S.lensRed : S.lensGreenLit, x, y + .032, .541, .042, .01, .004)
    }
  }
  box(S.lensRed, 0, 1.835, .46, 1.13, .075, .19)
  label(print.soda, -.165, .755, .395, .7, .41, S.lensRed)
  box(S.signWhite, .36, .797, .411, .31, .34, .05)
  box(S.glassDark, .36, .894, .44, .267, .067, .02)
  box(S.lensGreenLit, .34, .894, .455, .16, .034, .012)
  pipe(S.metalGrey, [.38,.773,.44], [.38,.773,.485], .058, 12, true)
  box(S.metalBlack, .38, .773, .488, .013, .072, .01)
  box(S.metalBlack, .343, .65, .466, .216, .05, .07)
  box(S.trimCream, -.116, .39, .422, .793, .23, .06)
  box(S.metalBlack, -.116, .39, .456, .735, .166, .012)
  label(print.slot, -.116, .426, .464, .49, .076, S.signBlack)
  for (let i = 0; i < 5; i++) box(S.lensRedDim, .406, .235 + i * .036, .397, .21, .012, .01)
}

export function pole(f, transformer) {
  const { drum, box, pipe } = f
  drum(S.concreteDark, 0, -.07, 0, 9.23, .162, .104)
  drum(S.markYellow, 0, .18, 0, 1.24, .17)
  for (let j = 0; j < 4; j++) drum(S.metalBlack, 0, .22 + j * .31, 0, .15, .176)
  for (const y of [1.68, 2.2, 4.3, 5.55, 6.08, 7.5, 8.74, 9.12]) drum(S.lampPost, 0, y, 0, .076, y < 5 ? .171 : .145)
  for (let j = 0; j < 8; j++) pipe(S.metalBlack, [0, 3.6 + j * .36, 0], [j % 2 ? .3 : -.3, 3.6 + j * .36, 0], .019)
  for (const y of [7.5, 8.74]) {
    box(S.lampPost, 0, y, 0, 2.16, .1, .12)
    for (const s of sides) {
      pipe(S.metalBlack, [0, y - .52, 0], [.82 * s, y, 0], .023)
      for (const x of [.54 * s, .97 * s]) {
        drum(S.trimBlack, x, y, 0, .26, .033)
        for (let j = 0; j < 3; j++) drum(S.trimCream, x, y + .07 + .05 * j, 0, .04, .078, .052)
      }
    }
  }
  if (!transformer) return
  for (const y of [5.28, 6.09]) box(S.lampPost, .33, y, 0, 1.05, .075, .1)
  drum(S.concreteCool, .51, 5.34, 0, .85, .304)
  for (const y of [5.36, 6.1, 6.2]) drum(S.metalBlack, .51, y, 0, .044, .33)
  for (const x of [.36, .65]) {
    drum(S.metalBlack, x, 6.21, 0, .17, .05)
    pipe(S.lampPost, [x,6.37,0], [x * 1.5,7.74,0], .013)
  }
  box(S.metalBlack, -.21, 4.3, 0, .21, .57, .36)
  pipe(S.trimBlack, [-.19,4.5,0], [-.14,6.2,0], .033)
}

// Parabolic sag between attachment points, with exact endpoints even across grades.
export function cable(f, a, b, sag, radius = .014, m = S.trimBlack) {
  let prev = a
  for (let i = 1; i <= 20; i++) {
    const t = i / 20
    const p = a.map((v, k) => v + (b[k] - v) * t)
    p[1] -= 4 * sag * t * (1 - t)
    f.pipe(m, prev, p, radius, 4)
    prev = p
  }
}

export function streetBlade({ at, box, label, pipe }) {
  for (const y of [-.1, .1]) pipe(S.metalBlack, [0,y,0], [.22,y,0], .025)
  box(S.trimCream, .73, 0, .06, 1.21, .42, .06)
  box(S.streetSign, .73, 0, .097, 1.17, .375, .02)
  label(print.street, .73, 0, .11, 1.15, .35, S.streetSign)
  at(.73, 0, -.046, Math.PI).label(print.street, 0, 0, 0, 1.15, .35, S.streetSign)
}

export function mirror({ pipe, face, label }) {
  pipe(S.newsYellow, [0,0,0], [0,3.42,0], .048, 8)
  pipe(S.newsYellow, [0,3.35,0], [.43,3.35,0], .045)
  pipe(S.signRed, [.43,3.35,0], [.43,3.35,.09], .445, 32, true)
  pipe(S.metalBlack, [.43,3.35,.09], [.43,3.35,.104], .4, 32, true)
  pipe(S.curtainBlue, [.43,3.35,.104], [.43,3.35,.113], .382, 32, true)
  label(print.mirror, .43, 3.35, .116, .765, .765, S.curtainBlue)
  const rim = (i, d) => [.43 + .45 * Math.cos(i * TAU / 32), 3.35 + .45 * Math.sin(i * TAU / 32), d]
  for (let i = 2; i < 14; i++) face(S.signRed, rim(i,.03), rim(i + 1,.03), rim(i + 1,.21), rim(i,.21))
}

export function cone({ box, drum }) {
  box(S.trimBlack, 0,.035,0, .445,.07,.445)
  for (let j=0; j<5; j++) {
    drum(j%2 ? S.trimWhite : S.signRed, 0,.07+j*.12,0,.12,.179-j*.029,.15-j*.029)
  }
  drum(S.trimBlack,0,.67,0,.003,.026)
}

export function bin({ box, pipe }, paint = S.binGreen) {
  box(paint,0,.52,0,.55,.94,.51)
  box(S.metalBlack,0,.99,0,.575,.045,.55)
  box(paint,0,1.04,0,.606,.072,.59)
  box(S.trimBlack,0,.816,.26,.36,.12,.026)
  box(S.markWhite,0,.552,.265,.225,.099,.012)
  for (const d of sides) {
    box(S.metalBlack,d*.23,1.03,-.323,.08,.065,.14)
    pipe(S.trimBlack,[d*.21,.107,-.18],[d*.34,.107,-.18],.108,12,true)
    pipe(S.metalGrey,[d*.34,.107,-.18],[d*.35,.107,-.18],.042,8,true)
    box(paint,d*.186,.435,.269,.019,.522,.03)
  }
  pipe(S.metalBlack,[-.254,1.03,-.39],[.254,1.03,-.39],.022)
}

export function bicycle({ pipe, box }, paint, grade = 0) {
  // Keep the wheels round on a slope. Project both hubs, then seat the frame
  // and drivetrain between them in the bike's own plane.
  const a = Math.atan(grade), c = Math.cos(a), s = Math.sin(a)
  const point = ([x,y,z=0]) => [x*c-y*s, x*s+y*c,z]
  const rod = (p,q,r=.019,m=paint) => pipe(m,point(p),point(q),r,6)
  function hoop(x,y,r,w,m,z=0) {
    const at = i => [x+r*Math.cos(i*TAU/28), y+r*Math.sin(i*TAU/28), z]
    for (let i=0;i<28;i++) rod(at(i),at(i+1),w,m)
  }
  const crank = [-.11,.31], seat = [-.225,.898], head = [.402,.878]
  for (const d of sides) {
    const x = d*.547, hub = [x,.34]
    hoop(x,.34,.318,.026,S.trimBlack)
    hoop(x,.34,.287,.014,S.metalGrey)
    for (let i=0;i<12;i++) rod(hub, [x+.287*Math.cos(i*TAU/12),.34+.287*Math.sin(i*TAU/12)],.005,S.metalGrey)
    rod([x,.34,-.074],[x,.34,.074],.038,S.trimBlack)
    rod(hub,d < 0 ? seat : head,.026)
    rod(crank,[d*.15-.11,.31,.086*d],.018,S.metalGrey)
    box(S.trimBlack,...point([d*.15-.11,.31,.111*d]),.09,.03,.1)
    rod([-.547,.34+d*.047,.06],[-.11,.31+d*.102,.06],.008,S.trimBlack)
  }
  hoop(-.11,.31,.102,.013,S.metalBlack,.06)
  rod([-.547,.34],crank); rod(crank,seat,.029); rod(crank,[.45,.721],.031)
  rod([-.19,.749],head); rod(seat,[-.247,.978],.022,S.metalGrey)
  box(S.doorWood,...point([-.22,1]),.271,.086,.146)
  rod(head,[.378,1.06],.023,S.metalGrey)
  rod([.378,1.06,-.25],[.378,1.06,.25],.018,S.metalGrey)
  rod([.405,.744],[.62,.744],.025,S.metalGrey)
  for (const d of sides) {
    rod([.378,1.06,d*.25],[.234,1.09,d*.25],.025,S.doorWood)
    rod([.55,.34,0],[.67,.755,d*.12],.011,S.metalGrey)
    for (const y of [.75,.845,.94]) {
      rod([.49,y,d*.15],[.787,y,d*.15],.01,S.metalGrey)
      rod([.64+d*.15,y,-.15],[.64+d*.15,y,.15],.01,S.metalGrey)
    }
    for (const x of [.49,.64,.79]) rod([x,.75,d*.15],[x,.94,d*.15],.009,S.metalGrey)
  }
  rod([-.11,.31,0],[-.2,0,-.15],.015,S.metalBlack)
}

export function lantern({ drum }, shade) {
  const radii = [.093,.149,.167,.17,.167,.149,.093]
  for (let i=0;i<6;i++) drum({ ...shade, floor:-2 },0,i*.071,0,.071,radii[i],radii[i+1])
  for (const y of [-.023,.417]) drum(S.trimBlack,0,y,0,.047,.092)
  for (const y of [.109,.308]) drum(S.signCream,0,y,0,.015,.165)
}

export function signal(f) {
  const { box, drum, pipe } = f
  drum(S.lampPost,0,0,0,5.57,.089,.068)
  for (const y of [.08,.75,3.12,4.92,5.32]) drum(S.metalGrey,0,y,0,.097,.1)
  for (const y of [4.91,5.31]) pipe(S.lampPost,[0,y,0],[2.98,y,0],.048)
  box(S.trimBlack,2.37,5.11,.11,1.61,.58,.204)
  box(S.metalGrey,2.37,5.11,.226,1.51,.504,.043)
  for (const [i,m] of [S.lensGreen,S.lensAmber,S.lensRed].entries()) {
    const x = 1.9+i*.47
    pipe(S.trimBlack,[x,5.11,.232],[x,5.11,.35],.216,14,true)
    pipe(m,[x,5.11,.35],[x,5.11,.372],.162,16,true)
    box(S.trimBlack,x,5.32,.418,.412,.049,.36)
  }
  box(S.trimBlack,0,2.73,.159,.41,.73,.21)
  for (const y of [2.57,2.89]) box(S.glassDark,0,y,.27,.312,.286,.047)
  box(S.lensGreenLit,0,2.57,.298,.091,.189,.016)
  box(S.lensGreenLit,0,2.6,.3,.214,.052,.016)
}

// Life ring slung on a rail post with four bands and a small rope reel.
export function lifebuoy({ pipe, box }) {
  box(S.lampPost,0,.71,0,.095,1.44,.084)
  box(S.metalGrey,0,1.31,.087,.47,.044,.254)
  const p = (i,r,z) => [r*Math.cos(i*TAU/32),.937+r*Math.sin(i*TAU/32),z]
  for (let i=0;i<32;i++) {
    pipe(i%8<2 ? S.trimWhite : S.lensRed,p(i,.351,.185),p(i+1,.351,.185),.093,8)
    pipe(S.signCream,p(i,.474,.185),p(i+1,.474,.185),.015,4)
  }
  pipe(S.signCream,[0,.341,.04],[0,.341,.16],.126,12,true)
  pipe(S.trimGreen,[0,.341,.16],[0,.341,.18],.051,12,true)
}
