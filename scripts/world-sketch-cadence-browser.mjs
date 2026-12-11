import {screenshotDirectory} from './browser/chrome.mjs'
import assert from 'node:assert/strict'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {setTimeout as sleep} from 'node:timers/promises'
import {worldBrowser} from './world-browser-session.mjs'

// Development-server review of seated sketching: rendered atlas frames must
// follow the sketch cadence, outward looks are rare/irregular, in-place study
// switches keep the seat, and departure puts the sketchbook away before standing.
// Usage: node scripts/world-sketch-cadence-browser.mjs http://127.0.0.1:3000 [--realtime=30]
const base=process.argv[2]||'http://127.0.0.1:3000',out=screenshotDirectory('sketch-cadence')
const realtime=Number(process.argv.find(a=>a.startsWith('--realtime='))?.split('=')[1]??20)
mkdirSync(out,{recursive:true})
const manifest=JSON.parse(readFileSync(new URL('../public/sprite-world/traversal/manifest.json',import.meta.url)))
const byOrigin=new Map(Object.entries(manifest.frames).filter(([,f])=>!f.atlas).map(([name,f])=>[f.x+','+f.y,name]))
const POSES=['sketch1','sketch2','sketch4','sketch5']
const api=`document.querySelector('canvas[data-phase]').__worldPreview`
const recorder=`(()=>{
 localStorage.clear();sessionStorage.setItem('sack.world-preview.intro.v1','1')
 window.__sketch={frame:null,log:[]}
 const clear=CanvasRenderingContext2D.prototype.clearRect,draw=CanvasRenderingContext2D.prototype.drawImage
 CanvasRenderingContext2D.prototype.clearRect=function(...a){if(this.canvas.dataset.phase)__sketch.frame=null;return clear.apply(this,a)}
 CanvasRenderingContext2D.prototype.drawImage=function(im,...a){
  if(this.canvas.dataset.phase&&/\\/traversal\\/atlas(-dark)?\\.png/.test(im?.src||'')&&a.length>=8){
   const key=a[0]+','+a[1];__sketch.frame=key
   const log=__sketch.log;if(log.at(-1)?.key!==key){log.push({t:performance.now(),key});if(log.length>4000)log.shift()}
  }
  return draw.call(this,im,...a)}
})()`
const results=[]
const viewports=[{name:'desktop',width:1440,height:900,dpr:2},{name:'mobile',width:390,height:844,dpr:3,mobile:true}]
let b
try{
 for(const viewport of viewports){
  b=await worldBrowser(viewport)
  const state=()=>b.evaluate(`({planner:${api}.inspectAutonomy(),behavior:${api}.inspectBehavior(),rendered:window.__sketch.frame})`)
  const advance=t=>b.evaluate(`${api}.advanceAutonomy(${t})`)
  const rendered=s=>byOrigin.get(s.rendered)??s.rendered
  await b.command('Page.addScriptToEvaluateOnNewDocument',{source:recorder})
  for(const scene of ['coastal','alpine']){
   const prefix=`${out}/${viewport.name}-${scene}`
   await b.command('Page.navigate',{url:base+'/world-preview?autonomy=1&seed='+(scene==='coastal'?7:3)})
   await b.waitFor(`!!document.querySelector('canvas[data-phase]')?.__worldPreview?.inspectAutonomy&&document.querySelector('canvas[data-phase]').dataset.phase==='autonomous'`,25000)
   await b.evaluate(`${api}.setScene('${scene}')`)
   await b.waitFor(`document.querySelector('canvas[data-phase]').dataset.scene==='${scene}'&&!document.querySelector('canvas[data-phase]').dataset.destination`)
   await b.evaluate(`${api}.setPaused(true)`)
   const saved=await b.evaluate(`localStorage.getItem('sack.world-preview.scene.v1')`)
   // Prefer the stock rock used by the reading checks; narrow layouts may only offer another seat.
   let destination='natural-rock-0'
   if(!await b.evaluate(`${api}.reviewIntention('sketch',{destination:'natural-rock-0'})`)){destination=undefined;assert.ok(await b.evaluate(`${api}.reviewIntention('sketch')`),'eligible elevated sketching')}
   const entry=[];let previous
   for(let i=0;i<900;i++){
    const s=await state(),a=s.planner.activity
    if(a!==previous){entry.push(a);previous=a}
    if(a==='sketch'&&s.planner.sketching)break
    await advance(.05)
    if(i===899)throw Error('sketching was not admitted')
   }
   assert.ok(entry.indexOf('ledgeDangle')>=0&&entry.indexOf('ledgeDangle')<entry.indexOf('sketch'),'seated before sketching: '+entry.join(' → '))
   const start=await state(),x=start.behavior.world.x,y=start.behavior.world.y
   assert.equal(start.planner.reading??null,null,'reading inspector stays empty while sketching')
   // Accelerated trace: the planner duration is long enough for this sample.
   const sample=Math.min(150,Math.max(30,start.planner.duration-start.planner.age-20)),transitions=[],poses=new Set()
   while(true){
    const s=await state(),k=s.planner.sketching
    if(!k||k.time>=sample)break
    assert.equal(s.planner.activity,'sketch');assert.equal(s.behavior.world.x,x)
    assert.equal(rendered(s),k.frame,'the painted frame is the cadence frame')
    if(transitions.at(-1)?.frame!==k.frame)transitions.push({t:+k.time.toFixed(2),frame:k.frame,phase:k.phase})
    if(!poses.has(k.frame)){poses.add(k.frame);await b.screenshot(`${prefix}-${k.frame}.png`)}
    await advance(Math.min(sample-k.time+.02,Math.max(.034,k.duration-k.heldFor+.02)))
   }
   const end=(await state()).planner.sketching
   assert.ok(end,'still sketching after the accelerated sample')
   for(const t of transitions)assert.ok(POSES.includes(t.frame))
   assert.ok(poses.has('sketch2'),'drawing strokes are painted')
   const looks=transitions.filter(t=>t.frame==='sketch4').length
   assert.ok(looks<=Math.ceil(sample/40),`${looks} outward looks in ${sample.toFixed(0)}s; the old clip would show ${Math.floor(sample/(7/1.5))}`)
   // Real-time pacing for human review: the normal scheduler at 1×.
   await b.evaluate(`window.__sketch.log=[]`);await b.evaluate(`${api}.setPaused(false)`)
   await sleep(realtime*1000)
   await b.evaluate(`${api}.setPaused(true)`)
   const live=(await b.evaluate(`window.__sketch.log`)).map(e=>({t:e.t,frame:byOrigin.get(e.key)??e.key}))
   const t0=live[0]?.t??0,liveTrace=live.map(e=>({t:+((e.t-t0)/1000).toFixed(2),frame:e.frame}))
   assert.ok(liveTrace.every(e=>POSES.includes(e.frame)),'real-time sketch frames: '+JSON.stringify(liveTrace.slice(0,8)))
   await b.screenshot(`${prefix}-realtime.png`)
   // In-place study switch, then back to sketching on the same support.
   assert.ok(await b.evaluate(`${api}.reviewIntention('read')`));await advance(.2)
   let s=await state();for(let i=0;i<60&&s.planner.activity!=='read';i++){await advance(.1);s=await state()}
   assert.equal(s.planner.activity,'read');assert.equal(s.behavior.world.x,x);assert.equal(s.planner.sketching??null,null)
   assert.match(rendered(s),/^read[1-5]$/)
   await advance(8)
   assert.ok(await b.evaluate(`${api}.reviewIntention('sketch')`));await advance(.2)
   s=await state();for(let i=0;i<60&&s.planner.activity!=='sketch';i++){await advance(.1);s=await state()}
   assert.equal(s.planner.activity,'sketch');assert.equal(s.behavior.world.x,x);assert.ok(s.planner.sketching.time<2,'a switch starts a fresh sketch cadence')
   assert.equal(rendered(s),s.planner.sketching.frame);await b.screenshot(`${prefix}-switched-back.png`)
   await advance(12)
   // Departure: sketch5 → seat0 put-away, full stand, then descent/walk.
   assert.ok(await b.evaluate(`${api}.reviewIntention('observe',{destination:'edge-left'})`))
   await advance(0) // repaint without stepping, so the first sample is not the previous paint
   const exit=[];let firstMove,standAt,last
   for(let i=0;i<260;i++){
    const e=await state(),a=e.planner.activity,w=e.behavior.world,elapsed=i<40?i*.05:2+(i-40)*.25
    const frame=['sketchPutAway','ledgeStandUp'].includes(a)?rendered(e):null
    if(a!==last||frame&&exit.at(-1)?.frame!==frame){exit.push({elapsed,activity:a,frame});last=a}
    if(['sketchPutAway','ledgeStandUp'].includes(a)){assert.equal(w.x,x);assert.equal(w.y,y);assert.equal(e.behavior.traversal.active,false)}
    if(a==='ledgeStandUp')standAt??=elapsed
    if(Math.abs(w.x-x)>.1)firstMove??=elapsed
    if(w.platform==='ground'&&firstMove!==undefined){await b.screenshot(`${prefix}-departed.png`);break}
    await advance(i<40?.05:.25)
   }
   const putAway=exit.filter(e=>e.activity==='sketchPutAway').map(e=>e.frame)
   assert.deepEqual([...new Set(putAway)],['sketch5','seat0'],'put-away: '+JSON.stringify(exit))
   assert.ok(standAt!==undefined&&firstMove>standAt,'stands fully before moving')
   assert.equal((await state()).behavior.world.platform,'ground')
   assert.equal(await b.evaluate(`localStorage.getItem('sack.world-preview.scene.v1')`),saved,'saved scenery unchanged')
   results.push({viewport:viewport.name,scene,destination,entry,sample,looks,end,transitions,liveTrace,exit})
  }
  assert.deepEqual(b.errors,[]);assert.deepEqual(b.failures,[])
  await b.close();b=null
 }
 writeFileSync(`${out}/results.json`,JSON.stringify(results,null,2))
 console.log(JSON.stringify(results.map(r=>({viewport:r.viewport,scene:r.scene,seconds:+r.sample.toFixed(0),looks:r.looks,strokes:r.end.strokes,pauses:r.end.pauses,
  realtime:r.liveTrace.map(e=>e.t+':'+e.frame.replace('sketch','s')).join(' '),exit:r.exit.map(e=>e.frame??e.activity).join(' → ')})),null,2))
 console.log('Captures: '+out)
}catch(error){await b?.screenshot(`${out}/failure.png`).catch(()=>{});throw error}
finally{await b?.close()}
