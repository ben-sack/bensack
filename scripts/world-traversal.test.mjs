import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {createModules,seatableRelaxation} from '../lib/world/modules.mjs'
import {groundNavigation,nextGroundObstacle} from '../lib/world/ground-navigation.mjs'
import {FOOT,classify,makePlan,Traversal} from '../lib/world/traversal.mjs'
import {createTraversal} from '../lib/world/traversal-world.mjs'
import {createSeating} from '../lib/world/seating.mjs'
import {createSceneEditor} from '../lib/world/scene-config.mjs'

const json=p=>JSON.parse(readFileSync(new URL('../'+p,import.meta.url)))
const physics=json('public/sprite-world/manifest.json'),relaxation=json('public/sprite-world/relaxation/manifest.json')
const art={manifest:json('public/sprite-world/traversal/manifest.json'),images:[{},{}]},dt=1/120
function fixture({height=10,kind='driftwood',dir=1,mirror=0,enabled=true}={}){
  const M=createModules(),w=new M.SpritePhysics.World(physics),SE=createSceneEditor(M.SpriteSceneEditor,json('public/sprite-world/coastal/manifest.json'))
  const rock={...SE.rockGeometry([[kind,450,490,kind==='driftwood'?height/.48:height,.9,mirror]])[0],solid:true}
  w.platforms=[M.SpritePhysics.PLATFORMS[0],rock];w.obstacles=[rock];w.autoGrab=false
  w.x=(dir>0?rock.x:rock.x+rock.w)-dir*40
  let safe=true
  const traversal=createTraversal(w,{enabled,allowed:()=>safe});traversal.setArt(art)
  const nav=groundNavigation(new M.SpriteNavigation.Navigator(w),p=>traversal.canStep(p));nav.chooseGoal=()=>{}
  const activity=seatableRelaxation(new M.SpriteRelaxation.Relaxation(relaxation))
  const seating=createSeating(w,nav,activity,null,{cancel(){}},traversal)
  const run=()=>{const input=seating.tick(dt,false);seating.step(dt,activity.active?{}:input??nav.tick(dt));if(activity.active)activity.tick(dt,w)}
  return {w,rock,nav,activity,seating,traversal,run,unsafe:()=>{safe=false}}
}

test('reproduce the legacy saved-order rock stall, then cross the nearest prop first in both directions',()=>{
  for(const dir of [-1,1])for(const reverse of [false,true]){
    const f=fixture({height:20,enabled:false}),{w,nav,seating}=f
    const rocks=[{id:'left-log',x:350,y:472,w:54,bottom:490,seatable:true,solid:true},{id:'right-rock',x:735,y:470,w:36,bottom:490,seatable:true,solid:true}]
    w.obstacles=reverse?[...rocks].reverse():rocks;w.platforms=[w.platforms[0],...rocks];w.platform=w.platforms[0];w.x=dir>0?280:835
    const original=[...w.obstacles],goal=dir>0?835:280
    nav.setGoal('ground',goal)
    assert.equal(nextGroundObstacle(w,goal).id,dir>0?'left-log':'right-rock')
    const visited=[];let still=0,last=w.x
    for(let i=0;i<2400&&nav.goal;i++){
      seating.step(dt,nav.tick(dt));if(w.platform?.solid&&!visited.includes(w.platform.id))visited.push(w.platform.id)
      still=Math.abs(last-w.x)<1e-8&&w.state==='walk'?still+dt:0;last=w.x
      assert.ok(still<.5,'no walking in place against the nearer collider')
    }
    assert.equal(nav.goal,null);assert.ok(Math.abs(w.x-goal)<1.3)
    assert.deepEqual(visited,dir>0?['left-log','right-rock']:['right-rock','left-log'])
    assert.deepEqual(w.obstacles,original,'saved object order remains unchanged')
  }
})

test('stepping limits stay conservative and configurable; very low surfaces retain ordinary navigation',()=>{
  for(const height of [0,4,6])assert.equal(classify(height,30),'walk')
  for(const height of [6.01,10,12])assert.equal(classify(height,30),'step')
  for(const [h,w] of [[12.01,30],[20,30],[10,16]])assert.equal(classify(h,w),'hop')
  assert.equal(classify(10,30,.5,{minHeight:12,maxHeight:18,minWidth:34}),'hop')
  assert.equal(makePlan('up',{x:400,y:470,w:30},1),null)
})

test('right-to-left ordering uses the encountered right edge of unequal-width props',()=>{
  const f=fixture();f.w.x=600
  f.w.obstacles=[{id:'small',x:450,w:20},{id:'wide',x:350,w:180}]
  assert.equal(nextGroundObstacle(f.w,250).id,'wide')
})

test('supplied contacts are registered in both directions and sampler finishes on exact supports',()=>{
  for(const dir of [-1,1])for(const kind of ['up','down']){
    const p={id:'rock',x:400,y:480,w:30},plan=makePlan(kind,p,dir),controller=new Traversal()
    for(const f of plan.frames){const [x,y]=FOOT[f.frame];assert.equal(f.x+dir*(x-144)*.5,f.contact.x);assert.equal(f.y+(y-210)*.5,f.contact.y)}
    controller.begin(plan,plan.frames[0].x,plan.frames[0].y)
    let value;for(let i=0;i<200&&!value?.done;i++)value=controller.tick(dt)
    assert.equal(value.y,kind==='up'?480:490);assert.equal(controller.completed,1);assert.equal(controller.active,null)
  }
})

test('natural navigation steps up, walks across and steps down without jump impulses for both props, directions and mirrors',()=>{
  for(const height of [10,12])for(const kind of ['boulder','driftwood'])for(const dir of [-1,1])for(const mirror of [0,1]){
    const f=fixture({height,kind,dir,mirror}),{w,rock,nav,traversal}=f
    nav.setGoal('ground',(dir>0?rock.x+rock.w:rock.x)+dir*50)
    const poses=new Set();let touched=false,owned=0
    for(let i=0;i<1800&&nav.goal;i++){
      f.run();const sample=traversal.snapshot();if(sample.frame)poses.add(sample.frame)
      if(sample.active){assert.equal(w.platform,null);assert.equal(w.vy,0);owned++}
      assert.ok(!['jump','fall'].includes(w.state),'eligible route has no ballistic hop')
      touched||=w.platform===rock
    }
    assert.equal(nav.goal,null,JSON.stringify({height,kind,dir,mirror,x:w.x,status:traversal.snapshot()}))
    assert.equal(traversal.snapshot().completed,2);assert.ok(touched&&owned>80)
    assert.ok(poses.has('stepUp2')&&poses.has('stepDown4'))
    assert.equal(w.platform.id,'ground');assert.equal(w.y,490)
  }
})

test('step -> platform -> seat -> stand -> step down -> ground preserves seating ownership',()=>{
  for(const dir of [-1,1])for(const mirror of [0,1]){
    const f=fixture({dir,mirror}),{w,rock,activity,traversal}=f
    assert.ok(f.seating.select(rock,true))
    let sat=false,stand=false
    for(let i=0;i<4800;i++){
      f.run();sat||=activity.name==='ledgeDangle';stand||=activity.name==='ledgeStandUp'
      if(sat&&!activity.active&&w.platform?.id==='ground'&&!f.seating.active)break
    }
    assert.ok(sat&&stand);assert.equal(w.platform.id,'ground');assert.equal(traversal.snapshot().completed,2)
  }
})

test('taller surfaces and disabled experiment retain low hops; inactive assets are unnecessary',()=>{
  for(const args of [{height:20},{height:10,enabled:false}]){
    const f=fixture(args),{w,rock,nav,traversal}=f
    nav.setGoal('ground',rock.x+rock.w+50)
    let min=490,jumped=false
    for(let i=0;i<1800&&nav.goal;i++){f.run();min=Math.min(min,w.y);jumped||=w.state==='jump'}
    assert.equal(nav.goal,null);assert.ok(jumped);assert.equal(traversal.snapshot().completed,0)
    assert.ok(490-min<=args.height+8)
  }
  const f=fixture(),empty=createTraversal(f.w,{enabled:true})
  assert.equal(empty.canStep(f.rock),false)
})

test('geometry edits/removal, opposite intent, weather priority and cancellation release to physics once',()=>{
  for(const reason of ['move','remove','reverse','weather','cancel']){
    const f=fixture(),{w,rock,traversal,seating}=f
    w.x=rock.x-8
    assert.ok(traversal.begin('up',rock,1))
    for(let i=0;i<35;i++)seating.step(dt,{})
    if(reason==='move')rock.x+=30
    if(reason==='remove'){w.platforms=[w.platforms[0]];w.obstacles=[]}
    if(reason==='weather')f.unsafe()
    if(reason==='cancel')traversal.cancel()
    seating.step(dt,reason==='reverse'?{left:true}:{})
    assert.equal(traversal.active,false,reason)
    for(let i=0;i<200;i++)seating.step(dt,{})
    assert.equal(w.platform?.id,'ground',reason);assert.equal(w.y,490);assert.equal(traversal.snapshot().completed,0)
  }
})

test('overlapping or viewport-edge paths never acquire traversal ownership',()=>{
  const f=fixture();f.w.x=f.rock.x-8
  f.w.obstacles.push({id:'blocked',x:f.rock.x-20,y:470,w:8,bottom:490})
  assert.equal(f.traversal.begin('up',f.rock,1),false)
  assert.equal(f.nav.moveTo(f.rock.x+f.rock.w+50).jump,true,'blocked step path falls back to navigation hop instead of walking into the wall')
  f.w.obstacles.pop();f.w.platforms[0]={id:'ground',x:f.rock.x-8,y:490,w:100};f.w.platform=f.w.platforms[0]
  assert.equal(f.traversal.begin('up',f.rock,1),false)
})

test('autonomous seating can choose a low support and uses the same stepping owner',()=>{
  const f=fixture();f.nav.setMode('roam')
  for(let i=0;i<3600&&f.activity.name!=='ledgeDangle';i++)f.run()
  assert.equal(f.activity.name,'ledgeDangle');assert.equal(f.traversal.snapshot().completed,1)
})

test('turning back immediately at the registered step-down endpoint reacquires the near edge',()=>{
  for(const dir of [-1,1]){
    const f=fixture({dir}),{w,rock,nav,traversal}=f
    nav.setGoal('ground',(dir>0?rock.x+rock.w:rock.x)+dir*50)
    for(let i=0;i<1200&&traversal.snapshot().completed<2;i++)f.run()
    assert.equal(traversal.snapshot().completed,2)
    nav.setGoal('ground',(dir>0?rock.x:rock.x+rock.w)-dir*50)
    for(let i=0;i<1200&&traversal.snapshot().completed<4;i++)f.run()
    assert.equal(traversal.snapshot().completed,4);assert.equal(w.platform.id,'ground')
  }
})

test('rendering uses the supplied frame and atlas without changing artwork or Andy',()=>{
  const f=fixture();f.w.x=f.rock.x-8;f.traversal.begin('up',f.rock,1);f.seating.step(.025,{})
  const draws=[],ctx={save(){},restore(){},translate(){},scale(){},drawImage(...args){draws.push(args)}}
  assert.equal(f.traversal.draw(ctx),true)
  assert.equal(draws[0][0],art.images[0]);assert.equal(draws[0][1],art.manifest.frames.stepStart.x)
  for(const file of json('docs/world-preview/TRAVERSAL-ASSETS.json').files){
    const bytes=readFileSync(new URL('../'+file.path,import.meta.url));assert.equal(createHash('sha256').update(bytes).digest('hex'),file.sha256)
  }
})
