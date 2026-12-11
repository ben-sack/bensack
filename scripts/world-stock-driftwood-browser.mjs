import {screenshotDirectory} from './browser/chrome.mjs'
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {worldBrowser} from './world-browser-session.mjs'

const base=process.argv[2]||'http://127.0.0.1:3020',out=screenshotDirectory('stock-driftwood')
mkdirSync(out,{recursive:true})
const b=await worldBrowser({dpr:2}),results=[]
const api=`document.querySelector('canvas[data-phase]').__worldPreview`
const state=()=>b.evaluate(`({behavior:${api}.inspectBehavior(),planner:${api}.inspectAutonomy()})`)
const advance=seconds=>b.evaluate(`${api}.advanceAutonomy(${seconds})`)
async function clickGround(x){
 const point=await b.evaluate(`({x:innerWidth/2-450+${x},y:innerHeight*.88+12})`)
 for(const type of ['mousePressed','mouseReleased'])await b.command('Input.dispatchMouseEvent',{type,button:'left',clickCount:1,...point})
}
async function until(predicate,step=.1,limit=500,onSample=()=>{}){
 for(let i=0;i<limit;i++){
  const s=await state();await onSample(s)
  if(predicate(s))return s
  const left=(s.planner.duration??0)-s.planner.age-.2
  await advance(s.planner.phase==='perform'?Math.min(5,Math.max(step,left)):step)
 }
 throw Error('Stock sequence timed out: '+JSON.stringify(await state()))
}
try{
 await b.command('Page.addScriptToEvaluateOnNewDocument',{source:`localStorage.clear();sessionStorage.setItem('sack.world-preview.intro.v1','1')`})
 for(const mirror of [false,true])for(const dir of [-1,1]){
  await b.command('Page.navigate',{url:base+'/world-preview?autonomy=1&seed=7'})
  await b.waitFor(`!!document.querySelector('canvas[data-phase]')?.__worldPreview?.inspectAutonomy&&document.querySelector('canvas[data-phase]').dataset.phase==='autonomous'`,25000)
  await b.evaluate(`${api}.setPaused(true);${api}.updateObject('rocks:0',{mirror:${mirror}})`)
  const prefix=`${out}/mirror-${mirror}-dir-${dir}`,initial=await state(),log=initial.behavior.obstacles.find(p=>p.kind==='driftwood')
  assert.equal(log.art[3],39);assert.equal(log.supportedProfile,'stock-driftwood')
  assert.ok(Math.abs(490-log.y-20.28)<1e-9)
  const contacts=await b.evaluate(`${api}.inspectTraversalSupport('natural-rock-0',${dir})`)
  assert.ok(contacts.up.eligible&&contacts.down.eligible,'both contacts admitted before moving')
  const saved=await b.evaluate(`localStorage.getItem('sack.world-preview.scene.v1')`)
  await clickGround(dir>0?log.x-55:log.x+log.w+55)
  await until(s=>!s.behavior.nav.goal&&s.behavior.world.platform==='ground'&&s.behavior.world.state==='idle',.1)
  const start=await state(),frames={up:[],down:[]},seen=new Set()
  async function capture(s){
   const t=s.behavior.traversal
   if(!t.active)return
   assert.equal(t.mode,'supported');assert.equal(s.behavior.world.vy,0)
   assert.ok(!['jump','fall'].includes(s.behavior.world.state))
   const key=t.kind+'-'+t.frame
   if(!seen.has(key)){seen.add(key);frames[t.kind].push(t.frame);await b.screenshot(`${prefix}-${key}.png`)}
  }
  assert.ok(await b.evaluate(`${api}.reviewIntention('read')`))
  const reading=await until(s=>s.planner.activity==='read',.05,500,capture)
  assert.equal(reading.behavior.world.platform,'natural-rock-0')
  assert.equal(reading.behavior.traversal.completed,start.behavior.traversal.completed+1)
  const x=reading.behavior.world.x
  await b.screenshot(`${prefix}-read.png`)
  await advance(30);assert.equal((await state()).behavior.world.x,x)
  assert.ok(await b.evaluate(`${api}.reviewIntention('sketch')`))
  const sketch=await until(s=>s.planner.activity==='sketch',.05,500,capture)
  assert.equal(sketch.behavior.world.x,x);await b.screenshot(`${prefix}-sketch.png`)
  await until(s=>s.behavior.traversal.kind==='down',.05,3000,capture)
  const finished=await until(s=>s.behavior.world.platform==='ground'&&!s.behavior.traversal.active,.05,500,capture)
  assert.equal(finished.behavior.traversal.completed,start.behavior.traversal.completed+2)
  assert.equal(frames.up.length,7);assert.equal(frames.down.length,7)
  assert.equal(await b.evaluate(`localStorage.getItem('sack.world-preview.scene.v1')`),saved,'traversal and study preserve the saved layout')
  assert.equal(finished.behavior.obstacles.find(p=>p.kind==='driftwood').art[3],39)
  await b.screenshot(`${prefix}-ground.png`)
  results.push({mirror,dir,log,contacts,frames,reading,sketch,finished})
 }
 assert.deepEqual(b.errors,[]);assert.deepEqual(b.failures,[])
 writeFileSync(`${out}/results.json`,JSON.stringify({results,errors:b.errors,failures:b.failures},null,2))
 console.log(JSON.stringify(results.map(({mirror,dir,contacts,frames})=>({mirror,dir,contacts,frames})),null,2))
}catch(error){await b.screenshot(`${out}/failure.png`);console.error(JSON.stringify(await state(),null,2));throw error}
finally{await b.close()}
