import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createModules } from '../lib/world/modules.mjs'
import { safeIntervals, clearPose, certifyRoute, contains } from '../lib/world/document-geometry.mjs'

const bounds={x:0,y:0,w:672,h:1200},body={x:-23,y:-59,w:46,h:82}
test('divider eligibility accounts for sprite width, headroom and dangling legs',()=>{
  assert.deepEqual(safeIntervals({x:100,y:100,w:50},body,[],bounds),[])
  assert.deepEqual(safeIntervals({x:100,y:40,w:200},body,[],bounds),[])
  assert.deepEqual(safeIntervals({x:100,y:100,w:200},body,[{x:95,y:115,w:220,h:30}],bounds),[])
  assert.ok(safeIntervals({x:100,y:100,w:200},body,[],bounds).length)
})
test('text exclusions split corridors rather than treating a row as a walkable rectangle',()=>{
  const p={x:100,y:200,w:400},blockers=[{x:230,y:170,w:100,h:20}]
  const ranges=safeIntervals(p,body,blockers,bounds)
  assert.equal(ranges.length,2)
  assert.equal(contains(ranges,280),false)
  for(const [a,b] of ranges)for(let x=a;x<=b;x+=.5)assert.ok(clearPose(body,x,p.y,blockers,bounds))
})
const physics=JSON.parse(readFileSync(new URL('../public/sprite-world/manifest.json',import.meta.url)))
function fixture(){
  const M=createModules(),w=new M.SpritePhysics.World(physics)
  w.x=300;w.y=200;w.platform={id:'upper',x:180,y:200,w:300};w.platforms=[w.platform]
  w.moveX=function(dx){this.x+=dx;return Math.abs(dx)}
  return w
}
test('drop certification uses original physics and rejects obstructed or unreachable landings',()=>{
  const w=fixture(),target={id:'lower',x:200,y:330,w:300},flight={x:-29,y:-59,w:58,h:64}
  assert.ok(certifyRoute(w,{kind:'drop',target},flight,[],bounds))
  assert.equal(w.x,300);assert.equal(w.y,200);assert.equal(w.state,'idle','trial never changes the live actor')
  assert.equal(certifyRoute(w,{kind:'drop',target},flight,[{x:270,y:245,w:90,h:25}],bounds),null)
  assert.equal(certifyRoute(w,{kind:'drop',target:{...target,x:400}},flight,[],bounds),null)
})
test('adjacent-border trial certifies the complete short hop and fails closed above content',()=>{
  for(const dir of [-1,1]){
    const w=fixture();w.x=dir>0?470:190
    const target={id:'adjacent',x:dir>0?504:0,y:200,w:156},flight={x:-29,y:-59,w:58,h:64}
    assert.ok(certifyRoute(w,{kind:'cross',target,dir},flight,[],bounds))
    assert.equal(certifyRoute(w,{kind:'cross',target,dir},flight,[{x:dir>0?480:155,y:135,w:30,h:60}],bounds),null)
  }
})
