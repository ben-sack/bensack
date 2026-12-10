import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {createModules} from '../lib/world/modules.mjs'
import {createSceneEditor} from '../lib/world/scene-config.mjs'
import {coastalObjects} from '../lib/world/coastal.mjs'
import {behaviorModules,createBehaviorWorld} from '../lib/world/behavior-world.mjs'
const read=path=>JSON.parse(readFileSync(new URL('../'+path,import.meta.url)))
const manifests=Object.fromEntries(['expression','manipulation','handling','fetch','bow'].map(name=>[name,read('public/sprite-world/'+name+'/manifest.json')]))
const physics=read('public/sprite-world/manifest.json'),dogManifest=read('public/sprite-world/dog/manifest.json'),relaxation=read('public/sprite-world/relaxation/manifest.json'),gm=read('public/sprite-world/graphite/manifest.json')
const STEP=1/120
function fixture({x=350,dir=1,rocks=[],bounds=[43,857],load,companionSettings,random}={}){
  const M=createModules(),world=new M.SpritePhysics.World(physics),nav=new M.SpriteNavigation.Navigator(world),dog=new M.SpriteCompanion.Companion(dogManifest),activity=new M.SpriteRelaxation.Relaxation(relaxation)
  const editor=createSceneEditor(M.SpriteSceneEditor,read('public/sprite-world/coastal/manifest.json'))
  const flags={ready:true,paused:false,editing:false,transition:false,protected:false,unsafe:false,scene:'coastal',bounds}
  let commits=0,notifies=0
  const geometry=()=>{world.obstacles=editor.rockGeometry(rocks);world.platforms=[{id:'ground',x:bounds[0]-23,y:490,w:bounds[1]-bounds[0]+46},...world.obstacles.map(o=>({...o,solid:true}))];world.platform=world.platforms[0]}
  geometry();world.x=x;world.y=490;world.facing=dir;world.setState('idle');nav.chooseGoal=()=>{};nav.setMode('roam');dog.reset(x-dir*38)
  const graphite={selection:w=>({name:w.state,index:Math.floor(w.distance/(gm.animations.walk.stride*w.scale)*6)%6})}
  const host=createBehaviorWorld({world,nav,dog,activity,graphite,companionSettings,random,state:()=>flags,beforeAction(){},step:(dt,input)=>world.tick(dt,input),
    loadPack:load|| (async name=>({manifest:manifests[name],renderer:{drawFrame:()=>true}})),
    moveRock(index,delta,commit){rocks[index][1]+=delta;geometry();if(commit)commits++;return delta},shapeEdge:(o,dir)=>o.x+o.w*(dir>0?.13:.87),onChange(){notifies++},
  })
  function tick(n=1){for(let i=0;i<n;i++)host.tick(STEP)}
  function until(predicate,seconds=55){for(let i=0;i<seconds/STEP;i++){if(predicate())return;tick()}assert.fail('timed out: '+JSON.stringify(host.snapshot()))}
  return {host,world,nav,dog,activity,flags,rocks,tick,until,get commits(){return commits},get notifies(){return notifies}}
}
test('approved behavior assets and controller bodies remain byte exact and private',()=>{
  const inventory=read('docs/world-preview/BEHAVIOR-INVENTORY.json')
  for(const [path,record] of Object.entries(inventory)){
    let data=readFileSync(new URL('../'+path,import.meta.url))
    if(record.sourceSha256){const source=data.toString().split('const legacyModule = undefined;\n')[1].slice(0,-3).replaceAll('legacyModule','module');data=Buffer.from(source)}
    assert.equal(createHash('sha256').update(data).digest('hex'),record.sha256||record.sourceSha256,path)
  }
  const a=behaviorModules(),b=behaviorModules();assert.notEqual(a.SpriteHandling,b.SpriteHandling)
  assert.equal(globalThis.SpriteHandling,undefined);assert.equal(globalThis.SpriteFetch,undefined);assert.equal(globalThis.SpriteBow,undefined)
  for(const [file,hash] of Object.entries(manifests.fetch.baselineSha256))assert.equal(createHash('sha256').update(readFileSync(new URL('../public/sprite-world/dog/'+file,import.meta.url))).digest('hex'),hash,'original Andy '+file)
})
test('every gesture mirrors at entry, preserves travel intent and returns ownership',async()=>{
  for(const name of Object.keys(manifests.expression.animations))for(const dir of [-1,1]){
    const f=fixture({dir});f.nav.setMode('target');f.nav.setGoal('ground',500)
    assert.equal(await f.host.request(name),true)
    assert.equal(await f.host.request('think'),false,'concurrent action denied')
    assert.equal(f.host.humanPose().facing,dir)
    f.until(()=>!f.host.busy)
    assert.equal(f.world.facing,dir);assert.equal(f.nav.mode,'target');assert.equal(f.nav.goal.x,500)
    assert.ok(f.notifies<10,'no frame-by-frame React reports')
  }
})
test('protected states, editing, pauses, transitions and weather deny actions without loading artwork',async()=>{
  for(const flag of ['paused','suspended','editing','transition','protected','unsafe']){
    let loads=0;const f=fixture({load:async()=>{loads++;return {manifest:manifests.expression}}});f.flags[flag]=true
    assert.equal(await f.host.request('greet'),false);assert.equal(loads,0)
  }
  for(const state of ['jump','fall','hang','climbUp','climbDown','land']){
    const f=fixture();f.world.state=state;assert.equal(await f.host.request('greet'),false)
  }
})
test('pending loads cancel safely on input/teardown without acquiring stale ownership',async()=>{
  let finish;const f=fixture({load:()=>new Promise(resolve=>{finish=resolve})})
  f.nav.setMode('target');f.nav.setGoal('ground',600)
  const p=f.host.request('greet');assert.equal(f.host.busy,true)
  assert.deepEqual(f.host.tick(STEP),{human:true,dog:false},'lazy admission holds human intent')
  assert.equal(f.nav.goal.x,600)
  f.host.cancel('scene changed',{remove:true});finish({manifest:manifests.expression});assert.equal(await p,false);assert.equal(f.host.busy,false)
  f.host.dispose();assert.equal(await f.host.request('wave'),false)
})
test('push/pull in both directions honors weights, hand contact, geometry and one commit',async()=>{
  for(const kind of ['push','pull'])for(const dir of [-1,1])for(const weight of ['light','medium','heavy']){
    const rocks=[['boulder',450,490,55,.87,0]],f=fixture({x:450-dir*125,dir,rocks})
    assert.equal(await f.host.request(kind,{index:0,weight}),true)
    let contacts=0
    for(let i=0;i<20/STEP&&f.host.busy;i++){f.tick();if(f.host.snapshot().contact)contacts++}
    assert.equal(f.host.busy,false);assert.ok(contacts>0)
    const moved=(rocks[0][1]-450)*(kind==='push'?dir:-dir)
    assert.ok(weight==='heavy'?moved===0:Math.abs(moved-(weight==='light'?67.4:33.7))<1)
    assert.equal(f.commits,1);assert.equal(f.world.y,490)
  }
})
test('short rocks and blocked manipulation approaches are rejected',async()=>{
  const short=fixture({rocks:[['boulder',450,490,24,.87,0]]})
  assert.equal(await short.host.request('push',{index:0}),false)
  const blocked=fixture({x:200,rocks:[['boulder',450,490,55,.87,0],['boulder',300,490,55,.87,0]]})
  assert.equal(await blocked.host.request('pull',{index:0}),false)
})
test('pickup, distance-based carry, placement and ordinary launch timing in both directions',async()=>{
  for(const dir of [-1,1])for(const kind of ['stick','pebble']){
    const f=fixture({x:450,dir});assert.equal(await f.host.spawn(kind),true);assert.equal(await f.host.request('pickup'),true)
    let hadGrip=false
    while(f.host.snapshot().phase!=='carry'){
      const s=f.host.snapshot();if(s.frame==='pickup3'){assert.equal(s.prop.state,'held');hadGrip=true}f.tick()
    }
    assert.ok(hadGrip)
    assert.equal(f.host.carry(f.world.x+dir*50),true);f.tick(240)
    assert.equal(f.host.snapshot().prop.state,'held');assert.equal(f.world.y,490)
    assert.equal(await f.host.request('place'),true)
    f.until(()=>f.host.snapshot().frame==='pickup3')
    assert.equal(f.host.snapshot().prop.state,'held','place retains grip through pickup3')
    f.until(()=>!f.host.busy);assert.equal(f.host.snapshot().prop.state,'ground')
    assert.equal(await f.host.request('pickup'),true);f.until(()=>f.host.snapshot().phase==='carry')
    assert.equal(await f.host.request('throw'),true)
    f.until(()=>f.host.snapshot().prop.state==='flight')
    assert.equal(f.host.snapshot().frame,'throw3');assert.equal(f.host.snapshot().prop.vx,dir*220);assert.equal(f.host.snapshot().prop.vy,-180)
    f.until(()=>f.host.snapshot().prop.state==='ground');assert.equal(f.host.snapshot().prop.y,487)
  }
})
test('fetch completes repeatedly in both directions using original gait, one prop and pet reward',async()=>{
  for(const dir of [-1,1]){
    const f=fixture({x:450,dir})
    for(let round=1;round<=2;round++){
      assert.equal(await f.host.request('fetch'),true)
      const phases=new Set()
      for(let i=0;i<55/STEP&&f.host.busy;i++){f.tick();phases.add(f.host.snapshot().phase);assert.equal(f.dog.y,490);assert.equal(f.dog.hop,null)}
      assert.equal(f.host.snapshot().completed,round,JSON.stringify(f.host.snapshot()))
      assert.deepEqual([...phases].filter(p=>p!=='idle'),['pickup','anticipate','throw','chase','retrieve','raise','return','drop','lift','reward'])
      assert.equal(f.host.snapshot().prop.state,'ground');assert.equal(f.dog.gaitMode,'refined')
    }
  }
})
test('fetch rejects disabled Andy, dog weather danger and blocked corridors',async()=>{
  const wet=fixture();wet.flags.dogUnsafe=true;assert.equal(await wet.host.request('fetch'),false)
  const f=fixture();f.dog.enabled=false;assert.equal(await f.host.request('fetch'),false)
  const b=fixture({x:350,rocks:[['boulder',310,490,55,.87,0]]});b.dog.x=250
  assert.equal(await b.host.request('fetch'),false)
})
test('cancellation releases either actor’s possession with gravity, and scene cleanup removes it',async()=>{
  for(const state of ['held','dogHeld']){
    const f=fixture({x:450});assert.equal(await f.host.request('fetch'),true)
    f.until(()=>f.host.snapshot().prop?.state===state&&f.host.snapshot().phase===(state==='held'?'anticipate':'return'))
    f.host.cancel('explicit input');assert.equal(f.host.snapshot().prop.state,'flight');assert.equal(f.host.snapshot().prop.vy,0)
    f.tick();assert.ok(f.host.snapshot().prop.vy>0)
    assert.equal(f.host.busy,false);assert.equal(f.dog.gaitMode,'refined');assert.equal(f.activity.active,false)
    f.host.cancel('scene changed',{remove:true});assert.equal(f.host.snapshot().prop,null)
  }
})
test('weather interrupts ownership, mobile bounds constrain props and carry cannot cross obstacles',async()=>{
  const f=fixture({x:450,bounds:[340,560]});await f.host.request('greet');f.host.tick(STEP,true);assert.equal(f.host.busy,false)
  await f.host.request('fetch');f.until(()=>!f.host.busy);assert.equal(f.dog.y,490)
  const b=fixture({x:300,rocks:[['boulder',500,490,55,.87,0]]});await b.host.spawn();await b.host.request('pickup');b.until(()=>b.host.snapshot().phase==='carry');assert.equal(b.host.carry(650),false)
})

test('fetch chooses a clear adaptive lane with the existing coastal log and boulder',async()=>{
  for(const dir of [-1,1]){
    const f=fixture({x:575,dir,rocks:structuredClone(coastalObjects)})
    assert.equal(await f.host.request('fetch'),true)
    f.until(()=>!f.host.busy)
    assert.equal(f.host.snapshot().completed,1,JSON.stringify(f.host.snapshot()))
    assert.equal(f.host.snapshot().prop.y,487)
  }
})
test('moving rocks stop before another collider and commit only on cancellation/release',async()=>{
  const f=fixture({x:325,rocks:[['boulder',450,490,55,.87,0],['boulder',580,490,55,.87,0]]})
  assert.equal(await f.host.request('push',{index:0,weight:'light'}),true)
  f.until(()=>f.host.snapshot().phase==='move')
  assert.equal(f.commits,0)
  f.until(()=>!f.host.busy)
  const [a,b]=f.world.obstacles
  assert.ok(b.x-a.x-a.w>=8-1e-8)
  assert.equal(f.commits,1)
  assert.ok(f.rocks[0][1]>450&&f.rocks[0][1]<517)
})

function bowFixture(options={}){const f=fixture({x:450,...options});f.dog.x=f.world.x-(options.dir??1)*55;f.dog.facing=options.dir??1;return f}
test('approved play bow preserves exact default timing, both wag loops, root and facing',async()=>{
  for(const dir of [-1,1]){
    const f=bowFixture({dir}),start={x:f.dog.x,y:f.dog.y}
    assert.equal(await f.host.request('playBow'),true)
    assert.equal(f.host.snapshot().dogFrame,'bow0')
    assert.deepEqual(f.host.tick(STEP),{human:false,dog:true},'only Andy is owned')
    f.tick(71);assert.equal(f.host.snapshot().phase,'hold');assert.equal(f.host.snapshot().dogFrame,'bowWag00')
    f.tick(90);assert.equal(f.host.snapshot().dogFrame,'bowWag00','second wag cycle begins')
    const frames=new Set()
    for(let i=0;i<90;i++){frames.add(f.host.snapshot().dogFrame);f.tick();assert.deepEqual({x:f.dog.x,y:f.dog.y},start);assert.equal(f.dog.facing,dir)}
    assert.equal(frames.size,24);assert.equal(f.host.snapshot().phase,'up');assert.equal(f.host.snapshot().dogFrame,'bow5')
    f.tick(71);assert.equal(f.host.snapshot().dogFrame,'bow0');f.tick()
    assert.equal(f.host.snapshot().bowCompleted,1);assert.equal(f.host.busy,false)
    assert.equal(f.dog.gaitMode,'refined');assert.equal(f.dog.mode,'follow')
  }
})
test('quiet stretch safely wakes or stands Andy with the existing clips and a static hold',async()=>{
  for(const pose of ['sleep','lieDown','sit','sitDown','wake','standUp']){
    const f=bowFixture();f.dog.setState(pose)
    assert.equal(await f.host.request('dogStretch'),true)
    assert.equal(f.host.snapshot().phase,'prepare');assert.equal(f.host.snapshot().dogFrame,null)
    assert.equal(f.dog.state,['sit','sitDown','standUp'].includes(pose)?'standUp':'wake')
    f.until(()=>f.host.snapshot().phase==='hold',5)
    for(let i=0;i<130;i++){assert.equal(f.host.snapshot().dogFrame,'bow5');f.tick()}
    f.until(()=>!f.host.busy,2);assert.equal(f.host.snapshot().bowCompleted,1)
  }
})
test('Ben keeps his navigation and physics while Andy bows, including pending lazy loading',async()=>{
  let finish
  const f=bowFixture({load:()=>new Promise(resolve=>{finish=resolve})})
  f.nav.setMode('target');f.nav.setGoal('ground',600)
  const p=f.host.request('playBow')
  assert.deepEqual(f.host.tick(STEP),{human:false,dog:true},'lazy dog actions do not freeze Ben')
  finish({manifest:manifests.bow,renderer:{drawFrame:()=>true}});assert.equal(await p,true)
  const goal=f.nav.goal,start=f.world.x
  for(let i=0;i<600&&f.host.busy;i++){const owned=f.host.tick(STEP);assert.equal(owned.human,false);f.world.tick(STEP,f.nav.tick(STEP))}
  assert.equal(f.host.busy,false,JSON.stringify(f.host.snapshot()))
  assert.ok(f.world.x>start+50);assert.equal(f.nav.goal,goal)
})
test('play invitation stands fully before handing ownership to ordinary fetch, both directions',async()=>{
  for(const dir of [-1,1]){
    const f=bowFixture({dir});assert.equal(await f.host.request('inviteFetch'),true)
    const end=2.7/STEP-1;f.tick(end)
    assert.equal(f.host.snapshot().owner,'bow');assert.equal(f.host.snapshot().prop,null)
    f.tick();assert.equal(f.host.snapshot().owner,'fetch');assert.equal(f.host.snapshot().bowCompleted,1)
    f.until(()=>!f.host.busy);assert.equal(f.host.snapshot().completed,1)
    assert.equal(f.host.snapshot().prop.state,'ground')
    assert.equal(await f.host.request('fetch'),true);f.until(()=>!f.host.busy);assert.equal(f.host.snapshot().completed,2)
  }
})
test('invitation declines a newly protected human at handoff without moving actors or stranding props',async()=>{
  const f=bowFixture();await f.host.request('inviteFetch');f.tick(300);f.flags.protected=true
  f.until(()=>!f.host.busy)
  assert.equal(f.host.snapshot().completed,0);assert.equal(f.host.snapshot().prop,null)
  assert.match(f.host.snapshot().status,/fetch unavailable/)
})
test('bow admission checks mirrored full paw footprint, viewport edges, rear overlap and occupancy',async()=>{
  for(const dir of [-1,1]){
    const blocked=bowFixture({dir});const paw=blocked.dog.x+dir*30
    blocked.world.obstacles=[{id:'paw',x:paw-1,w:2,y:480,bottom:490}]
    assert.equal(await blocked.host.request('playBow'),false)
    const rear=bowFixture({dir});rear.world.x=rear.dog.x-dir*25
    assert.equal(await rear.host.request('playBow'),false,'rear body overlap rejects')
    const edge=bowFixture({dir});edge.dog.x=dir>0?835:65
    assert.equal(await edge.host.request('playBow'),false)
  }
  const deferred=bowFixture();deferred.flags.bowObstacles=[{x:deferred.dog.x+25,w:12}];assert.equal(await deferred.host.request('playBow'),false,'visible props block paws even when human collisions are deferred')
  for(const condition of ['disabled','airborne','hop','shelter','occupied','wet','moving']){
    const f=bowFixture()
    if(condition==='disabled')f.dog.enabled=false
    if(condition==='airborne')f.dog.y=480
    if(condition==='hop')f.dog.hop={}
    if(condition==='shelter')f.dog.shelter={}
    if(condition==='occupied')f.flags.dogOccupied=true
    if(condition==='wet')f.flags.dogUnsafe=true
    if(condition==='moving')f.dog.setState('walk')
    assert.equal(await f.host.request('dogStretch'),false,condition)
  }
})
test('bow cancellation preserves human intent and grounded props, and never steals held/flight props',async()=>{
  const f=bowFixture();await f.host.spawn('stick');const original=f.host.snapshot().prop
  f.nav.setMode('target');f.nav.setGoal('ground',650);const goal=f.nav.goal
  await f.host.request('playBow');f.tick(100);f.host.cancel('explicit input',{resume:true})
  assert.equal(f.nav.goal,goal);assert.equal(f.dog.state,'idle');assert.deepEqual(f.host.snapshot().prop,original)
  await f.host.request('pickup');f.until(()=>f.host.snapshot().phase==='carry')
  assert.equal(await f.host.request('playBow'),false);assert.equal(f.host.snapshot().prop.state,'held')
  await f.host.request('throw');f.until(()=>f.host.snapshot().prop.state==='flight')
  assert.equal(await f.host.request('dogStretch'),false)
})
test('weather, changed scene, blocked footprint and disabled Andy interrupt without a stuck pose',async()=>{
  for(const reason of ['weather','weather without shelter','scene','blocked','disabled','human overlap','dog moved']){
    const f=bowFixture();await f.host.request('playBow');f.tick(100)
    if(reason==='weather')f.flags.dogUnsafe=true
    if(reason==='weather without shelter'){f.flags.dogUnsafe=false;f.flags.bowUnsafe=true}
    if(reason==='scene')f.flags.scene='alpine'
    if(reason==='blocked')f.world.obstacles=[{x:f.dog.x+25,w:10}]
    if(reason==='disabled')f.dog.enabled=false
    if(reason==='human overlap')f.world.x=f.dog.x+25
    if(reason==='dog moved')f.dog.x+=1
    f.tick();assert.equal(f.host.busy,false,reason);assert.equal(f.host.snapshot().dogFrame,null);assert.equal(f.dog.state,'idle')
  }
})
test('bow timing and autonomy are configurable without changing approved metadata or default cadence',async()=>{
  const {bowSettings}=await import('../lib/world/bow-settings.mjs')
  const original=structuredClone(manifests.bow),defaults=bowSettings()
  assert.deepEqual(defaults.autonomy,{playPerMinute:0,invitePerMinute:0,afterWakeStretchChance:0,cooldownSeconds:0})
  let randoms=0,loads=0
  const quiet=bowFixture({random:()=>{randoms++;return 0},load:async()=>{loads++;return {manifest:manifests.bow}}})
  quiet.tick(2000);assert.equal(randoms,0);assert.equal(loads,0)
  const f=bowFixture();f.host.configureCompanionBehaviors({timing:{lowerFps:20,riseFps:20,stretchHoldSeconds:.5,playHoldSeconds:.75}})
  await f.host.request('dogStretch');f.tick(132)
  assert.equal(f.host.snapshot().bowCompleted,1,'0.3 + 0.5 + 0.3 seconds')
  assert.deepEqual(manifests.bow,original)
  assert.throws(()=>f.host.configureCompanionBehaviors({timing:{wagFps:NaN}}))
})
test('after-wake stretching and autonomous rates are explicit opt-ins with configured cooldowns',async()=>{
  const {BowPolicy}=await import('../lib/world/bow-settings.mjs')
  const policy=new BowPolicy({autonomy:{playPerMinute:2,invitePerMinute:1,cooldownSeconds:8}},()=>0)
  assert.equal(policy.choose(STEP,false,true),'playBow');assert.equal(policy.choose(7,false,true),null)
  assert.equal(policy.choose(1,false,true),'playBow')
  const f=bowFixture({companionSettings:{autonomy:{afterWakeStretchChance:1}},random:()=>0})
  f.dog.setState('wake');f.tick();f.dog.setState('walk');f.tick(60);assert.equal(f.host.busy,false,'wake does not interrupt following gait');f.dog.setState('idle');f.tick()
  for(let i=0;i<8;i++)await Promise.resolve()
  assert.equal(f.host.snapshot().owner,'bow');assert.equal(f.host.snapshot().bowKind,'stretch')
  f.until(()=>!f.host.busy);f.tick(2);assert.equal(f.host.snapshot().bowCompleted,1,'no second stretch after preparing its own wake')
})
