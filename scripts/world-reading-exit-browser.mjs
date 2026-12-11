import {screenshotDirectory} from './browser/chrome.mjs'
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {worldBrowser} from './world-browser-session.mjs'

const base=process.argv[2]||'http://127.0.0.1:3030',out=screenshotDirectory('reading-exit')
mkdirSync(out,{recursive:true})
const b=await worldBrowser({dpr:2}),results=[]
const api=`document.querySelector('canvas[data-phase]').__worldPreview`
const state=()=>b.evaluate(`({planner:${api}.inspectAutonomy(),behavior:${api}.inspectBehavior()})`)
const advance=t=>b.evaluate(`${api}.advanceAutonomy(${t})`)
try{
 await b.command('Page.addScriptToEvaluateOnNewDocument',{source:`localStorage.clear();sessionStorage.setItem('sack.world-preview.intro.v1','1')`})
 for(const scene of ['coastal','alpine'])for(const mode of ['autonomous','manual']){
  await b.command('Page.navigate',{url:base+'/world-preview?autonomy=1&seed=7'})
  await b.waitFor(`!!document.querySelector('canvas[data-phase]')?.__worldPreview?.inspectAutonomy&&document.querySelector('canvas[data-phase]').dataset.phase==='autonomous'`,25000)
  await b.evaluate(`${api}.setScene('${scene}')`)
  await b.waitFor(`document.querySelector('canvas[data-phase]').dataset.scene==='${scene}'&&!document.querySelector('canvas[data-phase]').dataset.destination`)
  await b.evaluate(`${api}.setPaused(true)`)
  assert.ok(await b.evaluate(`${api}.reviewIntention('read',{destination:'natural-rock-0'})`))
  await advance(25)
  const start=await state(),saved=await b.evaluate(`localStorage.getItem('sack.world-preview.scene.v1')`)
  assert.equal(start.planner.activity,'read')
  await b.screenshot(`${out}/${scene}-${mode}-reading.png`)
  if(mode==='autonomous')assert.ok(await b.evaluate(`${api}.reviewIntention('observe',{destination:'edge-left'})`))
  else{
   await b.command('Input.dispatchMouseEvent',{type:'mousePressed',x:370,y:792,button:'left',clickCount:1})
   await b.command('Input.dispatchMouseEvent',{type:'mouseReleased',x:370,y:792,button:'left',clickCount:1})
   assert.equal((await state()).behavior.nav.mode,'target')
  }
  const trace=[];let last,standAt,firstMove,emptyCaptured=false,standCaptured=false
  for(let i=0;i<220;i++){
   const s=await state(),elapsed=s.planner.time-start.planner.time,a=s.planner.activity,w=s.behavior.world
   if(a!==last){trace.push({time:elapsed,activity:a,x:w.x,y:w.y,platform:w.platform});last=a}
   if(a==='readPutAway'||a==='ledgeStandUp'){
    assert.equal(w.x,start.behavior.world.x,'put-away and stand-up keep the seated root fixed')
    assert.equal(w.y,start.behavior.world.y)
    assert.equal(s.behavior.traversal.active,false,'descent waits for standing')
   }
   if(a==='readPutAway'&&elapsed>=.35&&!emptyCaptured){emptyCaptured=true;await b.screenshot(`${out}/${scene}-${mode}-put-away.png`)}
   if(a==='ledgeStandUp'){
    standAt??=elapsed
    if(elapsed-standAt>=.22&&!standCaptured){standCaptured=true;await b.screenshot(`${out}/${scene}-${mode}-stand-up.png`)}
   }
   if(Math.abs(w.x-start.behavior.world.x)>.1){firstMove??=elapsed;assert.ok(firstMove>=1.59,'movement follows full put-away and stand-up')}
   if(w.platform==='ground'&&firstMove!==undefined){await b.screenshot(`${out}/${scene}-${mode}-walking.png`);break}
   await advance(i<40?.05:.25)
  }
  assert.equal(trace[0].activity,'readPutAway');assert.ok(emptyCaptured&&standCaptured)
  assert.ok(standAt>=.99&&firstMove>=standAt+.59)
  const end=await state();assert.equal(end.behavior.world.platform,'ground')
  assert.equal(end.behavior.traversal.completed,start.behavior.traversal.completed+1,'native descent completes after standing')
  assert.equal(await b.evaluate(`localStorage.getItem('sack.world-preview.scene.v1')`),saved)
  results.push({scene,mode,trace,standAt,firstMove})
 }
 assert.deepEqual(b.errors,[]);assert.deepEqual(b.failures,[])
 writeFileSync(`${out}/results.json`,JSON.stringify({results,errors:b.errors,failures:b.failures},null,2))
 console.log(JSON.stringify(results,null,2))
}catch(error){await b.screenshot(`${out}/failure.png`);console.error(JSON.stringify(await state(),null,2));throw error}
finally{await b.close()}
