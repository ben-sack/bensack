import { SURFACES as S } from '../graphite-city/surfaces.mjs'
import { kit, sides, TAU } from './kit.mjs'
import { print } from './lettering.mjs'
import { bay, city, high, low, road } from './route.mjs'

const turn = Math.PI/2
export const parked = [
  { x: 8.4, z: 7.78, y: road(6), yaw: turn, paint: S.metalGreen },
  { x: 17, z: bay+3.29, y: low, yaw: turn, paint: S.newsBlue },
  { x: -69, z: city-3.69, y: high, yaw: -turn, paint: S.stuccoButter },
  { x: -31.72, z: city+16.47, y: high, yaw: Math.PI, paint: S.signRed },
]

// Small two-tone hatchbacks with inset glazing and exposed steel hubs.
function hatch(f,paint) {
  const {box,pipe} = f
  box(S.trimBlack,0,.416,0,1.39,.31,3.31)
  box(paint,0,.706,0,1.53,.482,3.26)
  box(S.trimCream,0,1.494,-.188,1.39,.109,2.18)
  box(S.glassDark,0,1.192,-.188,1.323,.48,2.13)
  for (const d of sides) {
    box(S.trimCream,.683*d,1.174,-.214,.044,.51,.093)
    box(S.trimBlack,.767*d,.59,0,.018,.052,3.16)
    box(S.metalGrey,.775*d,.832,.028,.024,.046,.17)
    box(paint,.782*d,1.016,.743,.239,.118,.137)
    box(S.metalGrey,0,.418,1.662*d,1.46,.165,.137)
    box(S.markWhite,0,.488,1.741*d,.409,.176,.026)
    box(S.metalBlack,0,.495,1.761*d,.312,.056,.012)
    box(d>0?S.pitGrate:paint,0,.736,1.644*d,.72,.186,.038)
    for (const e of sides) {
      box(paint,.68*d,1.165,-.188+e*1.052,.083,.568,.108)
      box(e>0?S.lampHead:S.lensRed,.557*d,.737,1.64*e,.323,.192,.082)
      pipe(S.trimBlack,[.58*d,.293,1.069*e],[.804*d,.293,1.069*e],.292,10,true)
      pipe(S.metalGrey,[.799*d,.293,1.069*e],[.817*d,.293,1.069*e],.165,8,true)
    }
  }
}

function cableCar(f) {
  const {box,drum,pipe} = f
  box(S.metalBlack,0,.344,0,1.37,.328,3.11)
  box(S.doorWood,0,.543,0,1.842,.176,4.62)
  box(S.signRed,0,.99,0,1.741,.732,2.83)
  box(S.trimCream,0,1.377,0,1.812,.145,2.844)
  box(S.glassGreen,0,1.936,0,1.676,.937,2.71)
  box(S.doorWood,0,2.491,0,1.83,.209,4.529)
  box(S.trimGreen,0,2.655,0,2.186,.147,4.927)
  box(S.copper,0,2.798,0,1.461,.197,4.49)
  drum(S.signGold,0,2.889,1.44,.214,.178,.099)
  for (const d of sides) {
    box(S.markYellow,d*.873,.778,0,.024,.061,2.84)
    box(S.benchWood,d*.721,.746,0,.497,.279,2.747)
    for (let j=-2;j<=2;j++) box(S.trimCream,d*.865,1.944,j*.692,.076,1.05,.063)
    const end = f.at(0,0,2.175*d,d<0?Math.PI:0)
    end.box(S.signRed,0,.996,0,1.59,.73,.128)
    end.box(S.trimCream,0,1.368,0,1.68,.092,.169)
    end.box(S.trimBlack,0,.468,.184,1.98,.147,.193)
    end.pipe(S.lampHead,[0,1.083,0],[0,1.083,.164],.139,10,true)
    end.box(S.trimBlack,0,2.378,.119,1.442,.407,.153)
    end.label(print.metro,0,2.368,.204,1.414,.373)
    for (const e of sides) {
      box(S.trimCream,d*.769,1.812,2.18*e,.108,1.536,.096)
      box(S.metalBlack,d*.947,.343,1.812*e,.241,.082,.697)
      pipe(S.metalBlack,[d*.46,.244,1.25*e],[d*.61,.244,1.25*e],.24,8,true)
    }
  }
}

function gull(f) {
  const wing = { ...S.trimCream, floor:-3 }
  f.box(S.trimCream,0,0,0,.087,.079,.31)
  for (const x of sides) {
    f.face(wing,[0,0,.11],[0,0,-.08],[x*.325,.088,.078],[x*.298,.095,.182])
    f.face({ ...S.trimBlack, floor:-3 },[x*.298,.095,.182],[x*.325,.088,.078],[x*.601,.034,-.043])
  }
}

function data(draw) {
  const f = kit()
  draw(f)
  return f.finish()
}

export function buildLife() {
  return [
    data(f => { for (const p of parked) hatch(f.at(p.x,p.y,p.z,p.yaw),p.paint) }),
    data(cableCar),data(f=>hatch(f,S.newsYellow)),data(f=>hatch(f,S.stuccoTerracotta)),
    data(gull),
  ]
}

// End loops are tangent to both lanes. Keep the turns out of parking bays.
function passing(s,x0,x1,z,y) {
  const r = 2.52, run = x1-x0, arc = Math.PI*r
  s %= 2*(run+arc)
  const d = s<run+arc ? 1 : -1
  if (d<0) s -= run+arc
  if (s<run) return { x: d>0 ? x0+s : x1-s, z:z+d*r, yaw:turn*d, y }
  const angle = (s-run)/r
  return { x:(d>0?x1:x0)+d*Math.sin(angle)*r, z:z+d*Math.cos(angle)*r, yaw:turn*d+angle, y }
}

export const traffic = [
  t => {
    const z = 1+14*Math.cos(.227*t-1.46)
    return { x:-.71, z, y:road(z)+.012, yaw:0, pitch:-Math.atan((road(z+1.25)-road(z-1.25))/2.5) }
  },
  t => passing(t*3.33+112,-76,10,bay,low),
  t => passing(t*4.17+173,-62,16,city,high),
]

export function flight(i,t) {
  const a = (t/34*TAU+i*.081)
  return { x:-18+24*Math.sin(a)+i*.73, y:6.7+Math.sin(2*a+i)*.79,
    z:-36+8*Math.cos(a)-i*1.06, yaw:Math.atan2(24*Math.cos(a),-8*Math.sin(a)) }
}
