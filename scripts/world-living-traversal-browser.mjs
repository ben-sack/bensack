import {screenshotDirectory} from './browser/chrome.mjs'
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {worldBrowser} from './world-browser-session.mjs'

const base=process.argv[2]||'http://127.0.0.1:3020',out=screenshotDirectory('living-traversal')
mkdirSync(out,{recursive:true})
const b=await worldBrowser({dpr:2}),results=[]
const api=`document.querySelector('canvas[data-phase]').__worldPreview`
const inspect=()=>b.evaluate(`({behavior:${api}.inspectBehavior(),planner:${api}.inspectAutonomy()})`)
const advance=seconds=>b.evaluate(`${api}.advanceAutonomy(${seconds})`)
async function openScene(scene){
 await b.command('Page.navigate',{url:base+'/world-preview?autonomy=1&seed=7'})
 await b.waitFor(`!!document.querySelector('canvas[data-phase]')?.__worldPreview?.inspectAutonomy&&document.querySelector('canvas[data-phase]').dataset.phase==='autonomous'`,25000)
 await b.evaluate(`${api}.setScene('${scene}')`)
 await b.waitFor(`document.querySelector('canvas[data-phase]').dataset.scene==='${scene}'&&!document.querySelector('canvas[data-phase]').dataset.destination`)
}
try{
 await b.command('Page.addScriptToEvaluateOnNewDocument',{source:`sessionStorage.setItem('sack.world-preview.intro.v1','1');localStorage.clear()`})
 for(const scene of ['coastal','alpine']){
  await openScene(scene)
  const saved=await b.evaluate(`localStorage.getItem('sack.world-preview.scene.v1')`)
  const naturalStart=await inspect()
  await b.evaluate(`${api}.setPaused(true)`)
  const natural=await advance(600),naturalEnd=await inspect()
  await b.screenshot(`${out}/${scene}-natural-10min.png`)
  assert.equal(await b.evaluate(`localStorage.getItem('sack.world-preview.scene.v1')`),saved,'natural autonomy preserves saved scenery')
  if(scene==='coastal'){
   const log=naturalStart.behavior.obstacles.find(p=>p.kind==='driftwood')
   assert.equal(log.art[3],39);assert.equal(log.supportedProfile,'stock-driftwood')
   assert.ok(Math.abs(490-log.y-20.28)<1e-9,'stock log uses its preview trunk profile')
  }
  results.push({scene,case:'natural',summary:natural,traversal:naturalEnd.behavior.traversal,obstacles:naturalStart.behavior.obstacles})
  if(scene==='alpine'){
   assert.ok(await b.evaluate(`${api}.reviewIntention('read')`))
   await advance(25)
   const stockReading=await inspect()
   assert.equal(stockReading.planner.activity,'read')
   if(naturalEnd.behavior.world.platform===stockReading.behavior.world.platform&&naturalEnd.behavior.seating){
    assert.equal(stockReading.behavior.world.x,naturalEnd.behavior.world.x,'study on the current seat stays in place')
    assert.equal(stockReading.behavior.traversal.completed,naturalEnd.behavior.traversal.completed,'an occupied support needs no second ascent')
   }else assert.ok(stockReading.behavior.traversal.completed>naturalEnd.behavior.traversal.completed,'approaching stock alpine seating uses supported ascent')
   await b.screenshot(`${out}/alpine-stock-read.png`)
   results.push({scene,case:'stock supported study',state:stockReading})
  }

  // A temporary supported-contact fixture makes both ascent directions and
  // in-place studies reviewable without resizing or saving the user's scenery.
  for(const dir of [-1,1]){
   // Each direction is a fresh session, respecting study-family cooldowns.
   await openScene(scene)
   const fixtureSaved=await b.evaluate(`localStorage.getItem('sack.world-preview.scene.v1')`)
   const kind=scene==='coastal'?'driftwood':'boulder',prefix=`${out}/${scene}-${dir}`
   assert.ok(await b.evaluate(`${api}.reviewTraversal(${JSON.stringify({kind,height:21,dir,mirror:dir<0,mode:'cross'})})`))
   await b.evaluate(`${api}.setPaused(true)`)
   assert.ok(await b.evaluate(`${api}.reviewIntention('read')`))
   const start=await inspect(),frames={up:[],down:[]},seen=new Set()
   async function until(predicate,limit=600){
    for(let i=0;i<limit;i++){
     const s=await inspect(),t=s.behavior.traversal
     if(t.active){
      assert.equal(t.mode,'supported');assert.equal(s.behavior.world.vy,0)
      assert.equal(s.behavior.world.platform,undefined)
      const key=t.kind+'-'+t.frame
      if(!seen.has(key)){seen.add(key);frames[t.kind].push(t.frame);await b.screenshot(`${prefix}-${key}.png`)}
     }
     if(predicate(s))return s
     const remaining=(s.planner.duration??0)-s.planner.age-.2
     await advance(s.planner.phase==='perform'?Math.min(5,Math.max(.1,remaining)):.1)
    }
    throw Error('Combined sequence timed out: '+JSON.stringify(await inspect()))
   }
   const reading=await until(s=>s.planner.activity==='read')
   assert.ok(frames.up.length>=4,'review captured supported ascent frames')
   assert.equal(reading.behavior.world.platform,'traversal-review')
   assert.equal(reading.behavior.traversal.completed,start.behavior.traversal.completed+1)
   await b.screenshot(`${prefix}-read.png`)
   const x=reading.behavior.world.x
   await advance(30)
   assert.equal((await inspect()).behavior.world.x,x,'quiet reading stays on its support')
   assert.ok(await b.evaluate(`${api}.reviewIntention('sketch')`))
   const sketch=await until(s=>s.planner.activity==='sketch')
   assert.equal(sketch.behavior.world.x,x,'read to sketch keeps position')
   await b.screenshot(`${prefix}-sketch.png`)
   // Ordinary utility reconsideration chooses when to leave the managed seat.
   await until(s=>s.behavior.traversal.kind==='down',12000)
   const finished=await until(s=>s.behavior.world.platform==='ground'&&!s.behavior.traversal.active)
   assert.ok(frames.down.length>=4,'review captured supported descent frames')
   assert.equal(finished.behavior.traversal.completed,start.behavior.traversal.completed+2)
   assert.equal(await b.evaluate(`localStorage.getItem('sack.world-preview.scene.v1')`),fixtureSaved,'review fixtures never persist')
   await b.screenshot(`${prefix}-ground.png`)
   results.push({scene,case:'study sequence',kind,dir,frames,reading,sketch,finished})
  }
 }
 assert.deepEqual(b.errors,[]);assert.deepEqual(b.failures,[])
 writeFileSync(`${out}/results.json`,JSON.stringify({results,errors:b.errors,failures:b.failures},null,2))
 console.log(JSON.stringify(results.map(r=>({scene:r.scene,case:r.case,dir:r.dir,frames:r.frames,stationary:r.summary?.stationary,completed:r.traversal?.completed})),null,2))
}catch(error){await b.screenshot(`${out}/failure.png`);console.error(JSON.stringify(await inspect(),null,2));throw error}
finally{await b.close()}
