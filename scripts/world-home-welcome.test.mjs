import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHomeWelcome,planAndyArrival,companionExtent,HOME_WELCOME} from '../lib/world/home-welcome.mjs'
import {createDockEntrance} from '../lib/world/dock-entrance.mjs'
import {atWalkSpeed} from '../lib/world/physics-adapter.mjs'
import {projection} from '../lib/world/projection.mjs'
import {createModules} from '../lib/world/modules.mjs'
import {groundedCompanion} from '../lib/world/companion-adapter.mjs'
import {worldFeatures,homeWelcomeEnabled,HOME_WELCOME_PRODUCTION} from '../lib/world/traversal-config.mjs'
import {claimEntrance,entranceClaimed,resetEntranceClaim,INTRO_KEY} from '../lib/world/entrance.mjs'
import {WorldAssets} from '../lib/world/assets.mjs'
import {scheduler} from '../lib/world/scheduler.mjs'
const json=p=>JSON.parse(readFileSync(new URL('../public/sprite-world/'+p+'/manifest.json',import.meta.url)))
const source=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
const SCALE=32/156

function fixture({width=1250,height=900,obstacles=[],mode='full',dock:dockOverride,tuning={},revealFor=2.2,load}={}){
 const M=createModules(),world=new M.SpritePhysics.World(json('.'));world.scale=.5;world.x=425;world.y=490
 const view=projection(width,height)
 world.obstacles=obstacles;world.platforms=[{id:'ground',x:view.minX,y:490,w:view.maxX-view.minX}];world.platform=world.platforms[0];world.setState('idle')
 const dock=dockOverride===undefined?{x:width/2-116,y:height-67,w:232,h:50,visible:true}:dockOverride
 const dog=groundedCompanion(new M.SpriteCompanion.Companion(json('dog')),()=>view);dog.reset(375)
 const activity=new M.SpriteRelaxation.Relaxation(json('relaxation')),graphite=Object.assign(Object.create(M.GraphiteRenderer.prototype),{m:json('graphite'),images:[]})
 const weather={exposure:()=>({rain:0,snow:0}),shelters:()=>[],rawAt:()=>({rain:0,snow:0}),enabled:false},nav=new M.SpriteNavigation.Navigator(world)
 let unsafe=false,revealing=true,time=0
 const phases=[],context=()=>({view,unsafe,obstacles,avoid:[],safeAt:()=>true})
 const welcome=createHomeWelcome({world,dog,mode,extent:companionExtent(dog.m,SCALE),tuning:{...HOME_WELCOME,...tuning},context,revealing:()=>revealing,measure:()=>dock,
  createDock:extra=>createDockEntrance({world,activity,dog,graphite,loadExpression:load??(async()=>({manifest:json('expression')})),measure:()=>dock,context,
   step:(dt,input,speed)=>atWalkSpeed(world,speed,()=>world.tick(dt,input)),claim:()=>true,
   approach:{input(target,dt){if(!nav.goal||Math.abs(nav.goal.x-target)>1.25)nav.setGoal('ground',target);return nav.tick(dt)},cancel(){nav.goal=null}},...extra}),
  onPhase:p=>phases.push({p,t:time,ben:!welcome.hidesBen,andy:!welcome.hidesDog,dog:{x:dog.x,state:dog.state,facing:dog.facing,mode:dog.mode},revealing})})
 const gaits=new Set()
 async function tick(dt=1/120){
  time+=dt;if(time>=revealFor)revealing=false
  welcome.tick(dt);welcome.tickDog(dt,weather,'coastal',{})
  if(welcome.phase==='andyEntering')gaits.add(dog.state)
  await Promise.resolve()
 }
 async function until(test,limit=90){while(!test()&&time<limit)await tick();return time}
 return {world,dog,view,dock,welcome,phases,tick,until,gaits,activity,setUnsafe:v=>{unsafe=v},setRevealing:v=>{revealing=v},time:()=>time}
}

test('Andy starts fully beyond the left edge and stops on clear, dock-compatible ground facing Ben’s landing side',()=>{
 for(const [w,h] of [[1440,900],[1250,900],[720,900],[430,932],[390,844]]){
  const f=fixture({width:w,height:h}),extent=companionExtent(f.dog.m,SCALE)
  const plan=planAndyArrival({...f,obstacles:[],extent})
  assert.ok(plan.ok,`${w}: ${plan.reason}`)
  assert.ok(plan.start+extent.right< -f.view.x,'leading edge clipped beyond the canvas')
  assert.ok(plan.x>-f.view.x&&plan.x<f.view.maxX,'visible destination');assert.equal(f.dog.safe(plan.x),plan.x)
  assert.equal(plan.compatible,true,`${w} keeps Ben’s certified dock corridor`);assert.ok(plan.ben>plan.x,'Ben lands on the side Andy faces after running right')
 }
 // Painted props (wider than colliders) are avoided when space allows; narrow scenes fall back.
 const f=fixture(),log={x:240,y:470,w:60,bottom:490,kind:'boulder'},extent=companionExtent(f.dog.m,SCALE)
 const wide=planAndyArrival({...f,obstacles:[log],extent,propBounds:()=>({x:180,w:180})})
 assert.ok(wide.x+extent.right<180||wide.x-extent.left>360);assert.equal(wide.clearance,'visual')
 const crowded=planAndyArrival({...f,obstacles:[log],extent,propBounds:()=>({x:-400,w:1400})})
 assert.ok(crowded.ok);assert.equal(crowded.clearance,'collider')
 const noDock=planAndyArrival({...f,dock:null,extent});assert.ok(noDock.ok);assert.equal(noDock.compatible,false)
})

test('complete first-visit order: reveal → hold → Andy → settle → hold → unchanged dock welcome → pet → one handoff',async()=>{
 const f=fixture();f.welcome.start(true)
 await f.until(()=>f.welcome.phase==='autonomous')
 const seq=f.phases.map(e=>e.p),at=p=>f.phases.find(e=>e.p===p)
 const order=['revealingScene','environmentHold','andyEntering','andySettling','preBenHold','gripReveal','grip','peek','pull','hoist','recover','climbEndpoint','dockSettle','greet','depthWalk','groundSettle','groundedPet','autonomous']
 let last=-1;for(const p of order){const i=seq.indexOf(p);assert.ok(i>last,p+' in '+seq.join(' → '));last=i}
 assert.deepEqual([at('revealingScene').ben,at('revealingScene').andy,at('environmentHold').ben,at('environmentHold').andy],[false,false,false,false])
 assert.equal(at('environmentHold').revealing,false,'the hold waits for actual reveal completion')
 assert.ok(at('andyEntering').t-at('environmentHold').t>=HOME_WELCOME.environmentHold-1e-9)
 assert.ok(at('andyEntering').andy&&!at('andyEntering').ben,'Andy enters alone')
 assert.ok(at('andyEntering').dog.x< -f.view.x,'Andy starts offscreen-left');assert.equal(at('andyEntering').dog.mode,'follow','saved mode restored after each owned tick')
 assert.ok(f.gaits.has('trot')&&[...f.gaits].every(g=>['trot','walk','idle'].includes(g)),[...f.gaits].join())
 assert.ok(!at('preBenHold').ben&&['idle','wag'].includes(at('preBenHold').dog.state),'Andy settled before Ben')
 assert.ok(at('gripReveal').t-at('preBenHold').t>=HOME_WELCOME.preBenHold-1e-9,'pre-Ben hold elapsed before the climb')
 const s=f.welcome.snapshot()
 assert.equal(s.handoffs,1);assert.equal(s.dockHandoffs,1);assert.equal(s.reason,'completed');assert.equal(seq.filter(p=>p==='autonomous').length,1)
 assert.equal(f.dog.mode,'follow');assert.ok(f.dog.petTime>0,'native pet reward');assert.equal(Math.abs(f.dog.x-f.world.x),28)
 assert.equal(f.world.platform.id,'ground');assert.equal(f.world.scale,.5)
 assert.equal(f.welcome.tick(1/120),false,'released: ordinary life owns the next frame')
})

test('Andy cannot enter before the actual reveal finishes, with a bounded reveal fallback',async()=>{
 const f=fixture({revealFor:Infinity});f.welcome.start(true)
 await f.until(()=>f.time()>3);assert.equal(f.welcome.phase,'revealingScene');assert.equal(f.welcome.hidesDog,true)
 await f.until(()=>f.welcome.phase==='environmentHold',10)
 assert.ok(f.time()>HOME_WELCOME.revealTimeout,'timeout fallback, never an indefinite block')
})

test('interruption in every owned phase releases once with both actors visible, onscreen and grounded',async()=>{
 for(const stop of ['revealingScene','environmentHold','andyEntering','andySettling','preBenHold','peek','greet','depthWalk']){
  const f=fixture();f.welcome.start(true)
  await f.until(()=>f.welcome.phase===stop)
  if(stop==='andyEntering')await f.until(()=>f.dog.x> -f.view.x+80)
  f.welcome.interrupt();f.welcome.interrupt();f.welcome.skip()
  const s=f.welcome.snapshot()
  assert.equal(f.welcome.phase,'autonomous',stop);assert.equal(s.handoffs,1,stop)
  assert.deepEqual([f.welcome.hidesBen,f.welcome.hidesDog,f.welcome.foreground],[false,false,false],stop)
  assert.ok(f.dog.x> -f.view.x-companionExtent(f.dog.m,SCALE).right,'Andy is not left offscreen: '+stop)
  assert.equal(f.world.platform?.id,'ground',stop);assert.equal(f.dog.mode,'follow',stop)
 }
 const offscreen=fixture();offscreen.welcome.start(true)
 await offscreen.until(()=>offscreen.welcome.phase==='andyEntering')
 offscreen.welcome.dispose();assert.equal(offscreen.dog.x,offscreen.dog.safe(offscreen.welcome.snapshot().arrival.x),'a still-offscreen Andy takes her planned place')
})

test('motion disabled, unsafe lifecycle and layout changes end ownership; visual-viewport churn before Ben does not',async()=>{
 const off=fixture();off.welcome.start(false);assert.equal(off.welcome.phase,'autonomous');assert.match(off.welcome.snapshot().reason,/motion/)
 const unsafe=fixture();unsafe.welcome.start(true);await unsafe.tick();unsafe.setUnsafe(true);await unsafe.tick()
 assert.equal(unsafe.welcome.phase,'autonomous');assert.match(unsafe.welcome.snapshot().reason,/unsafe/)
 const layout=fixture();layout.welcome.start(true);await layout.until(()=>layout.welcome.phase==='andyEntering')
 layout.welcome.reflow();assert.equal(layout.welcome.phase,'andyEntering','dock/viewport observers wait for Ben’s certified presentation')
 layout.welcome.reflow('layout');assert.equal(layout.welcome.phase,'autonomous');assert.match(layout.welcome.snapshot().reason,/geometry/)
 const dock=fixture();dock.welcome.start(true);await dock.until(()=>dock.welcome.phase==='peek')
 dock.welcome.reflow();assert.equal(dock.welcome.phase,'autonomous','dock invalidation during the climb delegates to the dock entrance')
})

test('bounded fallbacks: missing dock, unavailable greeting artwork and a stalled arrival still release safely',async()=>{
 const missing=fixture({dock:null});missing.welcome.start(true);await missing.until(()=>missing.welcome.phase==='autonomous')
 assert.ok(missing.phases.some(e=>e.p==='andyEntering'),'Andy still arrives');assert.match(missing.welcome.snapshot().reason,/timeout|dock/)
 assert.equal(missing.welcome.hidesBen,false);assert.equal(missing.world.platform.id,'ground')
 const art=fixture({load:async()=>{throw Error('blocked')}});art.welcome.start(true);await art.until(()=>art.welcome.phase==='autonomous')
 assert.match(art.welcome.snapshot().reason,/artwork unavailable/);assert.equal(art.welcome.snapshot().handoffs,1)
 const stalled=fixture();stalled.welcome.start(true);await stalled.until(()=>stalled.welcome.phase==='andyEntering')
 stalled.dog.tick=()=>{}// e.g. an unavailable route: no progress
 await stalled.until(()=>stalled.welcome.phase!=='andyEntering');assert.equal(stalled.welcome.snapshot().settled.timedOut,true)
})

test('review modes: Andy-only keeps Ben visible; reveal-only hides both and releases after the hold',async()=>{
 const andy=fixture({mode:'andy'});andy.welcome.start(true)
 assert.equal(andy.welcome.phase,'environmentHold');assert.equal(andy.welcome.hidesBen,false)
 await andy.until(()=>andy.welcome.phase==='autonomous')
 assert.ok(andy.phases.some(e=>e.p==='andyEntering')&&!andy.phases.some(e=>e.p==='preBenHold'))
 const reveal=fixture({mode:'reveal'});reveal.welcome.start(true);assert.equal(reveal.welcome.hidesDog,true);assert.equal(reveal.welcome.hidesBen,true)
 await reveal.until(()=>reveal.welcome.phase==='autonomous');assert.ok(!reveal.phases.some(e=>e.p==='andyEntering'))
 const tuned=fixture({tuning:{environmentHold:1.2,preBenHold:1.6}});tuned.welcome.start(true)
 await tuned.until(()=>tuned.welcome.phase==='gripReveal')
 const at=p=>tuned.phases.find(e=>e.p===p).t
 assert.ok(at('andyEntering')-at('environmentHold')>=1.2-1e-9);assert.ok(at('gripReveal')-at('preBenHold')>=1.6-1e-9)
})

test('the sequence is one scheduler-stepped controller with an approved, reversible production switch',()=>{
 const code=source('lib/world/home-welcome.mjs')
 assert.doesNotMatch(code,/setTimeout|setInterval|requestAnimationFrame|performance\.now|Date\.now/,'no independent timers or loops')
 assert.equal(HOME_WELCOME_PRODUCTION,true,'approved for production on 2026-12-12')
 assert.equal(homeWelcomeEnabled('production'),true);assert.equal(homeWelcomeEnabled('development'),true);assert.equal(homeWelcomeEnabled('production',false),false,'one-flag rollback')
 assert.equal(worldFeatures(true,'').homeWelcome,false,'/dev boots without autoplay; replay is explicit')
 const runtime=source('lib/world/runtime.mjs')
 assert.equal((runtime.match(/scheduler\(\{/g)||[]).length,1,'one Home scheduler')
 assert.match(runtime,/claim:\(\)=>true,\.\.\.extra/,'the inner dock never consumes the session claim again')
 assert.match(runtime,/api\.replayWelcome=/);assert.match(runtime,/if\(dockWelcome&&process\.env\.NODE_ENV!=='production'\)\{\s*api\.inspectEntrance/,'review APIs stay development-only')
})

test('session claim: consumed once, readable for diagnostics, resettable only through the explicit development helper',()=>{
 const store=new Map(),storage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)}
 resetEntranceClaim(storage);assert.equal(entranceClaimed(storage),false)
 assert.equal(claimEntrance(storage),true);assert.equal(claimEntrance(storage),false);assert.equal(store.get(INTRO_KEY),'1');assert.equal(entranceClaimed(storage),true)
 resetEntranceClaim(storage);assert.equal(entranceClaimed(storage),false);assert.equal(claimEntrance(storage),true)
 const blocked={getItem(){throw Error('blocked')},setItem(){throw Error('blocked')},removeItem(){throw Error('blocked')}}
 resetEntranceClaim(blocked);assert.equal(claimEntrance(blocked),true);assert.equal(claimEntrance(blocked),false,'module guard covers blocked storage')
 resetEntranceClaim(storage)
})

test('retained Home: one lazily created boundary, bounded eviction, suspended lifecycle owns every subscription',()=>{
 const app=source('pages/_app.tsx'),retained=source('components/RetainedHome.tsx'),home=source('components/WorldHome.tsx'),runtime=source('lib/world/runtime.mjs')
  assert.match(app,/\{\(homeRetained \|\| showHome\) && <RetainedHome active=\{showHome\}/);assert.match(app,/!showHome && !showWork && <Component/)
  assert.match(app,/useRouteRetention\(showHome, HOME_RETENTION_MS, retainInactive\)/,'Home still has bounded retention via the shared deadline owner')
 assert.match(source('pages/index.tsx'),/return null/)
  const minutes=Number(source('lib/route-retention.mjs').match(/HOME_RETENTION_MS = (\d+) \* 60 \* 1000/)?.[1]);assert.ok(minutes>0&&minutes<=15,'bounded inactive retention')
  assert.match(retained,/<RetainedEnvironment active=\{active\} name="home"/)
  const boundary=source('components/RetainedEnvironment.tsx')
  assert.match(boundary,/hidden=\{!active\}/);assert.match(boundary,/setAttribute\('inert'/)
 assert.match(home,/\{active && <SEO/);assert.match(home,/\{active && !explore && <HomeAmbience/,'Home ambience follows the visible Home only, and yields to Explore');assert.match(home,/\{active && <TimeLocation/)
 const suspend=runtime.slice(runtime.indexOf('    suspend() {'),runtime.indexOf('    resume() {'))
 for(const part of ['animation?.stop()','detachLifecycle()','canvas.width=0','entrance.interrupt()','behavior?.cancel(','traversal?.cancel('])assert.ok(suspend.includes(part),part)
 const attach=runtime.slice(runtime.indexOf('function attachLifecycle()'),runtime.indexOf('  attachLifecycle()\n'))
 for(const part of ["listen(document, 'visibilitychange'","listen(document,'keydown'","listen(motion, 'change'",'sizeObserver.observe','visibilityObserver.observe'])assert.ok(attach.includes(part),part)
 assert.match(runtime,/if \(suspended\) \{ animation\?\.stop\(\); return \}/,'sync never restarts a suspended scheduler')
})

test('asset owner counts hits/misses/decodes per instance and the scheduler exposes its running state',async()=>{
 const assets=new WorldAssets({createImage:()=>({decode:async()=>{}}),fetchJSON:async()=>({})})
 await assets.manifest('/a.json');await assets.manifest('/a.json');await assets.image('/a.webp');await assets.image('/a.webp');await assets.image('/b.webp')
 assert.deepEqual(assets.stats(),{manifestHits:1,manifestMisses:1,imageHits:1,imageMisses:2,decoded:2,manifests:1,images:2,owners:0,disposed:false})
 assets.dispose();assert.equal(assets.stats().images,0);assert.equal(assets.stats().disposed,true)
 const frames=[];const s=scheduler({request:f=>frames.push(f),cancel:()=>{},update:()=>{},draw:()=>{}})
 assert.equal(s.running,false);s.start();assert.equal(s.running,true);s.stop();assert.equal(s.running,false);s.start();s.dispose();assert.equal(s.running,false)
})
