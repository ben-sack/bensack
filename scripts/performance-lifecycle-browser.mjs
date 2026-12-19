import { dockClick, workHistory } from './browser/dock.mjs'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { listenerProbe, listenerInventory, allListenerInventory } from './browser/listener-probe.mjs'
import { worldBrowser } from './world-browser-session.mjs'

// Combined Home/Work/Craft long-session lifecycle and resource soak (production).
// Page-level instrumentation only, no application review hooks, so the same
// sequence measures the untouched baseline (`--baseline`, records without
// retention assertions) and the integrated release candidate.
//   node scripts/performance-lifecycle-browser.mjs <base> [label] [--baseline] [--mobile] [--idle]
// --diagnostics inventories weak registrations and all native EventTargets.
// --synthetic-input reproduces the historical audio-unlock listener artifact.
// Env: LIFECYCLE_CYCLES (default 30), WORLD_WIDTH/HEIGHT/DPR.
// --idle adds a real wall-clock idle (>2 min) proving Work/Craft-artwork expiry.
const base=process.argv[2]||'http://127.0.0.1:3000'
const label=process.argv[3]&&!process.argv[3].startsWith('--')?process.argv[3]:'current'
const baseline=process.argv.includes('--baseline'),mobile=process.argv.includes('--mobile'),idle=process.argv.includes('--idle')
const diagnostics=process.argv.includes('--diagnostics')||process.env.LIFECYCLE_DIAGNOSTICS==='1'
// Synthetic clicks repeatedly attempt Howler unlock without user activation.
// Keep that mode explicit for reproducing the historical counter artifact.
const trustedInput=!process.argv.includes('--synthetic-input')
const cycles=Number(process.env.LIFECYCLE_CYCLES||30)
const width=mobile?390:Number(process.env.WORLD_WIDTH||1440),height=mobile?844:Number(process.env.WORLD_HEIGHT||900)
const dpr=Number(process.env.WORLD_DPR||(mobile?3:1))
const out=join(process.env.WORLD_ARTIFACT_DIR||'.screenshots/world-preview','performance-lifecycle');mkdirSync(out,{recursive:true})
const tag=`${label}-${mobile?'mobile':'desktop'}`
const b=await worldBrowser({width,height,dpr,mobile})
const result={label,baseline,mobile,trustedInput,diagnostics,viewport:{width,height,dpr},cycles,activations:[],dwell:[],samples:[],errors:[],
  limitations:['Backing/RGBA bytes are dimension estimates, not resident memory','RSS sums CDP-reported Chromium processes; shared pages/process aging, not attributable','Chromium emulation, not physical mobile Safari/WebKit','Headless, GPU disabled by launcher defaults']}

const probe=`(()=>{if(window.__life)return;const m=window.__life={raf:0,draws:{home:0,work:0,craft:0},creates:{home:0,work:0},decodes:0}
const rAF=requestAnimationFrame.bind(window);window.requestAnimationFrame=cb=>{m.raf++;return rAF(cb)}
const kind=c=>c.hasAttribute('data-world-audio-interaction')?'home':c.dataset.documentWorld==='work'?'work':(c.hasAttribute('data-genart-canvas')||c.closest('[data-craft-gallery], .grid'))?'craft':null
let ids=0
const P=CanvasRenderingContext2D.prototype
for(const k of ['clearRect','fillRect','stroke','drawImage','putImageData']){const f=P[k];P[k]=function(...a){const c=this.canvas,t=c&&c.hasAttribute&&kind(c)
 if(t){c.__painted=true;if(c.__frame!==m.raf){c.__frame=m.raf;m.draws[t]++}if(t!=='craft'&&c.width>0&&!c.__rid){c.__rid=++ids;m.creates[t]++}}return f.apply(this,a)}}
const decode=HTMLImageElement.prototype.decode;HTMLImageElement.prototype.decode=function(){return decode.call(this).then(v=>{m.decodes++;return v})}
})()`
const home=`document.querySelector('canvas[data-world-audio-interaction]')`
const work=`document.querySelector('canvas[data-document-world="work"]')`
const homeReady=`(()=>{const h=${home};return location.pathname==='/'&&!!h&&h.width>0&&h.dataset.revealing==='false'})()`
const workReady=`(()=>{const w=${work};return location.pathname==='/work'&&!!w&&w.width>0&&!['waiting','entrance','unavailable',''].includes(w.dataset.state||'')})()`
// Craft is ready when every artwork in view (fully or partly: a featured study
// can be taller than the viewport) shows ink.
const craftReady=`(()=>{if(location.pathname!=='/craft')return false;let cards=[...document.querySelectorAll('[data-craft-study] [data-genart], .grid [data-genart]')];if(!cards.length)cards=[...document.querySelectorAll('[data-craft-study] canvas, .grid canvas')].map(c=>c.parentElement);if(!cards.length)return false
 const vis=cards.filter(c=>{const r=c.getBoundingClientRect();return r.width>0&&r.bottom>0&&r.top<innerHeight});return vis.length>0&&vis.every(c=>c.querySelector('canvas')?.__painted)})()`
const ready={'/':homeReady,'/work':workReady,'/craft':craftReady}
const counters=()=>b.evaluate(`({...__life,draws:{...__life.draws},creates:{...__life.creates},path:location.pathname,
 canonical:document.querySelectorAll('link[rel="canonical"]').length,titles:document.querySelectorAll('title').length,
 home:(${home})&&{w:${home}.width,suspended:${home}.dataset.suspended},work:(${work})&&{w:${work}.width,running:${work}.dataset.running,suspended:${work}.dataset.suspended,entrance:${work}.dataset.entrance},
 genart:document.querySelectorAll('[data-genart]').length,genartActive:document.querySelectorAll('[data-genart="active"]').length,
 hiddenFocusable:[...document.querySelectorAll('[data-retained-environment]')].filter(e=>e.hidden&&!e.hasAttribute('inert')).length})`)
const kindOf={'/':'home','/work':'work','/craft':'craft'}

async function go(name,via='dock'){
  const path=name==='Home'?'/':'/'+name.toLowerCase()
  const t0=await b.evaluate('performance.now()')
  if(via==='back')await b.evaluate('history.back()')
  else if(via==='forward')await b.evaluate('history.forward()')
  else if(trustedInput){
    const click=async selector=>{
      const {x,y}=await b.evaluate(`(()=>{const r=document.querySelector('${selector}').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`)
      await b.command('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:1})
      await b.command('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',clickCount:1})
    }
    await click(`#footer button[aria-label="${name}"]`)
    if(name==='Work'&&await b.evaluate(`!!document.querySelector('${workHistory}')`))await click(workHistory)
  } else await b.evaluate(dockClick(name))
  await b.waitFor(`location.pathname===${JSON.stringify(path)}`)
  await b.waitFor(ready[path],45000)
  const ms=await b.evaluate('performance.now()')-t0
  // Dwell: only the active route may draw; inactive retained runtimes stay suspended.
  const before=await counters();await sleep(300);const after=await counters()
  const inactive=Object.fromEntries(Object.keys(after.draws).filter(k=>k!==kindOf[path]).map(k=>[k,after.draws[k]-before.draws[k]]))
  const rafRate=(after.raf-before.raf)/0.3
  result.dwell.push({path,inactive,rafPerSec:Math.round(rafRate)})
  result.activations.push({path,via,ms:Math.round(ms)})
  if(!baseline){
    for(const [k,v] of Object.entries(inactive))assert.equal(v,0,`${k} draws while ${path} is active`)
    assert.equal(after.canonical,1,'one active canonical link');assert.equal(after.hiddenFocusable,0,'retained hidden subtree is inert')
    if(path!=='/'&&after.home)assert.equal(after.home.w,0,'suspended Home holds no backing store')
    if(path!=='/work'&&after.work){assert.equal(after.work.w,0);assert.equal(after.work.running,'false')}
    if(path!=='/craft')assert.equal(after.genart,0,'no Craft artwork outside Craft')
  }
  return after
}
// Steady-state animation-frame requests per second once the ~1 s Framer Dock
// press/tooltip transient (pre-existing in baseline) has settled. One ordinary
// world loop is ~60/s at 60 Hz; inactive retained runtimes must add nothing.
async function steady(path){
  await sleep(1500);const a=await b.evaluate('[__life.raf,performance.now()]');await sleep(1000);const z=await b.evaluate('[__life.raf,performance.now()]')
  const perSec=Math.round((z[0]-a[0])/((z[1]-a[1])/1000));(result.steadyRaf??=[]).push({path,perSec});return perSec
}
async function sample(at){
  await b.command('HeapProfiler.collectGarbage');await sleep(50);await b.command('HeapProfiler.collectGarbage')
  const {metrics}=await b.command('Performance.getMetrics'),metric=n=>metrics.find(m=>m.name===n)?.value
  const query=async(proto,fn)=>{const {result:p}=await b.command('Runtime.evaluate',{expression:proto});const {objects}=await b.command('Runtime.queryObjects',{prototypeObjectId:p.objectId})
    const {result}=await b.command('Runtime.callFunctionOn',{objectId:objects.objectId,returnByValue:true,functionDeclaration:fn})
    await b.command('Runtime.releaseObject',{objectId:objects.objectId});await b.command('Runtime.releaseObject',{objectId:p.objectId});return result.value}
  const images=await query('HTMLImageElement.prototype',`function(){const a=this.filter(i=>i.src.includes('/sprite-world/'));const urls={};for(const i of a){const e=urls[i.src]??={count:0,estimatedMiB:0};e.count++;e.estimatedMiB=i.naturalWidth*i.naturalHeight*4/1048576}return {duplicates:Object.entries(urls).filter(([,v])=>v.count>1).map(([url,v])=>({url,...v})),count:a.length,uniqueUrls:new Set(a.map(i=>i.src)).size,estimatedRGBAMiB:+(a.reduce((s,i)=>s+i.naturalWidth*i.naturalHeight*4,0)/1048576).toFixed(1)}}`)
  const canvases=await query('HTMLCanvasElement.prototype',`function(){const g={};for(const c of this){const k=(c.hasAttribute('data-world-audio-interaction')?'home':c.dataset.documentWorld==='work'?'work':c.hasAttribute('data-genart-canvas')?'craft':'other')+(c.isConnected?'':'-detached');const e=g[k]??={count:0,nonzero:0,MiB:0};e.count++;if(c.width*c.height){e.nonzero++;e.MiB+=c.width*c.height*4/1048576}}for(const e of Object.values(g))e.MiB=+e.MiB.toFixed(2);return g}`)
  const listeners={}
  for(const [name,expr] of [['window','window'],['document','document']]){
    const {result:o}=await b.command('Runtime.evaluate',{expression:expr})
    const {listeners:l}=await b.command('DOMDebugger.getEventListeners',{objectId:o.objectId});listeners[name]=l.length
    await b.command('Runtime.releaseObject',{objectId:o.objectId})
  }
  let rssMiB=null
  try{const {processInfo}=await b.command('SystemInfo.getProcessInfo',{},false)
    const rss=processInfo.map(p=>({type:p.type,kb:Number(execFileSync('ps',['-o','rss=','-p',String(p.id)],{encoding:'utf8'}).trim())||0}))
    rssMiB={total:Math.round(rss.reduce((s,p)=>s+p.kb,0)/1024),largestRenderer:Math.round(Math.max(0,...rss.filter(p=>p.type==='renderer').map(p=>p.kb))/1024)}}catch{}
  const c=await counters()
  const s={at,path:c.path,heapMiB:+(metric('JSHeapUsedSize')/1048576).toFixed(2),nodes:metric('Nodes'),jsEventListeners:metric('JSEventListeners'),documents:metric('Documents'),
    windowListeners:listeners.window,documentListeners:listeners.document,images,canvases,rssMiB,creates:c.creates,decodes:c.decodes}
  if(diagnostics){const r=await b.command('Runtime.evaluate',{expression:listenerInventory,includeCommandLineAPI:true,returnByValue:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));s.listenerInventory=r.result.value
    const {result:p}=await b.command('Runtime.evaluate',{expression:'EventTarget.prototype'})
    const {objects}=await b.command('Runtime.queryObjects',{prototypeObjectId:p.objectId})
    try{
      await b.command('Runtime.callFunctionOn',{objectId:objects.objectId,functionDeclaration:'function(){window.__lifeTargets=this}'})
      const all=await b.command('Runtime.evaluate',{expression:allListenerInventory,includeCommandLineAPI:true,returnByValue:true})
      if(all.exceptionDetails)throw Error(JSON.stringify(all.exceptionDetails))
      s.allListeners=all.result.value
    }finally{
      await b.evaluate('delete window.__lifeTargets')
      await b.command('Runtime.releaseObject',{objectId:objects.objectId});await b.command('Runtime.releaseObject',{objectId:p.objectId})
    }
  }
  result.samples.push(s);console.log(JSON.stringify({...s,allListeners:s.allListeners?{...s.allListeners,groups:undefined}:undefined,listenerInventory:s.listenerInventory?{...s.listenerInventory,groups:undefined}:undefined}));return s
}

try{
  await b.command('Performance.enable');await b.command('DOMDebugger.enable').catch(()=>{});await b.command('Inspector.enable').catch(()=>{})
  // A long session must distinguish an application failure from a lost browser.
  b.onEvent(m=>{if(['Inspector.targetCrashed','Inspector.detached','Target.targetCrashed'].includes(m.method))(result.browserEvents??=[]).push({method:m.method,params:m.params,activation:result.activations.length,at:new Date().toISOString()})})
  await b.command('Page.addScriptToEvaluateOnNewDocument',{source:probe+(diagnostics?';\n'+listenerProbe:'')})
  // Direct navigation to Craft must not initialize Home or Work.
  await b.command('Page.navigate',{url:base+'/craft'});await b.waitFor(craftReady,30000)
  const direct=await counters();result.directCraft=direct
  assert.equal(direct.home,null,'direct Craft does not create Home');assert.equal(direct.work,null,'direct Craft does not create Work')
  // The Dock enters after cold paint; real pointer hit-testing needs it settled.
  if(trustedInput)await sleep(1000)
  await go('Work');await go('Home');await sample(0)
  const sequences=[['Work','Craft','Home'],['Craft','Work','Home'],['Work','Home','Craft','Home']]
  for(let i=1;i<=cycles;i++){
    for(const name of sequences[i%3]){
      await go(name)
      if(i%10===0&&!baseline)assert.ok(await steady(name)<=75,`${name}: one steady animation loop, no hidden schedulers`)
      else if(i%10===0)await steady(name)
      if(name==='Craft'&&i%5===0){ // exercise lazy init and pool admission of distant artwork
        await b.evaluate('scrollTo(0,document.documentElement.scrollHeight)');await sleep(700);await b.evaluate('scrollTo(0,0)');await sleep(400)
      }
      if(name==='Home'&&i%7===0){ // scene change loads optional scenery assets
        const next=await b.evaluate(`${home}.dataset.scene==='alpine'?'beach scene':'alpine scene'`)
        await b.evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='scene'||b.getAttribute('aria-label')==='scene')?.click()`)
        await b.evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()===${JSON.stringify(next)}||b.getAttribute('aria-label')===${JSON.stringify(next)})?.click()`)
        await sleep(200);await go('Work') // navigate during the scene transition
        await go('Home');await b.waitFor(`!${home}.dataset.destination`,20000)
      }
    }
    if(i%4===0){await go('Work');await go('Home','back');await go('Work','forward');await go('Home')}
    if(i%10===0||i===cycles)await sample(i)
  }
  const final=await counters()
  if(!baseline){
    assert.equal(final.creates.home,1,'one Home runtime across the session');assert.equal(final.creates.work,1,'one Work runtime across the session')
    assert.ok(result.activations.filter(a=>a.path==='/work').slice(1).every(a=>a.ms<2000),'Work revisits do not replay the entrance')
  }
  if(idle){
    // Real wall-clock idle on Home: Work's slot and Craft's artwork pool expire.
    await go('Craft');await go('Home');const t=Date.now()
    while(Date.now()-t<125000)await sleep(5000)
    const expired=await sample('idle-125s')
    result.idleExpiry=expired
    if(!baseline){
      assert.equal(await b.evaluate(`!!${work}`),false,'Work slot evicted after its inactivity budget')
      assert.equal(expired.canvases['craft-detached']?.nonzero??0,0,'retained Craft artwork released after expiry')
      await go('Work');assert.equal((await counters()).creates.work,2,'expired Work rebuilds once')
      assert.notEqual(await b.evaluate(`${work}.dataset.entrance`),'climb','completed entrance does not replay after eviction')
      await go('Craft');await go('Home');assert.equal((await counters()).creates.home,1,'Home (10 min) still resident')
    }
  }
  await b.screenshot(join(out,`${tag}-final-home.png`))
  assert.deepEqual(b.errors,[]);assert.deepEqual(b.failures,[])
}catch(error){result.error=String(error.stack||error);process.exitCode=1;await b.screenshot(join(out,`${tag}-failure.png`)).catch(()=>{})}
finally{
  result.errors=b.errors;result.failures=b.failures
  const by=p=>result.activations.filter(a=>a.path===p).map(a=>a.ms).sort((x,y)=>x-y)
  const stat=a=>a.length?{n:a.length,p50:a[Math.floor(a.length/2)],p90:a[Math.floor(a.length*.9)],max:a.at(-1)}:null
  result.summary={home:stat(by('/')),work:stat(by('/work')),craft:stat(by('/craft')),
    maxInactiveDraws:Math.max(0,...result.dwell.flatMap(d=>Object.values(d.inactive))),
    steadyRafPerSec:Object.fromEntries(['Home','Work','Craft'].map(p=>[p,(result.steadyRaf||[]).filter(s=>s.path===p).map(s=>s.perSec)])),
    rafPerSecIncludingDockTransient:Object.fromEntries(['/','/work','/craft'].map(p=>{const r=result.dwell.filter(d=>d.path===p).map(d=>d.rafPerSec).sort((x,y)=>x-y);return [p,r[Math.floor(r.length/2)]]}))}
  writeFileSync(join(out,`${tag}.json`),JSON.stringify(result,null,2)+'\n')
  console.log(JSON.stringify({summary:result.summary,error:result.error},null,2));await b.close()
}
