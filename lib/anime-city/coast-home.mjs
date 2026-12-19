// A ground-level subset of Home for the coast lab. Times are seconds on
// the view's clock, positions are CSS pixels relative to the log or boulder.
import { coastalObjects, coastalScene, logGeometry } from '../world/coastal.mjs'
import { projection } from '../world/projection.mjs'
import { composeScenery } from '../world/composition.mjs'
import { supportedSceneGeometry, supportedPlan, SUPPORTED_ASCENT_RATE } from '../world/supported-traversal.mjs'
import { ReadingCadence } from '../world/reading-cadence.mjs'
import { readingAnimations } from '../world/quiet-activities.mjs'
import { departureTimeline } from '../between-worlds/departure.mjs'
import { mulberry32 } from '../graphite-city/rng.mjs'
import { DOOR } from '../graphite-sound/model.mjs'
import { between, blend, coastAt, swap, travelTime } from './coast-route.mjs'

// Start at Home's stock positions. On narrow screens only, track the
// foreground during the arrival to leave room for the door at native scale.
export function shoreLayout(view,live=null) {
  if (live && !live.alpine) {
    // Home's own composed scenery, in Home's world coordinates. The beach
    // anchor puts Ben at the approved standing spot once braking ends.
    const x = view.x+live.ben.x-homeX(view.width,false)
    return { props:[...live.ground,...live.rocks], x, pan:logX(view.width)-x }
  }
  const ground = composeScenery(coastalScene,'coastal',view).ground
  const objects = coastalObjects.map(([name,x,...rest])=>[
    name,Math.max(view.minX+75,Math.min(view.maxX-75,view.sceneryX(x))),...rest,
  ])
  const x = view.x+objects[0][1]
  return { props:[...ground,...objects], x, pan:logX(view.width)-x }
}

export const logX = width=>Math.min(coastalObjects[0][1]*width/900,Math.max(87,width-282))
// Reserve enough room beyond the last stroll for the door and rear bumper.
const strollLimit = width=>Math.min(width-98-logX(width),218,Math.max(183,width*.605-logX(width)))-112
const scale = .5, dogScale = 32/156
export const brakeTime = 1.56
// Compress the established 2.32 s stop, including its suspension and sand.
export const brakeScale = brakeTime/2.32
const seatedRate = 1.75, exitRate = 1.4, walkRate = 1.25
const duration = clip=>clip.frames.length/clip.fps
const frameAt = (clip,t)=>clip.frames[clip.loop ? Math.floor(t*clip.fps)%clip.frames.length :
  Math.min(clip.frames.length-1,Math.floor(t*clip.fps))]

// Ben's approved standing spot, relative to the log (or the boulder,
// mirrored, in the forest).
export const homeX = (width,alpine)=>alpine ? alpineX(width)+18-width*.55 : Math.max(18,strollLimit(width))

// A live Home hand-over: where the stage anchor (log or boulder) sits on
// screen before braking, so Ben stands at homeX relative to it. The arrival
// pan then carries the scenery to the approved composition.
export function liveAnchor(width,live,viewX) {
  const ben = viewX+live.ben.x
  return live.alpine ? ben+homeX(width,true) : ben-homeX(width,false)
}

// Andy's live state continues in the coast with the same atlas clips.
// Movement ends in a stand; a sit or lie keeps its own clock.
function liveDog(a,andy) {
  const line = timeline(), {x,dir,state} = andy
  const hold = 1e4
  const clip = (name,len,from=0)=>line.add(name,len,t=>({x,y:0,dir,id:frameAt(a[name],from+t),sheet:'dog'}))
  const rest = Math.max(0,andy.elapsed||0)
  if (state==='sitDown') { clip('sitDown',Math.max(0,duration(a.sitDown)-rest),rest); clip('sit',hold) }
  else if (state==='sit') clip('sit',hold,rest)
  else if (state==='lieDown') { clip('lieDown',Math.max(0,duration(a.lieDown)-rest),rest); clip('sleep',hold) }
  else if (state==='sleep') clip('sleep',hold,rest)
  else if (state==='wake') { clip('wake',Math.max(0,duration(a.wake)-rest),rest); clip('idle',hold) }
  else clip('idle',hold,state==='idle' ? rest : 0)
  return t=>line.at(Math.min(t,line.end))
}

function timeline() {
  const parts = []
  let end = 0
  function add(kind,length,pose,rate=1) {
    if (length<=0) return
    const start = end
    end += length/rate
    parts.push({kind,start,end,pose:t=>pose(t*rate)})
  }
  function at(t) {
    const part = parts.find(p=>t<p.end) ?? parts.at(-1)
    const age = Math.max(0,Math.min(part.end,t)-part.start)
    return {kind:part.kind,...part.pose(age),age,left:part.end-t}
  }
  return {add,at,get end(){return end},parts}
}

function dogLife(manifest,width,alpine,live=null) {
  const a = manifest.animations, line = timeline()
  const speed = dogScale*a.walk.stride*a.walk.fps/a.walk.frames.length
  // Stay on the far side of both pickup spots, even when Ben walks
  // all the way back to the boulder before Explore.
  const home = alpine ? -37 : -Math.min(126,width*.086)
  const far = home-Math.min(90,width*.102,alpine ? width-alpineX(width)-65 : Infinity)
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
  let andy = time=>line.at(time%line.end)

  // Only an explicit Explore recruits Andy. Keep her own clock running
  // until Ben is about to walk, including any transition in progress.
  function board(time,walk,stop,closed) {
    const ride = timeline()
    const call = walk-.6
    ride.add('ambient',call,t=>andy(time+t))
    const here = andy(time+call), {x,dir,kind} = here
    const pose = (name,t,facing=dir)=>({sheet:'dog',id:frameAt(a[name],t),x,y:0,dir:facing})
    if (['sitDown','lieDown','wake'].includes(kind))
      ride.add(kind,here.left,t=>pose(kind,here.age+t))
    const rise = kind==='sitDown' || kind==='sit' ? 'standUp' :
      kind==='lieDown' || kind==='sleep' ? 'wake' : null
    if (rise) ride.add(rise,duration(a[rise]),t=>pose(rise,t))

    // Follow at the atlas stride. If she's waking at the far end of
    // the beach, shorten the gait period to catch the open door.
    const launch = stop-99, distance = launch-x, flight = .72
    const latest = closed-.26-flight
    const trot = distance/(dogScale*a.trot.stride)*duration(a.trot)
    // Never lead Ben. On a small beach wait a little longer so the leap
    // still coincides with the reach for the door.
    const begin = Math.max(ride.end,walk+.1,walk+2.66-trot,Math.min(walk+1.3,latest-trot))
    ride.add('idle',begin-ride.end,t=>pose('idle',t,1))
    ride.add('trot',trot,t=>({...pose('trot',t,1),x:blend(x,launch,t/trot)}),
      Math.max(1,trot/(latest-begin)))
    // Take off just ahead of the nose, clear the bonnet and land
    // behind the passenger door. The car draws over the entire arc.
    ride.add('leap',flight,t=>{
      const u = t/flight
      return {...pose('leap',t,1),x:blend(launch,stop+4,u),y:-11*u-4*39*u*(1-u)}
    })
    return {parts:ride.parts,end:ride.end,at:t=>t<ride.end ? ride.at(t) : null}
  }
  if (live) andy = liveDog(a,live.andy)
  return {andy,board}
}

// The stock alpine boulder uses the same supported clips as the log.
export function alpineX(width) {
  const view = projection(width,0)
  return view.x+Math.max(view.minX+75,Math.min(view.maxX-75,view.sceneryX(769)))
}

export function alpineBoulder(x,y,supported) {
  const rock = {kind:'boulder',art:['boulder',x,y,24,.87,0],
    x:x-21.6,w:43.2,y:y-24,bottom:y,seatable:true}
  return supported ? supportedSceneGeometry(rock,scale) : rock
}

export function pickupX(width,stop,alpine,base=alpineX(width)) {
  if (!alpine) return logX(width)
  // The alpine drawing faces right. Leave the bonnet a clear run across
  // the frame, including when Ben starts out on the far-right boulder.
  const parked = Math.max(98,Math.min(width*.39,base-stop))
  return parked+stop
}

export function shoreLife({graphite,dog,sea,traversal,up,down,expression},width,from,alpine=false) {
  const a = graphite.animations, b = readingAnimations(traversal)
  const speed = a.walk.stride*scale*a.walk.fps/a.walk.frames.length
  const log = [...coastalObjects[0]]
  log[1] = log[2] = 0
  const support = alpine
    ? alpineBoulder(0,0,true)
    : supportedSceneGeometry(logGeometry(log,0,sea.driftwood),scale,{stockDriftwood:true})
  const climb = supportedPlan('up',support,-1,scale,0,{manifest:up})
  const descent = supportedPlan('down',support,1,scale,0,{manifest:down})
  const floor = (line,x,dir,hold)=>line.add('standing',hold,t=>({x,y:0,dir,sheet:'graphite',id:frameAt(a.idle,t)}))
  function walk(line,x,to,rate=1) {
    const dir = Math.sign(to-x)
    line.add('walking',Math.abs(to-x)/speed,t=>({x:x+dir*t*speed,y:0,dir,sheet:'graphite',
      id:frameAt(a.walk,t)}),rate)
  }
  function traverse(line,plan,rate=1) {
    line.add(plan.kind,plan.duration,age=>{
      const frame = plan.frames.find(f=>(age-=f.duration)<0) ?? plan.frames.at(-1)
      return {...plan.origin,dir:plan.dir,sheet:plan.kind,id:frame.frame}
    },plan===climb ? SUPPORTED_ASCENT_RATE : rate)
  }
  function perch(line,name,rate=1) {
    const clip = a[name] ?? b[name]
    line.add(name,duration(clip),t=>({...climb.end,dir:-1,sheet:a[name]?'graphite':'traversal',id:frameAt(clip,t)}),rate)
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
  const live = from && typeof from==='object' ? from : null
  const home = homeX(width,alpine)
  const loop = timeline(), {andy,board} = dogLife(dog,width,alpine,live)
  const middle = alpine ? home-Math.min(62,width*.06) : blend(climb.start.x,home,.42)
  for (let i=0;i<3;i++) {
    floor(loop,home,1,6+random()*9)
    walk(loop,home,middle)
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
    walk(loop,descent.end.x,home)
  }
  const start = loop.parts.find(p=>p.kind===from && (from!=='walking' || p.pose(0).dir===1))
  const phase = start ? start.start+Math.min(.26,(start.end-start.start)*.5) : 0
  // Home has already brought Ben to his feet on the ground: he stands at
  // the approved spot, facing as he arrived, until Explore takes him.
  const still = timeline()
  // Continue Home's idle cycle from its current phase.
  if (live) still.add('standing',1e4,t=>({x:home,y:0,dir:live.ben.dir,sheet:'graphite',id:frameAt(a.idle,t+(live.ben.elapsed||0))}))
  const ben = live ? t=>still.at(Math.min(t,still.end)) : t=>loop.at((phase+t)%loop.end)
  // ExpressionRenderer uses the graphite stand as the first and last
  // frame. Sample the manifest's individual durations at native speed.
  const stretch = timeline()
  for (const {frame:id,duration} of expression.animations.stretch) {
    stretch.add('stretch',duration,()=>({dir:1,sheet:id==='stand'?'graphite':'expression',id}))
  }
  function stretchAt(line,x,y,notice=.16) {
    // At the very end of a stroll or step there may be only a few ms
    // left in the clip. Let Ben plant his feet before stretching.
    line.add('notice',notice-line.end,()=>({x,y,dir:1,sheet:'graphite',id:'stand'}))
    line.add('stretch',stretch.end,t=>({...stretch.at(t),x,y}))
  }
  // Finish only the owned action. Holding a book is interruptible, but
  // putting it away, rising and the supported steps are indivisible clips.
  function leave(time) {
    const here = ben(time), exit = timeline()
    const finish = (rate=exitRate)=>exit.add(here.kind,here.left,t=>ben(time+t),rate)
    let x = here.x
    if (here.kind==='walking' || here.kind==='standing') {
      const notice = here.kind==='walking' ? .32 : .16
      const pause = Math.min(here.left,notice)
      exit.add(here.kind,pause,t=>ben(time+t))
      x = here.kind==='walking' ? here.x+here.dir*pause*speed : here.x
      stretchAt(exit,x,0,notice)
    } else if (here.kind==='down') {
      finish()
      x = descent.end.x
      stretchAt(exit,x,0)
    } else {
      if (here.kind==='up') {
        finish()
        floorOnLog(exit,.04)
      } else {
        if (here.kind==='reading') {
          exit.add('reading',.06,()=>here)
          perch(exit,'readPutAway',seatedRate)
        } else if (here.kind==='readPutAway' || here.kind==='ledgeDangle') finish(seatedRate)
        else finish()
        if (here.kind!=='ledgeStandUp') perch(exit,'ledgeStandUp',exitRate)
      }
      stretchAt(exit,climb.end.x,climb.end.y,0)
      traverse(exit,descent,exitRate)
      x = descent.end.x
    }
    // Target Ben's actual landing, including the last step of an interrupted
    // stroll. Four full strides put the handle within reach while leaving the
    // nose clear of him throughout braking, even on a narrow beach.
    const door = x+4*a.walk.stride*scale
    walk(exit,x,door,walkRate)
    floor(exit,door,-1,.04)
    return exit
  }
  function floorOnLog(line,len) {
    line.add('onLog',len,()=>({...climb.end,dir:1,sheet:'graphite',id:'stand'}))
  }
  return {ben,andy,board,leave,alpine,parts:loop.parts,cycle:loop.end,base:live?.base}
}

// Retiming is local to this lab. Shorten the three still holds separately
// from the motion, retaining every door/contact/mask pair in source order.
export function pickupTimeline(M) {
  const interactionFrames = M.interactionFrames.map(f=>{
    let durationMs = f.durationMs/1.82
    if (f.name==='stand' || f.name==='open_settle') durationMs = 60
    if (f.name==='key_driver' && f.doorIndex==null) durationMs = 80
    return {...f,durationMs}
  })
  return departureTimeline({...M,interactionFrames})
}

export function cue(life,time,width,M,T) {
  const exit = life.leave(time)
  const door = exit.at(exit.end).x
  const stop = door-(T.first.origin[0]+M.walk.groundAnchor[0]-171)*M.siteScale
  const approach = exit.end-T.walkMs/1000
  const closed = approach+T.last.start/1000
  const ride = life.board(time,exit.parts.at(-2).start,stop,closed)
  const ignition = closed+.05
  const start = closed+1
  const base = life.base?.(width) ?? alpineX(width)
  const arrival = life.alpine ? Math.max(base,pickupX(width,stop,true,base))-stop+112 : width+112-logX(width)-stop
  // The shared audio player offsets its two cues from v0.6 markers.
  // Anchor the sounds to the same two contact poses on this shorter clock.
  const latch = T.frames.find(f=>f.name==='pull')
  const shut = T.frames.find(f=>f.start>T.close && f.name==='key_driver')
  return { time,stop,door,exit,ride,approach,ignition,start,arrival,
    cues:{enter:approach*1000+latch.start+DOOR.latchBeforeEnter,
      close:approach*1000+shut.start-DOOR.shutAfterClose} }
}

// Only the optional forest lead-in precedes the approved beach clock.
// Keep takeover, sound, camera and backwards seeks on the same timeline.
export function openingAt(seconds,life,take,forest,width) {
  const start = take ? take.start+(forest?.duration ?? 0) : Infinity
  const end = start+travelTime
  const time = Math.min(end,Math.max(0,seconds))
  const drive = take ? time-start : -1
  const lead = forest?.duration ?? 0
  const shot = coastAt(take && time>take.start ? drive : 0-lead,lead)
  const leg = forest ? forest.at(width,take,time,shot.distance) : null
  const ben = !take ? life.ben(time) : time<take.exit.end ? take.exit.at(time) : null
  const andy = take ? take.ride.at(time) : life.andy(time)
  return { ...shot,time,drive,leg,home:!take,ben,andy,mesh:time>=start+swap,
    done:time>=end,index:0,life:(take?.time ?? 0)+time,
    ignition:take ? time-take.ignition : -1,fidelity:shot.colour }
}

// The opening clock while the turn's packs load: time runs freely up to
// `hold`, then stays there; the seconds held come back as `idle` (the
// ambient clock keeps them). Continuous on release: time resumes from hold.
export function holdAt(time,dt,hold) {
  const next = time+dt
  if (next<=hold) return {time:next,idle:0}
  const at = Math.max(time,hold)
  return {time:at,idle:next-at}
}

export function arrivalAt(distance,time) {
  time /= brakeScale
  if (time>=2.53) return {gap:0,distance,pitch:0,heave:0}
  const u = Math.min(1,time/2.32)
  const gap = distance*(1-2*u+2*u**3-u**4)
  const brake = between(time,.86,1.8)*(1-between(time,2.02,2.43))
  const settle = Math.sin((time-2.08)*21)*between(time,1.98,2.15)*(1-between(time,2.15,2.53))
  return {gap,distance:distance-gap,pitch:.018*brake+.009*settle,heave:-.014*brake+.012*settle}
}
