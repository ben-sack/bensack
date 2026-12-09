import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { createModules, seatableRelaxation } from '../lib/world/modules.mjs'
import { createSceneEditor } from '../lib/world/scene-config.mjs'
import { coastalScene, coastalObjects, logGeometry, framePair, coastalAssetURLs, CoastRenderer } from '../lib/world/coastal.mjs'
import { createSeating, rockSeatX } from '../lib/world/seating.mjs'
import { composeScenery } from '../lib/world/composition.mjs'
import { projection, groundGeometry } from '../lib/world/projection.mjs'

const json=p=>JSON.parse(readFileSync(new URL('../'+p,import.meta.url)))
const manifest=json('public/sprite-world/coastal/manifest.json')
const physics=json('public/sprite-world/manifest.json'), relaxation=json('public/sprite-world/relaxation/manifest.json')
const dt=1/120

function fixture(a, side) {
  const M=createModules(),w=new M.SpritePhysics.World(physics),SE=createSceneEditor(M.SpriteSceneEditor,manifest)
  const rock={...SE.rockGeometry([a])[0],solid:true}
  w.obstacles=[rock];w.platforms=[M.SpritePhysics.PLATFORMS[0],rock];w.autoGrab=false
  w.x=side<0?rock.x-70:rock.x+rock.w+70
  const nav=new M.SpriteNavigation.Navigator(w),activity=seatableRelaxation(new M.SpriteRelaxation.Relaxation(relaxation))
  nav.chooseGoal=()=>{}
  const seat=createSeating(w,nav,activity,null,{cancel(){}})
  const step=()=>{
    const intent=seat.tick(dt,false)
    seat.step(dt,activity.active?{}:intent??nav.tick(dt))
    if(activity.active)activity.tick(dt,w)
  }
  return {M,w,nav,activity,rock,seat,step}
}

test('coastal driftwood trunk and seat follow both coordinates, size, and mirroring',()=>{
  const g=manifest.driftwood,a=['driftwood',390,490,39,.92,0],p=logGeometry(a,0,g)
  assert.equal(p.bottom,490);assert.ok(p.seatable);assert.equal(p.kind,'driftwood')
  assert.ok(Math.abs(490-p.y-18.72)<1e-8)
  assert.equal(rockSeatX(p),p.x+p.w/2)
  const moved=logGeometry([a[0],490,480,...a.slice(3)],0,g)
  assert.equal(moved.x-p.x,100);assert.equal(moved.y-p.y,-10);assert.equal(moved.bottom,480)
  const large=logGeometry([a[0],a[1],a[2],78,...a.slice(4)],0,g)
  assert.equal(large.w,p.w*2)
  const mirrored=logGeometry([...a.slice(0,5),1],0,g)
  assert.ok(mirrored.x>p.x)
  assert.ok(Math.abs(mirrored.seatX+p.seatX-2*a[1])<1e-8)
})

test('coastal frame interpolation wraps smoothly, including negative and staggered times',()=>{
  for(const clip of Object.values(manifest.clips)){
    assert.deepEqual(framePair(0,clip.periodSeconds,clip.loopOrder),framePair(clip.periodSeconds,clip.periodSeconds,clip.loopOrder))
    for(let t=-6;t<24;t+=.13){
      const [a,b,f]=framePair(t,clip.periodSeconds,clip.loopOrder)
      assert.ok(a>=0&&a<clip.frames.length&&b>=0&&b<clip.frames.length&&f>=0&&f<1)
    }
  }
  assert.notDeepEqual(framePair(1,6.4,manifest.clips.wave.loopOrder),framePair(3,6.4,manifest.clips.wave.loopOrder))
})

test('v1 migration preserves meadow/alpine and adds coastal without losing deliberately empty sky lists',()=>{
  const M=createModules(),base=M.SpriteSceneEditor,SE=createSceneEditor(base,manifest)
  const old={version:1,scenes:Object.fromEntries(['meadow','alpine'].map(name=>[name,{
    ...base.clone(M.SpriteNature.SCENES[name]),rocks:[['boulder',700,490,24,.87,0]],clouds:[],birds:[],
  }])),settings:{scene:'alpine',wind:.2,pace:'quiet',dog:false}}
  const before=base.clone(old),migrated=SE.validate(old),original=base.validate(old)
  assert.deepEqual(old,before)
  for(const name of ['meadow','alpine'])assert.deepEqual(migrated.scenes[name],original.scenes[name])
  assert.deepEqual(migrated.settings,original.settings)
  assert.deepEqual(migrated.scenes.coastal.rocks,coastalObjects)
  assert.equal(migrated.scenes.coastal.clouds.length,2);assert.equal(migrated.scenes.coastal.birds.length,2)
  migrated.scenes.coastal.clouds=[];migrated.scenes.coastal.birds=[]
  migrated.scenes.coastal.rocks[0]=['driftwood',520,480,45,.7,1];migrated.settings.scene='coastal'
  const roundtrip=SE.validate(JSON.parse(JSON.stringify(migrated)))
  assert.deepEqual(roundtrip,migrated)
  assert.throws(()=>SE.validate({...old,version:2}),/Unsupported/)
  migrated.scenes.coastal.rocks[0][3]=NaN
  assert.throws(()=>SE.validate(migrated),/Invalid number/)
})

test('driftwood seating uses low physical hops, supported hips, approved stand-up and descent from both sides',()=>{
  for(const height of [18,39,55])for(const mirror of [0,1])for(const side of [-1,1]){
    const f=fixture(['driftwood',480,490,height,.92,mirror],side)
    assert.ok(f.seat.select(f.rock,true))
    let minY=490,sat=false,left=false,land=false,stand=false,lastX=f.w.x
    for(let i=0;i<4800&&!left;i++){
      f.step();minY=Math.min(minY,f.w.y)
      assert.ok(Math.abs(f.w.x-lastX)<f.w.clipSpeed('run')*dt+1e-8,'physics movement, no snap');lastX=f.w.x
      land ||= f.w.platform===f.rock&&f.w.state==='land'
      if(f.activity.name==='ledgeDangle'){
        sat=true;assert.ok(Math.abs(f.w.x-f.rock.seatX)<=.8);assert.equal(f.w.y,f.rock.y)
      }
      stand ||= f.activity.name==='ledgeStandUp'
      left=sat&&f.w.platform?.id==='ground'&&f.w.state==='idle'
    }
    const label=`height=${height} mirror=${mirror} side=${side}`
    assert.ok(sat&&land&&stand&&left,label)
    const rise=490-f.rock.y
    assert.ok(490-minY>=rise+5&&490-minY<=rise+8,label+': small clearance')
  }
})

test('repositioned, elevated, resized and mirrored driftwood can still be seated and crossed',()=>{
  for(const a of [['driftwood',380,480,45,.92,1],['driftwood',570,490,27,.8,0]])for(const side of [-1,1]){
    const f=fixture(a,side);assert.ok(f.seat.select(f.rock))
    for(let i=0;i<2400&&f.activity.name!=='ledgeDangle';i++)f.step()
    assert.equal(f.activity.name,'ledgeDangle')
    assert.ok(Math.abs(f.w.x-f.rock.seatX)<=.8)
  }
  for(const side of [-1,1]){
    const f=fixture(['driftwood',480,490,55,.92,1],side)
    const goal=side<0?f.rock.x+f.rock.w+80:f.rock.x-80
    f.nav.setGoal('ground',goal)
    let minY=490,touched=false
    for(let i=0;i<1800&&f.nav.goal;i++){
      f.seat.step(dt,f.nav.tick(dt));minY=Math.min(minY,f.w.y);touched ||= f.w.platform===f.rock
    }
    assert.ok(touched);assert.equal(f.nav.goal,null);assert.ok(490-minY<35)
  }
})

test('autonomous seating selects a semantic driftwood platform without explicit interaction',()=>{
  const f=fixture(['driftwood',480,490,39,.92,0],-1)
  f.nav.setMode('roam')
  for(let i=0;i<3600&&f.activity.name!=='ledgeDangle';i++)f.step()
  assert.equal(f.activity.name,'ledgeDangle');assert.equal(f.w.platform.kind,'driftwood')
})

test('coastal composition and props remain finite and visible across mobile, short, desktop and ultrawide viewports',()=>{
  const SE=createSceneEditor(createModules().SpriteSceneEditor,manifest)
  for(const [width,height] of [[320,740],[390,844],[667,400],[1440,900],[2560,1080]]){
    const view=projection(width,height),source=structuredClone(coastalScene)
    const scene=composeScenery(source,'coastal',view)
    assert.equal(scene.ground.length,coastalScene.ground.length,'no extra coastal density')
    assert.deepEqual(source,coastalScene)
    const props=coastalObjects.map(a=>{const p=[...a];p[1]=Math.max(view.minX+75,Math.min(view.maxX-75,view.sceneryX(a[1])));return p})
    const g=groundGeometry(view,SE.rockGeometry(props))
    assert.ok(g.obstacles.some(o=>o.kind==='driftwood'),'supported log remains reachable')
    for(const o of g.obstacles)assert.ok(o.x>=view.minX&&o.x+o.w<=view.maxX)
  }
})

test('coastal rendering uses supplied variants and distinct wave, foam, grass and gull frames',()=>{
  const renderer=Object.create(CoastRenderer.prototype);renderer.manifest=manifest
  const urls=coastalAssetURLs(manifest,'/sprite-world/coastal/')
  renderer.images=Object.fromEntries(Object.keys(urls).map(key=>[key,{naturalWidth:100,key}]))
  const draws=[],gradient={addColorStop(){}}
  const ctx=new Proxy({drawImage(im,...args){draws.push([im.key,...args])},createLinearGradient(){return gradient}}, {get:(o,key)=>key in o?o[key]:()=>{}})
  for(const theme of ['light','dark']){
    renderer.background(ctx,theme,1,{ridge:true,ground:true},.25,projection(1440,900))
    renderer.grass(ctx,theme,72,490,49,.85,false,1,.25)
    renderer.gull(ctx,theme,{x:300,y:100,flip:false},1)
    renderer.log(ctx,theme,coastalObjects[0])
    for(const name of ['horizon','wave','foam','grass','gull','sand','driftwood'])assert.ok(draws.some(d=>d[0].startsWith(name+'-')&&d[0].endsWith(theme)))
  }
  const framesAtOne=draws.filter(d=>d[0].startsWith('wave')).map(d=>d[0]);draws.length=0
  renderer.background(ctx,'light',3,{ridge:true,ground:true},.25,projection(1440,900))
  assert.notDeepEqual(draws.filter(d=>d[0].startsWith('wave')).map(d=>d[0]),framesAtOne)
  const grassFrames=(time,wind)=>{
    draws.length=0;renderer.grass(ctx,'light',72,490,49,.85,false,time,wind)
    return draws.map(d=>d[0])
  }
  assert.notDeepEqual(grassFrames(0,0),grassFrames(8,0),'grass advances through authored poses')
  assert.notDeepEqual(grassFrames(8,0),grassFrames(8,1),'wind changes the vegetation cycle')
  draws.length=0;renderer.gull(ctx,'light',{x:300,y:100,flip:false},0)
  const firstGull=draws[0][0]
  draws.length=0;renderer.gull(ctx,'light',{x:300,y:100,flip:false},.3)
  assert.notEqual(draws[0][0],firstGull,'gull flaps through supplied poses')
  assert.ok(Object.values(urls).every(url=>!url.includes('data:')&&!url.includes('step-candidate')))
})

test('all supplemental assets, including inactive stepping source art, retain package hashes',()=>{
  for(const file of json('docs/world-preview/COASTAL-ASSET-INVENTORY.json').files){
    const bytes=readFileSync(new URL('../'+file.path,import.meta.url))
    assert.equal(bytes.length,file.bytes);assert.equal(createHash('sha256').update(bytes).digest('hex'),file.sha256,file.path)
  }
})
