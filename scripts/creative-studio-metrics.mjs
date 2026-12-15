import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'
import {worldBrowser} from './world-browser-session.mjs'

// Page-level measurements for Craft, the playground and its exhibits on a
// production server (reported as ranges/medians, never asserted as timings):
//   node scripts/creative-studio-metrics.mjs <base> <label> [--mobile] [--runs=3] [--routes=/craft,/play]
// Each sample is a fresh document with the HTTP cache disabled. Readiness is
// the route's own marker (visual readiness: first artwork/preview/scenery;
// interactive readiness: controls enabled / runtime ready). Long tasks are
// observed for 4 s after readiness; rAF callbacks are counted over 2 s.
const base=process.argv[2]||'http://127.0.0.1:3000',label=process.argv[3]||'run'
const mobile=process.argv.includes('--mobile'),runs=Number((process.argv.find(a=>a.startsWith('--runs='))||'--runs=3').split('=')[1])
const baseline=process.argv.includes('--baseline'),throttled=process.argv.includes('--throttled')
const out=join(process.env.WORLD_ARTIFACT_DIR||'.screenshots/world-preview','creative-studio-metrics');mkdirSync(out,{recursive:true})
const ROUTES=[
 ['/craft','document.querySelectorAll("[data-craft-study] [data-genart=active]").length>0',`document.querySelectorAll("[data-craft-study]").length===${baseline?18:4}`],
 ['/craft/studies','document.querySelectorAll("[data-craft-study] [data-genart=active]").length>0','document.querySelectorAll("[data-craft-study]").length===18'],
 ['/craft/playground','[...document.querySelectorAll("[data-playground-exhibit] img")].slice(0,1).every(i=>i.complete&&i.naturalWidth>0)','document.querySelectorAll("[data-playground-exhibit] a[aria-describedby]").length===5'],
 ['/craft/playground/world','document.querySelector("canvas")?.dataset.sceneryReady==="true"','document.querySelector("[data-world-sandbox]")?.dataset.worldSandbox==="ready"'],
 ['/craft/playground/motion','!!document.querySelector("[data-frame-label]")?.textContent','["playing","paused"].includes(document.querySelector("[data-motion-studio]")?.dataset.motionStudio)'],
 ['/craft/playground/ascii','!!document.querySelector("canvas")','document.querySelector("[data-ascii-exhibit]")?.dataset.asciiExhibit==="running"'],
 ['/craft/playground/generative','document.querySelector("[data-generative-lab] [data-genart]")?.dataset.genart==="active"','!!document.querySelector("[data-generative-lab] canvas")'],
 ['/play','!!document.querySelector("canvas")','!!document.querySelector("canvas")'],
]
const PROBE=`(()=>{window.__m={long:0,longCount:0,raf:0};try{new PerformanceObserver(l=>{for(const e of l.getEntries()){__m.long+=e.duration;__m.longCount++}}).observe({type:'longtask',buffered:true})}catch{}
 const r=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=cb=>{__m.raf++;return r(cb)}})()`
const median=v=>{const s=[...v].sort((a,b)=>a-b);return s.length?s[Math.floor((s.length-1)/2)]:null}
const b=await worldBrowser({width:mobile?390:1440,height:mobile?844:900})
const results={label,base,mobile,runs,throttled,routes:{}}
try{
 results.browser=await b.command('Browser.getVersion',{},false)
 if(throttled){
  await b.command('Emulation.setCPUThrottlingRate',{rate:4})
  await b.command('Network.emulateNetworkConditions',{offline:false,latency:80,downloadThroughput:200000,uploadThroughput:100000})
 }
 await b.command('Emulation.setDeviceMetricsOverride',{width:mobile?390:1440,height:mobile?844:900,deviceScaleFactor:mobile?3:1,mobile})
 await b.command('Network.setCacheDisabled',{cacheDisabled:true})
 await b.command('Page.addScriptToEvaluateOnNewDocument',{source:PROBE})
 const only=process.argv.find(a=>a.startsWith('--routes='))?.split('=')[1].split(',')
 for(const [path,visual,interactive] of ROUTES.filter(([path])=>!only||only.includes(path))){
  const samples=[]
  for(let i=0;i<runs;i++){
   await b.command('Page.navigate',{url:'about:blank'});await sleep(150)
   const t0=Date.now();await b.command('Page.navigate',{url:base+path})
   let visualMs=null,interactiveMs=null
   for(let k=0;k<600&&(visualMs===null||interactiveMs===null);k++){
    const [v,a]=await b.evaluate(`[!!(${visual}),!!(${interactive})]`).catch(()=>[false,false])
    if(v&&visualMs===null)visualMs=Date.now()-t0
    if(a&&interactiveMs===null)interactiveMs=Date.now()-t0
    await sleep(25)
   }
   await b.evaluate(`(__m.long=0,__m.longCount=0)`);await sleep(4000)
   const long=await b.evaluate(`({long:__m.long,count:__m.longCount})`)
   const raf0=await b.evaluate('__m.raf');await sleep(2000);const raf=(await b.evaluate('__m.raf'))-raf0
   const page=await b.evaluate(`(()=>{const r=performance.getEntriesByType('resource'),n=performance.getEntriesByType('navigation')[0]
    const canvases=[...document.querySelectorAll('canvas')]
    return {requests:r.length+1,transfer:r.reduce((s,e)=>s+(e.transferSize||0),0)+(n?.transferSize||0),
     sprite:r.filter(e=>e.name.includes('/sprite-world/')).reduce((s,e)=>s+(e.transferSize||0),0),
     previews:r.filter(e=>e.name.includes('/craft/previews/')).length,
     canvases:canvases.length,backing:canvases.reduce((s,c)=>s+c.width*c.height*4,0),
     artworks:document.querySelectorAll('[data-genart]:not([data-genart=idle])').length,animating:document.querySelectorAll('[data-genart=active]').length}})()`)
   samples.push({visualMs,interactiveMs,longMs:Math.round(long.long),longCount:long.count,rafPerSecond:raf/2,...page})
  }
  const pick=k=>({median:median(samples.map(s=>s[k])),min:Math.min(...samples.map(s=>s[k])),max:Math.max(...samples.map(s=>s[k]))})
  results.routes[path]={samples,summary:Object.fromEntries(['visualMs','interactiveMs','longMs','rafPerSecond','requests','transfer','sprite','canvases','backing','artworks','animating','previews'].map(k=>[k,pick(k)]))}
  const s=results.routes[path].summary
  console.log(`${path.padEnd(30)} visual ${s.visualMs.median}ms  interactive ${s.interactiveMs.median}ms  long ${s.longMs.median}ms  rAF/s ${s.rafPerSecond.median}  req ${s.requests.median}  ${Math.round(s.transfer.median/1024)}KiB (sprites ${Math.round(s.sprite.median/1024)}KiB)  canvases ${s.canvases.median} backing ${(s.backing.median/1048576).toFixed(2)}MiB  art ${s.artworks.median}/${s.animating.median}`)
 }
}finally{
 writeFileSync(join(out,`${label}${mobile?'-mobile':''}${throttled?'-throttled':''}.json`),JSON.stringify(results,null,2)+'\n')
 await b.close()
}
