import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { BufferAttribute, DoubleSide, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene, Vector3 } from 'three'
import { packHeading, packMotion } from '../lib/anime-city/coast-car.mjs'
import { plateCandidate } from '../lib/anime-city/plate.mjs'
import { forestAt, forestTime } from '../lib/anime-city/coast-alpine.mjs'
import { alpineX, arrivalAt, brakeTime, cue, logX, openingAt, pickupTimeline, shoreLayout, shoreLife } from '../lib/anime-city/coast-home.mjs'
import { projection } from '../lib/world/projection.mjs'
import { coastAt, laneZ, launchAt, swap, travelTime } from '../lib/anime-city/coast-route.mjs'
import { departureFrame, departureTimeline } from '../lib/between-worlds/departure.mjs'
import { PX_PER_M } from '../lib/between-worlds/world.mjs'
import { animeAudio } from '../lib/anime-city/audio.mjs'
import { createDrive, follow, kerbs, telemetry } from '../lib/anime-city/drive.mjs'
import { streetPlan } from '../lib/anime-city/sidewalks.mjs'
import { traffic } from '../lib/anime-city/life.mjs'
import { buildMap } from '../lib/anime-city/map.mjs'
import { batch, details, extensions } from '../lib/anime-city/districts.mjs'
import { east, rail, bluff } from '../lib/anime-city/network.mjs'
import { pickPanel, printPanels, panelFrame } from '../lib/anime-city/panels.mjs'
import { surfaceGeometry } from '../lib/graphite-city/graphite.mjs'
import { stops, coastPanels, highlights } from '../lib/anime-city/tour-content.mjs'
import { anchors, endTime, legs, positionAt, tourAt, highlightEnd, highlightLegs, highlightsAt, nearbyPanel, trafficTime, quayEntry, bendIn, bendOut, tourPose } from '../lib/anime-city/tour.mjs'
import { bodyCircles, createCollisionWorld } from '../lib/graphite-city/vehicle.mjs'
import { VEHICLES, specFor } from '../lib/graphite-city/vehicles.mjs'
import { createCarModel, createFrame, journeyCues } from '../lib/graphite-sound/model.mjs'
import { nearestView } from '../lib/graphite-3d/pack.mjs'

const entry = VEHICLES['993-turbo']
const manifest = JSON.parse(readFileSync(new URL('../public'+entry.asset+'manifest.json',import.meta.url),'utf8'))
const spec = specFor(entry,manifest)

function beach() {
  const load = dir=>JSON.parse(readFileSync(new URL('../public/'+dir+'/manifest.json',import.meta.url),'utf8'))
  const [graphite,dog,sea,traversal,up,down,expression] = ['graphite','dog','coastal','traversal','mantle-up','mantle-down','expression']
    .map(dir=>load('sprite-world/'+dir))
  const M = load('graphite-between-worlds/departure-v0.6')
  return {sheets:{graphite,dog,sea,traversal,up,down,expression},M,T:pickupTimeline(M)}
}

test('the labs default to SACK in development only and use opposite, readable views', () => {
  const original = process.env.NODE_ENV
  const query = new URLSearchParams('scene=alpine&plate=sack')
  try {
    process.env.NODE_ENV = 'production'
    assert.equal(plateCandidate(query),null)
    assert.equal(plateCandidate(new URLSearchParams()),null)
    process.env.NODE_ENV = 'development'
    assert.equal(plateCandidate(new URLSearchParams('plate=blank')),null)
    const candidate = plateCandidate(query)
    for (const params of ['', 'scene=alpine', 'drive', 'tour', 'plate', 'plate=../sack', 'sack=plate'])
      assert.deepEqual(plateCandidate(new URLSearchParams(params)),candidate)
    const {drawings,model} = candidate
    const read = path=>JSON.parse(readFileSync(new URL('../public'+path+'manifest.json',import.meta.url)))
    assert.ok(read(model).materials.includes('plate'))
    for (const [suffix,elevation] of [['-el0',0],['-el5',5],['',10]]) {
      const pack = read(drawings+suffix+'/')
      assert.equal(pack.camera.elevationDeg,elevation)
      const end = coastAt(swap).sand.heading
      for (const right of [false,true]) {
        const heading = packHeading(end,right)
        assert.equal(heading,right ? 320 : 220)
        assert.equal(packHeading(heading,right),end)
        assert.ok(pack.plate.regions[heading])
        assert.equal(packHeading(180,right),right ? 0 : 180)
      }
    }
  } finally {
    if (original===undefined) delete process.env.NODE_ENV
    else process.env.NODE_ENV = original
  }
})

test('the beach opens at Home scale before making room for the 993', () => {
  const {sheets,M} = beach()
  assert.equal(M.siteScale,56/sheets.graphite.nominalStandingHeight)
  for (const [width,height,log,rock] of [[1280,800,390*1280/900,995],[390,844,169,291]]) {
    const view = projection(width,height)
    const {props,x,pan} = shoreLayout(view)
    assert.ok(Math.abs(x-log)<1e-8)
    assert.equal(x+pan,logX(width))
    assert.ok(Math.abs(pan-(width===390 ? -61 : 0))<1e-8)
    assert.equal(view.x+props.find(([name])=>name==='boulder')[1],rock)
  }
})

test('the coastal clock and opening frames retain the approved Round 16 path', () => {
  const {sheets,M,T} = beach()
  for (const width of [390,1280]) {
    for (const [from,start] of [['standing',7.938351648351649],['walking',8.098351648351649],['reading',9.945494505494505]]) {
      const life = shoreLife(sheets,width,from)
      const take = cue(life,0,width,M,T)
      assert.equal(take.start,start)
      const sample = t=>openingAt(t,life,take,null,width)
      assert.equal(sample(0).ben.kind,from)
      for (const t of [0,1.56,start,start+swap-.001,start+swap,start+travelTime]) {
        const frame = sample(t)
        assert.equal(frame.leg,null)
        assert.equal(frame.drive,t-start)
        assert.equal(frame.mesh,t>=start+swap)
        assert.equal(frame.done,t>=start+travelTime)
        const expected = coastAt(Math.max(0,t-start))
        for (const k of Object.keys(expected)) assert.deepEqual(frame[k],expected[k])
      }
    }
  }
})

test('the alpine pickup and beach skid share one accelerating drive and axle phase', () => {
  const {sheets,M,T} = beach()
  const forest = {at:forestAt,duration:forestTime}
  for (const width of [390,1280]) for (const from of ['standing','walking','reading']) {
    const life = shoreLife(sheets,width,from,true)
    const take = cue(life,0,width,M,T)
    const sample = t=>openingAt(t,life,take,forest,width)
    const land = take.start+forestTime
    assert.ok(forestTime>0 && forestTime<=3.1)
    assert.equal(sample(0).ben.kind,from)
    assert.equal(sample(0).leg.base,alpineX(width))
    assert.ok(take.exit.parts.some(p=>p.kind==='stretch'))
    assert.equal(take.ride.parts.at(-1).kind,'leap')
    assert.ok(take.ride.end<take.start)
    const parked = sample(take.start)
    const [trot,leap] = take.ride.parts.slice(-2)
    assert.equal(trot.kind,'trot')
    assert.ok(trot.end>trot.start)
    assert.ok(Math.abs(take.ride.at(leap.start-1e-6).x-leap.pose(0).x)<.01)
    assert.ok(sample(0).leg.base-take.stop-take.arrival+95<0)
    assert.ok(parked.leg.x>=95 && parked.leg.x+95<=width)
    assert.equal(parked.leg.progress,0)
    assert.ok(parked.car.speed<1e-9)
    let prev = parked
    for (let i=1;i/120<forestTime+swap;i++) {
      const shot = sample(take.start+i/120)
      assert.ok(!shot.mesh && shot.leg.x>prev.leg.x)
      assert.ok(shot.distance>prev.distance && shot.car.speed>prev.car.speed)
      assert.ok(shot.car.rearSpin>prev.car.rearSpin && shot.car.wheelSpin>prev.car.wheelSpin)
      assert.ok(Math.abs((shot.distance-prev.distance)*120-(shot.car.speed+prev.car.speed)/2)<1e-5)
      if (shot.drive<0) assert.ok(shot.leg.progress>prev.leg.progress)
      else assert.equal(shot.leg.progress,1)
      assert.equal(shot.colour,0)
      prev = shot
    }
    assert.ok(sample(land).car.speed>7)
    const before = sample(land-1e-6), after = sample(land+1e-6)
    assert.ok(before.leg.progress>.999 && after.leg.progress===1)
    for (const key of ['speed','ax','wheelSpin','rearSpin','pitch','heave','roll','throttle'])
      assert.ok(Math.abs(before.car[key]-after.car[key])<.0001,key)
    assert.equal(sample(land+swap-.001).mesh,false)
    assert.equal(sample(land+swap).mesh,true)
    assert.deepEqual(sample(land+swap).car,coastAt(land+swap-land,forestTime).car)
    const end = sample(land+travelTime)
    assert.equal(end.done,true)
    const original = coastAt(travelTime)
    for (const key of ['x','z','speed','yaw']) assert.ok(Math.abs(end.car[key]-original.car[key])<1e-8)
    assert.deepEqual(end.rig,original.rig)
    assert.ok(end.car.wheelSpin>original.car.wheelSpin)
    assert.deepEqual(sample(take.start),parked)
  }
})

test('cards keep their dates and missing artwork prints only the title in both placements', () => {
  const printed = []
  const g = { save(){}, restore(){}, fillRect(){}, translate(){}, beginPath(){}, arc(){}, clip(){},
    fillText(text){ printed.push(text) } }
  for (const list of [stops,coastPanels]) {
    for (const item of list) {
      assert.match(item.date,/^\d{4}(–(\d{4}|present))?$/)
      assert.equal(item.subtitle,item.role+' · '+item.date)
      assert.ok(item.mark && item.role)
    }
    assert.equal(list.find(item=>item.art==='streaming').subtitle,'Senior ML Platform Engineer · 2024–2025')
    printPanels(list,{getContext:()=>g})
    assert.deepEqual(printed.splice(0),list.map(({title})=>title))
  }
})

test('each sign prints its title or wordmark once without dates and preserves native proportions', () => {
  const banner = readFileSync(new URL('../lib/anime-city/disney-streaming.png',import.meta.url))
  assert.deepEqual([banner.readUInt32BE(16),banner.readUInt32BE(20)],[640,160])
  const sizes = {
    databricks:[579,323], streaming:[640,160], progressive:[923,261],
    streets:[6570.4,715.4], nvidia:[2560,1440], departure:[362,140],
  }
  const images = Object.fromEntries(Object.entries(sizes).map(([key,[naturalWidth,naturalHeight]])=>
    [key,{key,naturalWidth,naturalHeight}]))
  for (const list of [stops,coastPanels]) for (const skyline of [false,true]) {
    const draws = [], printed = [], fallback = []
    let board, scaleY
    const g = {
      save(){}, restore(){}, fillRect(){}, beginPath(){}, clip(){}, rect(){},
      lineTo(){}, closePath(){}, fill(){}, stroke(){},
      createLinearGradient(){ return {addColorStop(){}} },
      translate(x,y){ board = x/1024+y/256; scaleY=1 },
      scale(x,y){ assert.equal(x,1); scaleY=y },
      arc(x,y,r){ if (x===878 && y===208 && r===95) fallback.push(board) },
      fillText(text){ printed.push(text) },
      drawImage(image,...rect){
        if (image.key==='side') {
          const frame = JSON.parse(readFileSync(new URL('../public/graphite-3d/993-turbo-el0/manifest.json',import.meta.url)))
            .views.list.find(v=>v.heading===180)
          assert.deepEqual(rect.slice(0,4),frame.rect)
          assert.ok(Math.abs(rect[6]/rect[7]-frame.rect[2]/frame.rect[3])<1e-12)
          assert.equal(list[board].art,'departure')
          draws.push([board,image.key])
          return
        }
        assert.equal(rect.length,4,'draw the whole file without a source crop')
        const [x,y,w,h] = rect, {width,height} = anchors[board]
        assert.ok(y>=0 && (y+h)*scaleY<=512)
        if (image.key==='nvidia') {
          // The transparent SVG wings overhang. Visible ink plus a full
          // lowercase n on each side must fit inside the white field.
          const margin=230*w/2560
          assert.ok(x+642*w/2560-margin>5 && x+1918*w/2560+margin<580)
          assert.ok(y+250*h/1440-margin>3 && (y+1190*h/1440+margin)*scaleY<509)
        } else assert.ok(x>=0 && x+w<=1024)
        if (image.key==='streaming') {
          assert.equal(width/height,4)
          assert.equal(w,1024*.99)
          assert.equal(x+w/2,512)
          assert.equal((y+h/2)*scaleY,256)
        }
        if (image.key==='databricks') {
          const margin = w*66.6/579 // width of the wordmark's a
          const left = skyline ? 350 : 166, right = skyline ? 1018 : 858
          assert.ok(x-left>=margin && right-x-w>=margin)
          assert.ok((y-margin)*scaleY>=3 && (y+h+margin)*scaleY<=509)
        }
        const [iw,ih] = sizes[image.key]
        assert.ok(Math.abs(w*width/(2*h*scaleY*height)-iw/ih)<1e-6,image.key)
        draws.push([board,image.key])
      },
    }
    const sheet=printPanels(list,{getContext:()=>g},{...images,side:{key:'side'}},skyline)
    assert.deepEqual([sheet.width,sheet.height],[2048,2048])
    assert.deepEqual(printed,['Between Worlds'])
    assert.deepEqual(draws,list.flatMap(({art},i)=>art==='departure' ? [[i,art],[i,'side']] : [[i,art]]))
    assert.deepEqual(fallback,[])
    draws.length = printed.length = 0
    printPanels(list,{getContext:()=>g},{...images,streaming:null},skyline)
    assert.deepEqual(fallback,[list.findIndex(s=>s.title==='Disney Streaming')])
    assert.deepEqual(printed,['Disney Streaming','Between Worlds'])
    assert.equal(draws.length,5,'a missing banner leaves the other five boards intact')
  }
})

test('Explore finishes each supported action and meets the authored door pose', () => {
  const {sheets,M,T} = beach()
  const life = shoreLife(sheets,1280)
  const finish = {
    up:['up','onLog','stretch','down'], ledgeSitDown:['ledgeSitDown','ledgeStandUp','stretch','down'],
    ledgeDangle:['ledgeDangle','ledgeStandUp','stretch','down'],
    reading:['reading','readPutAway','ledgeStandUp','stretch','down'],
    readPutAway:['readPutAway','ledgeStandUp','stretch','down'],
    ledgeStandUp:['ledgeStandUp','stretch','down'], down:['down','stretch'],
    walking:['walking','stretch'], standing:['standing','stretch'],
  }
  for (const {start,end,kind} of life.parts) {
    for (const time of [start,(start+end)/2,end-.001]) {
      const here = life.ben(time)
      const take = cue(life,time,1280,M,T)
      assert.ok(take.start>=7.9 && take.start<=10,kind+' '+take.start)
      const first = take.exit.at(0)
      assert.equal(first.kind,kind)
      for (const k of ['sheet','id','x','y','dir']) assert.equal(first[k],here[k],kind+' '+k)
      const parts = take.exit.parts
      const actions = [...finish[kind],'walking','standing']
      if (parts[0].end<(kind==='walking' ? .32 : .16) && ['walking','standing','down'].includes(kind))
        actions.splice(1,0,'notice')
      assert.deepEqual(parts.map(p=>p.kind),actions)
      const stretch = parts.find(p=>p.kind==='stretch')
      assert.ok(stretch.start<brakeTime && stretch.end>brakeTime)
      let elapsed = 0
      for (const {frame,duration} of sheets.expression.animations.stretch) {
        const pose = stretch.pose(elapsed+duration/2)
        assert.equal(pose.id,frame)
        assert.equal(pose.dir,1)
        assert.ok(sheets[pose.sheet].frames[frame])
        elapsed += duration
      }
      assert.ok(Math.abs(stretch.end-stretch.start-elapsed)<1e-8)
      for (const p of parts) {
        const pose = take.exit.at((p.start+p.end)/2)
        assert.ok(sheets[pose.sheet].frames[pose.id],pose.sheet+' '+pose.id)
      }
      assert.equal(parts.at(-2).kind,'walking')
      const last = take.exit.at(take.exit.end-.01)
      assert.equal(last.dir,-1)
      assert.equal(last.x,take.door)
      assert.equal(last.y,0)
      assert.ok(Math.abs(take.start-take.approach-T.last.start/1000-1)<1e-8)
    }
  }
  const asleep = life.andy(30)
  const take = cue(life,30,1280,M,T)
  assert.equal(asleep.kind,'sleep')
  assert.equal(take.ride.at(0).kind,'sleep')
  assert.ok(take.ride.parts.some(p=>p.kind==='wake'))
  assert.equal(take.ride.at(take.start),null)
  // Seeking back to the autonomous shore still finds Andy asleep.
  assert.equal(life.andy(take.time+take.start).kind,'sleep')
  assert.ok(Math.abs(life.andy(take.time+take.start).age-asleep.age-take.start)<1e-8)
})

test('Andy completes the seated or sleeping transition and lands behind the car before it closes', () => {
  const {sheets,M,T} = beach()
  for (const width of [320,1280,1920]) {
    const life = shoreLife(sheets,width)
    const seen = new Set()
    for (let t=0;t<75;t+=.1) {
      const take = cue(life,t,width,M,T)
      const {parts,end,at} = take.ride
      assert.equal(at(0).id,life.andy(t).id)
      const action = life.andy(t+parts[0].end).kind
      seen.add(action)
      if (['sleep','lieDown','wake'].includes(action)) assert.ok(parts.some(p=>p.kind==='wake'))
      if (['sit','sitDown'].includes(action)) assert.ok(parts.some(p=>p.kind==='standUp'))
      const [trot,leap] = parts.slice(-2)
      assert.equal(trot.kind,'trot')
      assert.equal(leap.kind,'leap')
      assert.ok(trot.end>trot.start && trot.start>take.exit.parts.at(-2).start)
      assert.ok(leap.start>take.exit.end)
      assert.ok(Math.abs(trot.pose(trot.end-trot.start).x-leap.pose(0).x)<1e-7)
      assert.ok(leap.pose(0).x<take.stop-90 && leap.pose(.36).y< -39)
      assert.ok(Math.abs(at(end-.001).x-take.stop)<5 && at(end-.001).y< -10)
      assert.ok(end<take.approach+T.last.start/1000)
      assert.equal(at(end),null)
      assert.equal(at(take.start+swap),null)
    }
    for (const name of ['sitDown','sit','lieDown','sleep','wake','walk','idle','wag']) assert.ok(seen.has(name))
  }
})

test('the 993 parks four strides from Ben and clears him throughout braking', () => {
  const {sheets,M,T} = beach()
  for (const width of [320,390,1280]) {
    const starts = ['standing','walking','reading'].map(from=>{
      const life = shoreLife(sheets,width,from)
      assert.equal(life.ben(0).kind,from)
      const take = cue(life,0,width,M,T)
      const {stop,exit,arrival,door} = take
      const walk = exit.parts.at(-2)
      assert.ok(walk.start>=brakeTime)
      assert.ok(Math.abs(walk.end-walk.start-2.4)<1e-8)
      assert.ok(Math.abs(door-walk.pose(0).x-4*sheets.graphite.animations.walk.stride*M.siteScale)<1e-8)
      assert.ok(logX(width)+stop+arrival-91>width)
      assert.ok(logX(width)+stop+95<=width)
      let last = arrival
      for (let i=0;i<=140;i++) {
        const time = brakeTime*i/140
        const {gap,distance} = arrivalAt(arrival,time)
        assert.ok(gap<=last && gap>=0)
        assert.ok(Math.abs(gap+distance-arrival)<1e-8)
        assert.ok(exit.at(time).x<stop+gap-90)
        last = gap
      }
      assert.equal(arrivalAt(arrival,brakeTime).gap,0)
      assert.equal(arrivalAt(arrival,brakeTime+.2).heave,0)
      return take
    })
    assert.equal(new Set(starts.map(t=>t.stop)).size,3)
    assert.ok(starts[0].start<starts[1].start && starts[1].start<starts[2].start)
  }
})

test('Explore retains every native step and door contact, with latch and shut on the original poses', () => {
  const {sheets,M,T} = beach()
  const original = departureTimeline(M)
  const life = shoreLife(sheets,1280,'reading')
  const take = cue(life,0,1280,M,T)
  const {exit,approach,cues} = take
  const length = kind=>{
    const part = exit.parts.find(p=>p.kind===kind)
    return part.end-part.start
  }
  assert.ok(take.start>=9.5 && take.start<=10)
  assert.ok(length('readPutAway')>=.5 && length('ledgeStandUp')>=.4 && length('down')>=1)
  assert.ok(Math.abs(length('stretch')-2.24)<1e-8)
  const poses = []
  for (let t=0;t<exit.end;t+=1/30) {
    const {kind,id} = exit.at(t)
    if (kind==='walking') break
    if (id!==poses.at(-1)) poses.push(id)
  }
  assert.deepEqual(poses,['read1','read5','seat0',...sheets.graphite.animations.ledgeStandUp.frames,
    ...sheets.expression.animations.stretch.slice(1).map(p=>p.frame),...Object.keys(sheets.down.frames)])
  assert.equal(T.frames.length,original.frames.length)
  for (const [i,frame] of T.frames.entries()) {
    const native = original.frames[i]
    assert.ok(frame.durationMs>1000/30)
    assert.deepEqual({...frame,start:native.start,durationMs:native.durationMs},native)
    const pose = (timeline,f)=>departureFrame(M,timeline,f.start+f.durationMs/2)
    assert.deepEqual(pose(T,frame),pose(original,native))
  }
  const events = []
  for (let i=0;i<T.frames.length;i++) {
    const f = T.frames[i], ms = approach*1000+f.start
    journeyCues(ms-.01,ms+.01,cues,name=>events.push([name,f.name,f.doorIndex]))
  }
  assert.deepEqual(events,[['latch','pull',undefined],['door','key_driver',4]])
  assert.ok(exit.parts.find(p=>p.kind==='ledgeStandUp').end<brakeTime)
})

test('the sand slide meets the last pack view before the chase lens opens', () => {
  const pack = JSON.parse(readFileSync(new URL('../public/graphite-3d/993-turbo/manifest.json',import.meta.url),'utf8'))
  const {car,rig,sand,swing} = coastAt(swap)
  const view = nearestView(pack.views.list,coastAt(swap-1/30).sand.heading)
  const [dx,dy,dz] = rig.eye.map((v,i)=>v-rig.aim[i])
  assert.ok(view.heading>180 && view.heading<270)
  assert.ok(Math.abs(90-car.yaw*180/Math.PI-view.heading)<1e-8)
  assert.ok(Math.abs(dx)<1e-8 && dz>0)
  assert.ok(Math.abs(Math.atan2(dy,dz)*180/Math.PI-pack.camera.elevationDeg)<1e-8)
  assert.equal(car.steer,0)
  assert.ok(car.pitch>0 && car.roll>0 && car.heave<0)
  assert.equal(swing+sand.perspective,0)
  assert.equal(sand.reframe,0)
  const first = coastAt(swap+1/60)
  assert.ok(first.sand.reframe>.008 && first.sand.reframe<.02)
  assert.ok(first.swing>0 && first.sand.perspective>0)
  assert.ok(car.z>laneZ && sand.zoom>1 && car.slip>0)
  let prev = coastAt(0)
  for (let frame=1;frame<=6*120;frame++) {
    const cur = coastAt(frame/120)
    // No jumps: never more than the launch's top speed allows in a frame.
    assert.ok(Math.hypot(cur.car.x-prev.car.x,cur.car.z-prev.car.z)<Math.max(.11,quayEntry.speed/120+.01))
    assert.ok(cur.sand.perspective>=prev.sand.perspective)
    assert.ok(cur.sand.reframe>=prev.sand.reframe && cur.sand.reframe<=1)
    if (frame/120<swap) assert.ok(cur.car.z>=prev.car.z && cur.sand.zoom>=prev.sand.zoom)
    prev = cur
  }
  assert.equal(prev.car.z,laneZ)
  assert.equal(prev.sand.zoom,1)
  const last = coastAt(travelTime)
  assert.deepEqual(last.rig,highlightsAt(0).rig)
  assert.equal(last.colour,1)
  assert.ok(coastAt(travelTime-.01).colour<1)
  assert.ok(last.car.speed>7 && last.car.x>0)
})

test('the rolling approach passes the pier and bay on the straight before climbing the lane', () => {
  const pier = anchors.find(a=>a.id==='pier-shed')
  const rail = anchors.find(a=>a.id==='bay-rail')
  const start = highlightsAt(0)
  // Time the car reaches a plan distance on the first leg.
  const timeAt = d => { let a = 0, b = highlightLegs[0].arrive
    for (let i=0;i<60;i++) { const m = (a+b)/2; if (highlightsAt(m).distance<d) a = m; else b = m }
    return (a+b)/2 }
  const pierTime = timeAt(pier.distance)
  assert.ok(travelTime+pierTime<20)
  assert.ok(Math.abs(highlightsAt(pierTime).distance-pier.distance)<1e-6)
  // No look toward the rail. The eye and target stay on the travelling
  // line, including the lane change and the approach to the market bend.
  const pass = timeAt(rail.distance)
  const {car,rig} = highlightsAt(pass)
  assert.equal(rig.eye[2],car.z)
  assert.equal(rig.aim[2],car.z)
  assert.equal(coastPanels[nearbyPanel(car)].art,'nvidia')
  // From the end of the 1.5 s seam blend out of the coast rig.
  for (let t=Math.max(1.5,pass-3.5);t<pass+2.3;t+=1/240) {
    const {rig:a,distance}=highlightsAt(t), b=highlightsAt(t+1/240).rig
    const rear=positionAt(distance-5.85,false,true), front=positionAt(distance+2.67,false,true)
    assert.deepEqual(a.eye,[rear.x,rear.y+2.51,rear.z])
    assert.deepEqual(a.aim,[front.x,front.y+1.06,front.z])
    for (const key of ['eye','aim'])
      assert.ok(Math.hypot(...a[key].map((x,i)=>x-b[key][i]))<quayEntry.speed/240+.01,key+' jumps at '+t)
  }
  // Arrives from the launch at speed, holds it past the pier, then only
  // slows (for the bend and the stop); never stops short of the sign.
  let last = start.car.speed
  for (let t=0;t<highlightLegs[0].arrive;t+=1/60) {
    const {car:s,distance,holding} = highlightsAt(t)
    assert.ok(!holding && s.speed>0)
    assert.ok(s.speed<=last+1e-9)
    last = s.speed
    if (distance<=pier.distance) assert.ok(Math.abs(s.speed-start.car.speed)<1e-6)
    if (distance<=rail.distance) assert.ok(s.z<=-26.49 && Math.abs(s.yaw+Math.PI/2)<.1)
  }
})

test('after the spin-out the car launches hard and reaches the grid at speed', () => {
  // Pace: from the swap to the first card is much shorter than the old
  // 27 s cruise (13.85 s of coast plus a 13.36 s quay leg).
  assert.ok(travelTime+highlightLegs[0].arrive<18)
  // The spin-out is untouched: the launch starts after the slide has caught.
  assert.ok(launchAt>4.09)
  const before = coastAt(launchAt-.01).car, pull = coastAt(launchAt+.6).car
  assert.ok(Math.abs(before.speed-10)<.05)
  // Rear squat, wheelspin and full throttle through the first gears.
  assert.ok(pull.pitch<-.03 && pull.heave<0 && pull.throttle>.95 && pull.ax>6)
  const spin = t=>{ const c = coastAt(t).car; return c.rearSpin-c.wheelSpin*.3213/.3241 }
  assert.ok(spin(launchAt+.6)-spin(launchAt-.01)>Math.PI)
  // Whole extra revolutions once traction returns: the rolling pose resumes.
  const extra = spin(launchAt+1.2)-spin(launchAt-.01)
  assert.ok(Math.abs(extra-4*Math.PI)<1e-9)
  // Colour-in overlaps the pull; the car keeps its speed to the grid.
  const late = coastAt(launchAt+2.2)
  assert.ok(late.colour>0 && late.colour<1 && late.car.ax>1)
  assert.ok(Math.abs(coastAt(travelTime).car.speed-quayEntry.speed)<1e-6)
})

test('the first bend is a drift into the first sign, calm with reduced motion', () => {
  const leg = highlightLegs[0]
  let peak = {slide:0}, counter = false
  for (let t=0;t<=leg.arrive;t+=1/120) {
    const live = highlightsAt(t), calm = highlightsAt(t,true)
    const path = tourPose(live.distance,false,true)
    const slide = live.car.yaw-path.yaw
    if (slide>peak.slide) peak = {slide,distance:live.distance}
    if (slide>.2) {
      // Oversteer: the nose leads the path, the front wheels point back out.
      counter ||= live.car.steer<0
      assert.ok(live.car.slip>.2 && live.car.vy>0 && live.car.roll>0)
    }
    // Reduced motion follows the path with no slide.
    assert.ok(Math.abs(calm.car.yaw-tourPose(calm.distance,false,true).yaw)<1e-12)
    assert.equal(calm.car.slip,0)
  }
  assert.ok(counter && peak.slide>.35 && peak.slide<.5)
  assert.ok(peak.distance>bendIn && peak.distance<bendOut+2)
  // Caught and settled before the stop: the framing at the sign is unchanged.
  const stop = highlightsAt(leg.arrive), path = tourPose(stop.distance,false,true)
  assert.equal(stop.car.yaw,path.yaw)
  assert.deepEqual(stop.rig,highlightsAt(leg.arrive,true).rig)
})

test('the quay van stays well clear of the launch and the drift', () => {
  // Ben: one uninterrupted drift; never weave around or overtake the van in
  // frame. Coast traffic is held at its first clock.
  const van = t=>traffic[1](trafficTime(1,t))
  const clear = (s,v) => Math.min(Math.hypot(s.car.x-v.x,s.car.z-v.z),Math.hypot(s.rig.eye[0]-v.x,s.rig.eye[2]-v.z))
  for (let t=0;t<=travelTime;t+=1/60) assert.ok(clear(coastAt(t),van(0))>15,'coast '+t)
  const end = highlightLegs[0].arrive
  for (let t=0;t<=end;t+=1/60) {
    const s = highlightsAt(t), v = van(t)
    assert.ok(clear(s,v)>15,'first leg '+t)
    // Always ahead (west) of the car on the quay, never passed.
    if (s.distance<bendIn) assert.ok(v.x<s.car.x-15)
  }
})

test('the two axles spin independently and the pack and mesh land on the same suspension', () => {
  const {body} = JSON.parse(readFileSync(new URL('../public/graphite-3d/993-turbo/manifest.json',import.meta.url),'utf8'))
  const early = coastAt(.65).car
  assert.ok(early.rearSpin>early.wheelSpin && early.wheelSpin>0)
  assert.ok(coastAt(.24).car.pitch<0 && coastAt(.24).car.heave<0)
  assert.ok(coastAt(swap-.12).car.heave>0 && coastAt(swap+.04).car.heave<0)
  assert.equal(coastAt(swap+.5).car.heave,0)
  let prev = coastAt(swap-.2).car
  for (let frame=-23;frame<=60;frame++) {
    const car = coastAt(swap+frame/120).car
    assert.ok(car.rearSpin>prev.rearSpin && car.wheelSpin>prev.wheelSpin)
    assert.ok(Math.abs(car.heave-prev.heave)<.012)
    assert.ok(Math.abs(car.roll-prev.roll)<.006 && Math.abs(car.pitch-prev.pitch)<.006)
    const pose = packMotion(car,body)
    // Independent comparison at the four axle corners. The pack's native
    // displacement is positive down and heave is weighted to the tail.
    for (const long of [-93,93]) for (const lat of [-61,61]) {
      const down = pose.heave*(.725-.275*long/181)-pose.pitch*long/181-pose.roll*lat/(.85*body.nativePxPerUnit)
      const up = car.heave*PX_PER_M-Math.sin(car.pitch)*long+Math.sin(car.roll)*lat
      assert.ok(Math.abs(up+down)<1e-7)
    }
    prev = car
  }
})

test('all stops dwell at rest with the panel corners inside the camera, also on reduced-motion cuts', () => {
  assert.ok(stops.length>=5 && stops.length<=7)
  assert.equal(new Set(stops.map(s=>s.anchor)).size,stops.length)
  assert.equal(new Set(stops.map(s=>s.district)).size,4)
  for (const [i,stop] of stops.entries()) {
    const a = anchors[i], leg = legs[i]
    assert.ok(stop.title && stop.subtitle && stop.more && !stop.filler)
    assert.equal('text' in stop,false)
    assert.equal(stop.anchor,a.id)
    assert.ok(leg.leave-leg.arrive>4 && leg.length>0)
    const cut = tourAt(leg.arrive,true), hold = tourAt(leg.leave-.01)
    assert.equal(cut.index,i)
    assert.ok(cut.holding && hold.holding)
    assert.deepEqual(cut.rig,hold.rig)
    assert.deepEqual(cut.car,hold.car)
    assert.equal(hold.car.speed,0)
    const camera = new PerspectiveCamera(hold.rig.fov,1.9,.1,175)
    camera.position.set(...hold.rig.eye)
    camera.lookAt(...hold.rig.aim)
    camera.updateMatrixWorld()
    for (const dx of [-a.width/2,a.width/2]) for (const dy of [-a.height/2,a.height/2]) {
      const p = new Vector3(...a.centre).add(new Vector3(dx*Math.cos(a.yaw),dy,-dx*Math.sin(a.yaw))).project(camera)
      assert.ok(Math.max(Math.abs(p.x),Math.abs(p.y))<.99 && p.z<1,stop.title+' '+p.toArray())
    }
  }
})

test('one continuous lap reaches night without hitting kerbs, traffic or the camera', () => {
  const world = kerbs(), first = tourAt(0), last = tourAt(endTime)
  assert.equal(first.timeOfDay,0)
  assert.equal(last.timeOfDay,1)
  assert.ok(last.done && last.car.speed===0)
  assert.ok(Math.hypot(first.car.x-last.car.x,first.car.z-last.car.z)<1e-6)
  checkRoute(world,tourAt,endTime,(_,t)=>t)
})

test('coast joins three highlights in place and ends at night, clear of traffic', () => {
  const first = highlightsAt(0), approach = coastAt(travelTime)
  for (const key of ['x','z','yaw','speed']) assert.ok(Math.abs(first.car[key]-approach.car[key])<1e-6)
  assert.ok(highlightLegs[0].arrive<13.5)
  assert.equal(first.rig.fov,approach.rig.fov)
  assert.deepEqual(highlights.map(s=>[s.title,s.anchor]),[
    ['Disney Streaming','shop'],['Databricks','viaduct'],['Between Worlds','cinema'],
  ])
  assert.deepEqual(coastPanels.filter(s=>s.highlight).map(s=>s.title),highlights.map(s=>s.title))
  assert.ok(highlightEnd>=30 && highlightEnd<=40.55)
  assert.equal(highlightLegs.length,3)
  for (const {i,arrive,leave} of highlightLegs) {
    const cut = highlightsAt(arrive,true), hold = highlightsAt(leave-.01)
    assert.equal(hold.timeOfDay,i/2)
    assert.equal(hold.car.speed,0)
    assert.ok(hold.holding && leave-arrive>=3)
    assert.deepEqual(cut.rig,hold.rig)
    assert.equal(coastPanels[nearbyPanel(hold.car)].title,highlights[i].title)
  }
  assert.ok(highlightsAt(highlightEnd).done)
  checkRoute(kerbs(),highlightsAt,highlightEnd,trafficTime)
})

test('the three pauses leave their signs and car clear of the floating story card', () => {
  assert.equal(highlightsAt(0).framing,0)
  for (const {i,arrive,leave,depart} of highlightLegs) {
    const a = anchors.find(x=>x.id===highlights[i].anchor)
    const shot = highlightsAt(arrive)
    assert.equal(highlightsAt((depart+arrive)/2).framing,0)
    assert.equal(shot.framing,1)
    assert.equal(highlightsAt(arrive,true).framing,1)
    assert.equal(highlightsAt(leave-.001).framing,1)
    assert.ok(Math.abs(leave-arrive-3.65)<1e-6)
    const {rig,car} = shot
    for (const [w,h] of [[1710,848],[1280,800],[768,1024],[844,390],[568,320],[601,800],[540,720],[390,844],[320,568]]) {
      const layout = {}
      panelFrame(w,h,layout)
      const tan = Math.tan(rig.fov*Math.PI/360)*Math.max(1,1.63*h/w)*layout.zoom
      const camera = new PerspectiveCamera(360/Math.PI*Math.atan(tan),w/h,.1,175)
      camera.setViewOffset(w,h,layout.x,layout.y,w,h)
      camera.position.set(...rig.eye)
      camera.lookAt(...rig.aim)
      camera.updateMatrixWorld()
      const side = w>600 || w>h
      const top = h<=480 || w>720 ? 80 : 110
      const bottom = side ? 0 : w<=480 ? 248 : Math.min(346,h*.54)
      if (side) assert.ok(2*layout.x>=242, 'room at the right for a landscape card')
      if (w===320) assert.ok(layout.zoom<=1, 'keep the sign legible on short phones')
      function visible(p) {
        p.project(camera)
        const x = (p.x+1)*w/2, y = (1-p.y)*h/2
        assert.ok(x>0 && x<w-2*layout.x && y>top && y<h-bottom,a.id+' '+w+' '+[x,y])
      }
      for (const dx of [-a.width/2,a.width/2]) for (const dy of [-a.height/2,a.height/2])
        visible(new Vector3(...a.centre).add(new Vector3(dx*Math.cos(a.yaw),dy,-dx*Math.sin(a.yaw))))
      visible(new Vector3(car.x,car.y,car.z))
    }
  }
})

test('the live gearbox settles before full colour and holds across the first takeover', () => {
  const model = createCarModel(), f = createFrame()
  for (let i=-300;i<=0;i++) {
    const {car,rig} = coastAt(travelTime+i/60)
    animeAudio(f,car,rig,1.6,i*1000/60,true,false)
    if (i===-300) model.reset(f)
    else model.advance(f,1/60)
    if (i>=-12) assert.equal(model.state.shiftLeft,0)
  }
  const {gear,rpm} = model.state
  const shot = highlightsAt(0), drive = createDrive(manifest)
  drive.reset(traffic.map((_,i)=>trafficTime(i,0)),shot.car)
  // The launch has pulled through the lower gears by the grid.
  assert.ok(gear>=3)
  for (const s of [shot.car,drive.s]) {
    animeAudio(f,{...s,y:shot.car.y},shot.rig,1.6,0,true,false)
    model.advance(f,1/60)
    assert.equal(model.state.gear,gear)
    assert.ok(Math.abs(model.state.rpm-rpm)<5)
  }
})

test('the visible faces of all six city signs pick their own story, with occlusion', () => {
  const scene = new Scene(), material = new MeshBasicMaterial({side:DoubleSide})
  for (const {data} of [...buildMap(true),...extensions(true)]) {
    const geometry = surfaceGeometry(data)
    geometry.setAttribute('uv',new BufferAttribute(data.uv,2))
    scene.add(new Mesh(geometry,material))
  }
  scene.updateMatrixWorld()
  assert.equal(new Set(coastPanels.map(p=>p.title)).size,6)
  for (const [i,a] of anchors.entries()) {
    const item = coastPanels[i]
    assert.ok(item.title && item.subtitle && item.more && item.link && !item.filler)
    const camera = new PerspectiveCamera(a.fov,1.63,.1,175)
    camera.position.set(...a.eye)
    camera.lookAt(...a.aim)
    camera.updateMatrixWorld()
    for (const u of [-.4,0,.4]) for (const v of [-.4,0,.4]) {
      const p = new Vector3(...a.centre).add(new Vector3(
        u*a.width*Math.cos(a.yaw),v*a.height,-u*a.width*Math.sin(a.yaw))).project(camera)
      assert.equal(pickPanel(scene,camera,(p.x+1)/2,(1-p.y)/2),item,item.title+' '+u+','+v)
    }
    camera.position.set(...a.centre)
    camera.position.x -= Math.sin(a.yaw)
    camera.position.z -= Math.cos(a.yaw)
    camera.lookAt(...a.centre)
    camera.updateMatrixWorld()
    assert.equal(pickPanel(scene,camera,.5,.5),undefined)
  }
  assert.equal(nearbyPanel({x:-29,z:6}),-1)
})

test('early takeover keeps the pose, wheel phase, speed and traffic clocks', () => {
  const drive = createDrive(manifest)
  for (const t of [0,3,highlightLegs[0].arrive,17.6,highlightEnd]) {
    const shot = highlightsAt(t), {car} = shot
    const clocks = traffic.map((_,i)=>trafficTime(i,t))
    drive.reset(clocks,car)
    assert.deepEqual(drive.times,clocks)
    const rig = follow(drive.s,false,shot,0)
    for (const k of ['eye','aim']) assert.ok(rig[k].every((x,i)=>Math.abs(x-shot.rig[k][i])<1e-6),k+' at '+t)
    assert.equal(rig.fov,shot.rig.fov)
    assert.deepEqual(follow(drive.s,false,shot,1.1),follow(drive.s,false))
    assert.deepEqual(follow(drive.s,true,shot,0),follow(drive.s,true))
    for (const key of ['x','z','yaw','speed','steer','wheelSpin']) assert.equal(drive.s[key],car[key])
    drive.step(1/60,false)
    assert.ok(Math.hypot(drive.s.x-car.x,drive.s.z-car.z)<Math.max(.2,car.speed/60+.05))
  }
})

function checkRoute(world,sample,end,clock) {
  let prev = sample(0)
  for (let t=0;t<end;t+=1/30) {
    const a = sample(t), s = a.car
    assert.ok(a.timeOfDay>=prev.timeOfDay-1e-10 && s.speed<=Math.max(7.91,quayEntry.speed+.01))
    assert.ok(Math.abs(s.speed-prev.car.speed)<.36)
    assert.ok(Math.hypot(...a.rig.eye.map((v,i)=>v-prev.rig.eye[i]))<.8,'eye at '+t)
    assert.ok(Math.hypot(s.x-a.rig.eye[0],s.z-a.rig.eye[2])>3.5)
    for (const c of bodyCircles(s,spec)) {
      assert.equal(world.contact(c),null,'kerb at '+t)
      for (const [i,path] of traffic.entries()) {
        const p = path(clock(i,t))
        for (const j of [-1,0,1]) {
          const d = j*(i===0?1.48:.96)
          const gap = Math.hypot(p.x+Math.sin(p.yaw)*d-c.x,p.z+Math.cos(p.yaw)*d-c.z)
          assert.ok(gap>c.r+(i===0?1:.81),'traffic '+i+' at '+t)
        }
      }
    }
    prev = a
  }
}

test('Explore drive preview mounts and leaves the sidewalk, with solid scenery and room for the chase', () => {
  const plan = streetPlan()
  buildMap(true,plan)
  extensions(true,plan)
  const world = kerbs(plan), drive = createDrive(manifest,world)
  for (const {draw} of details) batch(draw,plan)
  checkRoute(world,highlightsAt,highlightEnd,trafficTime)
  // Hill pole, market shop, parked hatch, scooter, signal, station pier,
  // approaching detail (mirror), and the four outside limits.
  for (const [x,z] of [[4.05,-9.2],[-55.7,12],[8.4,8.03],[-14.79,9.92],[-22.5,42.45],
    [-42.57,43.1],[-114.7,-21.32],[-122.4,6],[22.5,6],[2,-30.8],[-28,71.9]]) {
    assert.ok(world.contact({x,z,r:.35}),`missing solid at ${x},${z}`)
  }
  assert.equal(world.contact({x:-22,z:50,r:.94}),null)
  const eye = (x,z,yaw) => follow({x,z,yaw,speed:1},false,null,0,world.cameraClear).eye
  assert.ok(eye(-22,54,0)[2]<49,'full chase on open pavement')
  assert.ok(eye(-23,49,-Math.PI/2)[0]<-20.3,'pull in before the block behind')
  const cross = (x,z,yaw) => {
    drive.reset(0,{x,z,yaw,speed:5,steer:0,wheelSpin:0})
    let pitch = 0, roll = 0
    for (let i=0;i<270;i++) {
      const prev = drive.ride.lift
      drive.step(1/120,false)
      assert.equal(drive.s.contact,0)
      assert.ok(Math.abs(drive.ride.lift-prev)<.01)
      pitch = Math.max(pitch,Math.abs(drive.ride.pitch))
      roll = Math.max(roll,Math.abs(drive.ride.roll))
    }
    assert.ok(pitch>.02 && pitch<.07 && roll>.05 && roll<.11)
    assert.ok(drive.s.speed>3.8 && drive.s.speed<4.6,'some scrub, still rolling')
  }
  cross(-25,46,.32)
  assert.ok(drive.ride.lift>.14 && drive.s.x>-22.3)
  cross(-21.9,56,Math.PI+.31)
  assert.ok(drive.ride.lift<.001 && drive.s.x<-24)
  drive.reset()
  assert.equal(drive.ride.lift,0)
})

test('independent thumb holds give partial lock, full lock and a handbrake slide', () => {
  const drive = createDrive(manifest)
  drive.reset(0,{x:-28,z:45,yaw:0,speed:10,steer:0,wheelSpin:0})
  drive.press('stick','thumb',{mode:'c',x:-.4,y:0})
  drive.press('gas','pedal')
  drive.step(.1,true)
  const partial = drive.s.steer
  assert.ok(partial>.05 && partial<.14 && drive.s.throttle===1)
  drive.press('stick','thumb',{mode:'c',x:-1,y:0})
  drive.press('handbrake','drift')
  drive.step(.1,true)
  assert.ok(drive.s.steer>partial*2 && drive.s.handbrake===1 && drive.s.slip>.9)
  drive.release('handbrake','drift')
  drive.release('stick','thumb')
  drive.step(.1,true)
  assert.ok(drive.s.handbrake===0 && drive.s.throttle===1 && Math.abs(drive.s.steer)<.1)
  drive.clear()
  drive.step(.1,true)
  assert.equal(drive.s.throttle,0)
})

test('aim takes the camera bearing once per push and turns through the real steering rack', () => {
  const drive = createDrive(manifest,createCollisionWorld()), s = drive.s
  const start = Math.PI-.12, camera = start+.2
  drive.reset(0,{x:300,z:200,yaw:start,speed:0,steer:0,wheelSpin:0})
  drive.press('stick','left',{mode:'a',x:-.48,y:.36},camera)
  drive.step(1/120,true)
  assert.ok(Math.abs(s.throttle-.6)<1e-6)
  // Leaving zero changes sign, so stepVehicle uses its centring rate once.
  assert.equal(s.steer,spec.centreRate/120)
  assert.ok(Math.abs(s.yaw-start)<.001)
  for (let i=0;i<105;i++) {
    // The chase moves as the car turns. Moving farther along the same
    // heading must not feed that movement back into the target bearing.
    drive.press('stick','left',{mode:'a',x:-.8,y:.6},s.yaw)
    drive.step(.05,true)
  }
  assert.ok(Math.abs(s.yaw-camera-Math.atan2(.8,.6))<.02 && Math.abs(s.steer)<.01)
  drive.press('stick','left',{mode:'a',x:0,y:0},s.yaw)
  drive.step(.05,true)
  assert.equal(s.throttle,0)
  drive.press('stick','left',{mode:'a',x:1,y:0},s.yaw)
  drive.step(.05,true)
  assert.ok(s.steer<-.1 && s.throttle>0 && s.brake===0)
})

test('pulling back brakes, then reverses. Axes, split pedals and auto gas remain independent', () => {
  const drive = createDrive(manifest,createCollisionWorld()), s = drive.s
  const push = (mode,x,y) => drive.press('stick','left',{mode,x,y})
  drive.reset(0,{x:300,z:200,yaw:0,speed:6,steer:0,wheelSpin:0})
  push('a',0,-1)
  drive.step(.1,true)
  assert.ok(s.brake===1 && !s.reversing && s.vx>0 && s.vx<6)
  for (let i=0;i<16;i++) drive.step(.1,true)
  assert.ok(s.reversing && s.vx<0 && Math.abs(s.yaw)<.001)
  drive.reset()
  push('b',.6,.4)
  drive.step(.1,true)
  assert.ok(s.steer<-.2 && s.throttle===.4)
  push('b',.6,-.4)
  drive.step(.1,true)
  assert.ok(s.steer<-.2 && s.throttle===0 && s.brake===.4)
  drive.reset()
  push('c',-.8,.6)
  drive.step(.1,true)
  assert.ok(s.steer>0 && s.throttle===0)
  drive.press('pedal','right',{y:.45})
  drive.step(.1,true)
  assert.equal(s.throttle,.45)
  drive.release('pedal','right')
  push('d',0,0)
  drive.step(.1,true)
  assert.ok(s.throttle>.5)
  drive.press('brake','right')
  drive.step(.1,true)
  assert.ok(s.brake===1 && s.throttle===0)
  drive.clear()
  drive.step(.1,true)
  assert.equal(s.throttle+s.brake,0)
})

test('free drive uses fixed steps, stops at the seawall and resets with no stuck input', () => {
  const a = createDrive(manifest), b = createDrive(manifest)
  const model = createCarModel(), frame = createFrame()
  model.reset(frame)
  for (const d of [a,b]) {
    d.reset(endTime)
    d.press('gas','finger')
  }
  for (let i=0;i<120;i++) {
    a.step(1/60,false)
    b.step(1/120,false); b.step(1/120,false)
    model.advance(Object.assign(frame,a.s),1/60)
  }
  assert.deepEqual(a.s,b.s)
  // Still pulling in first here. The old 6 m/s gear guess misreported second.
  assert.equal(telemetry(a.s,model.state).gear,1)
  assert.ok(a.s.speed>9 && a.s.z<5 && a.s.throttle===1)
  let peak = 0
  // Contact resets on each physics step. Sample both halves of each 60 Hz frame.
  for (let i=0;i<600;i++) {
    a.step(1/120,false)
    model.advance(Object.assign(frame,a.s),1/120)
    peak = Math.max(peak,a.s.contact)
    assert.ok(a.s.z>=-31+spec.front-.01)
  }
  assert.ok(peak>5)
  a.release('gas','finger')
  a.press('brake','key')
  for (let i=0;i<90;i++) {
    a.step(1/60,false)
    model.advance(Object.assign(frame,a.s),1/60)
  }
  assert.equal(telemetry(a.s,model.state).gear,-1)
  a.reset()
  const times = [...a.times]
  a.step(1/60,true)
  assert.deepEqual(a.times,times)
  assert.equal(a.s.speed,0)
  assert.equal(a.s.z,14)
  assert.equal(a.s.throttle,0)
  assert.ok(follow(a.s,true).eye.every(Number.isFinite))
})

test('held gas on the straight shifts under load, then cruises in a higher gear', () => {
  // Include the east approach for a sustained pull beyond the last city block.
  const straight = createCollisionWorld({bounds:{x0:-82.5,x1:150,z0:-31,z1:-22}})
  const drive = createDrive(manifest,straight), f = createFrame(), model = createCarModel()
  drive.reset(traffic.map((_,i)=>trafficTime(i,0)),
    { x:144,z:-26.5,yaw:-Math.PI/2,speed:0,steer:0,wheelSpin:0 })
  model.reset(f)
  drive.press('gas','key')
  const shifts = []
  let steady = 0, rpm = 0
  for (let i=1;i<=12*60;i++) {
    drive.step(1/60,false)
    const s = drive.s
    animeAudio(f,{...s,y:0},follow(s,false),1.6,i*1000/60,true,false)
    const car = telemetry(s,model.advance(f,1/60))
    assert.equal(car.gear,model.state.gear)
    assert.equal(car.rpm,Math.round(model.state.rpm))
    assert.equal(s.contact,0)
    if (car.gear!==shifts.at(-1)?.gear) shifts.push({gear:car.gear,metres:144-s.x})
    if (s.speed>15 && Math.abs(s.ax)<.1) {
      assert.ok(car.rpm<6000 && car.gear>=4 && f.throttle<.15)
      steady++
      rpm = car.rpm
    }
  }
  assert.deepEqual(shifts.slice(0,4).map(v=>v.gear),[1,2,3,4])
  assert.ok(shifts[3].metres<90)
  assert.ok(steady>90 && rpm<3200 && drive.s.speed>22 && drive.s.speed<25)
})

test('the railway straight reaches cruising gear with the expanded grid and fleet', () => {
  const drive = createDrive(manifest), model = createCarModel(), frame = createFrame()
  drive.reset(traffic.map((_,i)=>trafficTime(i,highlightEnd)),
    {x:east,z:rail,yaw:-Math.PI/2,speed:0,steer:0,wheelSpin:0})
  model.reset(frame)
  drive.press('gas','key')
  const gears = new Set()
  for (let i=0;i<600 && drive.s.x>bluff+5;i++) {
    drive.step(1/60,false)
    gears.add(model.advance(Object.assign(frame,drive.s),1/60).gear)
    assert.equal(drive.s.contact,0)
  }
  assert.deepEqual([...gears],[1,2,3,4,5])
  assert.ok(drive.s.x<=bluff+5 && drive.s.speed>23 && model.state.rpm<3000)
})

test('the city quay has room for four gears and a stop before the kerb', () => {
  const drive = createDrive(manifest), f = createFrame(), model = createCarModel()
  drive.reset(traffic.map((_,i)=>trafficTime(i,0)),highlightsAt(0).car)
  model.reset(Object.assign(f,drive.s))
  drive.press('gas','finger')
  for (let i=0;i<360 && drive.s.x> -38;i++) {
    drive.step(1/60,false)
    model.advance(Object.assign(f,drive.s),1/60)
    assert.ok(!drive.s.contact && drive.s.speed>7)
  }
  assert.ok(drive.s.x<=-38 && model.state.gear>=4)
  drive.release('gas','finger')
  drive.press('brake','finger')
  const startX = drive.s.x
  for (let i=0;i<180 && drive.s.speed>.4;i++) drive.step(1/60,false)
  assert.ok(drive.s.speed<=.4 && startX-drive.s.x<30 && !drive.s.contact)
})

test('through streets are open past the former ends, parking, blocks and outer kerbs are solid', () => {
  const world = kerbs()
  for (const [x,z] of [[-60,32],[-60,-22],[0,-22],[-28,32],[-28,42],[3.68,6],[0,32],[-28,59.2],[-82.4,-26.5]]) {
    assert.equal(world.contact({x,z,r:.9}),null)
  }
  for (const [x,z] of [[-60,45],[4,0],[8.4,7.78],[-54,70.93],[-28,71.8],[-1,-30.8],[-122.4,-26.5],[22,37]]) {
    assert.ok(world.contact({x,z,r:.9}))
  }
})
