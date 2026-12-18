// A ground-level subset of Home for the coast lab. Times are seconds on
// the view's clock, positions are CSS pixels relative to the driftwood.
import { coastalObjects, logGeometry } from '../world/coastal.mjs'
import { supportedSceneGeometry, supportedPlan, SUPPORTED_ASCENT_RATE } from '../world/supported-traversal.mjs'
import { ReadingCadence } from '../world/reading-cadence.mjs'
import { readingAnimations } from '../world/quiet-activities.mjs'
import { mulberry32 } from '../graphite-city/rng.mjs'
import { between, blend } from './coast-route.mjs'

// On narrow screens, leave room to walk and park at the native site scale.
export const logX = width=>Math.min(coastalObjects[0][1]*width/900,Math.max(87,width-282))
// Keep the span between the log and the incoming front bumper clear.
const parking = width=>Math.min(width-98-logX(width),218,Math.max(183,width*.605-logX(width)))
const scale = .5, dogScale = 32/156
const duration = clip=>clip.frames.length/clip.fps
const frameAt = (clip,t)=>clip.frames[clip.loop ? Math.floor(t*clip.fps)%clip.frames.length :
  Math.min(clip.frames.length-1,Math.floor(t*clip.fps))]

function timeline() {
  const parts = []
  let end = 0
  function add(kind,length,pose) {
    if (length<=0) return
    parts.push({kind,start:end,end:end+length,pose})
    end += length
  }
  function at(t) {
    const part = parts.find(p=>t<p.end) ?? parts.at(-1)
    const age = Math.max(0,Math.min(part.end,t)-part.start)
    return {kind:part.kind,...part.pose(age),age,left:part.end-t}
  }
  return {add,at,get end(){return end},parts}
}

function dogLife(manifest,width) {
  const a = manifest.animations, line = timeline()
  const speed = dogScale*a.walk.stride*a.walk.fps/a.walk.frames.length
  const home = -Math.min(126,width*.086), far = home-Math.min(90,width*.102)
  function clip(name,x,dir,len=duration(a[name]),to=x) {
    line.add(name,len,t=>({x:blend(x,to,t/len),y:0,dir,id:frameAt(a[name],t),sheet:'dog'}))
  }
  clip('idle',home,1,6.2)
  clip('walk',home,-1,(home-far)/speed,far)
  clip('idle',far,-1,2.7)
  clip('sitDown',far,-1)
  clip('sit',far,-1,8.3)
  clip('lieDown',far,-1)
  clip('sleep',far,-1,37)
  clip('wake',far,-1)
  clip('walk',far,1,(home-far)/speed,home)
  clip('wag',home,1,1.5)
  return time=>line.at(time%line.end)
}

export function shoreLife({graphite,dog,sea,traversal,up,down},width,from) {
  const a = graphite.animations, b = readingAnimations(traversal)
  const speed = a.walk.stride*scale*a.walk.fps/a.walk.frames.length
  const log = [...coastalObjects[0]]
  log[1] = log[2] = 0
  const support = supportedSceneGeometry(logGeometry(log,0,sea.driftwood),scale,{stockDriftwood:true})
  const climb = supportedPlan('up',support,-1,scale,0,{manifest:up})
  const descent = supportedPlan('down',support,1,scale,0,{manifest:down})
  const floor = (line,x,dir,hold)=>line.add('standing',hold,t=>({x,y:0,dir,sheet:'graphite',id:frameAt(a.idle,t)}))
  function walk(line,x,to) {
    const dir = Math.sign(to-x)
    line.add('walking',Math.abs(to-x)/speed,t=>({x:x+dir*t*speed,y:0,dir,sheet:'graphite',
      id:frameAt(a.walk,t)}))
  }
  function traverse(line,plan) {
    const rate = plan===climb ? SUPPORTED_ASCENT_RATE : 1
    line.add(plan.kind,plan.duration/rate,t=>{
      let age = t*rate
      const frame = plan.frames.find(f=>(age-=f.duration)<0) ?? plan.frames.at(-1)
      return {...plan.origin,dir:plan.dir,sheet:plan.kind,id:frame.frame}
    })
  }
  function perch(line,name) {
    const clip = a[name] ?? b[name]
    line.add(name,duration(clip),t=>({...climb.end,dir:-1,sheet:a[name]?'graphite':'traversal',id:frameAt(clip,t)}))
  }
  const random = mulberry32(731)
  function read(line,seconds) {
    const cadence = new ReadingCadence({random})
    for (let left=seconds;left>0;) {
      const id = cadence.frame, hold = Math.min(left,cadence.current.duration)
      line.add('reading',hold,()=>({...climb.end,dir:-1,sheet:'traversal',id}))
      left -= hold
      cadence.tick(hold)
    }
  }
  const loop = timeline(), andy = dogLife(dog,width)
  const right = Math.max(18,parking(width)-112)
  const middle = blend(climb.start.x,right,.42)
  for (let i=0;i<3;i++) {
    floor(loop,right,1,6+random()*9)
    walk(loop,right,middle)
    floor(loop,middle,-1,3+random()*8)
    walk(loop,middle,climb.start.x)
    traverse(loop,climb)
    perch(loop,'ledgeSitDown')
    if (i===1) perch(loop,'ledgeDangle')
    else {
      read(loop,32+random()*44)
      perch(loop,'readPutAway')
    }
    perch(loop,'ledgeStandUp')
    traverse(loop,descent)
    walk(loop,descent.end.x,right)
  }
  const start = loop.parts.find(p=>p.kind===from && (from!=='walking' || p.pose(0).dir===1))
  const phase = start ? start.start+Math.min(.26,(start.end-start.start)*.5) : 0
  const ben = t=>loop.at((phase+t)%loop.end)
  // Finish only the owned action. Holding a book is interruptible, but
  // putting it away, rising and the supported steps are indivisible clips.
  function leave(time,door) {
    const here = ben(time), exit = timeline()
    const finish = ()=>exit.add(here.kind,here.left,t=>ben(time+t))
    let x = here.x
    if (here.kind==='walking' || here.kind==='standing') {
      const pause = Math.min(here.left,here.kind==='walking' ? .32 : .52)
      exit.add(here.kind,pause,t=>ben(time+t))
      x = here.kind==='walking' ? here.x+here.dir*pause*speed : here.x
    } else if (here.kind==='down') {
      finish()
      x = descent.end.x
    } else {
      if (here.kind==='up') {
        finish()
        floorOnLog(exit,.2)
      } else {
        if (here.kind==='reading') {
          exit.add('reading',.18,()=>here)
          perch(exit,'readPutAway')
        } else finish()
        if (here.kind!=='ledgeStandUp') perch(exit,'ledgeStandUp')
      }
      traverse(exit,descent)
      x = descent.end.x
    }
    const dir = door>x ? 1 : -1
    const wait = Math.max(0,2.35-exit.end)
    floor(exit,x,dir,wait)
    walk(exit,x,door)
    floor(exit,door,-1,.17)
    return exit
  }
  function floorOnLog(line,len) {
    line.add('onLog',len,()=>({...climb.end,dir:1,sheet:'graphite',id:'stand'}))
  }
  return {ben,andy,leave,parts:loop.parts,cycle:loop.end}
}

// The door and seated poses are sampled at their authored durations.
// Shorten only the final parked hold and the engine's idle interval.
export function cue(life,time,width,M,T) {
  const stop = parking(width)
  const door = stop+(T.first.origin[0]+M.walk.groundAnchor[0]-171)*M.siteScale
  const exit = life.leave(time,door)
  const approach = exit.end-T.walkMs/1000
  const ignition = approach+T.last.start/1000+.09
  const start = ignition+1.22
  const arrival = width+112-logX(width)-stop
  return { time,stop,door,exit,approach,ignition,start,arrival,
    cues:{enter:approach*1000+T.enter,close:approach*1000+T.close} }
}

export function arrivalAt(distance,time) {
  if (time>=2.53) return {gap:0,distance,pitch:0,heave:0}
  const u = Math.min(1,time/2.32)
  const gap = distance*(1-2*u+2*u**3-u**4)
  const brake = between(time,.86,1.8)*(1-between(time,2.02,2.43))
  const settle = Math.sin((time-2.08)*21)*between(time,1.98,2.15)*(1-between(time,2.15,2.53))
  return {gap,distance:distance-gap,pitch:.018*brake+.009*settle,heave:-.014*brake+.012*settle}
}
