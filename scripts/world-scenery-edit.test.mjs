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
