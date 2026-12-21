import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createModules } from '../lib/world/modules.mjs'
import { safeIntervals, clearPose, certifyRoute, contains, anchoredLayer } from '../lib/world/document-geometry.mjs'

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

test('the document-anchored actor layer contains every pose at the root and stays inside the container',()=>{
  const b={x:0,y:0,w:671.5,h:2400.4},u={x:-40,y:-96,w:80,h:130},pad=12
  for(const rootY of [0,40,97.25,640.5,2390,2400]) {
    const l=anchoredLayer(b,u,rootY,pad)
    for(const k of ['x','y','w','h'])assert.ok(Number.isInteger(l[k]),k)
    assert.ok(l.x>=0&&l.x+l.w<=b.w&&l.y>=0&&l.y+l.h<=b.y+b.h,'no page overflow')
    assert.ok(l.h<=Math.ceil(u.h+2*pad),'bounded by the pose union, not the document')
    // Every pose fits whenever the container itself can hold it.
    if(rootY+u.y>=0&&rootY+u.y+u.h<=b.h)assert.ok(rootY+u.y>=l.y&&rootY+u.y+u.h<=l.y+l.h,'pose contained at '+rootY)
  }
  assert.equal(anchoredLayer(b,u,500,pad).w,671)
  assert.equal(anchoredLayer({x:0,y:0,w:600,h:60},u,30,pad).h,60,'short container clamps')
  assert.equal(anchoredLayer({x:0,y:0,w:0,h:900},u,30),null)
})

test('scrolling never repaints, remeasures or moves the Work actor; viewport-only resizes do not remeasure',()=>{
  const s=readFileSync(new URL('../lib/world/document-world.mjs',import.meta.url),'utf8')
  const scrolled=s.slice(s.indexOf('function scrolled()'),s.indexOf('function viewportChanged()'))
  assert.doesNotMatch(scrolled,/measure\(|draw\(|world\.|invalidate|geometryChanged/)
  assert.match(scrolled,/if\(actor\|\|skyVisible\(\)!==skyKey\)\{counters\.scrollSyncs\+\+;sync\(actor\)\}/)
  assert.match(s,/listen\(window,'scroll',scrolled,\{passive:true\}\)/)
  assert.match(s,/if\(ready&&!settling&&viewport\(\)===viewportKey\)\{sync\(\);return\}/)
  assert.match(s,/draw:\(\)=>draw\(false\)/,'scheduler frames are not forced repaints')
  assert.doesNotMatch(s,/innerHeight\*|innerHeight\)\*/,'no viewport-sized actor backing store')
  const shell=readFileSync(new URL('../components/DocumentWorld.tsx',import.meta.url),'utf8')
  assert.match(shell,/data-document-world=\{variant\} width=\{0\} height=\{0\}\s*\n\s*style=\{\{ position: 'absolute'/)
})

test('Home scroll containment is route-derived and declarative',()=>{
  const app=readFileSync(new URL('../pages/_app.tsx',import.meta.url),'utf8'),css=readFileSync(new URL('../stitches.config.ts',import.meta.url),'utf8')
  assert.match(app,/data-scroll-policy=\{showHome \? 'contained' : 'document'\}/)
  assert.match(css,/main\[data-scroll-policy="contained"\]/)
  assert.match(css,/overscrollBehavior: 'none'/)
  assert.match(css,/'@media \(min-height: 400px\)': \{\s*\[`html:has\(\$\{CONTAINED\}\)`\]: \{ overflow: 'hidden' \}/)
  const runtime=readFileSync(new URL('../lib/world/runtime.mjs',import.meta.url),'utf8')
  assert.doesNotMatch(runtime,/'wheel'|preventDefault\(\)[^;]*wheel/,'no wheel interception')
  // The one touch exception: world play holds a touch only within the world's
  // own container (canvas and Home copy, never the document): its touchmove
  // prevents scrolling only for picked-up scenery, and its touchstart takes
  // no default action only on movable scenery (empty areas scroll as before).
  const touchmove=[...runtime.matchAll(/'touchmove'/g)]
  assert.equal(touchmove.length,1,'no global touch interception')
  assert.match(runtime,/const stage=canvas\.parentElement\?\?canvas\s+listen\(stage,'touchstart',touchStart,\{passive:false\}\)\s+listen\(stage,'touchmove',touchMove,\{passive:false\}\)/,'touch is held only in the world container')
  assert.match(runtime,/function touchMove\(event\)\{[\s\S]{0,500}const d=sceneryDrag\s+if\(!d\?\.touch\)return\s+event\.preventDefault\(\)/,'touchmove is prevented only for picked-up scenery')
  assert.match(runtime,/hit=playHit\(p,TOUCH_PAD\)\s+if\(!hit\)return\s+options\.onPlayIntent\?\.\(\)\s+if\(event\.cancelable\)event\.preventDefault\(\)/,'touchstart takes no default action only on movable scenery')
})
