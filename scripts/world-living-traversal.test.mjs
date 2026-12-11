import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createModules,seatableRelaxation} from '../lib/world/modules.mjs'
import {LivingPlanner,seededRandom} from '../lib/world/living-planner.mjs'
import {createSeating} from '../lib/world/seating.mjs'
import {createTraversal} from '../lib/world/traversal-world.mjs'
import {groundNavigation} from '../lib/world/ground-navigation.mjs'
import {createSceneEditor} from '../lib/world/scene-config.mjs'
import {SUPPORTED_ASCENT_RATE,supportedFixtureHeight,calibratedSupportGeometry} from '../lib/world/supported-traversal.mjs'
import {readingAnimations,putAwayStudy} from '../lib/world/quiet-activities.mjs'
import {createDepthRoute,depthPhysics} from '../lib/world/depth-route.mjs'

const json=p=>JSON.parse(readFileSync(new URL('../public/sprite-world/'+p+'/manifest.json',import.meta.url)))
test('unified planner shares supported ascent, long study, in-place change and descent through one clock',async()=>{
 for(const kind of ['boulder','driftwood'])for(const dir of [-1,1])for(const mirror of [0,1]){
  const M=createModules(),w=new M.SpritePhysics.World(json('.'))
  const SE=createSceneEditor(M.SpriteSceneEditor,json('coastal'))
  const rock={...calibratedSupportGeometry(SE.rockGeometry([[kind,450,490,supportedFixtureHeight(kind,21),.9,mirror]])[0],21),solid:true}
  const incidental={id:'incidental',kind:'boulder',seatable:true,solid:true,x:dir>0?rock.x-125:rock.x+rock.w+100,y:470,w:35,bottom:490}
  w.platforms=[w.platforms[0],rock,incidental];w.obstacles=[rock,incidental];w.platform=w.platforms[0]
  w.x=dir>0?rock.x-250:rock.x+rock.w+250;w.autoGrab=false
  const routes=createDepthRoute(w);depthPhysics(w,p=>routes.ignore(p))
  const activity=seatableRelaxation(new M.SpriteRelaxation.Relaxation(json('relaxation')))
  Object.assign(activity.m.animations,readingAnimations(json('traversal')))
  const traversal=createTraversal(w,{enabled:true,supported:true,ascentRate:SUPPORTED_ASCENT_RATE,allowed:()=>!activity.active,contactFit:()=>true,ignore:p=>routes.ignore(p)})
  traversal.setArt({manifest:json('traversal'),images:[]})
  traversal.setSupportedArt(Object.fromEntries(['up','down'].map(k=>[k,{manifest:json('mantle-'+k),images:[]}])) )
  const nav=groundNavigation(new M.SpriteNavigation.Navigator(w),p=>traversal.canStep(p),(p,d)=>traversal.entryX('up',p,d),{ignore:p=>routes.ignore(p)})
  nav.chooseGoal=()=>{};nav.setMode('roam')
  const dog={enabled:false},weather={exposure:()=>({rain:0,snow:0})}
  const living=new LivingPlanner(w,nav,activity,dog,weather,{alpine:{trees:[]}},{random:seededRandom(4)})
  const seat=createSeating(w,nav,activity,dog,living,traversal),opts={trees:false,ground:true}
  // Asset admission is tested separately and in Chromium. These executions use
  // the same approved clips while keeping this physics regression synchronous.
  living.attach({seating:seat,routes,quiet:{cancel(){},putAway:options=>putAwayStudy(activity,options),async start(k,valid){if(!valid())return false;activity.play([k]);return true}}})
  const sitDownFrames=new Set();let seatedHold=0
  async function step(seconds){
   for(let i=0;i<seconds*120;i++){
    const time=w.time;living.advance(1/120);routes.tick()
    const input=seat.tick(1/120,false),hold=living.tick(1/120,'alpine',opts,{seatActive:seat.active})
    if(activity.name==='ledgeSitDown')sitDownFrames.add(activity.clip().frames[Math.min(activity.clip().frames.length-1,Math.floor(activity.time*activity.clip().fps))])
    if(activity.name==='ledgeDangle')seatedHold+=1/120
    if(['read','sketch'].includes(activity.name)){
     assert.ok(seat.seated,'study requires completed seating')
     assert.deepEqual([...sitDownFrames],['stand','crouch','ledge'],'all sit-down poses precede opening the book')
     assert.ok(seatedHold>=.99,'a visible seated pause precedes study')
    }
    seat.step(1/120,activity.active?{}:input??(hold?{}:nav.tick(1/120)))
    if(activity.active)activity.tick(1/120,w,dog)
    assert.ok(Math.abs(w.time-time-1/120)<1e-8,'one physics or traversal update')
    assert.ok(!['jump','fall'].includes(w.state),'incidental props do not force a hop or defeat the deliberate ascent')
    await Promise.resolve()
   }
  }
  assert.ok(living.request('read','alpine',opts,{destination:rock.id}));await step(10)
  assert.equal(activity.name,'read');assert.equal(w.platform,rock);assert.equal(traversal.snapshot().completed,1)
  living.plan.duration=10000;const x=w.x;await step(125)
  assert.equal(activity.name,'read');assert.equal(w.x,x)
  assert.ok(living.request('sketch','alpine',opts));await step(.1)
  assert.equal(activity.name,'sketch');assert.equal(w.x,x)
  living.executors.quiet.putAway({stand:true});seat.release({wake:false});living.phase='wake';await step(6)
  assert.equal(w.platform.id,'ground');assert.equal(traversal.snapshot().completed,2)
 }
})
