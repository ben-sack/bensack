// Original traffic studies. Metres, +Z nose, Y up, contact below the axle
// midpoint, as on the GLB. Cabin stations run from sill to roof in side view.
import { SURFACES as S } from '../graphite-city/surfaces.mjs'
import { kit, sides, TAU } from './kit.mjs'
import { low, bay } from './route.mjs'

export const designs = {
  van: { w:.743, end:1.66, axle:1.095, tyre:.274, waist:.984, height:1.89,
    back:[-1.589,-1.49], front:[1.458,1.142], inset:.043, pillars:[-.743,.362], paint:S.stuccoRose },
  taxi: { w:.87, end:2.155, axle:1.298, tyre:.315, waist:.91, height:1.51,
    back:[-1.56,-1.05], front:[1.023,.437], inset:.118, pillars:[-.248], paint:S.newsYellow },
  hatch: { w:.812, end:1.827, axle:1.145, tyre:.303, waist:.926, height:1.536,
    back:[-1.754,-1.253], front:[1.148,.372], inset:.128, pillars:[-.366], paint:S.copper },
}

// Negative surface parameters below -3 select the City's car treatment.
const enamel = m => ({ ...m, floor:-4 })
const glass = { ...S.glassDark, floor:-5 }
const chrome = { ...S.metalGrey, floor:-6 }
const alloy = { ...S.trimWhite, floor:-9 }
const head = { ...S.lampHead, floor:-7 }
const tail = { ...S.lensRed, floor:-8 }
const dark = S.trimBlack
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
    for (let j=0;j<=3;j++) {
      const t = (i+j/3)*Math.PI/2
      path.push(point(x+(w/2-r)*u+r*Math.cos(t),y+(h/2-r)*v+r*Math.sin(t)))
    }
  }
  return path
}

function wheel(f, { w,axle,tyre:r }, d, end, taxi) {
  const rim = (x,k) => circle(20,t=>[d*(w+x),r+r*k*Math.cos(t),end*axle+r*k*Math.sin(t)])
  let edge = rim(-.212,.85)
  cap(f,dark,edge,[d*(w-.212),r,end*axle])
  // Tread, rolled sidewall, recessed steel wheel and a bright turned lip.
  for (const [x,k,m] of [[-.191,1,dark],[-.056,1,dark],[-.024,.93,dark],[-.016,.81,dark],
    [-.019,.655,dark],[-.01,.632,alloy],[-.013,.562,alloy],[-.043,.5,S.pitGrate],[-.027,.3,alloy]]) {
    const next = rim(x,k)
    join(f,m,edge,next)
    edge = next
  }
  cap(f,alloy,edge,[d*(w-.006),r,end*axle])
  for (let i=0;i<(taxi?10:6);i++) {
    const t = i*TAU/(taxi?10:6)
    const spoke = (angle,k,x) => [d*(w+x),r+r*k*Math.cos(angle),end*axle+r*k*Math.sin(angle)]
    f.face(alloy,spoke(t-.126,.29,-.023),spoke(t+.126,.29,-.023),
      spoke(t+.096,.565,-.012),spoke(t-.096,.565,-.012))
  }
}

// Body sides terminate on real wheel cutouts. Continue the rolled lip around
// each opening and return it inwards into a dark wheel tub.
function body(f,c,paint,van,hatch) {
  const { w, end, axle, tyre, waist } = c
  const zEnd = end-.153, sill = .224, shoulder = waist-.084
  const yAt = z => shoulder - Math.max(0,z-c.front[0])*(hatch?.153:.052)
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
      wheel(f,c,d,e,!hatch && !van)
    }
    f.face(paint,side(start,sill),side(zEnd,sill),side(zEnd,yAt(zEnd)),side(start,yAt(start)))
    f.box(dark,d*(w-.036),.216,0,.084,.074,2*(axle-tyre-.069))
    const strip = (m,y,h) => {
      const l = -zEnd+.055, r = zEnd-.055
      f.face(m,side(l,y,.005),side(l,y+h,.005),side(r,y+h,.005),side(r,y,.005))
    }
    if (van) strip(enamel(S.trimCream),.704,.045)
    if (hatch) f.box(dark,d*w,.364,0,.025,.058,1.43)
    // Coachline and door shut lines below the windows.
    for (const z of [...c.pillars, c.front[0]-.12]) {
      const bottom = z>axle-tyre-.08 ? tyre*2+.069 : sill
      f.face(dark,side(z,bottom,.004),side(z+.012,bottom,.004),side(z+.012,shoulder,.004),side(z,shoulder,.004))
    }
    for (const z of [c.pillars.at(-1)+.16,...(hatch?[]:[van?-.557:-.874])]) {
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

function cabin(f,c,paint,van,taxi) {
  const { w,waist,height,back,front,inset,pillars } = c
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
    cap(f,dark,round(0,.5,1.73,.905,.081,(x,t)=>pane(x,t,.005)),pane(0,.5,.005))
    const screen = (i,s) => {
      const u = (i-5)/5, v = Math.abs(u)
      return pane(u*.831,.5+s*(.435-.042*v**8),.011+.045*(1-u*u))
    }
    for (let i=0;i<10;i++) f.face(glass,screen(i,-1),screen(i,1),screen(i+1,1),screen(i+1,-1))
    for (const u of d>0 ? [-.72,.08] : [-.41]) f.pipe(dark,pane(u,.102,.065),pane(u+.633,.137,.067),.011,4)
    const cuts = [back,...pillars.map(z=>[z,z-.015]),front]
    for (let i=1;i<cuts.length;i++) {
      const left = cuts[i-1], right = cuts[i]
      const point = (u,t,offset) => {
        const a = mix(...left,t)+(i===1?.14:.026), b = mix(...right,t)-(i===cuts.length-1?.141:.026)
        return [d*(width(t)+offset),level(t),mix(a,b,u)]
      }
      for (const [m,k,o] of [[dark,.962,.005],[glass,.901,.009]]) {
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
  } else {
    f.box(paint,0,height-.078,back[1]-.068,1.19,.056,.227)
    f.box(tail,0,height-.099,back[1]-.188,.62,.031,.018)
  }
}

function fascia(f,c,paint,front,van,taxi) {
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
  if (front) {
    badge(dark,0,.36,.098,w*1.47,.123,.048)
    for (const y of [.339,.384]) badge(S.pitGrate,0,y,.1,w*1.34,.013,.004)
    if (van) {
      for (let i=-6;i<=6;i++) badge(dark,.042*i,.839,.013,.017,.046,.006)
    } else if (!taxi) {
      badge(dark,0,.537,.018,.72,.103,.049)
      badge(S.pitGrate,0,.562,.021,.632,.021,.009)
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
    if (front && !taxi) {
      const y = van?.689:.613, r = van?.135:.121
      const lens = (k,z) => circle(18,t=>[x+r*k*Math.cos(t),y+r*k*Math.sin(t),z])
      join(g,dark,lens(1.1,-.035),lens(1.08,.025))
      join(g,chrome,lens(1.08,.025),lens(.893,.041))
      join(g,glass,lens(.893,.041),lens(.739,.044))
      cap(g,head,lens(.739,.044),[x,y,.072])
      badge(S.newsYellow,x,.513,.031,.119,.036,.015)
      badge(S.trimWhite,x-.023,.025+y,.071,.049,.023,.009)
    } else {
      const width = taxi?.354:.245
      badge(dark,x,.63,.017,width,.18,.044)
      badge(front?head:tail,x,.63,.024,width-.035,.126,.027)
      badge(front?chrome:S.lampHead,x-.043*d,.63,.029,.032,.12,.009)
      badge(S.newsYellow,x+d*(width/2-.05),.63,.029,.054,.112,.015)
    }
  }
}

export function buildVehicle(kind) {
  const f = kit(), c = designs[kind], paint = enamel(c.paint)
  const van = kind==='van', taxi = kind==='taxi'
  body(f,c,paint,van,kind==='hatch')
  cabin(f,c,paint,van,taxi)
  for (const front of [true,false]) fascia(f,c,paint,front,van,taxi)
  return f.finish()
}

export function lineup(rear) {
  const x = -20.4, z = bay-1.89
  const spot = (i,yaw) => ({ x:x+3.66*i,y:low,z,yaw:yaw+(rear?Math.PI:0),pitch:0 })
  return {
    hero:spot(-.49,.66),
    cars:[['van',spot(-1.5,-.054)],['taxi',spot(.43,.544)],['hatch',spot(1.54,-.013)]],
    rig:{eye:[x,low+2.34,z+8.93],aim:[x,low+1.07,z],fov:51},
  }
}
