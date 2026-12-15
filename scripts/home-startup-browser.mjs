import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { worldBrowser } from './world-browser-session.mjs'

// Same page-level probes run against the untouched and candidate builds. Times
// are navigation-relative, sampled at frame boundaries, not readiness promises.
const base=process.argv[2], label=process.argv[3]||'candidate'
if(!base)throw Error('Usage: home-startup-browser.mjs <production URL> <label>')
const out=join(process.env.WORLD_ARTIFACT_DIR||'.screenshots/world-preview/home-startup',label)
mkdirSync(out,{recursive:true})
const probe=`(()=>{
 const r=window.__startup={shell:null,clock:null,control:null,interactive:null,first:null,complete:null,runtime:null,andy:null,cls:0,lcp:0,longTasks:[],decodes:[],fetches:[],phases:[]};
 for(const type of ['largest-contentful-paint','layout-shift','longtask'])try{new PerformanceObserver(list=>{for(const e of list.getEntries()){
   if(type==='layout-shift'&&!e.hadRecentInput)r.cls+=e.value;
   if(type==='largest-contentful-paint')r.lcp=e.startTime;
   if(type==='longtask')r.longTasks.push({start:e.startTime,duration:e.duration});
 }}).observe({type,buffered:true})}catch{}
 const decode=HTMLImageElement.prototype.decode;HTMLImageElement.prototype.decode=function(){const start=performance.now();return decode.call(this).then(v=>{r.decodes.push({url:this.src,start,end:performance.now()});return v})};
 const fetch=window.fetch;window.fetch=function(...args){const start=performance.now();return fetch.apply(this,args).then(v=>{if(String(args[0]).includes('/sprite-world/'))r.fetches.push({url:String(args[0]),start,end:performance.now()});return v})};
 function frame(){
   const now=performance.now(),copy=document.querySelector('p[class*="copy"]'),clock=document.querySelector('header time'),control=document.querySelector('[aria-controls="world-scene-options"]'),canvas=document.querySelector('canvas[data-world-audio-interaction]');
   if(copy?.getBoundingClientRect().width)r.shell??=now;
   if(clock&&/\\d/.test(clock.textContent))r.clock??=now;
   if(control?.getBoundingClientRect().width){r.control??=now;if(control.onclick&&!control.disabled)r.interactive??=now}
   if(canvas?.dataset.phase){r.runtime??=now;const p=canvas.dataset.phase;if(r.phases.at(-1)?.phase!==p)r.phases.push({phase:p,time:now});if(p==='andyEntering')r.andy??=now}
   if(canvas?.width&&(canvas.dataset.phase||canvas.dataset.sceneryReady==='true')){
     if(r.first===null){const g=canvas.getContext('2d'),y=Math.max(0,Math.floor(canvas.height*.55)),pixels=g.getImageData(0,y,canvas.width,canvas.height-y).data;let ink=0;for(let i=3;i<pixels.length;i+=48)if(pixels[i]>16)ink++;if(ink>50)r.first=now}
     if(canvas.dataset.revealing==='false'&&r.first!==null)r.complete??=now;
   }
   if(!r.andy&&now<60000)requestAnimationFrame(frame);
 }
 requestAnimationFrame(frame);
})()`
const scenarios=[
 {name:'desktop',width:1440,height:900},
 {name:'desktop-throttled',width:1440,height:900,slow:true},
 {name:'mobile',width:390,height:844,dpr:2,mobile:true},
 {name:'mobile-throttled',width:390,height:844,dpr:2,mobile:true,slow:true},
 {name:'alpine',width:1440,height:900,scene:'alpine'},
 {name:'reduced',width:1440,height:900,reduced:true},
 {name:'work-first',width:1440,height:900,workFirst:true},
]
const results=[]
for(const scenario of scenarios.filter(s=>!process.env.STARTUP_SCENARIOS||process.env.STARTUP_SCENARIOS.split(',').includes(s.name)))for(let repeat=0;repeat<3;repeat++){
 const b=await worldBrowser({...scenario,consoleErrors:true})
 const dir=join(out,`${scenario.name}-${repeat}`);mkdirSync(dir,{recursive:true})
 const frames=[]
 try{
   await b.command('Network.clearBrowserCache')
   if(scenario.slow){await b.command('Network.emulateNetworkConditions',{offline:false,latency:80,downloadThroughput:200000,uploadThroughput:100000});await b.command('Emulation.setCPUThrottlingRate',{rate:4})}
   if(scenario.reduced)await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]})
   await b.command('Page.addScriptToEvaluateOnNewDocument',{source:probe})
   if(scenario.scene)await b.command('Page.addScriptToEvaluateOnNewDocument',{source:`localStorage.setItem('sack.world-preview.coastal-default.v1','1');const s=JSON.parse(localStorage.getItem('sack.world-preview.scene.v1')||'null');if(s){s.settings.scene='alpine';localStorage.setItem('sack.world-preview.scene.v1',JSON.stringify(s))}`})
   // Saved alpine is seeded through the actual selector, then a cold reload.
   if(scenario.scene){await b.command('Page.navigate',{url:base+'/'});await b.waitFor(`document.querySelector('canvas[data-phase]')?.dataset.revealing==='false'`,60000);await b.evaluate(`document.querySelector('[aria-controls="world-scene-options"]').click();document.querySelector('[aria-label="alpine scene"]').click()`);await b.waitFor(`document.querySelector('canvas[data-phase]')?.dataset.scene==='alpine'&&!document.querySelector('canvas[data-phase]')?.dataset.destination`,30000);await b.evaluate('sessionStorage.clear()');await b.command('Network.clearBrowserCache')}
   if(repeat===0){b.onEvent(e=>{if(e.method==='Page.screencastFrame'){const {data,metadata,sessionId}=e.params;const file=`frame-${String(frames.length).padStart(4,'0')}.jpg`;writeFileSync(join(dir,file),Buffer.from(data,'base64'));frames.push({file,timestamp:metadata.timestamp});void b.command('Page.screencastFrameAck',{sessionId}).catch(()=>{})}});await b.command('Page.startScreencast',{format:'jpeg',quality:75,maxWidth:scenario.width,maxHeight:scenario.height,everyNthFrame:1})}
   await b.command('Page.navigate',{url:base+(scenario.workFirst?'/work':'/')})
   if(scenario.workFirst){await b.waitFor(`document.querySelector('#footer button[aria-label="Home"]')?.onclick`,30000);await b.evaluate(`window.__homeClick=performance.now();document.querySelector('#footer button[aria-label="Home"]').click()`)}
   await b.waitFor('window.__startup?.complete>0',60000)
   if(!scenario.reduced)await b.waitFor('window.__startup?.andy>0',60000)
   await b.screenshot(join(dir,'established.png'))
   const read=()=>b.evaluate(`({...window.__startup,homeClick:window.__homeClick,paint:performance.getEntriesByType('paint').map(e=>({name:e.name,time:e.startTime})),navigation:performance.getEntriesByType('navigation').map(e=>({ttfb:e.responseStart,dom:e.domContentLoadedEventEnd})),resources:performance.getEntriesByType('resource').map(e=>({url:e.name,start:e.startTime,end:e.responseEnd,transfer:e.transferSize,encoded:e.encodedBodySize,type:e.initiatorType})),scene:document.querySelector('canvas[data-phase]')?.dataset.scene})`)
   const result={scenario:scenario.name,repeat,...await read()}
   if(repeat===0){await b.command('Page.stopScreencast');writeFileSync(join(dir,'frames.json'),JSON.stringify(frames,null,2))}
   if(scenario.name==='desktop'){
     await b.reload();await b.waitFor('window.__startup?.complete>0',60000);result.warm=await read()
     await b.evaluate(`document.querySelector('#footer button[aria-label="Work"]').click()`);await b.waitFor(`location.pathname==='/work'`,30000);await sleep(300)
     await b.evaluate(`window.__returnStart=performance.now();window.__returned=null;const c=document.querySelector('canvas[data-phase]');function check(){if(!c.closest('[hidden]')&&c.width>0){window.__returned=performance.now()-window.__returnStart;return}requestAnimationFrame(check)}requestAnimationFrame(check);document.querySelector('#footer button[aria-label="Home"]').click()`)
     await b.waitFor('window.__returned>0');result.retained=await b.evaluate('window.__returned')
   }
   result.errors=b.errors;result.failures=b.failures;results.push(result)
   console.log(label,scenario.name,repeat,JSON.stringify({shell:result.shell,clock:result.clock,control:result.control,first:result.first,complete:result.complete,runtime:result.runtime,retained:result.retained}))
 }catch(error){results.push({scenario:scenario.name,repeat,error:String(error.stack||error),errors:b.errors,failures:b.failures});process.exitCode=1}
 finally{await b.close();writeFileSync(join(out,'results.json'),JSON.stringify(results,null,2)+'\n')}
}
