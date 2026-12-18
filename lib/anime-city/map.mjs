import { SURFACES as S } from '../graphite-city/surfaces.mjs'
import { kit, sides } from './kit.mjs'
import { hillDistrict } from './corner.mjs'
import { span } from './bridge.mjs'
import { apartments, smallShop, tower } from './buildings.mjs'
import { bicycle, bin, cable, cone, lantern, lifebuoy, mirror, pole, pot, signal, vending } from './props.mjs'
import { crossing, junction, street, wireRun } from './streets.mjs'
import { bay, city, high, lane, laneHeight, low } from './route.mjs'
import { print } from './lettering.mjs'

import { anchors } from './tour.mjs'
export { anchors }
const turn = Math.PI/2
function mount(f, { centre, yaw, width, height, id }, index) {
  const panel = f.at(...centre,yaw)
  panel.box(S.metalBlack,0,0,-.086,width+.141,height+.141,.168)
  panel.box(S.signNavy,0,0,0,width,height,.016)
  panel.label(24+index,0,0,.019,width,height,{ ...S.signCream, floor:-1 })
  if (id==='bay-rail') for (const d of sides) {
    const x = d*(width*.5-.31)
    panel.drum(S.trimGreen,x,-2.88,-.263,4.46,.085)
    panel.drum(S.signGold,x,1.58,-.263,.122,.11)
  }
  for (const dx of sides) for (const dy of sides) {
    const x = dx*(width/2-.08), y = dy*(height/2-.08)
    panel.pipe(S.metalGrey,[x,y,0],[x,y,.031],.025,8,true)
  }
}

function quay(f, coast) {
  const bank = f.at(0,low,bay)
  junction(bank,-84,28,4.5,[[lane,2.42,1],[0,3.68,1]],2.95)
  for (const x of [-3,2,7]) {
    bank.box(S.metalGrey,x,.76,-5.28,.062,1.49,.06)
    bank.box(S.markYellow,x,1.36,-5.31,.68,.62,.08)
    for (const d of sides) bank.face(S.metalBlack,[x-.27,1.36,-5.26],[x,1.36,-5.26],
      [x+.26,1.36+d*.26,-5.26],[x-.01,1.36+d*.26,-5.26])
  }
  // The track follows the bend and runs past the old pier sheds.
  for (const r of [4.39,4.94,5.49]) {
    const p = (i,d) => [-5.65+(r+d)*Math.cos(i*Math.PI/48),.009,4.5-(r+d)*Math.sin(i*Math.PI/48)]
    for (let i=0;i<24;i++) bank.face(S.pitGrate,p(i,.065),p(i,-.065),p(i+1,-.065),p(i+1,.065))
    bank.box(S.pitGrate,-43,.004,4.5-r,74.7,.009,.141)
  }
  for (let i=-79;i<26;i+=5.4) bank.box(S.markWhite,i,.003,1.82,2.18,.009,.115)
  bank.box(S.concreteCool,-28,-1.9,-7.3,112,4,.39)
  for (let x=-84;x<=28;x+=1.6) {
    bank.drum(S.trimGreen,x,.145,-7.19,1,.042)
    bank.drum(S.metalGrey,x,1.14,-7.19,.05,.05)
  }
  for (const y of [.49,1.13]) bank.box(S.trimGreen,-28,y,-7.19,112,.064,.075)
  for (let i=-76;i<28;i+=12) {
    const post = bank.at(i,.145,-6.64)
    post.drum(S.lampPost,0,0,0,3.78,.093,.051)
    post.drum(S.lampPost,0,0,0,.47,.16,.119)
    post.pipe(S.lampPost,[0,3.73,0],[0,4.06,.32],.05)
    post.pipe(S.lampPost,[0,4.06,.32],[0,4.06,.81],.05)
    post.drum(S.lampPost,0,3.87,.81,.19,.332,.084)
    post.drum(S.lampHead,0,3.74,.81,.14,.138,.211)
    post.drum(S.lampPost,0,3.72,.81,.04,.161)
    for (const d of sides) {
      const b = post.at(2.71*d,0,.66)
      b.drum(S.metalBlack,0,0,0,.134,.163)
      b.drum(S.metalBlack,0,.131,0,.589,.093)
      b.drum(S.markYellow,0,.531,0,.094,.102)
      b.drum(S.metalBlack,0,.72,0,.046,.118)
    }
  }
  bicycle(bank.at(-14.12,.145,-6.77),S.newsYellow)
  for (const x of [-45,-26,-10,14]) lifebuoy(bank.at(x,.145,-6.89))
  for (const x of [-32,-21.3,-7.14]) {
    const flag = bank.at(x,.145,-6.35,-.98)
    flag.drum(S.metalGrey,0,0,0,4.76,.043)
    flag.pipe(S.metalGrey,[-.05,4.66,0],[1.22,4.66,0],.028)
    flag.box(flag.cloth(S.awningNavy,4.635),.638,3.48,0,1.09,2.31,.044)
    for (const d of sides) flag.at(.638,3.48,d*.027,d>0?0:Math.PI).label(print.fabric,0,0,0,1.034,2.25,flag.cloth(S.signCream,4.635))
  }
  // Enclose both ends of the quay with ferry sheds. Keep the lane entrance open.
  for (const d of sides) {
    if (coast && d>0) continue // the coast road enters from the east
    const end = bank.at(d>0?27.91:-83.91,.145,0,-d*turn)
    end.box(S.kerb,0,-.073,.512,16,.145,1.19)
    for (let i=-1;i<=1;i++) smallShop(end.at(i*5.91,0,0),i===0 ? 3 : i+1,i===0?1:0)
  }
  bin(bank.at(-17.71,.145,-6.6))
  for (const x of [-35,-34.25,-33.5]) cone(bank.at(x,.145,-5.24))
  // Recessed rolling doors under a sawtooth roof.
  for (const x of [-37,-29.5,-22,-14.5]) {
    const shed = bank.at(x,.145,7.59,Math.PI)
    shed.box(S.stuccoCream,0,2.46,-4,7.46,4.95,8)
    for (const d of sides) {
      shed.box(S.brickRed,d*3.43,2.53,.094,.51,5.1,.234)
      shed.face(S.slate,[d*3.81,4.96,.44],[0,6.73,.44],[0,6.73,-8],[d*3.81,4.96,-8])
      shed.pipe(S.trimGreen,[d*3.81,4.96,.44],[0,6.73,.44],.111)
    }
    shed.face(S.stuccoCream,[-3.74,4.91,0],[3.74,4.91,0],[0,6.71,0])
    shed.box(S.glass,0,5.31,.05,2.56,.397,.146)
    shed.box(S.metalGreen,0,1.966,.054,5.37,3.91,.108)
    for (let i=0;i<20;i++) shed.box(S.copper,0,.11+i*.186,.106,5.17,.038,.045)
    if (x===-29.5 || x===-14.5) shed.label(print.port,0,4.38,.023,3.7,.836,S.signTeal)
  }
  smallShop(bank.at(-46,.15,7.75,Math.PI),3,1)
  mirror(bank.at(-51,.145,5.51,-2.6))
  for (const x of [-77,13]) apartments(bank.at(x,.145,7.66,Math.PI),3,S.stuccoCream,S.metalGreen)
}

function shoppingLane(f) {
  const row = f.at(lane,0,0)
  street(row,[-22,-19.5,-18.5,-17.5,-16.5,-15.5,18,19,20,21,22,city-5],laneHeight,2.42)
  const walk = z => laneHeight(z)+.145
  for (const d of sides) {
    const side = (z,x=4.43) => row.at(d*x,walk(z),z,-turn*d)
    const lots = d<0 ? [2,0,1,2,0,1,2,1] : [1,2,2,0,1,2,0,2]
    for (const [i,kind] of lots.entries()) {
      const z = -15 + i*6
      smallShop(side(z).at(0,.13,0),kind,(i+(d+1)/2)%3)
      if ((i+d)%3===0) pot(side(z-.73,3.75),.91)
      if (kind===2) {
        for (let j=0;j<3;j++) pot(side(z-2.58+j*.43,3.47),.62+j*.096,j%2 ? S.copper : S.terracottaTile)
      }
    }
    const zs = d<0 ? [-18.1,-4.39,9.29,20.86,30.9] : [-14.8,-2.27,11.2,22.62,30.91]
    const posts = zs.map(z=>[d*2.68,walk(z),z])
    posts.forEach((xyz,i) => {
      pole(row.at(...xyz),i===1)
      if (i>0) wireRun(row,posts[i-1],xyz)
    })
  }
  for (const [d,z] of [[-1,-9],[1,-6.58],[-1,5.05],[1,17.18]]) {
    bicycle(row.at(3.07*d,walk(z),z,turn),d>0 ? S.newsYellow : S.awningTeal,-.215)
  }
  bin(row.at(-3.66,walk(-3.96),-3.96,turn))
  bin(row.at(-3.66,walk(-3.27),-3.27,turn),S.newsBlue)
  for (const z of [8.14,8.89]) cone(row.at(3.12,walk(z),z))
  for (const z of [-11.02,12.58]) {
    const platform = row.at(3.63,walk(z)+.122,z,-turn)
    platform.box(S.paving,0,-.18,0,1.38,.36,1.28)
    vending(platform)
  }
  for (const z of [-14.32,-2.99,8.98,18.02]) {
    const line = row.at(0,walk(z)+5.28,z)
    cable(line,[-4.45,0,0],[4.45,0,0],.81,.019)
    for (let i=-5;i<=5;i++) {
      const x = i*.662
      lantern(line.at(x,-.81*(1-(x/4.45)**2)-.46,0),i%2 ? S.lensRed : S.lampHead)
    }
  }
  for (const z of [-5.31,6.612,14.3]) {
    const flowers = row.at(-3.596,walk(z),z,turn)
    flowers.box(S.doorWood,0,.188,0,.89,.512,.583)
    for (const j of sides) pot(flowers.at(j*.21,.446,0),.572,S.copper)
  }
  const gate = row.at(0,walk(-16.8),-16.8)
  for (const d of sides) {
    gate.drum(S.signRed,d*3.3,0,0,5.87,.143)
    gate.drum(S.trimBlack,d*3.3,0,0,.58,.207)
    gate.box(S.trimBlack,0,5.47,d*.134,7.44,.16,.167)
    gate.at(0,4.89,d*.215,d<0 ? Math.PI : 0).label(print.gate,0,0,0,4.58,1.02,S.signRed)
  }
  gate.box(S.signGold,0,4.89,0,4.8,1.137,.403)
  gate.box(S.trimGreen,0,4.188,0,7.16,.153,.221)
}

// A covered footbridge between the two station entrances. The ribs repeat
// down its length, with short cantilevered beams over a pair of sidewalk piers.
function station(b) {
  b.box(S.slate,0,4.68,0,2.57,.321,15.5)
  b.box(S.trimGreen,0,8.01,0,2.63,.21,15.5)
  for (let j=-7;j<=7;j++) {
    b.box(S.metalBlack,0,4.445,j,2.49,.14,.12)
    if (j%3===0) b.box(S.lampHead,0,4.36,j,1.23,.056,.149)
  }
  for (const d of sides) {
    b.box(S.concreteCool,0,2.29,6.1*d,1.19,4.58,.69)
    b.box(S.metalGreen,0,4.11,6.1*d,2.07,.61,1.29)
    b.box(S.markYellow,0,.94,6.1*d,1.21,.196,.722)
    const wall = b.at(1.14*d,0,0,d*turn)
    wall.box(S.glass,0,6.31,0,15.4,3.2,.082)
    for (const y of [4.92,5.71,7.86]) wall.box(S.copper,0,y,0,15.48,.2,.19)
    for (let j=-5;j<=5;j++) wall.box(S.trimGreen,j*1.43,6.37,.031,.084,3.07,.169)
    if (d>0) {
      wall.box(S.signRed,0,6.32,.163,6.83,1.34,.14)
      wall.label(print.metro,0,6.32,.24,6.69,1.27)
    }
    for (const x of [-6,6]) wall.label(print.posterSky,x,6.29,.168,1.66,2.19)
  }
}

function shelter(f) {
  f.box(S.metalGreen,0,2.53,0,4.52,.16,1.42)
  f.box(S.trimCream,0,2.42,.574,4.28,.091,.21)
  f.box(S.lampHead,0,2.35,.574,4.05,.052,.11)
  for (const d of sides) {
    f.box(S.trimGreen,2*d,1.2,-.47,.118,2.43,.13)
    f.box(S.metalGrey,.81*d-.5,.235,-.025,.1,.47,.556)
  }
  for (let j=-1;j<=1;j++) f.box(S.benchWood,-.5,.513,j*.2,2.4,.094,.175)
  for (const y of [.78,1]) f.box(S.benchWood,-.5,y,-.35,2.4,.175,.08)
  f.box(S.signNavy,0,1.909,-.439,4.15,.614,.103)
  f.label(print.metro,-.5,1.909,-.375,2.93,.562)
  f.box(S.metalBlack,1.437,1.35,.049,.142,2.22,1.215)
  for (const d of sides) f.at(1.437+.079*d,1.35,.049,d*turn).label(print.posterMusic,0,0,0,1.09,1.52)
}

function crossingDistrict(f) {
  const centre = f.at(0,high,city)
  station(centre.at(-42.57,0,0))
  shelter(centre.at(-37.74,.145,-6.32))
  shelter(centre.at(-2.08,.145,6.19,Math.PI))
  for (const x of [-52,-17,6]) {
    const stand = centre.at(x,.145,5.71,Math.PI)
    stand.drum(S.metalBlack,0,0,0,3.426,.059)
    stand.box(S.signRed,0,2.886,0,.85,1.18,.125)
    stand.label(print.flag,0,2.886,.071,.806,1.13)
    for (let i=0;i<3;i++) {
      const rack = stand.at(-.58-i*.73,0,0,turn)
      for (const d of sides) rack.drum(S.metalGrey,d*.334,0,0,.693,.034)
      rack.pipe(S.metalGrey,[-.334,.684,0],[.334,.684,0],.034)
    }
  }
  const arms = sides.flatMap(d => [[lane,2.42,d],[-28,5,d],[0,3.68,d]])
  junction(centre,-81,24,5,arms.filter(([x,,d])=>d<0 || x===-28),2.7)
  const plaza = centre.at(-28,0,0)
  for (const d of sides) {
    street(plaza,[5*d,24*d],()=>0,5,{ walk: 2.7 })
    crossing(plaza.at(0,0,5.6*d,d<0 ? Math.PI : 0),9.52,2.85)
    crossing(plaza.at(5.6*d,0,0,turn*d),9.52,2.85)
    for (const a of sides) {
      const light = plaza.at(5.45*d,.145,5.45*a,d>0 ? (a>0 ? Math.PI : -turn) : (a>0 ? turn : 0))
      signal(light)
      const site = plaza.at(13.77*d,.145,7.72*a,a>0 ? Math.PI : 0)
      tower(site, a===d ? 7 : a===1 ? 5 : 9, a===d ? S.concreteWarm : S.stuccoBlue,
        a>0 ? S.metalGrey : S.trimWhite, a>0 ? (d>0 ? print.tea : print.disk) : (d>0 ? print.cinema : print.books))
      pot(plaza.at(d*6.51,.145,a*6.63),1.47,S.copper)
    }
    // Diagonal scramble stripes, stopped short of the centre diamond.
    for (const e of sides) {
      const zebra = plaza.at(0,.012,0,Math.atan2(d,e))
      for (let i=0;i<6;i++) zebra.box(S.markWhite,0,0,1.31+i*.854,2.17,.018,.416)
    }
  }
  for (const x of [-59,-2,12]) apartments(centre.at(x,.145,7.83,Math.PI),x<0?5:3,S.stuccoCream,S.trimGreen)
  for (const x of [-76,12]) apartments(centre.at(x,.145,-7.83),4,S.stuccoRose,S.trimBlack)
  for (const [x,z,yaw] of [[23.93,0,-turn],[-80.95,0,turn],[-28,24,Math.PI]]) {
    const end = centre.at(x,.145,z,yaw)
    end.box(S.kerb,0,-.08,.698,24,.169,1.52)
    apartments(end,4,S.stuccoButter,S.trimBlack)
    for (const d of sides) smallShop(end.at(d*8.16,0,0),1+d,2)
  }
  // Perimeter lots visible down the cross streets and through the corners.
  for (const x of [-67,-43,-16]) apartments(centre.at(x,.145,24.5,Math.PI),4,S.stuccoBlue,S.trimGreen)
  for (const x of [-50,-8]) {
    bin(centre.at(x,.145,6.88,Math.PI))
    bicycle(centre.at(x+1.57,.145,6.94),S.signRed)
  }
}

// One bounded city. Each district produces its own frustum-culled surface
// batch. Keep the long bridge separate so it cannot inflate the quay's bounds.
export function buildMap(coast = false) {
  function batch(id, draw) {
    const f = kit()
    draw(f)
    for (const [i,slot] of anchors.entries()) if (slot.district===id) mount(f,slot,i)
    return { id, data: f.finish() }
  }
  return [
    batch('hill', hillDistrict),
    batch('waterfront',f=>quay(f,coast)), batch('lane',shoppingLane), batch('downtown',crossingDistrict),
    batch('bay',f => {
      span(f.at(0,-1.38,-68,-.13))
      f.box(S.water,-27,low-1.84,-91,228,.1,116)
    }),
  ]
}
