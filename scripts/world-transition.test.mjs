import { test } from 'node:test'
import assert from 'node:assert/strict'
import { needsCoastalDefault, COASTAL_DEFAULT_KEY } from '../lib/world/scene-config.mjs'
import { maskRecipe, layerProgress, residueStrength, EnvironmentTransition, SCENE_TRANSITION_DURATION } from '../lib/world/environment-transition.mjs'
import { scheduler } from '../lib/world/scheduler.mjs'

test('playback can synchronize inside an update without creating another loop',()=>{
  const frames=new Map();let next=0,updates=0,stopOnUpdate=false
  const s=scheduler({request:f=>{frames.set(++next,f);return next},cancel:id=>frames.delete(id),
    update:()=>{updates++;if(stopOnUpdate)s.stop();else s.start()},draw(){}})
  const frame=t=>{const [id,f]=frames.entries().next().value;frames.delete(id);f(t)}
  s.start();frame(0);frame(25)
  assert.equal(updates,3);assert.equal(frames.size,1)
  stopOnUpdate=true;frame(50)
  assert.equal(updates,4,'stopping at a playback boundary ends this update batch')
  assert.equal(frames.size,0)
  s.start();assert.equal(frames.size,1);frame(100000)
  assert.equal(updates,4,'resume does not catch up hidden time')
  s.dispose();assert.equal(frames.size,0)
})

test('coastal default migrates once, including blocked storage, without changing the scene schema',()=>{
  const values=new Map(), storage={getItem:k=>values.get(k)}
  assert.ok(needsCoastalDefault(storage));values.set(COASTAL_DEFAULT_KEY,'1')
  assert.equal(needsCoastalDefault(storage),false)
  assert.ok(needsCoastalDefault(undefined))
  assert.ok(needsCoastalDefault({getItem(){throw Error('denied')}}))
})

test('textured paths are deterministic, layer-specific and driven by bounded staggered progress',()=>{
  for(const group of ['ridge','far','waves','shore','trees','ground','props','sky','birds']){
    for(const erase of [false,true]){
      const recipe=maskRecipe(group,{erase})
      assert.deepEqual(recipe,maskRecipe(group,{erase}))
      assert.notDeepEqual(recipe,maskRecipe(group,{erase,seed:12}))
      assert.ok(recipe.every(s=>s.x>=0&&s.x<=1&&s.w>0&&s.h>0&&s.at>=0&&s.at<=1))
    }
    for(const incoming of [false,true]){
      assert.equal(layerProgress(group,0,incoming),0)
      assert.equal(layerProgress(group,1,incoming),1)
      let previous=0
      for(let p=0;p<=1;p+=.01){const next=layerProgress(group,p,incoming);assert.ok(next>=previous&&next<=1);previous=next}
    }
  }
  assert.notDeepEqual(maskRecipe('trees'),maskRecipe('waves'))
  assert.ok(residueStrength(.25)>=.06&&residueStrength(.25)<=.12)
  assert.equal(residueStrength(1),0)
})

test('foreground props return to native rendering before the final third of the scene change',()=>{
  assert.ok(SCENE_TRANSITION_DURATION<=2.3)
  assert.equal(layerProgress('props',.42,true),0)
  assert.equal(layerProgress('props',.64,true),1)
  assert.ok((.64-.42)*SCENE_TRANSITION_DURATION<.5,'less than half a second of softened incoming props')
  const g={createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData(){},createPattern(){},
    setTransform(){},clearRect(){},drawImage(){}}
  const transition=new EnvironmentTransition(()=>({getContext:()=>g}))
  const destination={save(){},restore(){},getTransform:()=>({a:2,d:2}),setTransform(){},drawImage(){}}
  const calls=[]
  transition.render(destination,{from:'alpine',to:'coastal',progress:.64,view:{width:1440,height:900,x:270,y:302},
    boundsFor:(_,group)=>group==='props'?{x:0,y:700,w:1440,h:140}:null,
    paintGroup:(context,name,group)=>calls.push({native:context===destination,name,group}),paintNative(){}})
  assert.deepEqual(calls.find(c=>c.name==='coastal'),{native:true,name:'coastal',group:'props'})
  transition.dispose()
})

test('blank-paper arrivals reuse incoming layers and finish with native scenery',()=>{
  const g={createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData(){},createPattern(){},setTransform(){},clearRect(){},drawImage(){}}
  const compositor=new EnvironmentTransition(()=>({getContext:()=>g}))
  const destination={save(){},restore(){},getTransform:()=>({a:2,d:2}),setTransform(){},drawImage(){}}
  const calls=[],masks=[]
  compositor.coverage=(group,progress,_bounds,erase)=>masks.push({group,progress,erase})
  const options={from:null,to:'coastal',view:{width:1440,height:900,x:270,y:302},
    boundsFor:(name,group)=>{assert.equal(name,'coastal');return group==='props'?{x:0,y:700,w:1440,h:140}:null},
    paintGroup:(ctx,name,group)=>calls.push({native:ctx===destination,name,group}),paintNative:(_ctx,name)=>calls.push({endpoint:name})}
  compositor.render(destination,{...options,progress:0})
  assert.deepEqual(calls,[],'no outgoing scene or first-frame full-scene flash')
  compositor.render(destination,{...options,progress:.53})
  assert.deepEqual(masks,[{group:'props',progress:layerProgress('props',.53,true),erase:false}])
  assert.deepEqual(calls,[{native:false,name:'coastal',group:'props'}])
  calls.length=0
  compositor.render(destination,{...options,progress:.64})
  assert.deepEqual(calls,[{native:true,name:'coastal',group:'props'}],'props regain sharp native drawing early')
  calls.length=0
  compositor.render(destination,{...options,progress:1})
  assert.deepEqual(calls,[{endpoint:'coastal'}])
  compositor.dispose()
})
