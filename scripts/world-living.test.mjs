import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {LivingPlanner,LIVING_TUNING,seededRandom} from '../lib/world/living-planner.mjs'
import {fixture,simulate} from './living-simulation.mjs'
import {createQuietActivities} from '../lib/world/quiet-activities.mjs'

async function step(f,seconds){
 const {living:l,w,nav,seat,activity:a,dog,weather,opts,scene,behavior}=f,dt=1/60
 for(let i=0;i<seconds*60;i++){
   l.advance(dt);f.routes?.tick();const owned=behavior?.tick(dt)
   if(!owned?.human){const input=seat.tick(dt,false),hold=l.tick(dt,scene,opts,{seatActive:seat.active});seat.step(dt,a.active?{}:input??(hold?{}:nav.tick(dt)));if(a.active)a.tick(dt,w,dog)}
   if(!owned?.dog)dog.tick(dt,w,weather,scene,opts)
   await Promise.resolve()
 }
}
test('seeded real-physics sessions reproduce choices, remain bounded and include long quiet moments',async()=>{
 const a=await simulate({seed:5,seconds:1200,Planner:LivingPlanner}),b=await simulate({seed:5,seconds:1200,Planner:LivingPlanner})
 assert.deepEqual(a,b);assert.ok(a.stationary>.7&&a.stationary<=1)
 assert.ok(a.distance>100&&a.intentions>=3,'a quiet session makes purposeful changes rather than stranding a route')
 assert.ok(a.maxDwell>120);assert.ok(a.switches<60)
 for(const v of Object.values(a.planner.motivations))assert.ok(v>=0&&v<=1)
 assert.ok(a.planner.history.length<=40&&a.planner.visits.length<=12&&a.planner.failures.length<=12)
 assert.notDeepEqual(Array.from({length:8},seededRandom(1)),Array.from({length:8},seededRandom(2)))
})
test('representative 10–30 minute runs improve pacing without mandatory stationary quotas',async()=>{
 const runs=[]
 for(const scene of ['coastal','alpine'])for(const seed of [1,2,3])runs.push(await simulate({seed,scene,seconds:seed*600,Planner:LivingPlanner}))
 const stationary=runs.reduce((s,r)=>s+r.stationary,0)/runs.length
 assert.ok(stationary>.7&&stationary<.9,stationary)
 assert.ok(runs.some(r=>r.counts.read||r.counts.sketch))
 assert.ok(runs.every(r=>r.planner.failures.length===0))
 const baseline=JSON.parse(readFileSync(new URL('../docs/world-preview/LIVING-BASELINE.json',import.meta.url)))
 assert.ok(stationary>baseline.summary.stationary)
 assert.ok(runs.reduce((s,r)=>s+r.switches,0)/runs.length<baseline.summary.meanSwitches/2)
})
test('managed rock visits persist beyond the old timeout and share reading/sketching in place',async()=>{
 const f=fixture(1,'coastal',LivingPlanner),{living:l,w,seat,activity:a}=f
 l.scene=f.scene;assert.ok(l.request('read',f.scene,f.opts));await step(f,8)
 assert.equal(l.plan.kind,'read');assert.equal(a.name,'read');assert.equal(seat.posture,'sit')
 const x=w.x;l.plan.duration=10000;await step(f,150)
 assert.equal(a.name,'read');assert.equal(w.x,x);assert.equal(seat.posture,'sit')
 assert.ok(l.request('sketch',f.scene,f.opts));await step(f,.1)
 assert.equal(a.name,'sketch');assert.equal(w.x,x);assert.equal(seat.posture,'sit')
 l.executors.quiet.putAway({stand:true});seat.release({wake:false});l.phase='wake';await step(f,5)
 assert.equal(w.platform.id,'ground');assert.notEqual(a.name,'sketch')
})
test('ground and short seats reject dangling study poses and uncertified lean contacts',()=>{
 const f=fixture(1,'coastal',LivingPlanner),points=f.living.points(f.scene,f.opts)
 for(const p of points)if(!p.rock)assert.ok(!p.types.includes('read')&&!p.types.includes('sketch'))
 const here=points.find(p=>!p.rock)
 assert.equal(f.living.rejection('lean',here,f.scene,f.opts),'no certified leaning contact')
 for(const p of f.w.platforms)if(p.seatable){p.y=480;p.seatX=undefined}
 assert.ok(f.living.points(f.scene,f.opts).filter(p=>p.rock).every(p=>!p.types.includes('read')))
})
test('study exits put the book away while seated, finish standing, then resume the chosen walk',async()=>{
 for(const scene of ['coastal','alpine'])for(const kind of ['read','sketch']){
  const f=fixture(1,scene,LivingPlanner),l=f.living;l.scene=scene
  assert.ok(l.request(kind,scene,f.opts));await step(f,10)
  assert.equal(f.activity.name,kind)
  const x=f.w.x,y=f.w.y,frames=[],standFrames=new Set()
  assert.ok(l.request('observe',scene,f.opts,{destination:'edge-left'}))
  assert.equal(l.phase,'wake');assert.equal(l.pendingChoice.kind,'observe')
  for(let i=0;i<32;i++){
   const a=f.activity
   if(a.name===kind+'PutAway')frames.push(a.clip().frames[Math.min(a.clip().frames.length-1,Math.floor(a.time*a.clip().fps+1e-7))])
   if(a.name==='ledgeStandUp')standFrames.add(a.clip().frames[Math.min(a.clip().frames.length-1,Math.floor(a.time*a.clip().fps+1e-7))])
   assert.equal(f.w.x,x,'no walking during put-away or stand-up')
   assert.equal(f.w.y,y,'support stays fixed during put-away or stand-up')
   await step(f,.05)
  }
  assert.equal(frames[0],kind==='read'?'read5':'sketch5')
  assert.ok(frames.includes('seat0'),'book is absent before standing')
  assert.deepEqual([...standFrames],['ledge','crouch','stand'])
  await step(f,25)
  assert.equal(f.w.platform.id,'ground');assert.equal(l.plan.kind,'observe');assert.ok(f.w.x<x-30)
 }
})
test('continuation preserves posture and intention; manual and weather priorities release ownership',async()=>{
 const f=fixture(4,'alpine',LivingPlanner),l=f.living;l.scene=f.scene
 assert.ok(l.request('sit',f.scene,f.opts));await step(f,2)
 const p=l.plan,x=f.w.x
 l.choose=()=>({kind:p.kind,point:p.point,continue:true});p.duration=0;l.decisionWait=0
 await step(f,.1);assert.equal(l.plan,p);assert.equal(f.w.x,x);assert.equal(f.activity.name,'groundSitHold');assert.ok(l.continuations>0)
 f.nav.setMode('manual');l.tick(.1,f.scene,f.opts);assert.equal(l.plan,null);assert.equal(f.nav.mode,'manual')
 f.activity.reset();f.nav.setMode('roam');assert.ok(l.request('sit',f.scene,f.opts));await step(f,1)
 l.tick(.1,f.scene,f.opts,{weatherPriority:true});assert.equal(l.plan,null)
 assert.ok(['groundStandUp',null].includes(f.activity.name))
})
test('a selected reading intention survives getting up instead of being rolled again',async()=>{
 const f=fixture(4,'alpine',LivingPlanner),l=f.living;l.scene=f.scene
 assert.ok(l.request('sit',f.scene,f.opts));await step(f,2)
 const point=l.points(f.scene,f.opts).find(p=>p.rock);let decisions=0
 l.choose=()=>{decisions++;return {kind:'read',point}}
 l.plan.duration=0;l.decisionWait=0
 await step(f,.1);assert.equal(l.pendingChoice?.kind,'read');assert.equal(f.activity.name,'groundStandUp')
 await step(f,25);assert.equal(l.plan?.kind,'read');assert.equal(f.activity.name,'read')
 assert.equal(decisions,1,'wake transition preserves the already chosen intention')
})
test('failed routes cool down destinations, do not steal foreign goals, and recover',()=>{
 const f=fixture(2,'alpine',LivingPlanner),l=f.living;l.scene=f.scene
 const point=l.points(f.scene,f.opts).find(p=>p.id.startsWith('open')&&Math.abs(p.x-f.w.x)>100)
 l.start({kind:'sit',point});const foreign={id:'ground',x:500,y:490};f.nav.goal=foreign
 l.tick(.1,f.scene,f.opts);assert.equal(l.plan,null);assert.equal(f.nav.goal,foreign)
 assert.equal(l.failures[0].id,point.id);assert.match(l.rejection('sit',point,f.scene,f.opts),/cooling down/)
 l.advance(91);assert.equal(l.failures.length,0)
})
test('scenery edits invalidate owned affordances and protected Andy is never recruited',async()=>{
 const f=fixture(1,'coastal',LivingPlanner),l=f.living;l.scene=f.scene
 assert.ok(l.request('rockSit',f.scene,f.opts));await step(f,6)
 const support=f.w.platform;support.x+=30
 await step(f,.1);assert.equal(f.seat.active,false)
 f.dog.setState('sleep');const p=l.points(f.scene,f.opts).find(p=>!p.rock)
 assert.match(l.rejection('pet',p,f.scene,f.opts),/protected/)
 assert.match(l.rejection('fetch',p,f.scene,f.opts),/protected/)
})
test('late atlas completion cannot start reading after cancellation or disposal',async()=>{
 let resolve
 const ready=new Promise(r=>{resolve=r}),manifest=JSON.parse(readFileSync(new URL('../public/sprite-world/traversal/manifest.json',import.meta.url)))
 const assets={manifest:()=>ready,own:r=>r,image:async()=>({}),live(){},release(){}}
 const activity={m:{animations:{}},play(){throw Error('stale activity acquired ownership')}}
 const q=createQuietActivities({assets,Renderer:class{},activity,world:{platform:{seatable:true}},eligible:()=>true})
 const request=q.start('read');q.cancel();resolve(manifest);assert.equal(await request,false)
})
test('accelerated review can await the complete activity admission before restoring pause',async()=>{
 let resolve,paused=false;const played=[]
 const ready=new Promise(r=>{resolve=r}),manifest=JSON.parse(readFileSync(new URL('../public/sprite-world/traversal/manifest.json',import.meta.url)))
 const assets={manifest:()=>ready,own:r=>r,image:async()=>({}),live(){},release(){}}
 const activity={m:{animations:{}},play:names=>played.push(...names)}
 const q=createQuietActivities({assets,Renderer:class{},activity,world:{platform:{seatable:true}},seated:()=>true,eligible:()=>!paused})
 const request=q.start('read');resolve(manifest);assert.equal(await q.settled(),true)
 paused=true;assert.equal(await request,true);assert.deepEqual(played,['read'])
})
test('quiet study rejects standing on a seat and rechecks posture after asset loading',async()=>{
 for(const kind of ['read','sketch']){
  let resolve,seated=true;const played=[]
  const ready=new Promise(r=>{resolve=r}),manifest=JSON.parse(readFileSync(new URL('../public/sprite-world/traversal/manifest.json',import.meta.url)))
  const assets={manifest:()=>ready,own:r=>r,image:async()=>({}),live(){},release(){}}
  const activity={m:{animations:{}},play:names=>played.push(...names)}
  const q=createQuietActivities({assets,Renderer:class{},activity,world:{platform:{seatable:true}},seated:()=>seated})
  const pending=q.start(kind);seated=false;resolve(manifest)
  assert.equal(await pending,false,'standing before decode finishes cannot acquire study')
  assert.equal(await q.start(kind),false,'elevated support alone is insufficient')
  assert.deepEqual(played,[])
  seated=true;assert.equal(await q.start(kind),true);assert.deepEqual(played,[kind])
 }
})
test('weather and route geometry reject unsafe opportunities before scoring; explicit petting is remembered',()=>{
 const f=fixture(2,'alpine',LivingPlanner),l=f.living,p=l.points(f.scene,f.opts).find(p=>!p.rock&&p.x<f.w.x-100)
 f.weather.exposure=()=>({rain:.8,snow:0});assert.equal(l.rejection('sit',p,f.scene,f.opts),'exposed to weather')
 f.weather.exposure=()=>({rain:0,snow:0});f.w.obstacles.push({id:'unreviewed-tall',x:(p.x+f.w.x)/2,y:400,w:25,bottom:490})
 assert.equal(l.rejection('sit',p,f.scene,f.opts),'route exceeds reviewed traversal height')
 f.dog.pet();l.advance(.1);assert.equal(l.companionInteractions.at(-1).kind,'pet');assert.ok(l.cooldowns.social>0)
})
test('the unified arbiter performs exactly one physics update per world step',async()=>{
 const f=fixture(7,'coastal',LivingPlanner),tick=f.w.tick.bind(f.w);let updates=0
 f.w.tick=(...args)=>{updates++;return tick(...args)}
 await step(f,120);assert.equal(updates,120*60)
 assert.equal(LIVING_TUNING.decisionSeconds,1)
})
