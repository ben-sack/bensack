// Districts around the tour loop. All elevations are absolute plan metres.
// Kit frames keep shop interiors, steps and trims in local facade coordinates.
import { SURFACES as S } from '../graphite-city/surfaces.mjs'
import { kit, sides, TAU } from './kit.mjs'
import { bay, city, low, high, road } from './route.mjs'
import { arms, arcade, bluff, east, eastEdge, outer, plaza, rail, rows, steps, westEdge } from './network.mjs'
import { crossing, junction, strip, street, wireRun } from './streets.mjs'
import { paintedLady, shopTypes } from './buildings.mjs'
import { bicycle, bin, lantern, lifebuoy, mirror, pole, pot, vending } from './props.mjs'
import { viaduct } from './rail.mjs'
import { print } from './lettering.mjs'

const turn = Math.PI/2, walk = z=>road(z)+.145
const lower = [-22,-19.5,-18.5,-17.5,-16.5,-15.5,1.3,1.7,2.1,2.5,2.8,3]
const upper = [9,10,11,18,19,20,21,22,32]

function paving(f,coast) {
  // The original corner still owns the crossing between its two tracks.
  const hill = f.at(0,road(6),6)
  junction(hill,plaza-5,-3.68,3,arms(rows[2]).filter(([x])=>x===plaza))
  junction(hill,3.68,eastEdge,3,arms(rows[2]).filter(([x])=>x===east))
  junction(hill,westEdge,steps+outer,arcade,arms(rows[1]))
  junction(f.at(0,high,rail),westEdge,eastEdge,4,arms(rows[4]),2.53)
  for (const x of [bluff,steps,plaza,east]) {
    const line = f.at(x,0,0)
    const west = x< -60
    const lo = x===plaza ? 2.65 : outer, hi = x===plaza ? 5 : outer
    street(line,west?[...lower,6-arcade]:lower,road,lo,{walk:2.22})
    street(line,west?[6+arcade,...upper]:upper,road,hi,{walk:2.22})
    if (x!==plaza) street(line,[42,64],road,outer,{walk:2.22})
    for (const z of [-21.7,9.31,29.55,42.51,61.85]) {
      if (x===plaza && z===29.55) continue
      crossing(line.at(0,road(z),z),2*(z<0?lo:hi)-.27,1.56)
    }
    if (x!==plaza) for (let z=45;z<61;z+=4.3) line.box(S.markYellow,0,high+.004,z,.093,.008,2.27)
  }

  // Bridge the gaps behind staggered houses with sloping ground and
  // plinths. Stay below the kerb, including the gentler old market incline.
  for (const [l,r] of [[westEdge-8,-66],[-54,eastEdge+5]]) {
    const cuts = [...lower, ...upper, 64]
    for (let i=1;i<cuts.length;i++) strip(f,S.concreteWarm,l,r,cuts[i-1],cuts[i],road,-.09)
  }
  f.box(S.concreteDark,-60,low-.21,5,19,.29,55)
  // Return the pavement around all outside corners. The boardwalk feeds
  // the east bend on the opening route only.
  for (const [x,d] of [[westEdge,-1],[eastEdge,1]]) {
    for (const [a,b,y] of [[-31,-22,low],[6-arcade,6+arcade,road(6)],[32,42,high],[64,72,high]]) {
      if (coast && d===1 && a===-31) continue
      f.box(S.paving,x+d*1.103,y+.032,(a+b)/2,2.206,.226,b-a)
      f.box(S.kerb,x+d*.084,y+.055,(a+b)/2,.168,.19,b-a)
    }
    const start = coast && d>0 ? -22 : -31
    f.box(S.concreteDark,x+d*1.91,low-1.098,(start+72)/2,.45,2.46,72-start)
    for (const z of [bay,city,rail]) {
      if (coast && d===1 && z===bay) continue
      const end = f.at(x+d*1.42,walk(z),z,-d*turn)
      for (const u of [-1.91,0,1.91]) {
        end.box(S.metalBlack,u,.63,0,.08,1.242,.069)
        end.box(S.markYellow,u,1.22,0,.693,.636,.09)
        for (const v of sides) end.pipe(S.trimBlack,[u-.19,1.22+v*.21,.06],[u+.1,1.22,.06],.061,4)
      }
    }
  }
}

// Stepped banks are solid down to the water. Copings follow the grade.
function banks(f,coast) {
  for (const d of sides) {
    const x = d>0?eastEdge+2.28:westEdge-2.28
    // Continue the boardwalk around the east corner. Start the bank
    // behind the storefronts and keep its end cap out of the coast road.
    const open = coast && d>0
    const stations = [...lower.slice(open ? 2 : 0),...upper,42,54,64]
    for (let i=1;i<stations.length;i++) {
      const a = stations[i-1], b = stations[i], y = walk(a), h = walk(b)
      f.face(S.concreteDark,[x,low-1,a],[x,low-1,b],[x,h+1.26,b],[x,y+1.26,a])
      strip(f,S.concreteCool,x,x+d*1.63,a,b,walk,1.26)
      for (const k of [.31,1.31]) f.pipe(S.granite,[x,y+k,a],[x,h+k,b],.079,4)
      f.face(S.leaf,[x+d*1.62,y+1.21,a],[x+d*1.62,h+1.21,b],[x+d*9.1,h+6.1,b],[x+d*9.1,y+6.1,a])
    }
    if (open) {
      // Close the exposed cross section beside the first shop.
      const z = stations[0], y = walk(z)
      f.face(S.concreteDark,[x,low-1,z],[x,y+1.26,z],[x+1.63,y+1.26,z],[x+1.63,low-1,z])
      f.face(S.concreteDark,[x+1.63,low-1,z],[x+1.63,y+1.26,z],[x+9.1,y+6.1,z],[x+9.1,low-1,z])
    }
    for (let z=-21;z<64;z+=3.1) {
      if (z<stations[0]) continue
      f.box(S.concreteWarm,x,walk(z)+.51,z,.361,1.762,.258)
      if (z< -1 || z>22) f.box(S.lampHead,x-d*.202,walk(z)+.76,z,.053,.204,.149)
    }
    // Return the headland to the bay with a broken, sloping silhouette.
    for (let i=open ? 1 : 0;i<10;i++) {
      const z = -19.43+i*8.56
      f.drum(S.leafDark,x+d*12,walk(z)-4,z,9+Math.sin(i)*1.68,8.41,4.39,7)
    }
    if (open) continue
    for (let j=0;j<5;j++) f.drum(j%2?S.concreteDark:S.granite,x+d*(4+j*2),low-2,
      bay+1.41*Math.sin(j),3.32+j*.684,3.42,1.97,7)
  }
  f.box(S.concreteDark,-49,high+2.46,75.17,149,5.27,1.18)
  f.box(S.concreteWarm,-49,high+5.17,75.13,149,.297,1.49)
  for (let x=-121;x<23;x+=5) {
    f.box(S.concreteWarm,x,high+2.53,74.509,.42,5.16,.42)
    f.box(S.metalBlack,x,high+5.97,74.87,.076,1.73,.078)
    for (let j=-1;j<=1;j++) {
      const panel = f.at(x+1.54*j,high+2.77,74.53,Math.PI)
      if (x%3===0 && j!==0) panel.label(j<0?print.posterMusic:print.posterSky,0,0,.269,1.27,1.91)
      if (x%3===1 || x%3===-2) {
        for (const h of [-.56,-.28,0,.28,.56]) panel.box(S.pitGrate,0,h,.131,1.26,.127,.072)
      }
    }
  }
  for (const y of [5.77,6.68]) f.box(S.trimGreen,-49,high+y,74.87,149,.091,.091)
  // Small planted ridges above the retaining wall, seen even above the train.
  for (let x=-130;x<38;x+=9.2) {
    f.drum(S.leafDark,x,high,87,10+5*Math.sin(x)**2,12,3,7)
  }
}

// A repeated commercial frontage with real recessed entries, lintels,
// roller awnings and clerestory lights. Side/back walls close each lot.
function arcadeShop(f,i) {
  const [wall,trim,name] = shopTypes[i%4]
  const top = i%2 ? 6.86 : 9.61
  f.box(wall,0,top/2-1.26,-3.11,5.91,top+2.52,6.22)
  f.box(S.trimWhite,0,top,-3.13,6.02,.298,6.66)
  f.box(S.glassShop,0,1.41,.042,5.43,2.74,.097)
  for (let j=-3;j<=3;j++) f.box(S.doorWood,j*.885,1.45,.145,.106,2.812,.146)
  for (const y of [.17,2.19,2.77]) f.box(S.trimCream,0,y,.181,5.472,.092,.081)
  f.box(trim,0,3.23,.115,5.79,.797,.268)
  f.label(name,0,3.243,.265,4.11,.742)
  f.face(trim,[-2.93,2.84,.034],[2.93,2.84,.034],[2.93,2.467,.91],[-2.93,2.467,.91])
  f.box(trim,0,2.418,.91,5.86,.112,.048)
  f.label(i%2?print.posterMusic:print.posterSky,1.37,1.58,.121,.61,.892)
  f.box(S.metalGrey,-.185,1.09,.256,.06,.471,.074)
  for (let y=5.016;y<top;y+=2.812) for (const d of sides) {
    const x = 1.362*d
    f.box(S.glassGreen,x,y,.032,2.128,1.492,.078)
    f.box(S.trimCream,x,y,.087,.079,1.527,.064)
    for (const s of sides) f.box(S.trimWhite,x,y+s*.779,.124,2.291,.094,.285)
  }
  for (const d of sides) {
    const flank = f.at(2.962*d,0,-3.11,d*turn)
    for (const x of [-1.34,1.34]) {
      flank.box(S.glassGreen,x,4.79,0,1.893,1.376,.072)
      flank.box(S.trimWhite,x,4.79,.067,.083,1.39,.058)
      flank.box(S.trimWhite,x,4.061,.11,2.014,.14,.31)
    }
    flank.box(S.granite,0,.227,.037,6.24,.531,.089)
    flank.box(S.doorWood,.985,1.237,.081,1.362,2.546,.119)
    flank.box(S.glassShop,.985,1.89,.151,1.201,.793,.065)
    flank.box(S.metalGrey,1.42,1.156,.211,.11,.241,.079)
    flank.box(S.lampHead,.98,2.704,.157,.634,.114,.087)
    flank.label(i%2?print.posterSky:print.posterMusic,-1.027,1.619,.124,.988,1.386)
  }
  f.box(S.concreteWarm,.82,top+.621,-3,2.557,1.212,2.164)
  f.pipe(S.metalGrey,[-2.67,.133,.269],[-2.67,top,.269],.061)
}

function shoppingArcade(f) {
  const z = 6, y = road(z), x = (bluff+steps)/2
  const lane = f.at(x,y,z)
  for (const d of sides) {
    for (let i=0;i<4;i++) {
      const shop = lane.at(-8.91+5.94*i,.147,4.96*d,d>0?Math.PI:0)
      arcadeShop(shop,i+(d>0?1:0))
      if (i%2) pot(shop.at(2.13,0,.89),.83)
    }
    // Skylit gable, exposed trusses and banners above the shop lights.
    lane.face(S.glassGreen,[-12.24,4.57,d*4.938],[12.24,4.57,d*4.938],[12.24,6.28,0],[-12.24,6.28,0])
    lane.box(S.trimBlack,0,4.618,d*4.57,24.63,.236,.181)
    lane.box(S.lampHead,0,4.467,d*3.81,24.63,.059,.172)
    const arch = lane.at(d*12.28,0,0,d*turn)
    arch.box(S.signRed,0,4.914,0,8.91,1.315,.184)
    arch.box(S.trimCream,0,5.632,0,9.271,.172,.362)
    arch.label(print.gate,0,4.93,.113,6.017,1.144,S.signRed)
    for (const s of sides) arch.box(S.trimGreen,s*3.491,2.341,0,.247,4.683,.236)
    for (let j=-4;j<=4;j++) {
      const x = j*3.035
      lane.pipe(S.trimGreen,[x,4.58,d*4.931],[x,6.31,0],.11,6)
      lane.pipe(S.trimGreen,[x,4.58,d*4.931],[x,4.58,0],.073,6)
      lane.pipe(S.metalGrey,[x,4.58,d*2.71],[x,4.127,d*2.71],.021)
      lantern(lane.at(x,3.97,d*2.71),j%2?S.lensRed:S.lampHead)
      if (j%2) lane.box(S.trimGreen,x,2.321,d*3.271,.14,4.64,.144)
    }
  }
}

function hills(f,x) {
  for (const d of x===steps ? sides : [x===bluff ? 1 : -1]) {
    const side = f.at(x,0,0)
    for (const [i,z] of [-10.04,-3.04,14.83,21.83].entries()) {
      if (i===0 || i===3 && x===steps && d>0) continue
      const frame = side.at(6.034*d,walk(z+3.25),z,-d*turn)
      const drop = walk(z+3.25)-walk(z-d*1.86)
      if ((x===steps && d===1) || x===bluff && i>1) {
        paintedLady(frame,[S.stuccoBlue,S.stuccoRose,S.stuccoButter,S.stuccoSage][i],
          i%2?S.trimWhite:S.trimCream,i%2?S.doorRed:S.trimGreen,drop)
      } else if (x!==east) arcadeShop(frame,i)
    }
    if (x===steps && d<0) continue
    const posts = [-18.96,-8.66,1.76,11.65,23.83,31.15].map(z=>[d*4.14,walk(z),z])
    posts.forEach((p,i)=>{
      pole(side.at(...p),i===2)
      if(i) wireRun(side,posts[i-1],p)
    })
  }
  // A public stair climbing with the incline, with three level landings.
  if (x===steps) return
  const d = x===east ? 1 : -1
  const side = f.at(x,0,0)
  for (let j=0;j<4;j++) {
    const z = -15.5+j*4.14
    for (let i=0;i<8;i++) {
      const y = walk(z+(i+1)*.5175)
      side.box(S.concreteCool,d*4.953,y-.195,z+.192+i*.432,1.514,.677,.442)
      side.box(S.trimCream,d*4.953,y+.148,z+.013+i*.432,1.52,.058,.075)
    }
    side.box(S.concreteWarm,d*4.953,walk(z+4.14)-.147,z+3.784,1.51,.545,.74)
    for (const u of [0,1.728,3.456]) side.pipe(S.trimGreen,[d*4.216,walk(z+u),z+u],[d*4.216,walk(z+u*1.197)+1.036,z+u],.044)
    side.pipe(S.trimGreen,[d*4.216,walk(z)+1.036,z],[d*4.216,walk(z+4.14)+1.036,z+3.456],.052)
    side.pipe(S.trimGreen,[d*4.216,walk(z+4.14)+1.036,z+3.456],[d*4.216,walk(z+4.14)+1.036,z+4.14],.052)
  }
}

function tree(f,h) {
  f.drum(S.trunk,0,0,0,h*.746,.155,.078,7)
  for (let i=0;i<5;i++) {
    const b = f.at(0,h*(.49+.056*i),0,i*2.4)
    const r = h*(.296-.017*i)
    b.pipe(S.trunk,[0,-.52,0],[0,.457,r],.059,5)
    b.drum(S.leafDark,0,.234,r*.72,r*.43,.36,r,7)
    b.drum(i%2?S.leafLight:S.leaf,0,.234+r*.43,r*.72,r*.83,r,r*.24,7)
  }
}

function bench(f) {
  for (const x of [-.761,.761]) {
    f.box(S.trimGreen,x,.236,0,.101,.468,.484)
    f.box(S.trimGreen,x,.72,-.246,.096,.568,.072)
  }
  for (let i=-1;i<=1;i++) {
    f.box(S.benchWood,0,.496,i*.185,1.854,.069,.167)
    f.box(S.benchWood,0,.817+i*.153,-.173,1.854,.132,.069)
  }
}

function square(f) {
  const park = f.at(-102.5,high+.135,53)
  park.box(S.paving,0,-.092,0,25.7,.184,22)
  for (const d of sides) for (const e of sides) {
    const plot = park.at(d*7,0,e*5.72)
    plot.box(S.concreteCool,0,.146,0,9.34,.292,6.74)
    plot.box(S.lawn,0,.286,0,8.92,.087,6.34)
    for (const x of [-2.53,2.53]) tree(plot.at(x,.31,1.021*e),4.53+.33*d*e+.17*x)
    bench(plot.at(1.38*d,0,-3.93*e,e>0?Math.PI:0))
    for (let i=-2;i<=2;i++) {
      plot.drum(S.leafDark,i*1.51,.31,-2.23*e,.71,.702,.881,7)
      plot.drum(S.leaf,i*1.51,1.02,-2.23*e,.35,.881,.374,7)
    }
    const light = plot.at(4.97*d,0,3.16*e)
    light.drum(S.trimGreen,0,0,0,3.09,.083,.044)
    light.drum(S.lampHead,0,3.09,0,.559,.165,.274)
    light.drum(S.trimGreen,0,3.65,0,.181,.342,.061)
  }
  // Stepped circular fountain with eight small streams.
  park.drum(S.granite,0,0,0,.42,2.59,2.56,24)
  park.drum(S.trimCream,0,.42,0,.145,2.641,2.641,24)
  park.drum(S.water,0,.559,0,.024,2.34,2.34,24)
  park.drum(S.copper,0,.561,0,1.17,.548,.257)
  park.drum(S.copper,0,1.711,0,.24,.367,1.063)
  for (let i=0;i<8;i++) {
    const frame = park.at(0,0,0,i*TAU/8)
    const p = t=>[0,1.924+.241*t-1.606*t*t,1.02+.341*t]
    for (let j=0;j<5;j++) frame.pipe(S.stuccoBlue,p(j/5),p((j+1)/5),.027,4)
  }
}

function marina(f) {
  const quay = f.at(-103,low,bay)
  for (const dx of [-9,9]) {
    const wharf = quay.at(dx,-.482,-15.37)
    wharf.box(S.doorWood,0,0,0,2.81,.286,16.43)
    for (let i=-20;i<=20;i++) wharf.box(S.benchWood,0,.166,i*.399,2.913,.066,.382)
    for (let i=-2;i<=2;i++) for (const d of sides) {
      wharf.drum(S.trunk,d*1.45,-1.63,3.72*i,2.59,.19)
      wharf.drum(S.trimCream,d*1.45,.841,3.72*i,.166,.196)
    }
    lifebuoy(wharf.at(0,.204,-7.33))
  }
  for (const [i,x] of [-12.14,-5.87,5.908,12.32].entries()) {
    const boat = quay.at(x,-1.826,-15.68+i%2*3.1,i%2?Math.PI:0)
    const stripe = [S.signRed,S.newsBlue,S.trimGreen,S.newsYellow][i]
    const outline = [[-1.02,-3.08],[-1.27,-1.9],[-1.09,1.62],[-.73,2.471],[0,3.39],
      [.73,2.471],[1.09,1.62],[1.27,-1.9],[1.02,-3.08]]
    for (let j=0;j<outline.length;j++) {
      const point = (n,y,k) => {
        const [x,z] = outline[n%outline.length]
        return [x*k,y,z*k]
      }
      boat.face(stripe,point(j,0,.79),point(j+1,0,.79),point(j+1,.738,1),point(j,.738,1))
      boat.face(S.trimCream,point(j,.738,1),point(j+1,.738,1),point(j+1,.913,1),point(j,.913,1))
      boat.face(S.benchWood,point(j,.913,1),point(j+1,.913,1),[0,.913,0])
    }
    boat.box(S.stuccoWhite,0,1.114,-.243,1.742,.428,2.826)
    boat.box(S.glassGreen,0,1.616,-.243,1.448,.603,2.103)
    boat.box(S.trimCream,0,1.968,-.243,1.758,.118,2.377)
    for (const d of sides) for (const e of sides) boat.box(S.trimWhite,.724*d,1.624,e*1.03-.243,.109,.672,.108)
    boat.drum(S.trimCream,0,1.938,.451,6.914,.053,.026)
    boat.face(stripe,[0,8.74,.44],[0,8.173,.44],[0,8.47,-.539])
    for (const d of sides) boat.pipe(S.metalGrey,[0,8.433,.451],[0,.926,d*2.88],.016,4)
  }
  for (let i=0;i<4;i++) arcadeShop(quay.at(-8.42+5.96*i,.145,7.68,Math.PI),i)
  for (const [x,d] of [[-33.27,1],[-25.05,-1]]) {
    const shed = f.at(x,low+.167,-14.83,d*turn)
    for (let j=-5;j<=5;j++) shed.box(S.concreteCool,j*.671,2.454,0,.069,4.782,.193)
    for (const h of [.51,3.07,4.371]) shed.box(S.trimGreen,0,h,.067,8.01,.138,.217)
    for (const j of [-2.4,0,2.4]) {
      shed.box(S.glassGreen,j,3.708,.184,2.129,.946,.096)
      shed.box(S.trimCream,j,3.708,.263,.067,.968,.052)
    }
    shed.box(S.signNavy,0,2.26,.159,4.63,1.066,.125)
    shed.label(print.port,0,2.26,.236,4.58,1.004)
  }
  for (const x of [-106,-92]) lifebuoy(f.at(x,low+.145,bay-6.89))
}

function infill(f) {
  for (const [x,z,count,d] of [[-111,29.18,4,1],[-78,61.32,6,1],[-12.85,61.32,5,1],
    [-47.61,.79,2,1],[-48,11.16,2,-1],[-19,10.94,1,-1]]) {
    for (let i=0;i<count;i++) arcadeShop(f.at(x+5.95*i,walk(z),z,d>0?0:Math.PI),i+1)
  }
  // The old café and hotel backs face this new lane. Set the upper floors
  // back to make room for a narrow run of shop doors and projecting lights.
  for (const d of sides) {
    for (const z of [-7.82,-1.846]) {
      const wall = f.at(plaza+4.96*d,walk(z+2.91),z,-d*turn)
      arcadeShop(wall,d+2)
    }
    arcadeShop(f.at(plaza+7.64*d,high+.15,60.36,-d*turn),3+d)
    for (const z of [2.35,10.42]) {
      const b = f.at(plaza+6.09*d,walk(z),z,-turn*d)
      mirror(b)
      bin(b.at(d*(z<6?-1.1:1.1),0,.11))
    }
  }
  for (const z of [0,15,25]) {
    const b = f.at(-30,walk(z),z)
    for (const d of sides) {
      const x = z===0?d*3.46+2:d*5.71+2
      b.box(S.trimGreen,x,2.984,0,.092,5.96,.091)
      b.box(S.signRed,x,4.31,0,.776,2.211,.091)
      for (const e of sides) b.at(x,4.31,.052*e,e<0?Math.PI:0).label(print.fabric,0,0,0,.758,2.148)
    }
  }
  for (const x of [-109,-101,-95,-76,-53,-15,9]) tree(f.at(x,high+.14,31.04),3.66)
  for (const z of [-16.2,-11,-4.5,1.1,13.8,19,24.5,30,47,54,61.4]) {
    for (const [x,d] of [[east,1],[bluff,-1]]) tree(f.at(x+d*7.38,walk(z)+1.19,z),3.76+Math.sin(z))
  }
}

// Small street props are admitted once, only on approach. Split them at
// corners so the expensive vending-machine and bike meshes stay local.
export const details = [
  { x:-110,z:6,draw(f) {
    vending(f.at(-111.35,walk(6),2.374))
    bicycle(f.at(-108.73,walk(6),2.189))
    bin(f.at(-112.63,walk(6),2.363))
  }},
  { x:-91,z:7,draw(f) {
    mirror(f.at(-90.6,walk(6),9.611,Math.PI))
    bicycle(f.at(-93.9,walk(6),9.836,Math.PI),S.newsYellow)
    for (const z of [9.612,2.31]) pot(f.at(-92.71,walk(6),z),1.26)
  }},
  { x:-102,z:43,draw(f) {
    bicycle(f.at(-109,high+.147,43.09,Math.PI))
    bin(f.at(-98.5,high+.147,43.068))
    bin(f.at(-97.77,high+.147,43.068),S.newsBlue)
    bench(f.at(-102.5,high+.147,43.23,Math.PI))
  }},
  { x:-106,z:-20,draw(f) {
    bicycle(f.at(-107,low+.146,-20.34,Math.PI))
    mirror(f.at(-114.76,low+.145,-21.32,Math.PI))
    bin(f.at(-105,low+.146,-20.13))
  }},
  { x:-72,z:62,draw(f) {
    vending(f.at(-71.87,high+.145,62.041))
    bin(f.at(-70.44,high+.145,62.299))
  }},
  { x:9,z:62,draw(f) {
    bicycle(f.at(8.33,high+.145,62.407),S.signRed)
    bench(f.at(4.18,high+.145,62.641))
  }},
]

export function batch(draw,plan = null) {
  const f = kit(plan)
  draw(f)
  return f.finish()
}

export function extensions(coast=false,plan=null) {
  return [
    ['streets',f=>paving(f,coast)],['cuttings',f=>banks(f,coast)],['viaduct',viaduct],
    ['arcade',shoppingArcade],['park',square],['harbour',marina],['shops',infill],
    ['bluff',f=>hills(f,bluff)],['stairs',f=>hills(f,steps)],['east',f=>hills(f,east)],
  ].map(([id,draw])=>({id,data:batch(draw,plan)}))
}
