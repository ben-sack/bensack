import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dragPlacement,hitScenery,sourceX } from '../lib/world/scenery-edit.mjs'
import { projection } from '../lib/world/projection.mjs'

test('a direct drag follows CSS-pixel pointer distance at compact and wide widths',()=>{
  for(const width of [320,390,900,1440,2560]){
    const view=projection(width,844),anchor={x:view.sceneryX(450),y:490}
    const p=dragPlacement(view,anchor,{x:24,y:-80})
    assert.ok(Math.abs(view.sceneryX(p.x)-anchor.x-24)<1e-8)
    assert.equal(p.y,490,'ground props never float when dragged upward')
    assert.ok(Math.abs(sourceX(view,view.sceneryX(450))-450)<1e-8)
  }
})
test('clamped rocks move immediately from their displayed anchor and retain their height',()=>{
  const view=projection(1440,900),anchor={x:view.maxX-75,y:480}
  const p=dragPlacement(view,anchor,{x:-12,y:70},{rock:true})
  assert.ok(Math.abs(view.sceneryX(p.x)-(anchor.x-12))<1e-8)
  assert.equal(p.y,480)
  const edge=dragPlacement(view,anchor,{x:10000,y:0},{rock:true})
  assert.equal(view.sceneryX(edge.x),view.maxX-75)
})
test('cloud dragging stays inside the existing persisted sky limits',()=>{
  const view=projection(390,844)
  const top=dragPlacement(view,{x:450,y:150},{x:-10000,y:-10000},{cloud:true,height:53})
  const bottom=dragPlacement(view,{x:450,y:150},{x:10000,y:10000},{cloud:true,height:53})
  assert.deepEqual(top,{x:0,y:53});assert.deepEqual(bottom,{x:900,y:245})
})
test('direct selection chooses the topmost scenery and leaves empty space unselected',()=>{
  const items=[{id:'grass',bounds:{x:10,y:10,w:90,h:20}},{id:'log',bounds:{x:40,y:10,w:30,h:20}}]
  assert.equal(hitScenery({x:50,y:20},items).id,'log')
  assert.equal(hitScenery({x:50,y:20},items,'grass').id,'grass','selected overlapping item stays draggable')
  assert.equal(hitScenery({x:12,y:18},items).id,'grass')
  assert.equal(hitScenery({x:300,y:300},items),null)
})

test('contextual toolbar fits viewport edges and avoids the selected object when possible',async()=>{
  const {toolbarPosition}=await import('../lib/world/scenery-edit.mjs')
  for(const width of [320,390,667,1440])for(const b of [{x:2,y:1,w:40,h:24},{x:width-35,y:350,w:35,h:40},{x:width/2,y:200,w:90,h:35}]){
    const size={w:width<640?196:176,h:width<640?44:36},p=toolbarPosition({width,height:400},b,size)
    assert.ok(p.x-size.w/2>=8&&p.x+size.w/2<=width-8)
    assert.ok(p.y-size.h>=8&&p.y<=392)
    const overlap=Math.max(0,Math.min(p.x+size.w/2,b.x+b.w)-Math.max(p.x-size.w/2,b.x))*Math.max(0,Math.min(p.y,b.y+b.h)-Math.max(p.y-size.h,b.y))
    assert.equal(overlap,0)
  }
})
test('sprite-aware hits ignore transparent padding and reflect with the image',async()=>{
  const {visibleBounds}=await import('../lib/world/scenery-edit.mjs')
  const alpha=new Uint8Array(48*48)
  for(let y=12;y<36;y++)for(let x=3;x<12;x++)alpha[y*48+x]=1
  const mask={alpha,extent:[3/48,12/48,12/48,36/48]},rect={x:0,y:0,w:96,h:96}
  const item={id:'sprite',rect,mask,bounds:visibleBounds(rect,mask)}
  assert.equal(hitScenery({x:12,y:45},[item]).id,'sprite')
  assert.equal(hitScenery({x:70,y:45},[item]),null)
  const flipped={...item,mirror:true,bounds:visibleBounds(rect,mask,true)}
  assert.equal(hitScenery({x:84,y:45},[flipped]).id,'sprite')
  assert.equal(hitScenery({x:12,y:45},[flipped]),null)
})
test('scene palettes use approved native objects and cloud mirroring preserves legacy v1 records',async()=>{
  const {SCENE_ADDITIONS}=await import('../lib/world/scene-objects.mjs')
  assert.deepEqual(SCENE_ADDITIONS.alpine,['cloud','boulder','grass'])
  assert.equal(SCENE_ADDITIONS.meadow,undefined)
  assert.deepEqual(SCENE_ADDITIONS.coastal,['cloud','driftwood','coast-grass'])
  const {createModules}=await import('../lib/world/modules.mjs'),{createSceneEditor}=await import('../lib/world/scene-config.mjs')
  const {readFileSync}=await import('node:fs'),M=createModules()
  const manifest=JSON.parse(readFileSync(new URL('../public/sprite-world/coastal/manifest.json',import.meta.url)))
  const editor=createSceneEditor(M.SpriteSceneEditor,manifest),scenes={}
  for(const name of ['meadow','alpine'])scenes[name]={...M.SpriteNature.SCENES[name],rocks:[],clouds:[{name:'cloud-small',x:120,y:114,h:21,weather:{type:'none',intensity:.55}}],birds:[]}
  const {rockSeatX}=await import('../lib/world/seating.mjs')
  for(const size of [18,24,55]){
    const [normal,flipped]=editor.rockGeometry([['boulder',450,490,size,.87,0],['boulder',450,490,size,.87,1]])
    assert.ok(Math.abs(rockSeatX(normal)+rockSeatX(flipped)-900)<1e-8,'mirrored rock crown stays aligned with its seating anchor')
    assert.equal(normal.y,flipped.y);assert.equal(normal.w,flipped.w)
  }
  const legacy=editor.validate({version:1,scenes,settings:{scene:'alpine'}})
  assert.equal('mirror' in legacy.scenes.alpine.clouds[0],false)
  legacy.scenes.alpine.clouds[0].mirror=true
  assert.equal(editor.validate(legacy).scenes.alpine.clouds[0].mirror,true)
  legacy.scenes.alpine.clouds[0].mirror=false
  assert.equal('mirror' in editor.validate(legacy).scenes.alpine.clouds[0],false)
})

test('retired meadow selections migrate to alpine without losing either saved layout',async()=>{
  const {ACTIVE_SCENES,createSceneEditor}=await import('../lib/world/scene-config.mjs')
  const {createModules}=await import('../lib/world/modules.mjs'),{readFileSync}=await import('node:fs')
  assert.deepEqual(ACTIVE_SCENES,['alpine','coastal'])
  const M=createModules(),manifest=JSON.parse(readFileSync(new URL('../public/sprite-world/coastal/manifest.json',import.meta.url)))
  const editor=createSceneEditor(M.SpriteSceneEditor,manifest)
  const scenes=Object.fromEntries(['meadow','alpine'].map(name=>[name,{...M.SpriteSceneEditor.clone(M.SpriteNature.SCENES[name]),rocks:[],clouds:[],birds:[]}]))
  scenes.meadow.ground[0][1]=123;scenes.alpine.ground[0][1]=456
  const saved={version:1,scenes,settings:{scene:'meadow'}},before=structuredClone(saved)
  const canonical=editor.validate({...saved,settings:{scene:'alpine'}})
  const migrated=editor.validate(saved)
  assert.equal(migrated.settings.scene,'alpine');assert.deepEqual(migrated.scenes,canonical.scenes)
  assert.equal(migrated.scenes.meadow.ground[0][1],123);assert.equal(migrated.scenes.alpine.ground[0][1],456)
  assert.deepEqual(saved,before,'migration never mutates the source')
  assert.deepEqual(editor.validate(migrated),migrated,'v1 round-trip retains the archived layout')
})

test('coastal is the shared default while valid saved scenes and retired layouts remain valid',async()=>{
  const {DEFAULT_SCENE,createSceneEditor}=await import('../lib/world/scene-config.mjs')
  const {createModules}=await import('../lib/world/modules.mjs'),{readFileSync}=await import('node:fs')
  const M=createModules(),manifest=JSON.parse(readFileSync(new URL('../public/sprite-world/coastal/manifest.json',import.meta.url)))
  const editor=createSceneEditor(M.SpriteSceneEditor,manifest)
  const scenes=Object.fromEntries(['meadow','alpine'].map(name=>[name,{...M.SpriteSceneEditor.clone(M.SpriteNature.SCENES[name]),rocks:[],clouds:[],birds:[]}]))
  assert.equal(DEFAULT_SCENE,'coastal')
  for(const settings of [undefined,{}, {scene:'unknown'}])assert.equal(editor.validate({version:1,scenes,settings}).settings.scene,'coastal')
  assert.equal(editor.validate({version:1,scenes,settings:{scene:'alpine'}}).settings.scene,'alpine')
  assert.equal(editor.validate({version:1,scenes,settings:{scene:'meadow'}}).settings.scene,'alpine')
})
