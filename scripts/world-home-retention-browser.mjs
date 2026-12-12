import assert from 'node:assert/strict'
import {writeFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'
import {worldBrowser} from './world-browser-session.mjs'

// Home lifecycle measurement: cold Home, Home → Work/Craft → Home and repeated
// cycles. Works against the unchanged baseline and the retained runtime, using
// only page-level instrumentation (no application review APIs), so production
// builds can be measured. Usage: node scripts/world-home-retention-browser.mjs <base> [label] [--assert]
const base=process.argv[2]||'http://127.0.0.1:3000',label=process.argv[3]&&!process.argv[3].startsWith('--')?process.argv[3]:'current'
const strict=process.argv.includes('--assert'),width=Number(process.env.WORLD_WIDTH||1440),height=Number(process.env.WORLD_HEIGHT||900)
const out=join(process.env.WORLD_ARTIFACT_DIR||'.screenshots/world-preview','home-retention');mkdirSync(out,{recursive:true})
const probe=`(()=>{const W=window;const m=W.__m={decodes:[],fetches:[],canvases:0,draws:{},first:{},coherent:{},marks:{}}
const decode=HTMLImageElement.prototype.decode;HTMLImageElement.prototype.decode=function(){const img=this,src=this.src,t=performance.now();return decode.call(this).then(v=>{m.decodes.push({src,t,w:img.naturalWidth,h:img.naturalHeight});return v})}
const f=W.fetch;W.fetch=function(u,...a){m.fetches.push({url:String(u&&u.url||u),t:performance.now()});return f.call(this,u,...a)}
const clear=CanvasRenderingContext2D.prototype.clearRect;CanvasRenderingContext2D.prototype.clearRect=function(...a){const c=this.canvas
 if(c&&c.hasAttribute&&c.hasAttribute('data-world-audio-interaction')&&a[2]>1){if(!c.__homeId)c.__homeId=++m.canvases;const id=c.__homeId,t=performance.now()
  m.draws[id]=(m.draws[id]||0)+1;m.first[id]??=t
  if(m.mark!==undefined&&m.firstAfter===undefined&&t>m.mark&&c.width>1)m.firstAfter=t
  if(m.mark!==undefined&&m.coherentAfter===undefined&&t>m.mark&&c.width>1&&c.dataset.revealing!=='true')m.coherentAfter=t
  // Coherent: established scene, not mid-reveal, with an actual canvas size.
  if(c.dataset.revealing!=='true'&&c.width>1&&!m.coherent[id])m.coherent[id]=t}
 return clear.apply(this,a)}})()`
const b=await worldBrowser({width,height})
const network=[],byId=new Map()
b.onEvent(m=>{
 if(m.method==='Network.requestWillBeSent')byId.set(m.params.requestId,{url:m.params.request.url,t:m.params.timestamp})
 if(m.method==='Network.responseReceived'){const r=byId.get(m.params.requestId);if(r)Object.assign(r,{status:m.params.response.status,disk:m.params.response.fromDiskCache})}
 if(m.method==='Network.requestServedFromCache'){const r=byId.get(m.params.requestId);if(r)r.memory=true}
 if(m.method==='Network.loadingFinished'){const r=byId.get(m.params.requestId);if(r){r.bytes=m.params.encodedDataLength;network.push(r)}}
})
const page=e=>b.evaluate(e)
async function heap(){await b.command('HeapProfiler.collectGarbage');const {metrics}=await b.command('Performance.getMetrics');const v=n=>metrics.find(x=>x.name===n)?.value;return {jsHeapMB:+(v('JSHeapUsedSize')/1048576).toFixed(2),nodes:v('Nodes'),documents:v('Documents'),listeners:v('JSEventListeners')}}
function window_(from){
 const list=network.slice(from),sprite=list.filter(r=>r.url.includes('/sprite-world/'))
 return {requests:list.length,spriteRequests:sprite.length,manifestRequests:sprite.filter(r=>r.url.endsWith('.json')).length,
  spriteTransferBytes:sprite.reduce((s,r)=>s+(r.bytes||0),0),notModified:sprite.filter(r=>r.status===304).length,memoryCache:sprite.filter(r=>r.memory).length,diskCache:sprite.filter(r=>r.disk).length}
}
async function state(){return page(`(()=>{const m=window.__m,c=document.querySelector('canvas[data-world-audio-interaction]');return {path:location.pathname,canvases:m.canvases,draws:{...m.draws},first:{...m.first},coherent:{...m.coherent},
 decodes:m.decodes.length,spriteDecodes:m.decodes.filter(d=>d.src.includes('/sprite-world/')).length,decodedMB:+(m.decodes.reduce((s,d)=>s+d.w*d.h*4,0)/1048576).toFixed(1),
 manifestFetches:m.fetches.filter(f=>f.url.includes('/sprite-world/')).length,homeCanvasPresent:!!c,homeVisible:!!c&&c.getClientRects().length>0,phase:c?.dataset.phase??null,
 suspended:c?.dataset.suspended??null,firstAfter:m.firstAfter??null,coherentAfter:m.coherentAfter??null,now:performance.now()}})()`)}
async function go(label){
 const before=await state(),from=network.length
 const t=await page(`(()=>{const t=performance.now();window.__m.mark=t;window.__m.firstAfter=undefined;window.__m.coherentAfter=undefined;document.querySelector('#footer button[aria-label="${label}"]').click();return t})()`)
 const path=label==='Home'?'/':'/'+label.toLowerCase()
 await b.waitFor(`location.pathname===${JSON.stringify(path)}`,20000)
 return {before,from,t}
}
async function homeReturn(through){
 const away=await go(through);await sleep(1200)
 const hidden0=await state();await sleep(2000);const hidden1=await state()
 const homeDrawsAway=Object.keys(hidden1.draws).reduce((s,id)=>s+(hidden1.draws[id]-(hidden0.draws[id]||0)),0)
 const awayNetwork=window_(away.from)
 const back=await go('Home')
 // Coherent frame: the first Home draw after the click that is not mid-reveal.
 await b.waitFor(`window.__m.coherentAfter!==undefined`,30000)
 await sleep(150)
 await b.screenshot(join(out,`${label}-return-${through.toLowerCase()}.png`))
 await sleep(3000)
 const after=await state()
 const coherentMs=after.coherentAfter-back.t
 const firstMs=after.firstAfter===null?NaN:after.firstAfter-back.t
 const lastDraws=Object.keys(after.draws).filter(id=>(back.before.draws[id]||0)<after.draws[id])
 return {through,homeDrawsWhileAway:homeDrawsAway,awayNetwork,returnNetwork:window_(back.from),
  newHomeCanvases:after.canvases-back.before.canvases,newDecodes:after.decodes-back.before.decodes,newSpriteDecodes:after.spriteDecodes-back.before.spriteDecodes,
  newManifestFetches:after.manifestFetches-back.before.manifestFetches,firstDrawMs:+firstMs.toFixed(1),coherentFrameMs:+coherentMs.toFixed(1),activeCanvases:lastDraws.length,phase:after.phase}
}
const result={label,base,viewport:{width,height},measured:new Date().toISOString()}
try{
 await b.command('Performance.enable')
 await b.command('Page.addScriptToEvaluateOnNewDocument',{source:'sessionStorage.clear();localStorage.clear()'})
 await b.command('Page.addScriptToEvaluateOnNewDocument',{source:probe})
 const t0=Date.now()
 await b.command('Page.navigate',{url:base+'/'})
 await b.waitFor(`(()=>{const m=window.__m;return m&&Object.keys(m.coherent).length>0})()`,30000)
 const cold=await state()
 result.cold={coherentFrameMs:+Object.values(cold.coherent)[0].toFixed(1),firstDrawMs:+Object.values(cold.first)[0].toFixed(1),wallMs:Date.now()-t0,network:window_(0),decodes:cold.decodes,spriteDecodes:cold.spriteDecodes,decodedMB:cold.decodedMB,manifestFetches:cold.manifestFetches}
 await sleep(6000);result.coldHeap=await heap()
 result.work=await homeReturn('Work')
 result.craft=await homeReturn('Craft')
 result.cycles=[]
 for(let i=0;i<4;i++){const r=await homeReturn(i%2?'Craft':'Work');result.cycles.push({...r,heap:await heap()})}
 const final=await state();result.final={canvases:final.canvases,decodes:final.decodes,spriteDecodes:final.spriteDecodes,decodedMB:final.decodedMB,manifestFetches:final.manifestFetches,heap:await heap()}
 result.errors=b.errors;result.failures=b.failures
 writeFileSync(join(out,label+'.json'),JSON.stringify(result,null,2))
 console.log(JSON.stringify(result,null,2))
 if(strict){
  // Leaving before the approved production dock welcome claims the session keeps
  // it for the return; leaving after it began does not replay it.
  await page(`sessionStorage.clear()`);await b.reload()
  await b.waitFor(`document.querySelector('canvas[data-world-audio-interaction]')?.dataset.phase==='waitingForDock'`,30000)
  await go('Work');await sleep(500);await go('Home')
  await b.waitFor(`['gripReveal','grip','peek'].includes(document.querySelector('canvas[data-world-audio-interaction]').dataset.phase)`,20000)
  await go('Work');await sleep(300);await go('Home');await sleep(1500)
  assert.equal(await page(`document.querySelector('canvas[data-world-audio-interaction]').dataset.phase`),'autonomous','a begun welcome is not replayed')
  result.unclaimedWelcomeKept=true
  assert.deepEqual(b.errors,[]);assert.deepEqual(b.failures,[])
  for(const r of [result.work,result.craft,...result.cycles]){
   assert.equal(r.homeDrawsWhileAway,0,'Home must not draw while another route is active')
   assert.equal(r.newHomeCanvases,0,'Home runtime/canvas must be retained')
   assert.equal(r.newSpriteDecodes,0,'Retained Home must not decode sprites again')
   assert.equal(r.newManifestFetches,0,'Retained Home must not request manifests again')
   assert.equal(r.returnNetwork.spriteRequests,0,'Retained Home must not request sprites again')
   // Generous bound for slower CI software rendering; local Chromium measures ~6–75ms.
   assert.ok(r.coherentFrameMs<500,'Home return should present a coherent frame promptly: '+r.coherentFrameMs)
  }
 }
}catch(error){console.error(JSON.stringify({result,error:String(error?.stack||error),errors:b.errors},null,2));process.exitCode=1}
finally{await b.close()}
