import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {DOCK_WELCOME,DOCK_CLIMB,planDockEntrance,sampleDockPath,createDockEntrance} from '../lib/world/dock-entrance.mjs'
import {atWalkSpeed} from '../lib/world/physics-adapter.mjs'
import {projection} from '../lib/world/projection.mjs'
import {createModules} from '../lib/world/modules.mjs'
import {LivingPlanner,seededRandom} from '../lib/world/living-planner.mjs'
import {worldFeatures} from '../lib/world/traversal-config.mjs'
const json=p=>JSON.parse(readFileSync(new URL('../public/sprite-world/'+p+'/manifest.json',import.meta.url)))
const near=(a,b,e=1e-8)=>assert.ok(Math.abs(a-b)<e,`${a} ≈ ${b}`)
function fixture(dir=-1,{load,claim,obstacles=[],dogState='idle',dogX}={}){
 const M=createModules(),world=new M.SpritePhysics.World(json('.'));world.scale=.5;world.x=425;world.y=490
 world.obstacles=obstacles;world.platforms=[{id:'ground',x:20,y:490,w:860}];world.platform=world.platforms[0];world.setState('idle')
 const view=projection(1250,900),dock={x:509,y:833,w:232,h:50,visible:true}
 const dog=new M.SpriteCompanion.Companion(json('dog'));dog.reset(dogX??450+dir*75);dog.facing=-dir;dog.setState(dogState)
 const activity=new M.SpriteRelaxation.Relaxation(json('relaxation')),graphite=Object.assign(Object.create(M.GraphiteRenderer.prototype),{m:json('graphite'),images:[]})
 const weather={exposure:()=>({rain:0,snow:0}),shelters:()=>[]},nav=new M.SpriteNavigation.Navigator(world)
 const living=new LivingPlanner(world,nav,activity,dog,weather,{coastal:{trees:[]}},{random:seededRandom(7)})
 let steps=0,calls=0,unsafe=false
 const nativePet=dog.pet.bind(dog);dog.pet=()=>{calls++;nativePet()}
 const entrance=createDockEntrance({world,activity,dog,graphite,claim,loadExpression:load??(async()=>({manifest:json('expression')})),
  measure:()=>dock,context:()=>({view,direction:dir,unsafe}),step:(dt,input,speed)=>{steps++;atWalkSpeed(world,speed,()=>world.tick(dt,input))},
  approach:{input(target,dt){if(!nav.goal||Math.abs(nav.goal.x-target)>1.25)nav.setGoal('ground',target);return nav.tick(dt)},cancel(){nav.goal=null}}})
 async function start(){entrance.start(true);await Promise.resolve();await Promise.resolve()}
 function tick(dt=1/120){living.advance(dt);const before=steps;entrance.tick(dt);entrance.tickDog(dt,weather,'coastal',{});assert.ok(steps-before<=1,'one physics tick');return entrance.snapshot()}
 return {world,dog,activity,graphite,view,dock,entrance,start,tick,living,unsafe:()=>{unsafe=true},steps:()=>steps,calls:()=>calls}
}
test('dock geometry admits mirrored clear corridors, rejects swept props/copy/weather and real short layouts',()=>{
 for(const dir of [-1,1]){
  const f=fixture(dir),args={...f,direction:dir},p=planDockEntrance(args)
  assert.ok(p.ok&&p.pet);assert.equal(p.dir,dir);assert.equal(Math.abs(f.dog.x-p.ground.x),28)
  assert.equal(f.world.platforms.length,1,'dock never becomes a support')
  assert.equal(planDockEntrance({...args,avoid:[{x:p.start.x-30,y:p.start.y-70,w:60,h:70}]}).ok,false)
  assert.equal(planDockEntrance({...args,safeAt:()=>false}).ok,false)
  assert.equal(planDockEntrance({...args,obstacles:[{x:300,y:420,w:300,bottom:490}]}).ok,false,'authoritative scene geometry overrides deferred physics colliders')
  f.world.obstacles=[{x:300,y:420,w:300,bottom:490}];assert.equal(planDockEntrance(args).ok,false)
 }
 for(const [w,h] of [[1400,520],[800,400],[320,700]]){
  const f=fixture(),view=projection(w,h),dock={x:w/2-116,y:h-67,w:232,h:50,visible:true}
  const p=planDockEntrance({...f,view,dock})
  if(h<=520)assert.equal(p.ok,false)
 }
 const f=fixture();assert.equal(planDockEntrance({...f,dock:null}).reason,'dock unavailable')
 assert.equal(planDockEntrance({...f,dock:{...f.dock,visible:false}}).ok,false)
})
test('diagonal velocity, exact partial endpoint, invariant world scale and scale-aware native stride at variable dt',()=>{
 const f=fixture(),p=planDockEntrance({...f,direction:-1}),walk=f.graphite.m.animations.walk
 for(const dt of [1/120,1/30,.017,.043]){
  let t=0,last=sampleDockPath(p,0,.5,walk)
  while(t<p.duration){const nextT=Math.min(p.duration,t+dt),next=sampleDockPath(p,nextT,.5,walk);near(Math.hypot(next.x-last.x,next.y-last.y)/(nextT-t),48,1e-6);last=next;t=nextT}
  assert.deepEqual({x:last.x,y:last.y},p.end);assert.equal(last.scale,.5);assert.equal(last.frame,'stand');assert.equal(f.world.scale,.5)
 }
 assert.equal(sampleDockPath({...p,length:0,duration:0},0,.5,walk),null)
 assert.equal(sampleDockPath({...p,length:NaN},0,.5,walk),null)
 const mid=sampleDockPath(p,p.duration/2,.5,walk)
 near(mid.multiplier,1.075);near(mid.distance,p.length*Math.log1p((1-1.15)*.5/1.15)/(1-1.15))
 assert.equal(mid.frame,walk.frames[Math.floor(mid.distance/(67.84*.5)*6)%6])
})
test('approved climb and full greeting feed real pet execution, one dog reward and ordinary planner memory in both facings',async()=>{
 for(const dir of [-1,1])for(const dogState of ['idle','sit','sleep']){
  const f=fixture(dir,{dogState});await f.start();let s
  for(let i=0;i<1800&&f.entrance.phase!=='autonomous';i++)s=f.tick()
  assert.equal(s.reason,'completed');assert.ok(s.petRequested);assert.equal(s.handoffs,1);assert.equal(f.calls(),1)
  assert.equal(f.activity.active,false);assert.equal(f.world.scale,.5);assert.equal(f.world.platform.id,'ground');assert.equal(s.root,null)
  assert.ok(f.dog.petTime>1&&f.dog.state==='wag');assert.equal(f.dog.mode,'follow')
  const times=Object.fromEntries(s.history.map(v=>[v.phase,v.t]));near(times.depthWalk-times.greet,4.36,.009)
  near(times.greet-times.gripReveal,DOCK_CLIMB.reduce((n,v)=>n+v[2],0),.009)
  assert.equal(f.living.companionInteractions.length,1);assert.ok(f.living.cooldowns.social>118)
  f.entrance.skip();f.entrance.interrupt();assert.equal(f.entrance.snapshot().handoffs,1)
 }
})
test('all phases cancel idempotently, release presentation and preserve future user intent',async()=>{
 for(const phase of ['waitingForDock',...DOCK_CLIMB.map(v=>v[0]),'greet','depthWalk','groundApproach','groundSettle','groundedPet']){
  const f=fixture();await f.start()
  for(let i=0;i<1800&&f.entrance.phase!==phase;i++)f.tick()
  assert.equal(f.entrance.phase,phase)
  f.entrance.interrupt();f.entrance.skip();const s=f.entrance.snapshot()
  assert.equal(s.phase,'autonomous');assert.equal(s.root,null);assert.equal(s.handoffs,1);assert.equal(f.activity.active,false)
  assert.equal(f.world.platform.id,'ground');assert.equal(f.world.y,490);assert.equal(f.world.scale,.5)
 }
})
test('pending decode, readiness timeout, claim rejection and unsafe weather cannot regain entrance ownership',async()=>{
 let resolve;const f=fixture(-1,{load:()=>new Promise(r=>{resolve=r})});await f.start();f.entrance.skip();resolve({manifest:json('expression')});await Promise.resolve();await Promise.resolve();f.tick();assert.equal(f.entrance.phase,'autonomous');assert.equal(f.entrance.snapshot().handoffs,1)
 const timeout=fixture(-1,{load:()=>new Promise(()=>{})});await timeout.start();for(let i=0;i<600;i++)timeout.tick();assert.match(timeout.entrance.snapshot().reason,/timeout/)
 const reject=fixture(-1,{claim:()=>false});await reject.start();for(let i=0;i<120;i++)reject.tick();assert.equal(reject.entrance.snapshot().reason,'session already visited')
 const wet=fixture();await wet.start();wet.unsafe();wet.tick();assert.equal(wet.entrance.phase,'autonomous')
})
test('preview feature cannot replace the default entrance, and entrance preview uses Living Engine v2',()=>{
 assert.equal(worldFeatures(false,'?entrance=1').dockWelcome,true)
 const p=worldFeatures(true,'?entrance=1');assert.equal(p.dockWelcome,true);assert.equal(p.livingV2,true)
 const before=process.env.NODE_ENV;try{process.env.NODE_ENV='production';assert.equal(worldFeatures(true,'?entrance=1').dockWelcome,false)}finally{process.env.NODE_ENV=before}
 assert.equal(DOCK_WELCOME.speed,48)
})

test('a distant Andy gets the same full welcome followed by an ordinary 48px/s ground approach and natural turn',async()=>{
 for(const dogX of [160,740]){
  const f=fixture(dogX<450?-1:1,{dogX});f.dog.facing=1;await f.start()
  let last=null,s,walked=0,turnedFixture=false
  for(let i=0;i<4000&&f.entrance.phase!=='autonomous';i++){
   if(!turnedFixture&&f.entrance.phase==='depthWalk'){f.dog.facing=Math.sign(f.dog.x-f.world.x);turnedFixture=true}
   const before=f.world.x;s=f.tick()
   const dx=Math.abs(f.world.x-before)
   if(last?.phase==='groundApproach'&&dx>1e-6){near(dx*120,48,1e-6);walked+=dx}
   last=s
  }
  assert.equal(s.reason,'completed');assert.ok(walked>50);assert.ok(s.petRequested);assert.equal(f.calls(),1)
  assert.equal(f.dog.facing,-Math.sign(f.dog.x-f.world.x))
  assert.equal(f.world.platform.id,'ground');assert.equal(f.world.scale,.5)
 }
})

test('stock driftwood does not veto a foreground climb at the actual reported preview viewport',()=>{
 const f=fixture(),view=projection(981.111,1097.778)
 const dock={x:view.width/2-116,y:view.height-67,w:232,h:50,visible:true}
 const wood={id:'log',kind:'driftwood',x:339,y:469,w:54,bottom:490,visualBounds:{x:339,y:471,w:54,h:19}}
 const p=planDockEntrance({...f,view,dock,obstacles:[wood],direction:-1})
 assert.ok(p.ok&&p.pet);assert.equal(p.petTarget,403);assert.equal(p.ground.x,403)
})

test('entrance ground speed is scoped to the existing physics execution and restores native tuning on failure',()=>{
 const f=fixture(),native=f.world.clipSpeed('walk')
 assert.equal(native,45)
 assert.throws(()=>atWalkSpeed(f.world,48,()=>{assert.equal(f.world.clipSpeed('walk'),48);throw Error('cancelled')}))
 assert.equal(f.world.clipSpeed('walk'),native)
 assert.equal(Object.hasOwn(f.world,'clipSpeed'),false)
})
test('dock magnification during the climb continues; a moved or hidden dock or a layout change still ends it',async()=>{
 for(const change of ['magnify','move','hide','layout']){
  const f=fixture();await f.start()
  for(let i=0;i<1200&&f.entrance.phase!=='pull';i++)f.tick()
  assert.equal(f.entrance.phase,'pull')
  if(change==='magnify'){f.dock.x-=40;f.dock.w+=80}
  if(change==='move')f.dock.y-=12
  if(change==='hide')f.dock.visible=false
  f.entrance.reflow(change==='layout'?undefined:'dock')
  if(change==='magnify'){
   assert.equal(f.entrance.phase,'pull','hover magnification never skips the presentation')
   f.dock.x+=40;f.dock.w-=80;f.entrance.reflow('dock');assert.equal(f.entrance.phase,'pull')
   for(let i=0;i<1200&&DOCK_CLIMB.some(c=>c[0]===f.entrance.phase);i++)f.tick()
   assert.equal(f.entrance.phase,'greet')
  }else{assert.equal(f.entrance.phase,'autonomous');assert.match(f.entrance.snapshot().reason,/geometry/)}
 }
})
