import { SURFACES as S } from '../graphite-city/surfaces.mjs'
import { kit, sides, TAU } from './kit.mjs'
import { print } from './lettering.mjs'
import { bay, city, high, low, road } from './route.mjs'
import { designs } from './vehicles.mjs'

const turn = Math.PI/2
// Keep moving vehicles within the two existing 1.62 × 3.54 m collision
// hulls. The larger cabs use the long loading bays and taxi stands.
export const movingCars = [
  { kind:'van', path:1, paint:S.stuccoRose },
  { kind:'hatch', path:2, paint:S.copper },
]

export const bays = [
  { kind:'hatch', x:8.4, z:8.03, y:road(6), yaw:turn, paint:S.copper },
  { kind:'van', x:-10.3, z:4.02, y:road(6), yaw:turn, paint:S.stuccoBlue },
  { kind:'taxi', x:-17.7, z:7.99, y:road(6), yaw:turn, paint:S.newsYellow },
  { kind:'scooter', x:-14.79, z:9.92, y:road(6)+.145, yaw:-1.22, paint:S.umbrellaRed },

  { kind:'truck', x:-100.8, z:bay+3.29, y:low, yaw:turn, paint:S.stuccoWhite },
  { kind:'hatch', x:-94.3, z:bay+3.37, y:low, yaw:-turn, paint:S.stuccoTerracotta },
  { kind:'scooter', x:-91.91, z:bay+5.62, y:low+.145, yaw:1.31, paint:S.newsYellow },
  { kind:'van', x:-109.1, z:bay-3.37, y:low, yaw:-turn, paint:S.stuccoRose },

  { kind:'taxi', x:-69, z:city-3.69, y:high, yaw:-turn, paint:S.newsYellow },
  { kind:'truck', x:-31.72, z:city+16.47, y:high, yaw:Math.PI, paint:S.stuccoBlue },
  { kind:'scooter', x:-59.4, z:city+5.96, y:high+.145, yaw:-1.4, paint:S.copper },
  { kind:'van', x:-83.5, z:50, y:high, yaw:0, paint:S.stuccoTerracotta },
  { kind:'taxi', x:-54, z:70.93, y:high, yaw:turn, paint:S.stuccoWhite },
  { kind:'hatch', x:-47, z:70.93, y:high, yaw:-turn, paint:S.newsBlue },
  { kind:'scooter', x:7.2, z:73.13, y:high+.145, yaw:1.96, paint:S.umbrellaRed },
]

// The existing parking collision grid consumes fixed 3.48 × 1.62 m
// rectangles. Cover long vehicles with overlapping end rectangles. The
// scooters are on the pavement, which is already solid.
export const parked = bays.flatMap(({kind,x,z,yaw})=>{
  if (kind==='scooter') return []
  const {w,end} = designs[kind]
  if (end<=1.74 && w<=.81) return [{x,z,yaw}]
  const length = end+.12-1.74, width = w-.81
  const u = Math.sin(yaw), v = Math.cos(yaw)
  return sides.flatMap(d=>sides.map(e=>({
    x:x+d*length*u+e*width*v,z:z+d*length*v-e*width*u,yaw,
  })))
})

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
  return { cable:data(cableCar), gull:data(gull) }
}

// End loops are tangent to both lanes. Keep the turns out of parking bays.
function passing(s,x0,x1,z,y) {
  const r = 2.52, run = x1-x0, arc = Math.PI*r
  const distance = s
  s %= 2*(run+arc)
  const d = s<run+arc ? 1 : -1
  if (d<0) s -= run+arc
  if (s<run) return { x: d>0 ? x0+s : x1-s, z:z+d*r, yaw:turn*d, y, distance }
  const angle = (s-run)/r
  return { x:(d>0?x1:x0)+d*Math.sin(angle)*r, z:z+d*Math.cos(angle)*r, yaw:turn*d+angle, y, distance }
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
