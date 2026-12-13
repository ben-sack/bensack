import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { worldBrowser } from './world-browser-session.mjs'

// Production-only public-API measurement; no shipped test hooks. Baseline mode
// records the same sequence without requiring Work retention.
const base=process.argv[2]||'http://127.0.0.1:3217'
const baseline=process.argv.includes('--baseline'),cycles=Number(process.env.RUNTIME_CYCLES||50)
const out=join(process.env.WORLD_ARTIFACT_DIR||'.screenshots/world-preview','runtime-retention')
mkdirSync(out,{recursive:true})
const b=await worldBrowser({width:Number(process.env.WORLD_WIDTH||1440),height:Number(process.env.WORLD_HEIGHT||900),dpr:Number(process.env.WORLD_DPR||1)})
const result={baseline,cycles,samples:[],returns:[],errors:[],limitations:['RGBA bytes are estimates, not resident memory','RSS sums owned Chromium processes, may double-count shared pages; not attributable image/GPU memory','Emulated viewport, not physical mobile Safari']}
const home=`document.querySelector('canvas[data-world-audio-interaction]')`
const work=`document.querySelector('canvas[data-document-world="work"]')`
async function state(){return b.evaluate(`(()=>{
 const h=${home},w=${work};
 return {path:location.pathname,decodes:__retention.decodes.length,home:h&&{width:h.width,height:h.height,suspended:h.dataset.suspended,draws:__retention.draws[h.__rid]||0},
 work:w&&{width:w.width,height:w.height,suspended:w.dataset.suspended,draws:__retention.draws[w.__rid]||0,state:w.dataset.state,running:w.dataset.running},
 creates:__retention.creates,canonical:document.querySelectorAll('link[rel="canonical"]').length}
})()`)}
async function navigate(name){
 const t=await b.evaluate(`(()=>{const t=performance.now();document.querySelector('#footer button[aria-label="${name}"]').click();return t})()`)
 const path=name==='Home'?'/':'/'+name.toLowerCase()
 await b.waitFor(`location.pathname===${JSON.stringify(path)}`)
 return t
}
async function sample(cycle){
 await b.command('HeapProfiler.collectGarbage')
 const {metrics}=await b.command('Performance.getMetrics')
 const metric=n=>metrics.find(m=>m.name===n)?.value
 // Query actual live image objects after GC, without retaining them in the probe.
 const {result:proto}=await b.command('Runtime.evaluate',{expression:'HTMLImageElement.prototype'})
 const {objects}=await b.command('Runtime.queryObjects',{prototypeObjectId:proto.objectId})
 const {result:images}=await b.command('Runtime.callFunctionOn',{objectId:objects.objectId,returnByValue:true,
   functionDeclaration:`function(){const a=this.filter(i=>i.src.includes('/sprite-world/'));return {count:a.length,estimatedRGBABytes:a.reduce((s,i)=>s+i.naturalWidth*i.naturalHeight*4,0),urls:[...new Set(a.map(i=>i.src))]}}`})
 await b.command('Runtime.releaseObject',{objectId:objects.objectId});await b.command('Runtime.releaseObject',{objectId:proto.objectId})
 const {result:canvasProto}=await b.command('Runtime.evaluate',{expression:'HTMLCanvasElement.prototype'})
 const {objects:canvasObjects}=await b.command('Runtime.queryObjects',{prototypeObjectId:canvasProto.objectId})
 const {result:canvases}=await b.command('Runtime.callFunctionOn',{objectId:canvasObjects.objectId,returnByValue:true,
   functionDeclaration:`function(){return this.map(c=>({width:c.width,height:c.height,connected:c.isConnected,kind:c.hasAttribute('data-world-audio-interaction')?'home':c.dataset.documentWorld||'scratch/other',estimatedBackingBytes:c.width*c.height*4}))}`})
 await b.command('Runtime.releaseObject',{objectId:canvasObjects.objectId});await b.command('Runtime.releaseObject',{objectId:canvasProto.objectId})
 let processRSSKB=null
 try {
   const {processInfo}=await b.command('SystemInfo.getProcessInfo',{},false)
   processRSSKB=processInfo.map(p=>({type:p.type,pid:p.id,rssKB:Number(execFileSync('ps',['-o','rss=','-p',String(p.id)],{encoding:'utf8'}).trim())}))
 }catch{/* unavailable outside macOS/Linux or restricted process access */}
 return {cycle,heapBytes:metric('JSHeapUsedSize'),nodes:metric('Nodes'),listeners:metric('JSEventListeners'),images:images.value,canvases:canvases.value,processRSSKB,state:await state()}
}
try {
 await b.command('Performance.enable')
 await b.command('Page.addScriptToEvaluateOnNewDocument',{source:`(()=>{
 const r=window.__retention={decodes:[],draws:{},creates:{home:0,work:0},next:0};
 const decode=HTMLImageElement.prototype.decode;HTMLImageElement.prototype.decode=function(){return decode.call(this).then(v=>{r.decodes.push({url:this.src,w:this.naturalWidth,h:this.naturalHeight});return v})};
 const clear=CanvasRenderingContext2D.prototype.clearRect;CanvasRenderingContext2D.prototype.clearRect=function(...a){
 const c=this.canvas,type=c.matches?.('[data-world-audio-interaction]')?'home':c.matches?.('[data-document-world="work"]')?'work':null;
 if(type&&c.width>0){if(!c.__rid){c.__rid=++r.next;r.creates[type]++}r.draws[c.__rid]=(r.draws[c.__rid]||0)+1}
 return clear.apply(this,a)};
 })()`})
 await b.command('Page.navigate',{url:base+'/work'})
 await b.waitFor(`${work}?.dataset.state==='sit'`,30000)
 assert.equal(await b.evaluate(`!!${home}`),false,'direct Work does not create Home')
 result.directWork=await sample(-1)
 await navigate('Home');await b.waitFor(`${home}?.dataset.revealing==='false'`,30000)
 // Consume/cancel the welcome through ordinary navigation, not a review API.
 await navigate('Work');await b.waitFor(`${work}?.dataset.state==='sit'`,30000)
 await navigate('Home')
 result.samples.push(await sample(0))
 for(let i=1;i<=cycles;i++){
   const before=await state(),t=await navigate('Work')
   await b.waitFor(`${work}?.dataset.state==='sit'`,30000)
   const established=await b.evaluate('performance.now()')
   const hidden=await state();await sleep(180);const stable=await state()
   assert.equal(stable.home.draws,hidden.home.draws,'no Home draw while Work active')
   if(!baseline){assert.equal(stable.home.width,0);assert.equal(stable.home.height,0)}
   await navigate(i%2?'Craft':'Home')
   const away=await state();await sleep(180);const awayLater=await state()
   if(i===1)result.craftActive=await sample('craft-active')
   if(!baseline){
     assert.equal(awayLater.work.draws,away.work.draws,'no Work draws while inactive')
     assert.equal(awayLater.work.width,0);assert.equal(awayLater.work.height,0)
     assert.equal(awayLater.work.running,'false')
   }
   await navigate('Work');await b.waitFor(`${work}?.dataset.state==='sit'`,30000)
   if(!baseline){
     assert.equal((await state()).creates.work,1,'one Work runtime canvas')
     assert.equal((await state()).canonical,1,'one active canonical')
   }
   await navigate('Home')
   await b.waitFor(`${home}?.width>0&&${home}.dataset.revealing==='false'`,30000)
   const after=await state()
   result.returns.push({cycle:i,workSeatMs:established-t,newDecodes:after.decodes-before.decodes})
   if(i%10===0||i===cycles)result.samples.push(await sample(i))
 }
 if(!baseline){
   // Simulate a throttled timer that has not run: route activation itself must
   // discard an expired slot before it can resume the stale runtime.
   await navigate('Work')
   await b.evaluate('window.__realDateNow=Date.now;Date.now=()=>__realDateNow()+600001')
   await navigate('Home')
   await b.waitFor(`__retention.creates.home===2&&${home}.width>0`,30000)
   assert.equal(await b.evaluate(`${home}.dataset.revealing`),'false')
   assert.equal(await b.evaluate(`document.querySelectorAll('canvas[data-world-audio-interaction]').length`),1,'expired generations leave no orphan Home canvas')
   await navigate('Work');await b.waitFor(`${work}?.dataset.state==='sit'`,30000)
   await navigate('Home')
   await b.evaluate('Date.now=()=>__realDateNow()+1200002')
   await navigate('Work')
   await b.waitFor(`__retention.creates.work===2&&${work}.dataset.state==='sit'`,30000)
   assert.equal(await b.evaluate(`document.querySelectorAll('canvas[data-document-world="work"]').length`),1,'expired generations leave no orphan Work canvas')
   await b.screenshot(join(out,'work-after-expiry.png'))
   result.expiredReturn=await state()
   await b.evaluate('Date.now=__realDateNow')
 }
 result.final=await sample(cycles+1)
 assert.deepEqual(b.errors,[]);assert.deepEqual(b.failures,[])
}catch(error){result.error=String(error.stack||error);process.exitCode=1}
finally{
 result.errors=b.errors;result.failures=b.failures
 writeFileSync(join(out,baseline?'baseline.json':'after.json'),JSON.stringify(result,null,2)+'\n')
 console.log(JSON.stringify(result,null,2));await b.close()
}
