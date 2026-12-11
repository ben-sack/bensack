import {readFileSync,writeFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {createModules,seatableRelaxation} from '../lib/world/modules.mjs'
import {createSeating} from '../lib/world/seating.mjs'
import {groundNavigation} from '../lib/world/ground-navigation.mjs'
import {coastalScene,coastalObjects} from '../lib/world/coastal.mjs'
import {createSceneEditor} from '../lib/world/scene-config.mjs'
import {groundGeometry,projection} from '../lib/world/projection.mjs'
import {createBehaviorWorld} from '../lib/world/behavior-world.mjs'
import {readingAnimations,putAwayStudy} from '../lib/world/quiet-activities.mjs'
import {createDepthRoute,depthPhysics} from '../lib/world/depth-route.mjs'

export function seededRandom(seed=1){let x=seed>>>0;return ()=>{x+=0x6D2B79F5;let t=Math.imul(x^x>>>15,1|x);t^=t+Math.imul(t^t>>>7,61|t);return ((t^t>>>14)>>>0)/4294967296}}
const json=p=>JSON.parse(readFileSync(new URL('../public/sprite-world/'+p+'/manifest.json',import.meta.url)))
export function fixture(seed=1,scene='alpine',Planner=null){
 const random=seededRandom(seed),M=createModules(),w=new M.SpritePhysics.World(json('.'))
 const SE=createSceneEditor(M.SpriteSceneEditor,json('coastal'))
 M.SpriteNature.SCENES.coastal=structuredClone(coastalScene)
 const g=groundGeometry(projection(900,900),SE.rockGeometry(scene==='coastal'?coastalObjects:[['boulder',769,490,24,.87,0]]))
 w.platforms=g.platforms;w.obstacles=g.obstacles;w.platform=g.ground;w.x=425;w.y=490;w.autoGrab=false
 const routes=Planner?createDepthRoute(w):null
 if(routes)depthPhysics(w,p=>routes.ignore(p))
 const nav=groundNavigation(new M.SpriteNavigation.Navigator(w,{random}),()=>false,()=>undefined,{ignore:p=>routes?.ignore(p)??false});nav.chooseGoal=()=>{};nav.setMode('roam')
 const activity=seatableRelaxation(new M.SpriteRelaxation.Relaxation(json('relaxation')))
 const dog=new M.SpriteCompanion.Companion(json('dog'),g.obstacles,{random});dog.reset(375)
 const weather={enabled:false,exposure:()=>({rain:0,snow:0}),shelters:()=>[]},opts={trees:true,ground:true,sky:true}
 const living=new (Planner??M.SpriteLiving.LivingController)(w,nav,activity,dog,weather,M.SpriteNature.SCENES,{random})
 const seat=createSeating(w,nav,activity,dog,living)
 let behavior
 if(Planner){
   const traversal=json('traversal');Object.assign(activity.m.animations,readingAnimations(traversal),{look:{frames:traversal.clips.look,fps:2,loop:false}})
   behavior=createBehaviorWorld({world:w,nav,dog,activity,graphite:{selection:()=>null},random,
     loadPack:async name=>({manifest:json(name),renderer:{}}),
     state:()=>({ready:true,bounds:[43,857],scene,livingGoal:living.ownedGoal}),
     beforeAction:()=>{living.cancel();seat.cancel()},step:(dt,input)=>seat.step(dt,input)})
   living.attach({seating:seat,routes,action:k=>behavior.request(k),actionState:()=>behavior.snapshot(),canFetch:()=>behavior.canAutonomousFetch(),quiet:{
     async start(k,valid){if(!valid())return false;activity.play([k]);return true},
     cancel(){},putAway:options=>putAwayStudy(activity,options),
   }})
 }
 return {w,nav,activity,dog,weather,opts,living,seat,random,scene,behavior,routes}
}
export async function simulate({seed=1,scene='alpine',seconds=1200,Planner=null}={}){
 const f=fixture(seed,scene,Planner),{w,nav,activity,dog,weather,opts,living,seat,random,behavior,routes}=f
 const dt=1/30,timeline=[],durations=[],counts={},oldRandom=Math.random
 let stationary=0,distance=0,moving=0,last='',since=0,maxDwell=0,dwell=0,switches=0
 // Frozen seating used ambient randomness. Scope it to this synchronous run.
 Math.random=random
 try{for(let t=0;t<seconds;t+=dt){
   const x=w.x,y=w.y;living.advance?.(dt);routes?.tick()
   const owned=behavior?.tick(dt)
   if(!owned?.human){
     const seatInput=seat.tick(dt,false)
     const hold=Planner?living.tick(dt,scene,opts,{pace:'quiet',seatActive:seat.active}):seatInput!==null||living.tick(dt,scene,opts,{pace:'quiet'})
     seat.step(dt,activity.active?{}:seatInput??(hold?{}:nav.tick(dt)))
     if(activity.active)activity.tick(dt,w,dog)
   }
   if(!owned?.dog)dog.tick(dt,w,weather,scene,opts)
   if(Planner)await Promise.resolve()
   const delta=Math.hypot(w.x-x,w.y-y);distance+=delta
   if(delta<.01){stationary+=dt;dwell+=dt;maxDwell=Math.max(maxDwell,dwell)}else{moving+=dt;dwell=0}
   const kind=living.plan?.kind??(seat.active?'rockSit':living.phase)
   if(kind!==last){if(last)durations.push({kind:last,seconds:+(t-since).toFixed(1)});counts[kind]=(counts[kind]||0)+1;switches++;if(timeline.length<100)timeline.push({t:+t.toFixed(1),kind,x:+w.x.toFixed(1),posture:activity.name||w.state});last=kind;since=t}
 }}finally{Math.random=oldRandom}
 durations.push({kind:last,seconds:+(seconds-since).toFixed(1)})
 const intentions=Object.entries(counts).filter(([k])=>!['choose','pause','wake','loading','travel'].includes(k)).reduce((s,[,n])=>s+n,0)
 return {seed,scene,seconds,stationary:+(stationary/seconds).toFixed(4),distance:+distance.toFixed(1),maxDwell:+maxDwell.toFixed(1),switches,intentions,counts,durations,timeline,planner:living.snapshot?.()}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const Planner=process.argv.includes('--v2')?(await import('../lib/world/living-planner.mjs')).LivingPlanner:null
 const runs=[]
 for(const scene of ['coastal','alpine'])for(let i=0;i<12;i++)runs.push(await simulate({seed:i+1,scene,seconds:600+(i%3)*600,Planner}))
 const report={policy:Planner?'v2':'baseline',step:1/30,runs,summary:{sessions:runs.length,stationary:runs.reduce((s,r)=>s+r.stationary,0)/runs.length,meanDistance:runs.reduce((s,r)=>s+r.distance,0)/runs.length,meanSwitches:runs.reduce((s,r)=>s+r.switches,0)/runs.length,meanIntentions:runs.reduce((s,r)=>s+r.intentions,0)/runs.length}}
 const file=process.argv.find(a=>a.endsWith('.json'));if(file)writeFileSync(file,JSON.stringify(report,null,2)+'\n')
 console.log(JSON.stringify(report.summary,null,2))
}
