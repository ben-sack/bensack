// Original traffic vehicles. Metres, +Z nose, Y up, contact below the axle
// midpoint, as on the GLB. Cabin stations run from sill to roof in side view.
import { SURFACES as S } from '../graphite-city/surfaces.mjs'
import { kit, sides, TAU } from './kit.mjs'
import { low, bay, high, city, road } from './route.mjs'

export const designs = {
  van: { w:.743, end:1.66, axle:1.071, tyre:.302, waist:.984, height:1.89,
    back:[-1.589,-1.49], front:[1.458,1.142], inset:.043, pillars:[-.743,.362], paint:S.stuccoRose },
  taxi: { w:.87, end:2.155, axle:1.298, tyre:.342, waist:.91, height:1.51,
    back:[-1.56,-1.05], front:[1.023,.437], inset:.118, pillars:[-.248], paint:S.newsYellow },
  hatch: { w:.778, end:1.67, axle:1.113, tyre:.319, waist:.978, height:1.47,
    back:[-1.575,-1.351], front:[1.222,.709], inset:.081, pillars:[-.326], paint:S.copper },
  truck: { w:.923, end:2.229, axle:1.419, tyre:.371, waist:1.124, height:2.71, cab:2.072,
    back:[.572,.586], front:[2.132,1.89], inset:.038, pillars:[], paint:S.stuccoWhite },
  scooter: { w:.336, end:.959, axle:.622, tyre:.236, height:1.269, paint:S.umbrellaRed },
}

// Negative surface parameters below -3 select the City's car treatment.
const enamel = m => ({ ...m, floor:-11 }) // Fixed two-tone roof, stripe and cargo body.
const glass = { ...S.glassDark, floor:-5 }
const chrome = { ...S.metalGrey, floor:-6 }
const alloy = { ...S.trimWhite, floor:-9 }
const head = { ...S.lampHead, floor:-7 }
const tail = { ...S.lensRed, floor:-8 }
const dark = { ...S.trimBlack, floor:-10 }
const mix = (a,b,t) => a+(b-a)*t
const circle = (n, point) => Array.from({length:n},(_,i)=>point(i*TAU/n))
function join(f,m,a,b) {
  for (let i=0;i<a.length;i++) {
    const j = (i+1)%a.length
    f.face(m,a[i],a[j],b[j],b[i])
  }
}
function cap(f,m,loop,centre) {
  for (let i=0;i<loop.length;i++) f.face(m,loop[i],loop[(i+1)%loop.length],centre)
}

// Rounded rectangles in any local plane, including the raked glass.
function round(x,y,w,h,r,point) {
  const path = []
  for (const [i,u,v] of [[0,1,1],[1,-1,1],[2,-1,-1],[3,1,-1]]) {
    for (let j=0;j<=2;j++) {
      const t = (i+j/2)*Math.PI/2
      path.push(point(x+(w/2-r)*u+r*Math.cos(t),y+(h/2-r)*v+r*Math.sin(t)))
    }
  }
  return path
}

function wheel(f, { w,axle,tyre:r }, d, end, spokes, depth=.194) {
  const vertex = (angle,k,x) => [d*(w+x),r+r*k*Math.cos(angle),end*axle+r*k*Math.sin(angle)]
  const rim = (x,k) => circle(16,t=>vertex(t,k,x))
  let edge = rim(-depth,.84)
  cap(f,dark,edge,[d*(w-depth),r,end*axle])
  // A dark recess between the turned rim and raised star. Leave real gaps
  // between the spokes so neither side washes out to a white disc in sun.
  for (const [x,k,m] of [[-depth+.017,1,dark],[-.042,1,dark],[-.014,.91,S.trimBlack],
    [-.009,.675,dark],[-.002,.625,alloy],[-.006,.551,alloy],[-.039,.51,dark]]) {
    const next = rim(x,k)
    join(f,m,edge,next)
    edge = next
  }
  cap(f,dark,edge,[d*(w-.039),r,end*axle])
  for (let i=0;i<spokes;i++) {
    const a = i*TAU/spokes, delta = 1.13/spokes
    f.face(alloy,vertex(a-.36,.142,-.003),vertex(a+.36,.142,-.003),
      vertex(a+delta,.573,-.011),vertex(a-delta,.573,-.011))
  }
  cap(f,chrome,rim(.002,.235),[d*(w+.013),r,end*axle])
  cap(f,dark,circle(6,a=>vertex(a,.11,.014)),[d*(w+.014),r,end*axle])
}

// Body sides terminate on real wheel cutouts. Continue the rolled lip around
// each opening and return it inwards into a dark wheel tub.
function body(f,c,paint,kind) {
  const van = kind==='van', hatch = kind==='hatch', truck = kind==='truck'
  const { w, end, axle, tyre, waist } = c
  const zEnd = end-.153, sill = .224, shoulder = waist-.084
  const yAt = z => shoulder - Math.max(0,z-c.front[0])*(hatch?.02:.052)
  for (const d of sides) {
    const side = (z,y,x=0) => [d*(w+x),y,z]
    let start = -zEnd
    for (const e of sides) {
      const lip = tyre+.044, z = axle*e
      const arch = (i,x,r) => {
        const a = i*Math.PI/14
        return side(z-Math.cos(a)*r,tyre+Math.sin(a)*r,x)
      }
      for (let i=0;i<14;i++) {
        const a = arch(i,0,lip+.039), b = arch(i+1,0,lip+.039)
        const u = arch(i,.02,lip), v = arch(i+1,.02,lip)
        f.face(paint,a,b,side(b[2],yAt(b[2])),side(a[2],yAt(a[2])))
        f.face(paint,u,v,b,a)
        f.face(dark,u,v,arch(i+1,-.232,lip),arch(i,-.232,lip))
      }
      const finish = z-lip-.039
      f.face(paint,side(start,sill),side(finish,sill),side(finish,yAt(finish)),side(start,yAt(start)))
      for (const s of sides) {
        const out = z+s*(lip+.039), inside = z+s*lip
        f.face(paint,side(out,sill),side(out,tyre),side(inside,tyre,.02),side(inside,sill,.02))
      }
      start = z+lip+.039
    }
    f.face(paint,side(start,sill),side(zEnd,sill),side(zEnd,yAt(zEnd)),side(start,yAt(start)))
    f.box(dark,d*(w-.036),.216,0,.084,.074,2*(axle-tyre-.069))
    const strip = (m,y,h) => {
      const l = -zEnd+.055, r = zEnd-.055
      f.face(m,side(l,y,.005),side(l,y+h,.005),side(r,y+h,.005),side(r,y,.005))
    }
    strip(dark,shoulder-.022,.017)
    if (van) strip(enamel(S.trimCream),.699,.044)
    if (hatch) {
      f.box(dark,d*w,.448,0,.025,.086,1.39)
      strip(dark,.751,.036)
      strip(enamel(S.trimCream),.792,.021)
    }
    // Door skin, shut lines, sill and gaps between bonnet and wings.
    const frontDoor = truck?.705:van?.671:hatch?.708:.811
    const rearDoor = truck?.616:van?-.688:hatch?-.325:-.841
    const ink = (z,y,b,t) => {
      const k = .009/Math.hypot(b-z,t-y), dx = (y-t)*k, dy = (b-z)*k
      f.face(dark,side(z+dx,y+dy,.009),side(b+dx,t+dy,.009),side(b-dx,t-dy,.009),side(z-dx,y-dy,.009))
    }
    if (!truck) {
      for (const z of [...new Set([...c.pillars,rearDoor,frontDoor])]) ink(z,.288,z,shoulder)
      ink(rearDoor,.289,frontDoor,.289)
      ink(frontDoor,shoulder,c.front[0]-.119,shoulder)
    } else ink(.641,.274,.641,shoulder)
    const seam = (z,x) => [d*(w-x),yAt(z)+.09,z]
    const nose = c.front[0], lip = zEnd+.032
    if (lip>nose) f.face(dark,seam(nose,.122),seam(nose,.139),seam(lip,.148),seam(lip,.131))
    for (const z of truck?[.817]:[c.pillars.at(-1)+.16,...(hatch?[]:[van?-.557:-.748])]) {
      f.box(dark,d*(w+.005),shoulder-.081,z,.024,.057,.164)
      f.box(chrome,d*(w+.019),shoulder-.071,z,.023,.028,.144)
    }
  }
  f.box(dark,0,.358,0,2*w-.46,.337,end*2-.165)

  // One continuous shoulder and bonnet. Successive rails wrap the front
  // corners before turning down into the apron.
  const stations = [-zEnd,c.back[0],c.front[0],zEnd].filter(z=>Math.abs(z)<=zEnd)
  const rail = z => {
    const y = yAt(z)
    return [[-w,y,z],[-w+.023,y+.052,z],[-w+.08,y+.084,z],[0,y+.096,z],
      [w-.08,y+.084,z],[w-.023,y+.052,z],[w,y,z]]
  }
  for (let i=1;i<stations.length;i++) {
    const a=rail(stations[i-1]), b=rail(stations[i])
    for (let j=0;j<a.length-1;j++) f.face(paint,a[j],b[j],b[j+1],a[j+1])
  }
  for (const e of sides) {
    const a = rail(e*zEnd)
    const b = a.map(([x,y,z],i)=>[x*.926,y-.026,z+e*(Math.abs(i-3)===3?.088:.121)])
    const faceY = yAt(e*zEnd)-.021
    const front = b.map(([x],i)=>[x*.964,faceY,e*(end-(i===0||i===6?.039:0))])
    for (let i=0;i<a.length-1;i++) {
      f.face(paint,a[i],a[i+1],b[i+1],b[i])
      f.face(paint,b[i],b[i+1],front[i+1],front[i])
    }
    const rim = [a[0],b[0],...front,b.at(-1),a.at(-1)]
    const base = rim.map(([x,,z])=>[x,sill,z])
    for (let i=1;i<rim.length;i++) f.face(paint,rim[i-1],rim[i],base[i],base[i-1])
  }
}

function cabin(f,c,paint,kind) {
  const van = kind==='van', taxi = kind==='taxi', truck = kind==='truck'
  const { w,waist,back,front,inset,pillars } = c
  const height = c.cab ?? c.height
  const roof = van ? enamel(S.trimCream) : paint
  const width = t => w-.069-inset*t
  const level = t => mix(waist-.018,height-.092,t)
  const ring = (t,cut,y) => {
    const z = mix(...back,t)+cut, last = mix(...front,t)-cut
    return round(0,(z+last)/2,2*(width(t)-cut),last-z,.118,(x,z)=>[x,level(t)+y,z])
  }
  const belt = ring(0,0,0), top = ring(1,0,0)
  join(f,van?roof:paint,belt,top)
  let edge = top
  for (const [cut,dy] of [[.014,.043],[.06,.071],[.185,.084]]) {
    const next = ring(1,cut,dy)
    join(f,roof,edge,next)
    edge = next
  }
  cap(f,roof,edge,[0,height,(back[1]+front[1])/2])
  // Rubber gaskets, raked panes and wipers. Glass stays independent of the
  // lit-room shading on the shop windows.
  for (const d of sides) {
    const pane = (x,t,offset) => [x*width(t),level(t),mix(...(d>0?front:back),t)+d*offset]
    if (!truck || d>0) {
      // One optical plane, without the stepped reflections of a faceted pane.
      for (const [m,r,o] of [[dark,.878,.007],[glass,.826,.012]]) {
        cap(f,m,round(0,.5,2*r,r+.033,.073,(x,t)=>pane(x,t,o)),pane(0,.5,o))
      }
      for (const u of d>0 ? [-.72,.08] : [-.41]) f.pipe(dark,pane(u,.102,.027),pane(u+.633,.137,.028),.011,4)
    }
    const cuts = [back,...pillars.map(z=>[z,z-.015]),front]
    for (let i=1;i<cuts.length;i++) {
      const left = cuts[i-1], right = cuts[i]
      const point = (u,t,offset) => {
        const a = mix(...left,t)+(i===1?.14:.026), b = mix(...right,t)-(i===cuts.length-1?.141:.026)
        return [d*(width(t)+offset),level(t),mix(a,b,u)]
      }
      for (const [m,k,o] of [[dark,.977,.005],[glass,.882,.009]]) {
        const path = round(.5,.5,k,k-.05,.086,(u,t)=>point(u,t,o))
        cap(f,m,path,point(.5,.5,o))
      }
    }
    const z = front[0]-.321
    f.pipe(dark,[d*(w-.094),waist+.039,z],[d*(w+.118),waist+.133,z-.049],.032)
    const mirror = f.at(d*(w+.122),waist+.144,z-.043)
    const oval = (offset,k)=>round(0,0,.224*k,.127*k,.042,(x,y)=>[x,y,offset])
    join(mirror,paint,oval(-.057,1),oval(.031,.93))
    cap(mirror,paint,oval(.031,.93),[0,0,.065])
    cap(mirror,chrome,oval(-.057,1),[0,0,-.058])
  }
  if (taxi) {
    f.box(dark,0,height+.019,-.23,.618,.058,.206)
    f.box(head,0,height+.111,-.23,.564,.156,.174)
    for (let i=-2;i<=2;i++) f.box(dark,i*.094,height+.111,-.141,.052,.054,.007)
    for (const d of sides) {
      for (let i=-9;i<10;i++) f.box(dark,(w+.003)*d,.606+.038*(i%2===0?1:-1),i*.083,.009,.076,.083)
    }
  } else if (van) {
    for (const d of sides) {
      f.box(chrome,d*.51,height+.092,-.22,.043,.042,2.06)
      for (const z of [-1.13,.69]) f.box(dark,d*.51,height+.039,z,.067,.117,.082)
      f.box(dark,d*(w+.007),.766,-1.147,.019,.028,.764)
    }
    for (const z of [-1.13,-.52,.09,.69]) f.box(chrome,0,height+.117,z,1.16,.04,.064)
  } else if (!truck) {
    f.box(paint,0,height-.078,back[1]-.068,1.19,.056,.227)
    f.box(tail,0,height-.099,back[1]-.188,.62,.031,.018)
  }
}

function fascia(f,c,paint,front,kind) {
  const van = kind==='van', taxi = kind==='taxi', truck = kind==='truck', hatch = kind==='hatch'
  const { end,w } = c
  const g = f.at(0,0,front?end:-end,front?0:Math.PI)
  const badge = (m,x,y,z,width,h,r=.019) =>
    cap(g,m,round(x,y,width,h,r,(u,v)=>[u,v,z]),[x,y,z])
  const bumper = (z,y,h,width) => round(0,y,width,h,.059,(x,v)=>[x,v,z])
  const lower = bumper(-.18,.358,.266,2*w-.027), belt = bumper(.046,.358,.228,2*w-.076)
  const lip = bumper(.092,.367,.168,2*w-.167)
  join(g,paint,lower,belt)
  join(g,taxi?chrome:paint,belt,lip)
  cap(g,van?dark:paint,lip,[0,.367,.092])
  badge(dark,0,.492,.009,1.64*w,.021,.006)
  if (front) {
    badge(dark,0,c.waist-(taxi?.146:.121),.011,1.62*w,.018,.006)
    badge(dark,0,.36,.098,w*1.47,.123,.048)
    for (const y of [.339,.384]) badge(S.pitGrate,0,y,.1,w*1.34,.013,.004)
    if (van) {
      for (let i=-5;i<=5;i++) badge(dark,.042*i,.839,.013,.017,.046,.006)
    } else if (!taxi) {
      badge(dark,0,.694,.018,w*1.76,.257,.024)
      for (let i=-2;i<=2;i++) badge(S.pitGrate,0,.7+i*.038,.023,truck?.846:.589,.016,.005)
      if (truck) for (let i=-1;i<=1;i++) badge(dark,0,.912+i*.04,.014,.862,.022,.008)
    }
    if (taxi || van) {
      badge(dark,0,.636,.006,van?.588:.749,van?.129:.203)
      for (let i=-1;i<=1;i++) badge(chrome,0,.636+i*(van?.037:.061),.013,van?.532:.684,.012,.004)
    }
  } else {
    badge(dark,0,.769,.005,1.21,.012,.004)
    for (const d of sides) badge(dark,d*.384,.619,.007,.012,.291,.004)
    badge(dark,0,.673,.006,.32,.049)
    badge(chrome,0,.681,.012,.256,.016,.006)
    for (const x of [-.61,.61]) badge(tail,x,.355,.099,.131,.037,.012)
    g.pipe(dark,[-.469,.191,-.243],[-.469,.191,.076],.048,10,true)
  }
  badge(dark,0,.411,.11,.394,.182)
  badge(van?S.markYellow:S.markWhite,0,.411,.115,.372,.158)
  for (let i=-2;i<=2;i++) badge(S.signNavy,.055*i,.401,.12,.03,.068,.006)
  for (const d of sides) {
    const x = d*(w-.254)
    if (front && van) {
      const y = .689, r = .135
      const lens = (k,z) => circle(18,t=>[x+r*k*Math.cos(t),y+r*k*Math.sin(t),z])
      join(g,dark,lens(1.1,-.035),lens(1.08,.025))
      join(g,chrome,lens(1.08,.025),lens(.893,.041))
      join(g,glass,lens(.893,.041),lens(.739,.044))
      cap(g,head,lens(.739,.044),[x,y,.072])
      badge(S.newsYellow,x,.513,.031,.119,.036,.015)
      badge(S.trimWhite,x-.023,.025+y,.071,.049,.023,.009)
    } else {
      const width = van?.245:.364, y = front && !taxi?.692:.63
      badge(dark,x,y,.024,width,.204,.024)
      badge(front?head:tail,x,y,.027,width-.046,.143,.014)
      if (!hatch) badge(front?dark:S.lampHead,x-.043*d,y,.032,.023,.145,.007)
      badge(S.newsYellow,x+d*(width/2-.061),y,.034,.055,.142,.009)
      if (hatch) badge(chrome,x,.523,.034,.19,.022,.009)
    }
  }
}

export function buildVehicle(kind) {
  const f = kit(), c = designs[kind], paint = { ...c.paint, floor:-4 }
  if (kind==='scooter') scooter(f,c,paint)
  else {
    body(f,c,paint,kind)
    cabin(f,c,paint,kind)
    for (const front of [true,false]) fascia(f,c,paint,front,kind)
    if (kind==='truck') cargo(f)
  }
  // Keep the rims in the same draw call. Mark only the wheel vertices
  // with their local hub so a single instance angle rolls all four.
  const firstWheel = f.vertices
  for (const d of sides) for (const e of sides) {
    if (kind==='scooter') wheel(f,{...c,w:.061},d,e,5,.061)
    else wheel(f,c,d,e,kind==='hatch'?5:kind==='van'?6:8)
  }
  const data = f.finish(), hub = new Float32Array(f.vertices*2)
  for (let i=firstWheel;i<f.vertices;i++) {
    hub[2*i] = c.tyre
    hub[2*i+1] = Math.sign(data.position[3*i+2])*c.axle
  }
  return { ...data,hub }
}

// Street-level review of the live instances, with normal palette controls.
export const trafficViews = {
  hill:{eye:[-4.94,road(6)+1.42,6.89],aim:[-12.3,road(6)+1.08,5.47],fov:48},
  quay:{eye:[-14.33,low+1.38,bay+.17],aim:[-6.71,low+1.23,bay-2.84],fov:41},
  downtown:{eye:[-54.81,high+1.34,city+.01],aim:[-63.22,high+1.17,city+.96],fov:45},
  marina:{eye:[-89.03,low+1.49,bay-.66],aim:[-98.28,low+1.38,bay+2.1],fov:47},
}

export function lineup(study) {
  if (study==='pair') {
    const x = -20.4, z = bay-1.89
    const spot = dx => ({ x:x+dx, y:low,z,yaw:dx<0?-.33:.29,pitch:0 })
    return {
      hero:spot(10),
      cars:[['van',spot(-1.93)],['hatch',spot(1.94)]],
      rig:{eye:[x,low+1.62,z+6.34],aim:[x,low+.955,z],fov:42},
    }
  }
  const rear = study==='rear'
  const x = -20.4, z = bay-1.89
  const spot = (i,yaw) => ({ x:x+3.66*i,y:low,z,yaw:yaw+(rear?Math.PI:0),pitch:0 })
  return {
    hero:spot(-.305,.552),
    cars:[['truck',spot(-2.287,.48)],['van',spot(-1.197,-.084)],['taxi',spot(.672,.32)],
      ['hatch',spot(1.837,-.162)],['scooter',spot(2.913,.587)]],
    rig:{eye:[x,low+2.16,z+8.84],aim:[x,low+1.07,z],fov:74},
  }
}

// Ribbed insulated body with a recessed double door and external locking rods.
function cargo(f) {
  const wall = enamel(S.stuccoCream)
  f.box(wall,0,1.881,-.826,1.832,1.607,2.662)
  for (const d of sides) {
    const side = f.at(d*.919,0,-.826,d*Math.PI/2)
    side.box(S.trimGreen,0,1.434,0,2.661,.393,.018)
    side.box(S.newsYellow,0,1.671,0,2.661,.045,.018)
    for (let j=-8;j<=8;j++) side.box(S.concreteWarm,j*.146,2.179,.004,.026,.92,.016)
    for (const j of sides) {
      side.box(chrome,j*1.304,1.88,0,.069,1.66,.062)
      side.box(S.newsYellow,j*1.237,1.154,.032,.087,.046,.022)
    }
    for (const y of [1.105,2.67]) side.box(chrome,0,y,.017,2.62,.073,.054)
    const door = f.at(.44*d,1.885,-2.166,Math.PI)
    door.box(dark,0,0,0,.88,1.555,.023)
    door.box(S.stuccoWhite,0,0,.016,.839,1.488,.025)
    for (const y of [-.58,0,.58]) door.box(chrome,-.36*d,y,.058,.168,.092,.062)
    door.box(chrome,.235*d,0,.066,.049,1.525,.036)
    door.box(dark,.136*d,-.293,.087,.263,.063,.044)
    door.box(tail,-.317*d,.678,.067,.13,.052,.041)
  }
}

function scooter(f,c,paint) {
  // The front shield folds back over a step-through footboard. Narrow
  // split rims straddle the same axle, with fork links out to both faces.
  for (const d of sides) {
    const rod = (m,x,y,z,h,b,r) => f.pipe(m,[d*x,y,z],[d*x,h,b],r,8)
    rod(chrome,.089,.23,.622,.981,.363,.028)
    rod(dark,.089,.228,.621,.414,.558,.044)
    rod(chrome,.092,.236,-.622,.246,-.133,.033)
    rod(chrome,.13,.297,-.573,.609,-.332,.028)
    rod(dark,.162,.972,.368,1.208,.425,.012)
    f.pipe(dark,[d*.172,1.211,.408],[d*.172,1.211,.453],.061,12,true)
    f.pipe(chrome,[d*.172,1.211,.408],[d*.172,1.211,.4],.052,12,true)
    f.pipe(dark,[0,.993,.39],[d*.343,.99,.27],.023)
    f.pipe(dark,[d*.246,.99,.299],[d*.356,.99,.261],.036,8,true)
    f.box(S.newsYellow,.173*d,.86,.462,.069,.057,.061)
    f.box(S.newsYellow,.154*d,.612,-.83,.063,.054,.083)
    for (let j=0;j<4;j++) f.box(dark,d*.208,.459,-.429+.057*j,.014,.094,.018)
  }
  // Sections across the pressed shell, including the rising leg shield.
  const ring = (z,y,w,h) => round(0,y,w,h,Math.min(.063,h*.41),(x,v)=>[x,v,z])
  const shell = (m,profiles) => {
    const sections = profiles.map(p=>ring(...p))
    for (let i=1;i<sections.length;i++) join(f,m,sections[i-1],sections[i])
    for (const i of [0,sections.length-1]) cap(f,m,sections[i],[0,profiles[i][1],profiles[i][0]])
  }
  shell(paint,[[-.847,.589,.296,.106],[-.731,.545,.387,.24],[-.48,.483,.415,.381],
    [-.214,.471,.383,.426],[-.111,.313,.321,.155],[.192,.276,.325,.106],[.331,.426,.391,.412],[.446,.65,.423,.539],[.483,.847,.311,.147]])
  shell(dark,[[-.751,.721,.31,.102],[-.62,.72,.391,.163],[-.24,.719,.362,.129],[-.14,.687,.308,.079]])
  shell(paint,[[.423,.44,.18,.073],[.6,.505,.21,.097],[.76,.481,.18,.081],[.856,.406,.137,.048]])
  f.box(S.pitGrate,0,.331,.054,.329,.042,.328)
  f.box(tail,0,.616,-.849,.189,.081,.06)
  f.box(dark,0,.5,-.822,.208,.159,.03)
  f.box(S.markYellow,0,.501,-.84,.181,.123,.019)
  for (let j=-1;j<=1;j++) f.box(dark,.039*j,.495,-.854,.019,.061,.009)
  f.pipe(chrome,[0,.986,.286],[0,.986,.481],.119,16,true)
  f.pipe(dark,[0,.986,.48],[0,.986,.498],.103,16,true)
  f.pipe(head,[0,.986,.498],[0,.986,.515],.087,16,true)
  f.pipe(glass,[0,1.012,.317],[0,1.024,.286],.056,12,true)
  f.pipe(chrome,[.156,.254,-.31],[.156,.233,-.808],.058,10,true)
}
