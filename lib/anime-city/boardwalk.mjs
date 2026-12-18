import { SURFACES as S } from '../graphite-city/surfaces.mjs'
import { kit, sides, TAU } from './kit.mjs'
import { bay, low, road } from './route.mjs'
import { bicycle, lifebuoy, pot, cone, vending } from './props.mjs'
import { smallShop } from './buildings.mjs'

function palm(f,height,lean) {
  const {pipe,face} = f
  const trunk = u => [lean*u*u,height*u,0]
  for (let i=0;i<16;i++) {
    pipe(S.trunk,trunk(i/16),trunk((i+1)/16),.18-.004*i,8)
    pipe(S.doorWood,trunk(i/16),trunk((i+.19)/16),.192-.004*i,8)
  }
  for (let i=0;i<15;i++) {
    const a = i*2.4, ca = Math.cos(a), sa = Math.sin(a)
    const r = 1.53+1.13*Math.sin(i*11)**2, angle = (i%5)*.59
    const point = (t,v) => [lean+ca*r*t-sa*v,height+angle*t+2.1*t-3.35*t*t-Math.abs(v)*.65,sa*r*t+ca*v]
    for (let j=0;j<10;j++) {
      const t = j/10, w = .32*Math.sin(.2+t*2.83)
      const a = point(t,0), b = point(t+.1,0)
      for (const d of sides) {
        const m = d<0 ? S.leafDark : i%3 ? S.leaf : S.leafLight
        face(m,a,b,point(t+.15,w*d),point(t+.052,w*d))
      }
    }
  }
}

function lifeguard(f) {
  const {box,pipe,at} = f
  for (const x of sides) for (const z of sides)
    pipe(S.trimCream,[x*1.46,-1.7,z*1.6],[x*1.1,1.96,z*1.3],.096)
  box(S.doorWood,0,1.88,0,3.96,.21,3.61)
  box(S.stuccoBlue,0,2.52,-.48,2.61,1.16,2.14)
  for (const d of sides) {
    box(S.glassGreen,1.283*d,3.41,-.48,.065,.72,2.14)
    box(S.glassGreen,0,3.41,-.48+1.048*d,2.61,.72,.065)
    for (const x of [-1.3,0,1.3]) box(S.trimWhite,x,3.4,-.48+1.08*d,.082,.81,.086)
    box(S.trimCream,0,3.04,-.48+1.09*d,2.69,.092,.114)
    box(S.trimCream,0,2.79-d*.18,.62,2.67,.044,.052)
    pipe(S.trimWhite,[d*1.81,1.96,1.69],[d*1.81,2.86,1.69],.052)
    pipe(S.trimWhite,[d*1.81,2.86,1.69],[d*1.81,2.86,-1.68],.052)
  }
  box(S.awningTeal,0,3.86,-.43,3.58,.24,3.15)
  box(S.trimWhite,0,3.79,-.43,3.6,.046,3.18)
  pipe(S.trimWhite,[0,3.86,0],[0,5.68,0],.034)
  f.face(S.awningRed,[0,5.58,0],[0,5.02,0],[-1.04,5.09,.056],[-1.19,5.45,.081])
  for(let j=0;j<9;j++) box(S.benchWood,-1.47-j*.307,1.89-j*.24,1.21,.34,.12,.87)
  lifebuoy(at(.47,2.44,.67))
}

function shade(f,paint) {
  f.drum(S.trimWhite,0,0,0,2.18,.038)
  const edge = a => [1.27*Math.cos(a),1.81,1.27*Math.sin(a)]
  for (let i=0;i<12;i++) {
    const a = edge(i*TAU/12), b = edge((i+1)*TAU/12)
    f.face(i%2 ? S.umbrellaCream : paint,[0,2.19,0],a,b)
  }
}

// Same coordinates and grade as the pier. Leave the first few metres of
// the boardwalk open for the side view and for the camera's path inland.
export function boardwalk(inland=false) {
  const k = kit(), f = k.at(0,low,bay)
  const {box,at,pipe} = f
  box(S.asphalt,111,-.151,0,166,.302,9)
  box(S.water,145,-1.84,-64.5,116,.1,116)
  box(S.stuccoCream,111,-1.43,-13.4,166,.24,13)
  for (const d of sides) {
    const start = d>0 ? 101 : 191
    box(S.concreteCool,(28+start)/2,-.72,d*5.76,start-28,1.44,2.53)
    box(S.kerb,(28+start)/2,.062,d*4.57,start-28,.14,.17)
    for (let x=28.2;x<Math.min(start,112);x+=.4)
      box(S.benchWood,x,.063,d*5.82,.399,.123,2.29)
    box(S.markWhite,75,.006,d*4.16,94,.012,.096)
  }
  // Pavement on the inside of the initial tracking shot.
  box(S.paving,155,-.092,44.5,108,.172,80)
  box(S.paving,64.5,-.142,18.91,73,.26,23.76)
  if (inland) {
    // Looking back from the water exposes the empty backs of the cuttings
    // and the raised end of the viaduct. Return that bank to the apron
    // behind the shops, clear of both the coast road and the grid.
    const xs = [27,38,55,71,94,123,158,211]
    const zs = [-14,-6,6,21,36,57,77,103]
    const slope = zs.map((z,j)=>xs.map((x,i)=>{
      const reach = Math.max(0,Math.min(1,(z+14)/41))
      const rise = Math.max(0,Math.min(1,(112-x)/56))
      const crest = 4.8+1.4*Math.sin(2.17*i+1.3*j)+1.2*Math.sin(j*2.9)
      return [x,low-.16+rise*(road(z)-low+reach*crest),z]
    }))
    for (let i=1;i<xs.length;i++) for (let j=1;j<zs.length;j++) {
      const a = slope[j-1], b = slope[j]
      k.face(S.leaf,a[i-1],b[i-1],a[i])
      k.face(S.leaf,b[i-1],b[i],a[i])
    }
    // Carry the existing boardwalk planting past the last shop.
    for (const [x,z,h] of [[103,8,6.7],[109,9,5.4],[117,7.5,7.6],[129,10,6.1]])
      palm(at(x,0,z),h,.94*Math.sin(x))
  }
  // A rocky headland for the approach viaduct at the east end of the bay.
  const point = f.at(109,0,-27.6,-.13)
  // Broken, tilted sandstone ledges rise out of the surf.
  for (let i=0;i<24;i++) {
    const a = i*TAU/24, k = .85+.25*Math.sin(73*i)
    const rock = point.at(Math.cos(a)*6.75*k,-1.85,Math.sin(a)*4.14*k,a)
    const h = 2.6+1.2*Math.cos(i*2.27)
    const summit = j => [1.16*Math.cos(j),h+.58*Math.sin(j),1.39*Math.sin(j)]
    const foot = j => [2.59*Math.cos(j),-.26,2.71*Math.sin(j)]
    for (let j=0;j<6;j++) {
      const u = j*TAU/6, v = (j+1)*TAU/6
      rock.face(j%2 ? S.granite : S.concreteDark,foot(u),foot(v),summit(v),summit(u))
      rock.face(S.concreteCool,summit(u),summit(v),[0,h+.05,0])
    }
  }
  point.drum(S.ridge,0,-2.36,0,5.4,7.7,3.15)
  point.drum(S.concreteWarm,0,2.9,0,.32,3.34)
  point.drum(S.lighthouse,0,3,0,4.72,1.43,.94)
  point.drum(S.lighthouseBand,0,5.6,0,1.12,1.192,1.07)
  point.drum(S.metalBlack,0,7.72,0,.28,1.48)
  point.drum(S.lampHead,0,8,0,1.15,.91)
  point.drum(S.lighthouseBand,0,9.15,0,.86,1.38,.16)
  for(let i=0;i<8;i++) {
    const a = i*TAU/8, b = (i+1)*TAU/8
    point.drum(S.trimBlack,.91*Math.sin(a),8,.91*Math.cos(a),1.17,.052)
    point.drum(S.trimBlack,1.38*Math.sin(a),8,1.38*Math.cos(a),.67,.036)
    point.pipe(S.trimBlack,[1.38*Math.sin(a),8.66,1.38*Math.cos(a)],[1.38*Math.sin(b),8.66,1.38*Math.cos(b)],.032)
  }
  point.box(S.doorGreen,0,4,1.31,.81,1.54,.22)
  point.box(S.trimBlack,0,5.18,1.2,.43,.49,.1)
  point.drum(S.trimBlack,0,9.91,0,.74,.034)
  for(let i=31;i<123;i+=5.4) box(S.markWhite,i,.006,1.82,2.19,.012,.11)
  for(let i=28;i<117;i+=1.65) {
    f.drum(S.trimGreen,i,.115,-6.84,1,.042)
    f.drum(S.trimWhite,i,1.11,-6.84,.067,.061)
  }
  for(const h of [.49,1.11]) box(S.trimGreen,72.56,h,-6.84,89.2,.061,.08)
  for(const x of [39,68,96,112]) lifebuoy(at(x,.135,-6.69))
  lifeguard(at(95,0,-11.22,-.32))
  for(let i=0;i<10;i++) {
    const b = at(31.4+i*6.38,.13,7.24+(i%3)*.36,Math.PI)
    smallShop(b,[0,3,1,2][i%4],i%3===0 ? 1 : 0)
    if(i%2) pot(b.at(2.12,0,.84),1.24)
    if(i%3===0) bicycle(b.at(-1.71,0,1.23),S.signRed)
  }
  for(const x of [35,49,63,78,94]) palm(at(x,.13,5.4),7.2+1.2*Math.sin(x),.93*Math.sin(2*x))
  for (const x of [44,55,75,83,104,109]) palm(at(x,-1.36,-8.43),7.9+Math.sin(x),.92*Math.cos(x))
  for (const x of [39,47,58,64,68,79,88,100]) shade(at(x,-1.33,-11.6+Math.sin(x)*1.5),x%2 ? S.umbrellaRed : S.awningTeal)
  for(const x of [34,46,61,77,92,103]) {
    pipe(S.lampPost,[x,.12,-5.05],[x,4.21,-5.05],.057)
    pipe(S.lampPost,[x,4.21,-5.05],[x,4.42,-4.23],.047)
    f.drum(S.lampPost,x,4.33,-4.23,.145,.28,.123)
    f.drum(S.lampHead,x,4.28,-4.23,.056,.23)
    for(const s of sides) box(S.trimGreen,x+s*.63,.374,-5.97,.083,.56,.43)
    for(let i=0;i<4;i++)box(S.benchWood,x,.646,-6.23+i*.139,1.75,.058,.125)
    for(let i=0;i<3;i++)box(S.benchWood,x,.71+i*.12,-6.28,1.75,.109,.062)
  }
  vending(at(87.75,.124,6.2,Math.PI))
  for(let i=0;i<3;i++)cone(at(79+i,.125,5.02))
  return { id:'boardwalk',data:k.finish() }
}
