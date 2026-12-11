import {screenshotDirectory} from './browser/chrome.mjs'
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {worldBrowser} from './world-browser-session.mjs'

const base=process.argv[2]||'http://127.0.0.1:3020',out=screenshotDirectory('depth-activities')
mkdirSync(out,{recursive:true})
const b=await worldBrowser({dpr:2}),results=[]
const api=`document.querySelector('canvas[data-phase]').__worldPreview`
const state=()=>b.evaluate(`({behavior:${api}.inspectBehavior(),planner:${api}.inspectAutonomy(),draws:window.__depthDraw})`)
const advance=t=>b.evaluate(`${api}.advanceAutonomy(${t})`)
async function open(scene,seed=7){
 await b.command('Page.navigate',{url:base+'/world-preview?autonomy=1&seed='+seed})
 await b.waitFor(`!!document.querySelector('canvas[data-phase]')?.__worldPreview?.inspectAutonomy&&document.querySelector('canvas[data-phase]').dataset.phase==='autonomous'`,25000)
 await b.evaluate(`${api}.setScene('${scene}')`)
 await b.waitFor(`document.querySelector('canvas[data-phase]').dataset.scene==='${scene}'&&!document.querySelector('canvas[data-phase]').dataset.destination`)
}
try{
 await b.command('Page.addScriptToEvaluateOnNewDocument',{source:`(()=>{
  localStorage.clear();sessionStorage.setItem('sack.world-preview.intro.v1','1');window.__depthDraw=[];
  const clear=CanvasRenderingContext2D.prototype.clearRect,draw=CanvasRenderingContext2D.prototype.drawImage;
  CanvasRenderingContext2D.prototype.clearRect=function(...a){if(this.canvas.dataset.phase)__depthDraw=[];return clear.apply(this,a)};
  CanvasRenderingContext2D.prototype.drawImage=function(im,...a){if(this.canvas.dataset.phase){const src=im?.src||'',part=src.includes('/graphite/')||src.includes('/traversal/atlas')?'human':src.includes('/driftwood-')?'driftwood':src.includes('/boulder-')?'boulder':null;if(part)__depthDraw.push({part,alpha:this.globalAlpha})}return draw.call(this,im,...a)};
 })()`})
 for(const scene of ['coastal','alpine']){
  await open(scene);await b.evaluate(`${api}.setPaused(true)`)
  const saved=await b.evaluate(`localStorage.getItem('sack.world-preview.scene.v1')`),initial=await state()
  const seen=new Set()
  for(const destination of ['edge-right','edge-left','edge-right']){
   assert.ok(await b.evaluate(`${api}.reviewIntention('observe',{destination:'${destination}'})`))
   for(let i=0;i<700;i++){
    const s=await state(),w=s.behavior.world
    assert.equal(w.y,490);assert.ok(!['jump','fall'].includes(w.state))
    assert.equal(s.behavior.traversal.completed,initial.behavior.traversal.completed)
    const obstacle=s.behavior.obstacles.find(p=>w.x>p.x+5&&w.x<p.x+p.w-5)
    if(obstacle){
     const actor=s.draws.findIndex(d=>d.part==='human'),prop=s.draws.findIndex(d=>d.part===obstacle.kind)
     assert.ok(actor>=0&&prop>=0)
     assert.equal(s.draws.filter(d=>d.part===obstacle.kind).length,1,'prop is painted once, preserving opacity')
     if(obstacle.kind==='driftwood')assert.ok(prop<actor,'Ben always passes in front of driftwood')
     else assert.ok(actor<prop,'rock occludes its ground-level passage')
     if(!seen.has(obstacle.kind)){seen.add(obstacle.kind);await b.screenshot(`${out}/${scene}-pass-${obstacle.kind}.png`)}
    }
    if(s.planner.phase==='perform')break
    await advance(.25)
    if(i===699)throw Error('Ground passage did not arrive')
   }
  }
  assert.ok(seen.has('boulder'));if(scene==='coastal')assert.ok(seen.has('driftwood'))
  const beforeRead=await state()
  const destination=scene==='coastal'?'natural-rock-0':'natural-rock-0'
  assert.ok(await b.evaluate(`${api}.reviewIntention('read',{destination:'${destination}'})`))
  const entry=[];let previous,sitDownAt,dangleAt,readAt,capturedCrouch=false
  for(let i=0;i<800;i++){
   const s=await state(),a=s.planner.activity,t=s.planner.time
   if(a!==previous){entry.push({time:t,activity:a,x:s.behavior.world.x,y:s.behavior.world.y});previous=a}
   if(a==='ledgeSitDown'){
    sitDownAt??=t
    if(!capturedCrouch&&t-sitDownAt>=.22){capturedCrouch=true;await b.screenshot(`${out}/${scene}-sit-down.png`)}
   }
   if(a==='ledgeDangle'&&dangleAt===undefined){dangleAt=t;await b.screenshot(`${out}/${scene}-seated-before-reading.png`)}
   if(a==='read'){readAt=t;break}
   await advance(.05)
  }
  assert.ok(capturedCrouch,'the sit-down animation remains visible')
  assert.ok(dangleAt-sitDownAt>=.55,'the sit-down clip completes before seated hold')
  assert.ok(readAt-dangleAt>=.95,'Ben visibly sits for a second before opening the book')
  const reading=await state();assert.equal(reading.planner.activity,'read')
  assert.equal(reading.behavior.traversal.completed,beforeRead.behavior.traversal.completed+1,'a deliberate study visit still climbs')
  const samples=[],poses=new Set()
  while((await state()).planner.reading.time<90){
   const s=await state(),r=s.planner.reading;assert.equal(s.planner.activity,'read');samples.push(r)
   if(!poses.has(r.frame)){poses.add(r.frame);await b.screenshot(`${out}/${scene}-${r.frame}.png`)}
   await advance(Math.min(90-r.time+.02,Math.max(.033,r.duration-r.heldFor+.02)))
  }
  const end=await state();assert.ok(end.planner.reading.glances<6,'reading does not glance up every four seconds')
  assert.ok(samples.some(r=>r.duration>6))
  assert.equal(await b.evaluate(`localStorage.getItem('sack.world-preview.scene.v1')`),saved)
  results.push({scene,passages:[...seen],route:end.planner.route,reading:{entry,samples,end:end.planner.reading},errors:b.errors,failures:b.failures})
 }
 // A separate reproducible sample checks the glance pose through the live
 // reader, without requiring every short session to include a glance.
 await open('coastal',1);await b.evaluate(`${api}.setPaused(true);${api}.reviewIntention('read',{destination:'natural-rock-0'})`)
 for(let i=0;i<300;i++){if((await state()).planner.reading)break;await advance(.1)}
 let glance
 for(let i=0;i<100;i++){
  const s=await state(),r=s.planner.reading
  assert.ok(r,'reader remains admitted through the focused cadence sample')
  if(r.frame==='read4'){glance=s;await b.screenshot(`${out}/coastal-reading-glance.png`);break}
  await advance(Math.max(.033,r.duration-r.heldFor+.02))
 }
 assert.ok(glance,'the existing glance pose remains available at an irregular interval')
 // Check the brief expression through the same live owner used in autonomy.
 await open('coastal')
 assert.ok(await b.evaluate(`${api}.reviewIntention('stretch')`))
 await b.waitFor(`${api}.inspectBehavior().action.frame==='stretch3'`,15000)
 await b.screenshot(`${out}/coastal-stretch.png`)
 const stretch=await state();assert.equal(stretch.behavior.action.owner,'expression')
 assert.deepEqual(b.errors,[]);assert.deepEqual(b.failures,[])
 writeFileSync(`${out}/results.json`,JSON.stringify({results,glance,stretch,errors:b.errors,failures:b.failures},null,2))
 console.log(JSON.stringify(results.map(r=>({scene:r.scene,passages:r.passages,turns:r.reading.end.turns,glances:r.reading.end.glances})),null,2))
}catch(error){await b.screenshot(`${out}/failure.png`);console.error(JSON.stringify(await state(),null,2));throw error}
finally{await b.close()}
