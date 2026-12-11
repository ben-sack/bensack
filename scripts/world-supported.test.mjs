import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {createModules,seatableRelaxation} from '../lib/world/modules.mjs'
import {createTraversal,traversalAssets} from '../lib/world/traversal-world.mjs'
import {WorldAssets} from '../lib/world/assets.mjs'
import {Traversal} from '../lib/world/traversal.mjs'
import {worldFeatures} from '../lib/world/traversal-config.mjs'
import {supportedPlan,supportedEligible,ROOTS,supportedFixtureHeight,calibratedSupportGeometry,supportedSceneGeometry} from '../lib/world/supported-traversal.mjs'
import {groundNavigation} from '../lib/world/ground-navigation.mjs'
import {createSeating} from '../lib/world/seating.mjs'
import {createSceneEditor} from '../lib/world/scene-config.mjs'
const json=p=>JSON.parse(readFileSync(new URL('../'+p,import.meta.url)))
const art=Object.fromEntries(['up','down'].map(kind=>[kind,{manifest:json('public/sprite-world/mantle-'+kind+'/manifest.json'),images:[{},{}]}]))
const stepArt={manifest:json('public/sprite-world/traversal/manifest.json'),images:[{},{}]}
function fixture({height=21,kind='boulder',dir=1,mirror=0,scale=.5,enabled=true,contact=true,ascentRate=1,stock=false}={}){
 const M=createModules(),w=new M.SpritePhysics.World(json('public/sprite-world/manifest.json'));w.scale=scale;w.autoGrab=false
 const SE=createSceneEditor(M.SpriteSceneEditor,json('public/sprite-world/coastal/manifest.json')),h=height*scale/.5
 const calibrated=enabled&&height>=21&&height<=21.5
 const base={...SE.rockGeometry([[kind,450,490,stock?39*scale/.5:calibrated?supportedFixtureHeight(kind,h):kind==='driftwood'?h/.48:h,.9,mirror]])[0],solid:true}
 const rock=stock?supportedSceneGeometry(base,scale,{stockDriftwood:true}):calibrated?calibratedSupportGeometry(base,h):base
 w.platforms=[w.platforms[0],rock];w.obstacles=[rock];w.platform=w.platforms[0];w.x=(dir>0?rock.x:rock.x+rock.w)-dir*40
 let allowed=true
 const traversal=createTraversal(w,{enabled:true,supported:enabled,ascentRate,allowed:()=>allowed,contactFit:()=>contact});traversal.setArt(stepArt);traversal.setSupportedArt(art)
 const nav=groundNavigation(new M.SpriteNavigation.Navigator(w),p=>traversal.canStep(p),(p,d)=>traversal.entryX('up',p,d));nav.chooseGoal=()=>{}
 const activity=seatableRelaxation(new M.SpriteRelaxation.Relaxation(json('public/sprite-world/relaxation/manifest.json')))
 const seating=createSeating(w,nav,activity,null,{cancel(){}},traversal)
 return {w,rock,traversal,nav,seating,activity,unsafe:()=>{allowed=false},run(dt=1/120){const input=seating.tick(dt,false);seating.step(dt,activity.active?{}:input??nav.tick(dt));if(activity.active)activity.tick(dt,w)}}
}
test('supported geometry is limited to the native reference band and sufficient width',()=>{
 for(const scale of [.35,.5]){
  for(const h of [42,43])assert.ok(supportedEligible({seatable:true,kind:'boulder',y:490-h*scale,w:60*scale},scale,490))
  for(const h of [24,34,41,41.9,43.1,50,80])assert.equal(supportedEligible({seatable:true,kind:'boulder',y:490-h*scale,w:100},scale,490),false)
  assert.equal(supportedEligible({seatable:true,kind:'boulder',y:490-42*scale,w:59*scale},scale,490),false)
 }
})
test('frozen frame timing, direction and surface origin are independent of the collision root',()=>{
 for(const scale of [.35,.5])for(const dir of [-1,1])for(const kind of ['up','down']){
  const {rock}=fixture({scale}),plan=supportedPlan(kind,rock,dir,scale,490,art[kind]);assert.ok(plan)
  assert.ok(Math.abs(plan.duration-(kind==='up'?1.5:1.55))<1e-9)
  plan.frames.forEach((f,i)=>{assert.equal(f.x,plan.origin.x+dir*(ROOTS[kind][i][0]-144)*scale);assert.equal(f.y,plan.origin.y+(ROOTS[kind][i][1]-160)*scale)})
  assert.equal(plan.end.y,kind==='up'?rock.y:490)
  const controller=new Traversal();controller.begin(plan,plan.start.x,plan.start.y)
  let sample,total=0
  while(total<plan.duration-1e-7){const dt=Math.min(.037,plan.duration-total-1e-7);sample=controller.tick(dt);assert.equal(sample.done,false);total+=dt}
  sample=controller.tick(.000001);assert.equal(sample.done,true);assert.equal(controller.completed,1);assert.equal(controller.tick(.5),null)
 }
})
test('natural supported ascent, top walking and descent have one clock, owner and ground landing',()=>{
 for(const height of [21,21.5])for(const kind of ['boulder','driftwood'])for(const dir of [-1,1])for(const mirror of [0,1])for(const scale of [.35,.5]){
  const f=fixture({height,kind,dir,mirror,scale}),{w,rock,traversal,nav}=f
  nav.setGoal('ground',(dir>0?rock.x+rock.w:rock.x)+dir*50)
  const clips=new Set();let top=false
  for(let i=0;i<2400&&nav.goal;i++){
   const time=w.time;f.run();assert.ok(Math.abs(w.time-time-1/120)<1e-9,'single physics or supported tick')
   const s=traversal.snapshot();if(s.active){clips.add(s.kind);assert.equal(s.mode,'supported');assert.equal(w.platform,null);assert.equal(w.vy,0)}
   top||=w.platform===rock;assert.ok(!['jump','fall'].includes(w.state),'no artificial ballistic impulse')
  }
  assert.equal(nav.goal,null,JSON.stringify({height,kind,dir,mirror,scale,x:w.x,state:w.state,traversal:traversal.snapshot()}));assert.equal(traversal.snapshot().completed,2);assert.deepEqual([...clips],['up','down']);assert.ok(top);assert.equal(w.platform.id,'ground');assert.equal(w.y,490)
 }
})
test('unsupported shapes, disabled gate and oversized props retain existing hop/fall behavior',()=>{
 for(const options of [{enabled:false},{height:30},{contact:false}]){
  const f=fixture(options),{w,rock,nav,traversal}=f;nav.setGoal('ground',rock.x+rock.w+50);let jumped=false
  for(let i=0;i<2000&&nav.goal;i++){f.run();jumped||=w.state==='jump'}
  assert.ok(jumped);assert.equal(traversal.snapshot().completed,0);assert.equal(nav.goal,null)
 }
})
test('clearance covers the full supported sprite corridor rather than only its proxy root',()=>{
 const f=fixture();f.w.x=f.traversal.entryX('up',f.rock,1)
 f.w.obstacles.push({id:'neighbor',x:f.w.x-16,y:430,w:5,bottom:490})
 assert.equal(f.traversal.canStep(f.rock),false)
 assert.equal(f.traversal.begin('up',f.rock,1),false)
})
test('interruption at every frame releases collision ownership without embedding or stale locks',()=>{
 for(const kind of ['up','down'])for(const phase of [.01,.25,.5,.75,1,1.25,1.48])for(const reason of ['reverse','run','jump','remove','move','mirror','weather','cancel']){
  const f=fixture(),{w,rock,traversal,seating}=f,plan=supportedPlan(kind,rock,1,w.scale,490,art[kind])
  w.x=plan.start.x;w.y=plan.start.y;w.platform=kind==='up'?w.platforms[0]:rock
  assert.ok(traversal.begin(kind,rock,1));for(let t=0;t<phase;t+=1/120)seating.step(1/120,{})
  if(reason==='remove'){w.platforms=[w.platforms[0]];w.obstacles=[]}
  if(reason==='move')rock.x+=10
  if(reason==='mirror')rock.art[5]=1
  if(reason==='weather')f.unsafe()
  if(reason==='cancel')traversal.cancel('reset')
  seating.step(1/120,reason==='reverse'?{left:true}:reason==='run'?{right:true,run:true}:reason==='jump'?{jump:true}:{})
  assert.equal(traversal.active,false,kind+':'+phase+':'+reason)
  for(let i=0;i<300;i++)seating.step(1/120,{})
  assert.ok(['ground',rock.id].includes(w.platform?.id));assert.equal(w.y,w.platform.y)
  const away=w.x<rock.x+rock.w/2?-1:1
  for(let i=0;i<900&&w.platform?.id!=='ground';i++)seating.step(1/120,{left:away<0,right:away>0})
  assert.equal(w.platform?.id,'ground',JSON.stringify({kind,phase,reason,x:w.x,y:w.y,state:w.state,action:traversal.snapshot()}));assert.equal(w.y,490)
 }
})
test('rendering holds one native surface transform and selects exact light/dark source frames',()=>{
 for(const scale of [.35,.5]){
 const f=fixture({scale}),p=supportedPlan('down',f.rock,-1,scale,490,art.down);f.w.x=p.start.x;f.w.y=p.start.y;f.w.platform=f.rock
 assert.ok(f.traversal.begin('down',f.rock,-1))
 const calls=[],ctx={save(){},restore(){},translate(...p){calls.push(['translate',...p])},scale(...p){calls.push(['scale',...p])},drawImage(...p){calls.push(['draw',...p])}}
 for(const dark of [false,true]){f.traversal.step(.25,{});f.traversal.draw(ctx,dark);assert.deepEqual(calls.at(-3),['translate',p.origin.x,p.origin.y]);assert.deepEqual(calls.at(-2),['scale',-scale,scale]);assert.equal(calls.at(-1)[1],art.down.images[dark?1:0]);assert.deepEqual(calls.at(-1).slice(-4),[-144,-160,288,288])}
 }
})
test('approved ascent, descent, Ben, Andy and small-step bytes remain frozen',()=>{
 for(const file of json('docs/world-preview/SUPPORTED-ASSETS.json').files){const data=readFileSync(new URL('../'+file.path,import.meta.url));assert.equal(data.length,file.bytes);assert.equal(createHash('sha256').update(data).digest('hex'),file.sha256,file.path)}
})
test('review contact profiles preserve source art registration and do not mutate saved geometry',()=>{
 for(const kind of ['boulder','driftwood']){
  const M=createModules(),SE=createSceneEditor(M.SpriteSceneEditor,json('public/sprite-world/coastal/manifest.json'))
  const a=[kind,450,490,supportedFixtureHeight(kind,21),.9,0],p=SE.rockGeometry([a])[0],before=structuredClone(p),profile=calibratedSupportGeometry(p,21)
  assert.deepEqual(p,before);assert.equal(profile.art,a);assert.equal(profile.y,469);assert.ok(profile.w>=30)
  assert.equal(profile.visualBounds.x,p.x);assert.equal(profile.visualBounds.w,p.w)
 }
})
test('optional traversal sheets load one theme, retry failed decode and respect owner disposal',async()=>{
 let fail=true;const seen=[]
 const assets=new WorldAssets({fetchJSON:async()=>art.down.manifest,createImage(){const image={src:'',async decode(){seen.push(this.src);if(fail){fail=false;throw Error('offline')}}};return image}})
 await assert.rejects(traversalAssets('/sprite-world/',assets,'mantle-down'),/offline/);assert.equal(assets.owners.size,0)
 const r=await traversalAssets('/sprite-world/',assets,'mantle-down');assert.equal(r.images[1],null);assert.equal(seen.length,2)
 await r.ensureTheme(true);assert.ok(seen.at(-1).endsWith('/atlas-dark.png'));assets.dispose();assert.deepEqual(r.images,[])
 await assert.rejects(r.ensureTheme(false),{name:'AbortError'})
})
test('supported seating adopts automatic ascent instead of interrupting it with a hop',()=>{
 for(const kind of ['boulder','driftwood'])for(const dir of [-1,1])for(const mirror of [0,1])for(const ascentRate of [1,1.1,1.265]){
  const f=fixture({kind,dir,mirror,ascentRate}),{w,rock,traversal,activity}=f
  assert.ok(f.seating.select(rock,true))
  let sat=false,stood=false
  for(let i=0;i<6000;i++){
   f.run();assert.ok(!['jump','fall'].includes(w.state),JSON.stringify({kind,dir,mirror,state:w.state,clip:traversal.snapshot()}))
   sat||=activity.name==='ledgeDangle';stood||=activity.name==='ledgeStandUp'
   if(sat&&!activity.active&&w.platform?.id==='ground'&&!f.seating.active)break
  }
  assert.ok(sat&&stood);assert.equal(traversal.snapshot().completed,2);assert.equal(w.platform?.id,'ground')
 }
})
test('preview ascent playback changes only clip time, preserving the clock, descent and frozen plan',()=>{
 for(const ascentRate of [1,1.1,1.265])for(const kind of ['up','down']){
  const f=fixture({ascentRate}),{w,rock,traversal,seating}=f
  const plan=supportedPlan(kind,rock,1,w.scale,490,art[kind])
  w.x=plan.start.x;w.y=plan.start.y;w.platform=kind==='up'?w.platforms[0]:rock
  const expected=(kind==='up'?1.5:1.55)/(kind==='up'?ascentRate:1),dt=1/120,start=w.time
  assert.ok(traversal.begin(kind,rock,1));assert.ok(traversal.owns(rock,kind));assert.equal(traversal.owns({id:'other'},kind),false)
  const frames=new Set()
  let elapsed=0
  while(traversal.active&&elapsed<3){
   frames.add(traversal.snapshot().frame);seating.step(dt,{});elapsed+=dt
   assert.ok(Math.abs(w.time-start-elapsed)<1e-9,'world clock stays at real simulation time')
   assert.equal(w.vy,0)
  }
  assert.ok(elapsed>=expected-1e-8&&elapsed<expected+dt+1e-8)
  assert.equal(frames.size,7);assert.equal(traversal.snapshot().completed,1);assert.equal(traversal.owns(rock),false)
  assert.ok(Math.abs(plan.duration-(kind==='up'?1.5:1.55))<1e-9,'source plan timing unchanged')
 }
})
test('Home enables Living Engine v2 by default while review seeds remain preview-only',()=>{
 for(const search of ['', '?autonomy=1&seed=7&supported=1&traversal=1']){
  const home=worldFeatures(false,search)
  assert.equal(home.homeTraversal,true);assert.equal(home.traversal,true);assert.equal(home.supportedTraversal,true)
  assert.equal(home.livingV2,true);assert.equal(home.livingSeed,undefined)
 }
 const preview=worldFeatures(true,'?autonomy=1&seed=7')
 assert.equal(preview.livingV2,true);assert.equal(preview.homeTraversal,false)
 assert.equal(preview.traversal,true);assert.equal(preview.supportedTraversal,true);assert.equal(preview.livingSeed,7)
 const studio=worldFeatures(true)
 assert.equal(studio.previewStudio,true);assert.equal(studio.livingV2,true);assert.equal(studio.traversal,true);assert.equal(studio.supportedTraversal,true)
 assert.equal(studio.welcomeAutoplay,false);assert.equal(studio.previewAutonomy,false)
 assert.equal(worldFeatures(true,'?traversal=1').supportedTraversal,true)
 assert.equal(worldFeatures(true,'?supported=1').supportedTraversal,true)
})
test('normal Alpine support reuses calibrated contacts without resizing or mutating scenery',()=>{
 const M=createModules(),SE=createSceneEditor(M.SpriteSceneEditor,json('public/sprite-world/coastal/manifest.json'))
 const art=['boulder',769,490,24,.87,0],p=SE.rockGeometry([art])[0],before=structuredClone(p)
 const support=supportedSceneGeometry(p,.5)
 assert.equal(support.y,469);assert.equal(support.art,art);assert.deepEqual(p,before);assert.equal(art[3],24)
 for(const a of [['boulder',745,490,20,.87,0],['driftwood',390,490,39,.92,0]]){
  const native=SE.rockGeometry([a])[0];assert.equal(supportedSceneGeometry(native,.5),native,'unvalidated stock coastal geometry stays unchanged')
 }
})
test('stock driftwood profile is opt-in, uses the trunk plane and leaves original artwork and other height bands unchanged',()=>{
 const M=createModules(),SE=createSceneEditor(M.SpriteSceneEditor,json('public/sprite-world/coastal/manifest.json'))
 const a=['driftwood',390,490,39,.92,0],p=SE.rockGeometry([a])[0],before=structuredClone(p)
 assert.equal(supportedSceneGeometry(p,.5),p)
 const candidate=supportedSceneGeometry(p,.5,{stockDriftwood:true})
 assert.equal(candidate.supportedProfile,'stock-driftwood');assert.ok(Math.abs(candidate.y-469.72)<1e-9)
 assert.equal(candidate.art,a);assert.deepEqual(p,before);assert.equal(a[3],39)
 for(const height of [12,18.72,20,20.24,21.51,30]){
  const trial={...candidate,y:490-height}
  assert.equal(supportedEligible(trial,.5,490),false,'unreviewed height '+height)
 }
 const ordinary={...candidate,supportedProfile:undefined};assert.equal(supportedEligible(ordinary,.5,490),false)
 assert.equal(supportedEligible({...candidate,kind:'boulder'},.5,490),false)
 for(const kind of ['up','down']){
  const plan=supportedPlan(kind,candidate,1,.5,490,art[kind])
  assert.equal(plan.origin.y,candidate.y)
  assert.ok(Math.abs(plan.frames.at(-1).y-plan.end.y)<=.75,'terminal root correction stays subpixel')
 }
})
test('stock driftwood crosses up and down in both directions and mirrors without ballistic fallback or duplicate world ticks',()=>{
 for(const dir of [-1,1])for(const mirror of [0,1])for(const scale of [.35,.5]){
  const f=fixture({kind:'driftwood',dir,mirror,scale,stock:true}),{w,rock,traversal,nav}=f
  nav.setGoal('ground',(dir>0?rock.x+rock.w:rock.x)+dir*55)
  const modes=new Set()
  for(let i=0;i<2500&&nav.goal;i++){
   const time=w.time;f.run();assert.ok(Math.abs(w.time-time-1/120)<1e-9)
   assert.ok(!['jump','fall'].includes(w.state),'stock log uses supported movement')
   if(traversal.active)modes.add(traversal.snapshot().mode)
  }
  assert.equal(nav.goal,null);assert.equal(w.platform.id,'ground');assert.equal(w.y,490)
  assert.equal(traversal.snapshot().completed,2);assert.deepEqual([...modes],['supported'])
 }
})
