// A twin-ended electric local. Both cabs stay on the same piece of track.
// The train reverses out of sight inside the cuttings at either end.
import { SURFACES as S } from '../graphite-city/surfaces.mjs'
import { kit, sides } from './kit.mjs'
import { print } from './lettering.mjs'
import { westEdge, eastEdge, rail } from './network.mjs'
import { high } from './route.mjs'

const centre = (westEdge+eastEdge)/2, half = (eastEdge-westEdge)/2

export function viaduct(k) {
  const f = k.at(centre,high,rail)
  const length = 2*half+62
  f.box(S.concreteWarm,0,5.72,0,length,.508,4.06)
  for (const d of sides) {
    f.box(S.trimGreen,0,5.2,1.58*d,length,.788,.264)
    f.box(S.copper,0,4.837,1.58*d,length,.123,.409)
    f.box(S.concreteCool,0,6.21,2*d,length,.52,.118)
    f.box(S.metalGrey,0,6.168,.648*d,length,.156,.077)
    for (const x of [-113,-101,-92,-78,-64,-51,-39,-19,-7,6,13]) {
      const p = k.at(x,high,rail+d*4.69)
      p.box(S.concreteCool,0,2.5,0,.96,5,.793)
      p.box(S.pitGrate,0,.444,0,1.107,.89,.885)
      p.box(S.markYellow,0,1.15,0,.992,.151,.826)
      p.pipe(S.trimGreen,[0,3,0],[0,4.63,-2*d],.184,4)
      p.box(S.metalGreen,0,4.835,-2.41*d,.732,.36,5.61)
      p.box(S.lampHead,0,4.624,-2.27*d,.279,.072,1.46)
      if (x%2) p.at(0,2.37,-.406*d,d>0?Math.PI:0).label(print.metro,0,0,.01,.872,.26)
    }
    // Masonry portal over the street end, with retaining walls above the cut.
    const portal = f.at(d*(half+2.66),0,0,-d*Math.PI/2)
    portal.box(S.granite,0,2.91,-14,16,5.82,28)
    portal.box(S.concreteDark,0,11.97,-14,16,3.86,28)
    for (const s of sides) {
      portal.box(S.concreteDark,5.17*s,7.956,-14,5.66,4.51,28)
      portal.box(S.concreteWarm,2.31*s,8.08,.063,.33,4.41,.245)
      for (let j=0;j<3;j++) {
        portal.box(S.markYellow,s*2,1.61+j*.29,.053,1.25,.178,.105)
        portal.box(S.metalBlack,s*(2.21-.18*j),1.61+j*.29,.122,.467,.17,.05)
      }
    }
    portal.box(S.concreteWarm,0,10.22,.103,5.12,.37,.269)
    portal.box(S.metalBlack,0,7.97,-27,4.88,4.71,.25)
    portal.box(S.trimGreen,0,3.54,.119,5.54,.99,.16)
    portal.label(print.metro,0,3.54,.212,5.26,.878)
  }
  for (let x=-half;x<half;x+=1.51) {
    f.box(S.metalGrey,x,5.32,0,.193,.33,3.41)
    f.box(S.trunk,x,6.052,0,.245,.167,2.47)
  }
}

export function localTrain() {
  const k = kit()
  for (const d of sides) {
    const f = k.at(d*5.53,0,0,d*Math.PI/2)
    f.box(S.pitGrate,0,.46,0,1.82,.42,10.61)
    f.box(S.trimCream,0,1.69,0,2.514,2.33,10.88)
    f.box(S.metalGrey,0,2.91,0,2.43,.168,10.82)
    for (const z of [-3.15,0,3.15]) {
      f.box(S.concreteCool,0,3.097,z,1.571,.212,2.12)
      for(let i=-3;i<=3;i++) f.box(S.pitGrate,0,3.208,z+.238*i,1.378,.037,.118)
    }
    const front = f.at(0,0,5.45)
    front.box(S.trimGreen,0,1.994,0,2.53,1.63,.17)
    front.box(S.signRed,0,.984,.015,2.54,.27,.17)
    front.label(print.metro,0,2.554,.092,1.28,.311)
    for (const s of sides) {
      front.box(S.glassDark,s*.597,1.859,.09,1.083,.899,.103)
      front.box(S.lampHead,s*.951,1.051,.116,.363,.166,.088)
      front.pipe(S.trimBlack,[s*.311,1.48,.15],[s*.87,1.89,.15],.022)
      const side = f.at(s*1.26,0,0,s*Math.PI/2)
      side.box(S.trimGreen,0,1.207,0,10.892,.29,.052)
      side.box(S.signRed,0,.947,0,10.892,.151,.048)
      for (let i=-4;i<=4;i++) {
        const x = i*1.166
        if (Math.abs(i)===3) {
          side.box(S.metalGrey,x,1.633,.028,1.174,2.067,.043)
          side.box(S.metalBlack,x,1.631,.055,.029,2.073,.022)
        }
        side.box(S.glassDark,x,1.979,.058,1.018,.898,.029)
        side.box(S.trimBlack,x,1.966,.084,.028,.902,.04)
      }
      for (const z of [-4.21,-2.87,2.87,4.21]) f.pipe(S.trimBlack,[0,.338,z],[s*1.04,.338,z],.337,10,true)
    }
  }
  return k.finish()
}

export function trainPose(t) {
  return { x:centre+(half+16)*Math.sin(t*.114),y:high+6.246,z:rail,yaw:0 }
}
