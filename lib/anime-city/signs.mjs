import { SURFACES as S } from '../graphite-city/surfaces.mjs'
import { sides } from './kit.mjs'

// The existing warm lens channel lights the metalwork at dusk. Only the
// print itself uses the full-colour atlas and participates in sign picking.
const bulb = { ...S.lampHead, floor:-7 }
const paper = { ...S.signCream, floor:-1 }

function spot({box},x,top,width) {
  box(S.metalBlack,x,top+.14,.12,.065,.065,.69)
  box(S.metalBlack,x,top+.057,-.139,.065,.21,.06)
  box(S.trimBlack,x,top+.133,.446,width,.117,.21)
  box(bulb,x,top+.067,.452,width-.046,.032,.169)
}

function pier(p,r,t) {
  for (const d of sides) {
    const x = d*(r-.17)
    p.box(S.signGold,x,0,.09,.084,2*t+.2,.178)
    for (const e of sides) {
      p.box(S.metalBlack,x,e*(t+.046),-.121,.17,.095,.436)
      p.pipe(S.signGold,[x,e*(t-.14),.14],[x,e*(t-.14),.215],.052,10,true)
    }
  }
  for (const x of [-2,0,2]) spot(p,x,t,.73)
}

function railing({box,pipe},r,t) {
  for (const d of sides) {
    const x = d*(r-.43), bottom = -3.04
    box(S.metalBlack,x,(bottom+t)/2,-.28,.154,t-bottom,.215)
    box(S.metalGrey,x,bottom+.166,-.28,.28,.35,.295)
    box(S.metalGrey,x,-t-.13,-.28,.213,.14,.265)
    pipe(S.metalGrey,[x,-t-.08,-.26],[x-d*.7,-t-.83,-.26],.053)
    box(S.metalBlack,0,d*(t+.044),-.034,2*r+.16,.091,.266)
    box(bulb,0,d*(t+.047),.104,2*r-.03,.042,.021)
  }
}

// The lightbox bridges the lane between the two façades, just ahead of
// the lantern string. The outriggers sit above the entire driving corridor.
function market({box,pipe},r,t) {
  for (const d of sides) {
    box(S.trimBlack,0,d*(t+.103),-.045,2*r+.62,.19,.52)
    box(S.copper,0,d*(t+.202),.056,2*r+.79,.063,.345)
    box(bulb,0,d*(t+.091),.22,2*r+.36,.047,.027)
    for (const e of sides) {
      box(S.trimBlack,d*(r+4.43)/2,e*(t-.37),-.186,4.5-r,.14,.28)
      box(S.metalGrey,d*4.39,e*(t-.37),-.186,.15,.48,.55)
      for (let j=0;j<3;j++) {
        const y = e*(t-.21-j*.147), w = .58-.127*j
        box(S.trimBlack,d*(r+w/2),y,-.012,w,.124,.331)
        box(S.lensGreen,d*(r+w/2),y,.16,w-.05,.065,.035)
      }
    }
    box(S.signTeal,d*(r+.12),0,.031,.243,2*t,.346)
    for (let j=-4;j<=4;j++) {
      const x = d*(r+.12), y = j*.19
      pipe(bulb,[x,y,.2],[x,y,.28],.073,8,true)
    }
  }
}

function cinema({box,pipe},r,t) {
  for (const d of sides) {
    box(S.doorRed,0,d*(t+.122),0,2*r+.45,.246,.28)
    box(S.signGold,0,d*(t+.263),.071,2*r+.52,.057,.19)
    box(S.trimBlack,d*(r+.11),0,0,.22,2*t,.21)
    box(bulb,d*(r+.112),0,.117,.06,2*t-.025,.056)
    for (let j=-11;j<=11;j++) {
      const x = .389*j, y = d*(t+.117)
      pipe(bulb,[x,y,.135],[x,y,.214],.076,8,true)
    }
  }
}

export function mountSign(f,{centre,yaw,id,width,height},index) {
  const p = f.at(...centre,yaw), r = width/2, t = height/2
  const trim = id==='viaduct' ? .141 : .105
  p.box(S.metalBlack,0,0,-.086,width+trim,height+trim,.168)
  p.box(S.signNavy,0,0,0,width,height,.016)
  p.label(24+index,0,0,.019,width,height,paper)
  switch (id) {
    case 'hill-wall':
      for (const x of [-1.27,.51]) spot(p,x,t,.62)
      p.box(S.metalGrey,0,-t-.056,.035,width+.16,.09,.21)
      break
    case 'pier-shed': pier(p,r,t); break
    case 'bay-rail': railing(p,r,t); break
    case 'shop': market(p,r,t); break
    case 'cinema': cinema(p,r,t); break
    case 'viaduct':
      for (const d of sides) {
        p.box(S.signRed,0,d*(t+.084),.015,width+.28,.157,.21)
        p.box(bulb,0,d*(t+.081),.129,width+.12,.047,.026)
        p.box(S.trimBlack,d*(r+.087),0,.01,.174,height+.3,.181)
        p.box(bulb,d*(r+.087),0,.114,.055,height+.18,.03)
      }
  }
}
