import assert from 'node:assert/strict'
import {writeFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'
import {worldBrowser} from './world-browser-session.mjs'

// Craft gallery lifecycle measurement. Page-level instrumentation only (no
// application review APIs), so the same script measures the untouched baseline
// and the current build. Usage:
//   node scripts/craft-lifecycle-browser.mjs <base> [label] [--assert] [--mobile]
// Artwork attribution: a "gallery paint" is any 2D draw on an artwork canvas
// inside the gallery; an "artwork frame" is one canvas painted in one animation
// frame. Selectors accept the editorial layout ([data-craft-study]) and the
// earlier masonry (.grid a), so the same script measures either build. The
// gallery's document actor canvas is counted separately (actorFrames).
// rAF counts include every requester on the page; Home is suspended on Craft.
const base=process.argv[2]||'http://127.0.0.1:3000'
const label=process.argv[3]&&!process.argv[3].startsWith('--')?process.argv[3]:'current'
const strict=process.argv.includes('--assert'),mobile=process.argv.includes('--mobile'),quick=process.argv.includes('--quick')
const width=mobile?390:Number(process.env.WORLD_WIDTH||1440),height=mobile?844:Number(process.env.WORLD_HEIGHT||900)
const out=join(process.env.WORLD_ARTIFACT_DIR||'.screenshots/world-preview','craft-lifecycle');mkdirSync(out,{recursive:true})
const tag=`${label}-${mobile?'mobile':'desktop'}`
const CARD='[data-craft-study], .grid a'

const probe=`(()=>{const W=window;if(W.__craft)return;const m=W.__craft={raf:{requested:0,run:0,canceled:0},frame:0,lastT:-1,artFrames:0,
 perCanvas:new Map(),actorFrames:0,contexts:0,createdCanvases:0,widthSets:0,canvases:[],obs:{},longtasks:[],hidden:false,firstGalleryPaint:null,firstInk:null,intervals:null}
const rAF=W.requestAnimationFrame.bind(W),cAF=W.cancelAnimationFrame.bind(W)
W.requestAnimationFrame=function(cb){m.raf.requested++;return rAF(t=>{m.raf.run++;if(t!==m.lastT){m.lastT=t;m.frame++;if(m.intervals)m.intervals.push(t)}cb(t)})}
W.cancelAnimationFrame=function(id){m.raf.canceled++;return cAF(id)}
let ids=0
// __painted: the canvas has drawn content (also before it was attached).
const mark=c=>{if(!c||c.__f===m.frame)return;c.__f=m.frame;c.__painted=true;const g=c.isConnected&&!!c.closest('[data-craft-gallery], .grid');if(!g)return
 if(c.dataset.documentWorld){m.actorFrames++;return}
 c.__id??=++ids;m.artFrames++;m.perCanvas.set(c.__id,(m.perCanvas.get(c.__id)||0)+1);m.firstGalleryPaint??=performance.now()}
const P=CanvasRenderingContext2D.prototype
for(const k of ['fillRect','stroke','drawImage','putImageData']){const f=P[k];P[k]=function(...a){mark(this.canvas);if(k!=='fillRect'&&m.firstInk===null&&this.canvas.isConnected&&!this.canvas.dataset.documentWorld&&this.canvas.closest('[data-craft-gallery], .grid'))m.firstInk=performance.now();return f.apply(this,a)}}
const gc=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(t,...a){if(!this.__ctx){this.__ctx=true;m.contexts++;m.canvases.push(new WeakRef(this))}return gc.call(this,t,...a)}
const wd=Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype,'width');Object.defineProperty(HTMLCanvasElement.prototype,'width',{...wd,set(v){m.widthSets++;wd.set.call(this,v)}})
const ce=Document.prototype.createElement;Document.prototype.createElement=function(n,...a){if(String(n).toLowerCase()==='canvas')m.createdCanvases++;return ce.call(this,n,...a)}
for(const name of ['IntersectionObserver','ResizeObserver','MutationObserver']){const O=W[name],s=m.obs[name]={created:0,targets:0}
 W[name]=class extends O{constructor(...a){super(...a);s.created++;this.__t=new Set()}
  observe(t,...a){if(!this.__t.has(t)){this.__t.add(t);s.targets++}return super.observe(t,...a)}
  unobserve(t){if(this.__t.delete(t))s.targets--;return super.unobserve(t)}
  disconnect(){s.targets-=this.__t.size;this.__t.clear();return super.disconnect()}}}
Object.defineProperty(Document.prototype,'hidden',{configurable:true,get:()=>m.hidden})
Object.defineProperty(Document.prototype,'visibilityState',{configurable:true,get:()=>m.hidden?'hidden':'visible'})
try{new PerformanceObserver(l=>{for(const e of l.getEntries())m.longtasks.push({t:e.startTime,d:e.duration})}).observe({type:'longtask',buffered:true})}catch{}
})()`

const b=await worldBrowser({width,height,mobile})
await b.command('Page.addScriptToEvaluateOnNewDocument',{source:probe})
await b.command('Performance.enable')
const page=e=>b.evaluate(e)
async function metrics(gc=false){if(gc)await b.command('HeapProfiler.collectGarbage');const {metrics}=await b.command('Performance.getMetrics');const v=n=>metrics.find(x=>x.name===n)?.value
 return {task:v('TaskDuration'),script:v('ScriptDuration'),heapMB:+(v('JSHeapUsedSize')/1048576).toFixed(2),listeners:v('JSEventListeners'),nodes:v('Nodes')}}
// Snapshot of page-visible artwork resources.
const STATE=`(()=>{const m=window.__craft,cards=[...document.querySelectorAll('${CARD}')],vh=innerHeight
 const canv=m.canvases.map(r=>r.deref()).filter(Boolean),live=canv.filter(c=>c.width*c.height>1)
 const vis=cards.filter(a=>{const r=a.getBoundingClientRect();return r.bottom>0&&r.top<vh})
 const visCanvas=vis.map(a=>a.querySelector('canvas'))
 return {path:location.pathname,cards:cards.length,mountedCanvases:document.querySelectorAll('[data-craft-study] canvas, .grid canvas').length,
  initializedCanvases:[...document.querySelectorAll('[data-craft-study] canvas, .grid canvas')].filter(c=>c.__ctx&&c.width*c.height>1).length,
  liveContexts:live.length,backingMB:+(live.reduce((s,c)=>s+c.width*c.height*4,0)/1048576).toFixed(2),
  detachedBackingMB:+(live.filter(c=>!c.isConnected).reduce((s,c)=>s+c.width*c.height*4,0)/1048576).toFixed(2),
  visible:vis.length,nearWindow:cards.filter(a=>{const r=a.getBoundingClientRect();return r.bottom>-vh*.75&&r.top<vh*1.75}).length,activeWindow:cards.filter(a=>{const r=a.getBoundingClientRect();return r.bottom>-80&&r.top<vh+80}).length,visibleUnpainted:visCanvas.filter(c=>!c||!c.__painted||c.width<=1).length,
  contexts:m.contexts,createdCanvases:m.createdCanvases,widthSets:m.widthSets,raf:{...m.raf},artFrames:m.artFrames,actorFrames:m.actorFrames,frame:m.frame,
  obs:JSON.parse(JSON.stringify(m.obs)),longtasks:m.longtasks.length,longtaskMs:Math.round(m.longtasks.reduce((s,l)=>s+l.d,0)),
  firstGalleryPaint:m.firstGalleryPaint,now:performance.now(),genart:[...document.querySelectorAll('[data-craft-study] [data-genart], .grid [data-genart]')].reduce((o,e)=>(o[e.dataset.genart]=(o[e.dataset.genart]||0)+1,o),{})}})()`
const state=()=>page(STATE)
async function sample(ms,name){
 const s0=await state(),m0=await metrics();await sleep(ms);const s1=await state(),m1=await metrics()
 const wall=(s1.now-s0.now)/1000
 return {name,seconds:+wall.toFixed(2),rafPerSec:+((s1.raf.run-s0.raf.run)/wall).toFixed(1),rafRequestsPerSec:+((s1.raf.requested-s0.raf.requested)/wall).toFixed(1),
  framesPerSec:+((s1.frame-s0.frame)/wall).toFixed(1),artFramesPerSec:+((s1.artFrames-s0.artFrames)/wall).toFixed(1),actorFramesPerSec:+((s1.actorFrames-s0.actorFrames)/wall).toFixed(1),
  cpuPercent:+(100*(m1.task-m0.task)/wall).toFixed(1),scriptPercent:+(100*(m1.script-m0.script)/wall).toFixed(1),
  longtasks:s1.longtasks-s0.longtasks,longtaskMs:s1.longtaskMs-s0.longtaskMs,end:s1}
}
const dock=label=>page(`document.querySelector('#footer button[aria-label="${label}"]').click()`)
async function go(name){const path=name==='Craft'?'/craft/studies':name==='Home'?'/':'/'+name.toLowerCase();const t=await page('(window.__craft.firstGalleryPaint=null,performance.now())');if(name==='Craft')await page(`window.next.router.push('/craft/studies')`);else await dock(name);await b.waitFor(`location.pathname===${JSON.stringify(path)}`,20000);return t}
// Ink fraction of visible artwork right after a revisit (before regrowth): a
// retained or restored frame shows ink immediately; a restart shows background.
const INK=`(()=>{const vh=innerHeight;return [...document.querySelectorAll('${CARD}')].filter(a=>{const r=a.getBoundingClientRect();return r.top>=0&&r.bottom<=vh}).map(a=>{const c=a.querySelector('canvas');if(!c||c.width<=1)return 0
 const x=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let ink=0;for(let i=0;i<x.length;i+=16)if(x[i]<200)ink++;return +(ink/(x.length/16)).toFixed(4)})})()`

// Fully visible cards that already show a sized canvas (retained artwork in place).
// `shown` also counts partially visible studies: a large featured study may
// never fit the viewport entirely, and must still be present on a revisit.
const PRESENT=`(()=>{const vh=innerHeight,cards=[...document.querySelectorAll('${CARD}')],has=a=>{const c=a.querySelector('canvas');return !!c&&c.width>1}
 const v=cards.filter(a=>{const r=a.getBoundingClientRect();return r.top>=0&&r.bottom<=vh}),s=cards.filter(a=>{const r=a.querySelector('canvas, [data-genart]')?.getBoundingClientRect()??a.getBoundingClientRect();return r.bottom>0&&r.top<vh})
 return {visible:v.length,present:v.filter(has).length,shown:s.length,shownPresent:s.filter(has).length}})()`
const result={label,viewport:{width,height,mobile},base}
// 1. Cold load
await b.command('Page.navigate',{url:base+'/craft/studies'})
await b.waitFor(`document.querySelectorAll('${CARD}').length===18&&window.__craft.firstGalleryPaint!==null`,30000)
const nav=await page(`performance.getEntriesByType('navigation')[0]?.domContentLoadedEventEnd`)
await b.waitFor(`window.__craft.firstInk!==null`,30000)
result.cold={firstGalleryPaintMs:Math.round(await page('window.__craft.firstGalleryPaint')),firstInkStrokeMs:Math.round(await page('window.__craft.firstInk')),domContentLoadedMs:Math.round(nav)}
await sleep(500);result.cold.after500ms=await state()
await sleep(2500);result.cold.settled=await state();result.cold.metrics=await metrics(true)
await b.screenshot(join(out,`${tag}-cold.png`))
// 2. Steady top
result.steadyTop=await sample(4000,'steady-top')
// 3. Hidden document
await page(`window.__craft.hidden=true;document.dispatchEvent(new Event('visibilitychange'))`)
await sleep(300);result.hidden=await sample(3000,'hidden')
await page(`window.__craft.hidden=false;document.dispatchEvent(new Event('visibilitychange'))`)
await sleep(500)
if(quick){console.log(JSON.stringify({tag,coldFirstPaint:result.cold.firstGalleryPaintMs,steadyTop:{...result.steadyTop,end:undefined},hidden:{raf:result.hidden.rafPerSec}},null,0));await b.close();process.exit(0)}
// 4. Rapid scroll to the bottom and back, sampling for unpainted visible cards
await page(`window.__craft.intervals=[]`)
const s0=await state(),m0=await metrics()
const blank=[];const maxY=await page('document.documentElement.scrollHeight-innerHeight')
for(const dir of [1,-1])for(let i=0;i<=24;i++){const y=dir>0?maxY*i/24:maxY*(24-i)/24;await page(`scrollTo(0,${y})`);await sleep(60);blank.push((await state()).visibleUnpainted)}
const s1=await state(),m1=await metrics(),iv=await page(`(()=>{const t=window.__craft.intervals;window.__craft.intervals=null;return t.slice(1).map((v,i)=>v-t[i]).sort((a,b)=>a-b)})()`)
const pct=p=>+(iv[Math.min(iv.length-1,Math.floor(iv.length*p))]||0).toFixed(1)
result.scroll={seconds:+((s1.now-s0.now)/1000).toFixed(2),frameIntervalP50:pct(.5),frameIntervalP95:pct(.95),frameIntervalMax:pct(1),
 longtasks:s1.longtasks-s0.longtasks,longtaskMs:s1.longtaskMs-s0.longtaskMs,cpuPercent:+(100*(m1.task-m0.task)/((s1.now-s0.now)/1000)).toFixed(1),
 visibleUnpaintedSamples:blank.filter(Boolean).length,visibleUnpaintedMax:Math.max(...blank),contextsCreated:s1.contexts-s0.contexts}
// 5. Bottom steady
await page(`scrollTo(0,${maxY})`);await sleep(800);result.steadyBottom=await sample(3000,'steady-bottom')
await page('scrollTo(0,0)');await sleep(800)
// 6. Craft → Work → Craft, repeated; Home → Craft → Home
const revisits=[]
for(let i=0;i<3;i++){
 await go('Work');await sleep(800);const away=await sample(2000,'work')
 const s=await state(),t=await go('Craft')
 await b.waitFor(`document.querySelectorAll('${CARD}').length===18`,20000)
 const presentNow=await page(PRESENT),inkNow=await page(INK);await sleep(200);const ink200=await page(INK)
 await b.waitFor(`window.__craft.firstGalleryPaint>${t}`,20000).catch(()=>{})
 const first=await page('window.__craft.firstGalleryPaint');await sleep(1500);const e=await state()
 revisits.push({awayArtFramesPerSec:away.artFramesPerSec,awayActorFramesPerSec:away.actorFramesPerSec,awayRafPerSec:away.rafPerSec,awayCpuPercent:away.cpuPercent,firstPaintAfterClickMs:Math.round(first-t),
  presentImmediate:presentNow,inkImmediate:inkNow,ink200ms:ink200,contextsCreated:e.contexts-s.contexts,canvasesCreated:e.createdCanvases-s.createdCanvases,widthSets:e.widthSets-s.widthSets})
}
await b.screenshot(join(out,`${tag}-revisit.png`))
result.revisits=revisits
await go('Home');await sleep(1500);result.home=await sample(2500,'home-while-craft-left');result.home.metrics=await metrics(true)
const tc=await go('Craft');await b.waitFor(`document.querySelectorAll('${CARD}').length===18`,20000);result.homeToCraftPresent=await page(PRESENT);result.homeToCraftInk=await page(INK)
await sleep(1500);await go('Home');await sleep(1000);await go('Craft');await sleep(1500)
// 7. Repeated navigation growth
const cyc0=await metrics(true),st0=await state()
for(let i=0;i<6;i++){await go('Work');await sleep(400);await go('Craft');await sleep(900)}
await sleep(1000);const cyc1=await metrics(true),st1=await state()
result.cycles={heapMB:[cyc0.heapMB,cyc1.heapMB],listeners:[cyc0.listeners,cyc1.listeners],nodes:[cyc0.nodes,cyc1.nodes],liveContexts:[st0.liveContexts,st1.liveContexts],
 backingMB:[st0.backingMB,st1.backingMB],observerTargets:[st0.obs,st1.obs]}
// 8. Repeated reseeding of one visible card
const r0=await state()
for(let i=0;i<12;i++){await page(`(document.querySelector('[data-craft-study] [data-genart], .grid a [data-genart]')||document.querySelector('[data-craft-study] canvas, .grid a canvas').parentElement).click()`);await sleep(120)}
await sleep(1500);const rs=await sample(2000,'after-reseed');await metrics(true);const r1=await state()
result.reseed={liveContexts:[r0.liveContexts,r1.liveContexts],backingMB:[r0.backingMB,r1.backingMB],rafPerSec:rs.rafPerSec,artFramesPerSec:rs.artFramesPerSec,framesPerSec:rs.framesPerSec}
// 9. Resize: column change (3→2) and back, and a same-column width change
const rz0=await state()
for(const w of mobile?[430,390]:[900,1440,1300,1440]){await b.command('Emulation.setDeviceMetricsOverride',{width:w,height,deviceScaleFactor:1,mobile});await sleep(700)}
await sleep(800);const rz1=await state()
result.resize={widthSets:rz1.widthSets-rz0.widthSets,contextsCreated:rz1.contexts-rz0.contexts,visibleUnpainted:rz1.visibleUnpainted,liveContexts:rz1.liveContexts,backingMB:rz1.backingMB}
result.final={state:await state(),metrics:await metrics(true)}
// 10. Leaving Craft must not retain its DOM. After GC, every live gallery card
// anchor is enumerated from the heap (CDP queryObjects); none may be detached.
// Retained artwork canvases (and the shared scratch canvas) are detached by design.
await go('Work');await sleep(1500);await metrics(true);await metrics(true)
const proto=await b.command('Runtime.evaluate',{expression:'HTMLAnchorElement.prototype'})
const found=await b.command('Runtime.queryObjects',{prototypeObjectId:proto.result.objectId})
const count=await b.command('Runtime.callFunctionOn',{objectId:found.objects.objectId,returnByValue:true,
 functionDeclaration:'function(){return {detachedCards:this.filter(a=>!a.isConnected&&(a.getAttribute("href")||"").startsWith("/craft/")).length,all:this.length}}'})
const retainedCanvases=await page(`window.__craft.canvases.map(r=>r.deref()).filter(c=>c&&!c.isConnected&&c.width>1).length`)
result.leaveCraft={...count.result.value,retainedDetachedCanvases:retainedCanvases}
result.errors=b.errors.slice(0,5);result.failures=b.failures.slice(0,5)
writeFileSync(join(out,`${tag}.json`),JSON.stringify(result,null,1))
const s=result
console.log(JSON.stringify({tag,coldFirstPaint:s.cold.firstGalleryPaintMs,cold:{init:s.cold.settled.initializedCanvases,contexts:s.cold.settled.contexts,canvases:s.cold.settled.createdCanvases,widthSets:s.cold.settled.widthSets,backingMB:s.cold.settled.backingMB,obs:s.cold.settled.obs,heapMB:s.cold.metrics.heapMB},
 steadyTop:{raf:s.steadyTop.rafPerSec,frames:s.steadyTop.framesPerSec,art:s.steadyTop.artFramesPerSec,actor:s.steadyTop.actorFramesPerSec,cpu:s.steadyTop.cpuPercent,visible:s.steadyTop.end.visible},
 hidden:{raf:s.hidden.rafPerSec,art:s.hidden.artFramesPerSec,actor:s.hidden.actorFramesPerSec,cpu:s.hidden.cpuPercent},scroll:s.scroll,
 steadyBottom:{raf:s.steadyBottom.rafPerSec,art:s.steadyBottom.artFramesPerSec,cpu:s.steadyBottom.cpuPercent},
 revisits:s.revisits,home:{raf:s.home.rafPerSec,art:s.home.artFramesPerSec,cpu:s.home.cpuPercent},homeToCraftInk:s.homeToCraftInk,
 cycles:s.cycles,reseed:s.reseed,leaveCraft:s.leaveCraft,resize:s.resize,errors:s.errors.length,failures:s.failures},null,1))
await b.close()

if(strict){
 assert.equal(s.errors.length,0,'page errors')
 assert.equal(s.hidden.artFramesPerSec,0,'hidden document paints artwork')
 assert.equal(s.hidden.actorFramesPerSec||0,0,'hidden document paints the Craft actor')
 assert.ok(s.hidden.rafPerSec<=1,`hidden document schedules recurring frames (${s.hidden.rafPerSec}/s)`)
 for(const r of s.revisits)assert.equal(r.awayArtFramesPerSec,0,'artwork paints while Craft is not active')
 for(const r of s.revisits)assert.equal(r.awayActorFramesPerSec||0,0,'the Craft actor paints while Craft is not active')
 assert.equal(s.home.artFramesPerSec,0,'artwork paints on Home')
 // Only visible artwork animates: art frames per second bounded by visible cards × frame rate.
 assert.ok(s.steadyTop.artFramesPerSec<=s.steadyTop.end.activeWindow*s.steadyTop.framesPerSec*1.05+1,'offscreen artwork paints')
 assert.ok(s.steadyBottom.artFramesPerSec<=s.steadyBottom.end.activeWindow*s.steadyBottom.framesPerSec*1.05+1,'offscreen artwork paints at bottom')
 // One shared gallery loop: callbacks per frame stay O(1), not O(artworks).
 assert.ok(s.steadyTop.rafPerSec<=s.steadyTop.framesPerSec*2+1,`recurring callbacks per frame (${s.steadyTop.rafPerSec}/${s.steadyTop.framesPerSec})`)
 assert.ok(s.steadyBottom.rafPerSec<=s.steadyBottom.framesPerSec*2+1,'recurring callbacks per frame at bottom')
 // Lazy initialization: distant cards are not initialized on cold load.
 // (near window = viewport ± 75% height; on a 900 px desktop the whole 18-card gallery is near)
 assert.ok(s.cold.after500ms.initializedCanvases<=s.cold.after500ms.nearWindow,'distant artwork initialized on cold load')
 if(mobile)assert.ok(s.cold.after500ms.initializedCanvases<18,'every artwork initialized on cold mobile load')
 assert.equal(s.scroll.visibleUnpaintedMax,0,'visible blank card during scroll')
 // Bounded retention after repeated visits and reseeding.
 assert.ok(s.cycles.backingMB[1]<=s.cycles.backingMB[0]+1,'canvas backing stores grow across visits')
 assert.ok(s.cycles.liveContexts[1]<=s.cycles.liveContexts[0]+2,'live canvases grow across visits')
 assert.ok(s.reseed.liveContexts[1]<=s.reseed.liveContexts[0]+1,'reseeding retains canvases')
 assert.ok(s.reseed.rafPerSec<=s.reseed.framesPerSec*2+1,'reseeding duplicates loops')
 assert.equal(s.resize.visibleUnpainted,0,'visible blank card after resize')
 assert.equal(s.leaveCraft.detachedCards,0,'detached Craft cards retained after leaving Craft')
 // Warm revisits show retained artwork immediately for every fully visible card.
 for(const r of [...s.revisits.map(r=>r.presentImmediate),s.homeToCraftPresent])assert.equal(r.present,r.visible,`revisit shows ${r.present}/${r.visible} visible artworks immediately`)
 for(const r of [...s.revisits.map(r=>r.presentImmediate),s.homeToCraftPresent])assert.equal(r.shownPresent,r.shown,`revisit shows ${r.shownPresent}/${r.shown} partly visible artworks immediately`)
 assert.ok(s.revisits.every(r=>r.presentImmediate.shown>0),'a revisit lands with at least one artwork in view')
 console.log('craft lifecycle assertions passed')
}
