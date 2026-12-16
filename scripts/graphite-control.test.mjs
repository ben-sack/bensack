import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createCoreModules} from '../lib/world/core.mjs'
import installEditor from '../lib/world/vendor/scene-editor.mjs'
import {createPhysicsWorld} from '../lib/world/physics-adapter.mjs'
import {createTraversal} from '../lib/world/traversal-world.mjs'
import {classify,STEP_LIMITS} from '../lib/world/traversal.mjs'
import {CONTROL_PRESETS,PRESET_IDS,GROUND_Y,BOUNDS,KEY_BINDINGS,EDGE_BUFFER,manualInput,manualStep,heldDirection,expireEdges,controlRocks,controlCamera} from '../lib/world/control-presets.mjs'
import {createHeldInput} from '../lib/playground/held-input.mjs'

// Graphite Control: the manual policy drives only native World input, every
// preset surface is one the approved physics/traversal certifies, and the
// visitor-facing traversal sequences complete through native states.
const root=new URL('../',import.meta.url)
const read=p=>readFileSync(new URL(p,root),'utf8')
const physics=JSON.parse(read('public/sprite-world/manifest.json'))
const DT=1/120

function environment(id,{contactFit=()=>true}={}){
 const M=createCoreModules();installEditor(M)
 const p=CONTROL_PRESETS[id],world=createPhysicsWorld(M.SpritePhysics,physics,{horizontalBounds:()=>BOUNDS})
 const ground={id:'ground',x:20,y:GROUND_Y,w:860,solid:false}
 const rocks=controlRocks(p,M.SpriteSceneEditor,world.scale)
 world.platforms=[ground,...rocks,...p.lines.map(l=>({...l,solid:false,seatable:true}))];world.obstacles=rocks
 world.x=p.spawn.x;world.y=GROUND_Y;world.facing=p.spawn.facing;world.platform=ground;world.state='idle'
 const terrain=createTraversal(world,{enabled:true,supported:true,automaticSupported:false,contactFit})
 terrain.setArt({manifest:{frames:{}},images:[]})
 terrain.setSupportedArt(Object.fromEntries(['up','down'].map(kind=>[kind,{
  manifest:JSON.parse(read('public/sprite-world/mantle-'+kind+'/manifest.json')),images:[],
 }])))
 const held={left:false,right:false,run:false,grab:false},edges={}
 let now=0
 const trace=[]
 function tick(){
  now+=DT
  if(terrain.active)terrain.step(DT,{});else manualStep({world,terrain,rocks,held,edges,now,dt:DT})
  expireEdges(edges,now)
  const clip=terrain.snapshot()
  const s=(terrain.active?(clip.mode==='supported'?'supported-':'step-')+clip.kind:world.state)+'@'+(world.platform?.id??'air')
  if(trace.at(-1)!==s)trace.push(s)
 }
 const run=(seconds,until=()=>false)=>{for(let i=0;i<seconds*120&&!until();i++)tick()}
 return {world,terrain,rocks,held,edges,trace,run,press:k=>{edges[k]=now},get now(){return now}}
}

test('manual policy: hanging, climbing, standing and airborne map to native World input',()=>{
 const grip=()=>true,noGrip=()=>false,none={left:false,right:false,run:false,grab:false}
 // Climb clips finish natively; no input reaches them.
 assert.deepEqual(manualInput({state:'climbUp',platform:{}},{...none,right:true},{jump:0},0).input,{allowAutoGrab:false})
 // Hanging: traverse, up pulls up, down releases, a jump press is not a release.
 let r=manualInput({state:'hang',platform:{}},{...none,right:true,grab:true},{jump:0},0)
 assert.deepEqual([r.input.right,r.input.jump,r.input.up,r.input.down,r.consumed],[true,undefined,undefined,undefined,[]])
 r=manualInput({state:'hang',platform:{}},none,{up:0,down:0},0);assert.deepEqual([r.input.up,r.input.down,r.consumed],[true,undefined,['up']])
 r=manualInput({state:'hang',platform:{}},none,{down:0},0);assert.deepEqual([r.input.down,r.consumed],[true,['down']])
 // Standing: down climbs down only where the support is grippable; otherwise a jump press still jumps.
 r=manualInput({state:'idle',platform:{id:'line'},canGrip:grip},none,{down:0,jump:0},0);assert.deepEqual([r.input.down,r.input.jump,r.consumed],[true,undefined,['down']])
 r=manualInput({state:'idle',platform:{id:'ground'},canGrip:noGrip},none,{down:0,jump:0},0);assert.deepEqual([r.input.down,r.input.jump,r.consumed],[undefined,true,['jump']])
 // Airborne: grab only while jump/up is held; never auto-grab.
 r=manualInput({state:'jump',platform:null},{...none,grab:true},{},0);assert.deepEqual([r.input.grab,r.input.allowAutoGrab],[true,false])
 r=manualInput({state:'jump',platform:null},none,{},0);assert.equal(r.input.grab,false)
 // Edges are buffered briefly, then expire rather than firing into a later state.
 assert.equal(manualInput({state:'idle',platform:{id:'ground'},canGrip:noGrip},none,{jump:0},EDGE_BUFFER-.01).input.jump,true)
 assert.equal(manualInput({state:'idle',platform:{id:'ground'},canGrip:noGrip},none,{jump:0},EDGE_BUFFER+.01).input.jump,undefined)
 assert.deepEqual(expireEdges({jump:0,up:1},1+EDGE_BUFFER/2),{up:1})
 // Simultaneous left+right: the latest press wins, deterministically.
 assert.equal(heldDirection({left:true,right:true},-1),-1);assert.equal(heldDirection({left:true,right:true},1),1);assert.equal(heldDirection({left:false,right:false},1),0)
})

test('presets use only certified geometry and clear, fixed spawns',()=>{
 assert.deepEqual(PRESET_IDS,['ground','ledges','traversal'])
 const M=createCoreModules();installEditor(M)
 const world=createPhysicsWorld(M.SpritePhysics,physics),{JUMP,G}=M.SpritePhysics
 const apex=JUMP*JUMP/(2*G),reach=114*world.scale
 for(const p of Object.values(CONTROL_PRESETS)){
  const rocks=controlRocks(p,M.SpriteSceneEditor,world.scale)
  for(const r of rocks.filter(r=>p.rocks.includes(r.art)))assert.equal(classify(r.bottom-r.y,r.w,world.scale,STEP_LIMITS),'step',p.id+' rock is in the certified step band')
  for(const l of p.lines){
   // Each line is reached from the highest support beneath it, over a shared grippable span.
   const below=[{id:'ground',x:20,y:GROUND_Y,w:860},...p.lines].filter(s=>s.y>l.y&&Math.min(s.x+s.w,l.x+l.w-world.gripMargin(l))-Math.max(s.x,l.x+world.gripMargin(l))>20).sort((a,b)=>a.y-b.y)[0]
   assert.ok(below,`${l.id} has a support beneath it`)
   assert.ok(below.y-l.y<=apex+reach-4,`${l.id} is reachable by a jump from ${below.id}`)
   assert.ok(below.y-l.y>apex,`${l.id} cannot be jumped onto without a grab`)
   assert.ok(l.w>2*world.gripMargin(l),`${l.id} is wide enough to hang from`)
  }
  assert.ok(p.spawn.x>=BOUNDS[0]&&p.spawn.x<=BOUNDS[1])
  for(const r of rocks)assert.ok(p.spawn.x<r.x-20||p.spawn.x>r.x+r.w+20,p.id+' spawn is clear of rocks')
  if(p.andy)for(const r of rocks)assert.ok(Math.abs(p.andy.x-(r.x+r.w/2))>120,'Andy rests away from the rocks')
  assert.ok(p.view.bottom-p.view.top>=56+apex,p.id+' frames a full jump')
 }
 // Every bound key maps to a known intent; arrows and letters are equivalent.
 assert.equal(KEY_BINDINGS.ArrowLeft,KEY_BINDINGS.KeyA);assert.equal(KEY_BINDINGS.ArrowUp,KEY_BINDINGS.KeyW);assert.equal(KEY_BINDINGS.ShiftLeft,'run')
})

test('open ground: walking and running cross certified rocks through native step clips',()=>{
 const e=environment('ground')
 e.held.right=true;e.run(20,()=>e.world.x>600)
 assert.ok(e.world.x>600,'walked across both rocks: '+e.world.x)
 assert.deepEqual(e.trace.filter(s=>s.startsWith('step')),['step-up@air','step-down@air','step-up@air','step-down@air'],e.trace.join(' '))
 assert.ok(!e.trace.some(s=>s.startsWith('fall')||s.startsWith('jump')),'no jumping or falling over certified steps')
 const r=environment('ground');r.held.right=true;r.held.run=true;r.run(20,()=>r.world.x>600)
 assert.equal(r.trace.filter(s=>s.startsWith('step')).length,4,'running yields to the same step clips: '+r.trace.join(' '))
 assert.ok(r.trace.includes('run@ground'));assert.ok(!r.trace.some(s=>s.startsWith('fall')))
})

test('ledges: jump, grab, hang, traverse, pull up, climb down, release and land',()=>{
 const e=environment('ledges')
 e.held.right=true;e.run(10,()=>e.world.x>=240);e.held.right=false;e.run(.2)
 // A tapped jump never reaches the line.
 e.press('jump');e.run(1.5,()=>e.world.state==='idle'&&e.world.platform?.id==='ground'&&e.now>0)
 e.run(1);assert.equal(e.world.platform?.id,'ground')
 // Held jump catches it.
 e.press('jump');e.held.grab=true;e.run(1.5,()=>e.world.state==='hang');e.held.grab=false
 assert.equal(e.world.state,'hang');assert.equal(e.world.platform.id,'line-01')
 const x=e.world.x;e.held.right=true;e.run(1);e.held.right=false
 assert.ok(e.world.x>x+10,'hand-over-hand traverse');assert.equal(e.world.state,'hang')
 e.press('up');e.run(2,()=>e.world.state==='idle')
 assert.deepEqual([e.world.state,e.world.platform.id,e.world.y],['idle','line-01',385])
 e.press('down');e.run(2,()=>e.world.state==='hang');assert.equal(e.world.state,'hang')
 e.press('down');e.run(3,()=>e.world.state==='idle'&&e.world.platform?.id==='ground')
 assert.deepEqual([e.world.platform.id,e.world.y],['ground',GROUND_Y])
 for(const s of ['jump@air','fall@air','hang@line-01','climbUp@line-01','idle@line-01','climbDown@line-01','land@ground'])assert.ok(e.trace.includes(s),s+' in '+e.trace.join(' '))
 assert.ok(e.trace.slice(e.trace.lastIndexOf('climbDown@line-01')).includes('fall@air'),'released into a fall')
})

// A minimal EventTarget-like host for the held-input tests.
function host(){
 const handlers={},on=(t,f)=>(handlers[t]??=new Set()).add(f),off=(t,f)=>handlers[t]?.delete(f)
 const fire=(t,e={})=>{let prevented=false;for(const f of handlers[t]??[])f({preventDefault(){prevented=true},...e});return prevented}
 return {on,off,fire,handlers}
}
test('held input: held keys, single edges, focus rules and lost key-ups never leave intent stuck',()=>{
 const win=host(),doc=host(),body={},edges=[]
 const region={contains:el=>el?.inRegion}
 let buffered, cleared=0
 const button={inRegion:true,closest:s=>s.includes('button')?button:null}
 const outside={inRegion:false,closest:()=>null}
 const field={closest:s=>s.includes('input')?field:null}
 const link={inRegion:true,closest:s=>s.includes('a[href]')?link:null}
 const target={addEventListener:win.on,removeEventListener:win.off}
 const document={addEventListener:doc.on,removeEventListener:doc.off,body,hidden:false}
 const input=createHeldInput({bindings:KEY_BINDINGS,edges:['jump','reset'],target,doc:document,region:()=>region,onEdge:e=>{edges.push(e);buffered=e},onClear:()=>{buffered=undefined;cleared++},onCancel:e=>{if(buffered===e)buffered=undefined}})
 const key=(type,code,extra={})=>win.fire(type,{code,key:code,target:body,...extra})
 assert.equal(key('keydown','ArrowRight'),true,'handled keys prevent page scrolling');assert.equal(input.held('right'),true)
 key('keydown','KeyD');key('keyup','ArrowRight');assert.equal(input.held('right'),true,'letters and arrows are equivalent')
 key('keyup','KeyD');assert.equal(input.held('right'),false)
 key('keydown','Space');key('keydown','Space',{repeat:true});key('keyup','Space');key('keydown','Space')
 assert.deepEqual(edges,['jump','jump'],'auto-repeat never re-triggers an edge')
 win.fire('blur');assert.equal(input.held('jump'),false,'blur releases everything')
 key('keydown','ArrowLeft');key('keydown','Meta',{key:'Meta',metaKey:true});assert.equal(input.held('left'),false,'Meta releases held keys (macOS drops key-ups)')
 key('keydown','ArrowLeft');document.hidden=true;doc.fire('visibilitychange');assert.equal(input.held('left'),false,'hidden tab releases');document.hidden=false
 assert.equal(key('keydown','ArrowLeft',{target:field}),false);assert.equal(input.held('left'),false,'editable fields keep their keys')
 assert.equal(key('keydown','ArrowLeft',{target:link}),false);assert.equal(input.held('left'),false,'a focused link inside the exhibit keeps its keys')
 assert.equal(key('keydown','ArrowLeft',{target:outside}),false);assert.equal(input.held('left'),false,'links and controls outside the exhibit keep their keys')
 assert.equal(key('keydown','Space',{target:button}),false);assert.equal(input.held('jump'),false,'Space on a focused button stays native activation')
 key('keydown','ArrowLeft',{target:button});assert.equal(input.held('left'),true,'arrows still steer with an exhibit control focused');key('keyup','ArrowLeft')
 // Pointers: counted per id, so multi-touch holds survive one release.
 input.press('right','a');input.press('right','b');input.release('right','a');assert.equal(input.held('right'),true)
 input.release('right','b');assert.equal(input.held('right'),false);input.release('right','b')
 input.press('right','a');input.clear();assert.equal(input.held('right'),false,'clear (pause, reset, route change) releases pointers')
 key('keydown','Space');key('keyup','Space')
 assert.equal(buffered,'jump','a regular tap keeps its pending edge')
 doc.fire('focusout',{target:button,relatedTarget:null})
 assert.equal(buffered,undefined,'blur to no focus target clears the pending edge')
 key('keydown','Space');key('keyup','Space')
 doc.fire('focusin',{target:outside});assert.equal(buffered,undefined,'focus leaving clears released but buffered presses')
 input.press('jump','a');input.press('jump','b');input.release('jump','a',true)
 assert.equal(buffered,'jump','another finger still owns the intent')
 input.release('jump','b',true);assert.equal(buffered,undefined,'cancelling the last finger discards the edge')
 const before=cleared
 win.fire('blur');assert.equal(cleared,before+1,'blur also clears when no sources remain')
 input.dispose();assert.equal(win.handlers.keydown.size+win.handlers.keyup.size+win.handlers.blur.size+doc.handlers.visibilitychange.size+doc.handlers.focusin.size+doc.handlers.focusout.size,0,'dispose removes every listener')
 key('keydown','ArrowRight');assert.equal(input.held('right'),false)
})

test('directory and Craft never load an interactive exhibit runtime',()=>{
 for(const page of ['pages/craft/index.tsx','pages/craft/playground/index.tsx','components/CraftExhibits.tsx','lib/exhibits.ts'])
  for(const engine of ['garage.mjs','graphite-control','GraphiteGarage','GraphiteControl','/garage/'])assert.doesNotMatch(read(page),new RegExp(engine.replace(/[.\/]/g,'\\$&')),page+' references no '+engine)
 // Each shell imports its runtime only after mount.
 assert.match(read('components/GraphiteGarage.tsx'),/import\('\.\.\/lib\/garage\/garage\.mjs'\)/)
 assert.match(read('components/GraphiteControl.tsx'),/import\('\.\.\/lib\/world\/graphite-control\.mjs'\)/)
 // No public diagnostic surfaces: inspection handles are compile-time development-only.
 for(const f of ['lib/garage/garage.mjs','lib/world/graphite-control.mjs'])assert.match(read(f),/if \(process\.env\.NODE_ENV !== 'production'\) canvas\.__/)
 for(const f of ['components/GraphiteGarage.tsx','components/GraphiteControl.tsx'])assert.doesNotMatch(read(f),/data-frame-label|inspect\(|__garage|__graphiteControl/)
})

test('the traversal course requires a new climb press, completes both supported directions and returns to ground',()=>{
 for(const dir of [-1,1]){
  const e=environment('traversal'),rock=e.rocks[1],direction=dir>0?'right':'left'
  e.world.x=(dir>0?rock.x:rock.x+rock.w)-dir*50
  e.world.facing=dir
  e.held[direction]=true;e.held.run=true
  e.press('up');e.run(4)
  assert.equal(e.world.platform.id,'ground','a stale press never starts a climb')
  assert.ok(Math.abs(e.world.x-e.terrain.entryX('up',rock,dir))<=.9,'running stops in the contact window')
  e.held[direction]=false
  e.press('up');e.run(2,()=>e.world.platform===rock)
  assert.equal(e.world.platform,rock,'the approved ascent ends on the rock')
  e.held[direction]=true;e.run(3,()=>e.world.platform?.id==='ground')
  assert.equal(e.world.platform?.id,'ground','the approved descent returns to ground')
  assert.deepEqual(e.trace.filter(s=>s.startsWith('supported')),['supported-up@air','supported-down@air'])
  assert.ok(!e.trace.some(s=>/^(fall|jump)@/.test(s)))
 }
})

test('camera holds a dead zone and centers fitted stages or clamps scrolling stages',()=>{
 assert.equal(controlCamera(100,1000,null),-50)
 assert.equal(controlCamera(400,400,null),200)
 assert.equal(controlCamera(415,400,200),200)
 assert.equal(controlCamera(450,400,200),214)
 assert.equal(controlCamera(20,400,200),20)
 assert.equal(controlCamera(880,400,200),480)
})

test('a failed alpha contact fit leaves the boulder as a physical blocker',()=>{
 const e=environment('traversal',{contactFit:()=>false}),rock=e.rocks[1]
 e.world.x=rock.x-30
 e.held.right=true;e.run(2)
 e.press('up');e.run(.5)
 assert.deepEqual([e.world.x,e.world.platform.id,e.terrain.active],[rock.x-6,'ground',false])
 e.held.right=false;e.held.left=true;e.run(.2)
 assert.ok(e.world.x<rock.x-6,'reversing can retreat from the blocker')
})

test('a running jump keeps its native launch and landing states and a late buffered jump fires once',()=>{
 const e=environment('ledges')
 e.held.right=true;e.held.run=true;e.run(.2)
 e.press('jump');e.run(.1)
 assert.equal(e.world.jumpStyle,'run')
 e.held.right=false;e.held.run=false
 e.run(1,()=>e.world.state==='fall'&&e.world.y>460)
 e.press('jump');e.run(.15)
 assert.equal(e.world.state,'jump','a fresh airborne press survives until the ground boundary')
 e.run(1.4)
 assert.equal(e.world.state,'idle','one buffered press does not repeat')
 assert.equal(e.trace.filter(s=>s==='jump@air').length,2)
})
