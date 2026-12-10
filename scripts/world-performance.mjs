// Production Chromium measurements, not a synthetic FPS benchmark.
// node scripts/world-performance.mjs http://127.0.0.1:3015 before
import {spawn,execFileSync} from 'node:child_process'
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'
import assert from 'node:assert/strict'

const base=process.argv[2]||'http://127.0.0.1:3015',label=process.argv[3]||'sample'
const output=join(process.cwd(),'.screenshots/world-preview/performance');mkdirSync(output,{recursive:true})
const profile=mkdtempSync(join(tmpdir(),'sack-perf-')),port=9393
const chrome=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',[
  '--headless=new','--no-first-run','--no-default-browser-check','--disable-gpu','--hide-scrollbars',
  `--remote-debugging-port=${port}`,`--user-data-dir=${profile}`,'about:blank'],{stdio:'ignore'})
let socket,sessionId,sequence=0,trace=[],traceDone,requests=[],errors=[]
const pending=new Map()
function command(method,params={},attached=true){return new Promise((resolve,reject)=>{
  const id=++sequence,timer=setTimeout(()=>{pending.delete(id);reject(Error('CDP timeout: '+method))},30000)
  pending.set(id,{resolve:value=>{clearTimeout(timer);resolve(value)},reject:error=>{clearTimeout(timer);reject(error)}})
  socket.send(JSON.stringify({id,method,params,...(attached&&sessionId?{sessionId}:{})}))
})}
async function evaluate(expression){const r=await command('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value}
async function waitFor(expression,timeout=20000){const start=Date.now();while(Date.now()-start<timeout){if(await evaluate(expression))return;await sleep(80)}throw Error('Timed out '+expression)}
const quantile=(a,q)=>a.length?[...a].sort((a,b)=>a-b)[Math.min(a.length-1,Math.floor(a.length*q))]:0
const stats=a=>({count:a.length,mean:a.length?a.reduce((a,b)=>a+b,0)/a.length:0,p50:quantile(a,.5),p95:quantile(a,.95),max:a.length?Math.max(...a):0})
async function metrics(){const r=await command('Performance.getMetrics');return Object.fromEntries(r.metrics.map(m=>[m.name,m.value]))}
async function processes(){return (await command('SystemInfo.getProcessInfo',{},false)).processInfo}
function rss(processes){try{return execFileSync('ps',['-o','rss=','-p',processes.map(p=>p.id).join(',')],{encoding:'utf8'}).trim().split(/\s+/).reduce((n,v)=>n+Number(v)*1024,0)}catch{return null}}
const selector=`document.querySelector('canvas[data-document-world],canvas[data-editing]')`
const ready=`(()=>{const c=${selector};return c?(c.dataset.documentWorld?c.dataset.ready==='true'&&c.dataset.actor:c.dataset.phase&&c.dataset.phase!=='waitingForAssets'):location.pathname==='/craft'&&document.readyState==='complete'&&document.querySelectorAll('canvas').length===18})()`
try{
  let connection
  for(let i=0;i<100;i++){try{connection=await(await fetch(`http://127.0.0.1:${port}/json/version`)).json();break}catch{await sleep(100)}}
  assert.ok(connection?.webSocketDebuggerUrl)
  socket=new WebSocket(connection.webSocketDebuggerUrl);await new Promise((r,j)=>{socket.onopen=r;socket.onerror=j})
  socket.onmessage=event=>{const m=JSON.parse(event.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);if(p)m.error?p.reject(Error(JSON.stringify(m.error))):p.resolve(m.result)}
    else if(m.method==='Network.responseReceived')requests.push({...m.params.response,requestId:m.params.requestId,type:m.params.type,bytes:0})
    else if(m.method==='Network.loadingFinished'){const r=requests.findLast(r=>r.requestId===m.params.requestId);if(r)r.bytes=m.params.encodedDataLength}
    else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails)
    else if(m.method==='Tracing.dataCollected')trace.push(...m.params.value)
    else if(m.method==='Tracing.tracingComplete')traceDone?.()
  }
  const {targetId}=await command('Target.createTarget',{url:'about:blank'},false)
  ;({sessionId}=await command('Target.attachToTarget',{targetId,flatten:true},false))
  await command('Page.enable');await command('Runtime.enable');await command('Network.enable');await command('Performance.enable')
  await command('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false})
  await command('Page.addScriptToEvaluateOnNewDocument',{source:`(()=>{
    const p=window.__perf={calls:[],decodes:[],images:[],blanks:[],frames:0,armed:false,ready:null};
    const decode=HTMLImageElement.prototype.decode;
    HTMLImageElement.prototype.decode=function(){const start=performance.now(),url=this.src;return decode.call(this).then(v=>{const end=performance.now(),resource=performance.getEntriesByName(url).at(-1);p.decodes.push({url,start,end,waitMs:end-start,postTransferMs:resource?Math.max(0,end-resource.responseEnd):null,width:this.naturalWidth,height:this.naturalHeight});p.images.push(new WeakRef(this));return v})};
    const request=requestAnimationFrame.bind(window),cancel=cancelAnimationFrame.bind(window),frames=new Set();p.pending=frames;
    window.requestAnimationFrame=fn=>{let id=request(t=>{frames.delete(id);const start=performance.now();fn(t);if(p.armed)p.calls.push({at:t,ms:performance.now()-start})});frames.add(id);return id};
    window.cancelAnimationFrame=id=>{frames.delete(id);cancel(id)};
    const clear=CanvasRenderingContext2D.prototype.clearRect,draw=CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.clearRect=function(...a){if(this.canvas.matches('[data-document-world]')){const c=this.canvas;c.__blankAt=performance.now();queueMicrotask(()=>{if(c.__blankAt!==null&&p.armed)p.blanks.push({at:c.__blankAt,duration:null})})}return clear.apply(this,a)};
    CanvasRenderingContext2D.prototype.drawImage=function(...a){if(this.canvas.matches('[data-document-world],[data-editing]')){if(p.armed)p.frames++;const last=p.blanks.at(-1);if(last&&last.duration===null)last.duration=performance.now()-last.at;this.canvas.__blankAt=null}return draw.apply(this,a)};
    const observer=new MutationObserver(()=>{const c=document.querySelector('canvas[data-document-world],canvas[data-editing]');if(p.ready===null&&c&&(c.dataset.actor||c.dataset.phase&&c.dataset.phase!=='waitingForAssets'))p.ready=performance.now()});observer.observe(document,{subtree:true,attributes:true,attributeFilter:['data-actor','data-phase']});
  })()`})
  const cold=[],sceneSwitches=[],transitionsOnly=process.argv.includes('--transitions-only'),lifecycleOnly=process.argv.includes('--lifecycle-only'),homeControl=process.argv.includes('--home-control'),craftControl=process.argv.includes('--craft-control')
  for(const route of (transitionsOnly||lifecycleOnly?[]:homeControl?['/']:craftControl?['/craft']:['/','/work','/craft']))for(let repeat=0;repeat<(homeControl?6:craftControl?4:2);repeat++){
    await command('Network.setCacheDisabled',{cacheDisabled:true});requests=[];trace=[]
    await command('Tracing.start',{categories:'devtools.timeline,disabled-by-default-devtools.timeline',transferMode:'ReportEvents'},false)
    const endpoint=homeControl&&repeat%2===0?'http://127.0.0.1:3015':base
    await command('Page.navigate',{url:endpoint+route});await waitFor(ready);await sleep(200)
    let traceTimer
    try{
      const complete=new Promise((resolve,reject)=>{traceDone=resolve;traceTimer=setTimeout(()=>reject(Error('Timed out completing image decode trace')),30000)})
      await Promise.all([command('Tracing.end',{},false),complete])
    }finally{clearTimeout(traceTimer);traceDone=null}
    const startup=await evaluate(`({readyMs:__perf.ready??performance.now(),decodes:__perf.decodes,resources:performance.getEntriesByType('resource').map(r=>({url:r.name,bytes:r.transferSize,encoded:r.encodedBodySize,decoded:r.decodedBodySize,type:r.initiatorType}))})`)
    const network=requests.map(r=>({url:r.url.replace(base,''),type:r.type,bytes:r.bytes,status:r.status}))
    const decodeTasks=trace.filter(e=>e.ph==='X'&&/decode.*image|image.*decode/i.test(e.name))
    await sleep(route==='/'?5000:700)
    const worldSuspended=craftControl&&repeat%2===1
    if(worldSuspended)await evaluate(`(()=>{const canvas=document.querySelector('[data-document-world]');if(!canvas)throw Error('--craft-control requires the deferred gallery integration');const container=canvas.parentElement,rect=container.getBoundingClientRect();container.getBoundingClientRect=()=>({...rect.toJSON(),top:-1000000,bottom:-1000000+rect.height});dispatchEvent(new Event('scroll'))})()`)

    await evaluate('__perf.calls=[];__perf.blanks=[];__perf.frames=0;__perf.armed=true')
    const before=await metrics(),p0=await processes(),start=Date.now();await sleep(4000)
    const after=await metrics(),p1=await processes(),wall=(Date.now()-start)/1000
    const rendering=await evaluate(`({calls:__perf.calls,draws:__perf.frames,blanks:__perf.blanks,canvases:document.querySelectorAll('canvas').length,heap:performance.memory?.usedJSHeapSize})`)
    const intervals=[];for(let i=1;i<rendering.calls.length;i++){const dt=rendering.calls[i].at-rendering.calls[i-1].at;if(dt>0)intervals.push(dt)}
    const cpu=p1.map(p=>({...p,seconds:Math.max(0,p.cpuTime-(p0.find(v=>v.id===p.id)?.cpuTime??p.cpuTime))}))
    cold.push({route,repeat,endpoint,worldSuspended,startup:{...startup,requests:network.length,transferredBytes:network.reduce((s,r)=>s+r.bytes,0),spriteRequests:network.filter(r=>r.url.startsWith('/sprite-world/')).length,decodeTaskMs:decodeTasks.reduce((s,e)=>s+e.dur/1000,0),decodeTaskCount:decodeTasks.length,network},steady:{seconds:wall,mainThreadCPUPercent:(after.TaskDuration-before.TaskDuration)/wall*100,rendererCPUPercent:cpu.filter(p=>p.type==='renderer').reduce((s,p)=>s+p.seconds,0)/wall*100,rafCallbackMs:stats(rendering.calls.map(c=>c.ms)),frameIntervalMs:stats(intervals),draws:rendering.draws,canvases:rendering.canvases,heapBytes:after.JSHeapUsedSize,domNodes:after.Nodes,rssBytes:rss(p1),blanks:rendering.blanks}})
    console.log(label,route,repeat,JSON.stringify({requests:cold.at(-1).startup.requests,bytes:cold.at(-1).startup.transferredBytes,readyMs:startup.readyMs,cpu:cold.at(-1).steady.mainThreadCPUPercent}))
  }
  // Reproduce Work hover invalidation independently of the entrance.
  let hover=[]
  await command('Network.setCacheDisabled',{cacheDisabled:false})
  if(!transitionsOnly&&!lifecycleOnly&&!homeControl&&!craftControl){
  await command('Page.navigate',{url:base+'/work'});await waitFor(ready);await sleep(700)
  await evaluate('__perf.blanks=[];__perf.armed=true')
  const card=await evaluate(`document.querySelector('[data-platform="project"]').getBoundingClientRect().toJSON()`)
  for(let i=0;i<8;i++){await command('Input.dispatchMouseEvent',{type:'mouseMoved',x:card.x+80,y:card.y+45});await sleep(250);await command('Input.dispatchMouseEvent',{type:'mouseMoved',x:20,y:20});await sleep(250)}
  hover=await evaluate('__perf.blanks')
  if(label==='after')assert.equal(hover.length,0,'no unrelated-card hover blanking')
  }
  if(transitionsOnly||lifecycleOnly){await command('Page.navigate',{url:base+'/'});await waitFor(ready)}
  // Repeated SPA navigation and real scene-picker transitions, with forced-GC checkpoints.
  const navigation=[]
  for(let cycle=0;cycle<(homeControl||craftControl?0:transitionsOnly?2:4);cycle++){
    for(const [button,path] of [['Home','/'],['Work','/work'],['Craft','/craft']]){
      await evaluate(`document.querySelector('button[aria-label="${button}"]').click()`);await waitFor(`location.pathname==='${path}'&&${ready}`)
      if(path==='/')for(const scene of ['alpine','beach']){
        await waitFor(`document.querySelector('canvas[data-editing]').dataset.phase==='autonomous'`)
        await evaluate('__perf.calls=[];__perf.armed=true')
        const start=Date.now(),before=await metrics(),requestStart=requests.length
        await evaluate(`document.querySelector('button[aria-label="${scene} scene"]').click()`)
        await waitFor(`document.querySelector('canvas[data-editing]').dataset.scene==='${scene==='beach'?'coastal':scene}'&&!document.querySelector('canvas[data-editing]').dataset.destination`)
        const after=await metrics(),seconds=(Date.now()-start)/1000,calls=await evaluate('__perf.calls.map(c=>c.ms)')
        sceneSwitches.push({cycle,scene,seconds,mainThreadCPUPercent:(after.TaskDuration-before.TaskDuration)/seconds*100,callbacks:stats(calls),requests:requests.length-requestStart,bytes:requests.slice(requestStart).reduce((n,r)=>n+r.bytes,0)})
        await sleep(150)
      }
    }
    await command('HeapProfiler.collectGarbage');const m=await metrics(),ps=await processes()
    navigation.push({cycle,heapBytes:m.JSHeapUsedSize,domNodes:m.Nodes,rssBytes:rss(ps),images:await evaluate(`__perf.images.filter(r=>r.deref()).length`),expectedImages:await evaluate(`document.querySelector('[data-document-world="craft"]')?1:0`)})
    console.log(label,'navigation',JSON.stringify(navigation.at(-1)))
  }
  assert.deepEqual(errors,[])
  const report={label,base,date:new Date().toISOString(),environment:{viewport:[1440,1000],dpr:1,browser:connection.Browser,headless:true,gpuDisabled:true,sampleSeconds:4,note:'Loopback production; two cold-cache samples. CPU is wall-normalized task/process CPU (one core = 100%). Instrumented decode waits include fetch; trace Decode Image tasks are separately reported. RSS includes owned Chrome processes; not pure GPU image memory.'},cold,sceneSwitches,hoverBlankEvents:hover,navigation,errors}
  writeFileSync(join(output,label+'.json'),JSON.stringify(report,null,2));console.log('Saved',join(output,label+'.json'))
  if(label==='after'||label==='after-lifecycle'){
    assert.ok(navigation.every(n=>n.images===n.expectedImages),'retired route atlases are collected; only active route sheets remain')
    // DOM counters include detached Next/React nodes. Initial route warmup may
    // collect later; a decrease is not a leak. Subsequent cycles must stay flat.
    const warmed=navigation.slice(1).map(n=>n.domNodes)
    assert.ok(Math.max(...warmed)-Math.min(...warmed)<20&&navigation.at(-1).domNodes<=navigation[0].domNodes+20,'route cycles do not accumulate DOM nodes after warmup')
  }
}finally{socket?.close();chrome.kill('SIGTERM');await sleep(200);try{rmSync(profile,{recursive:true,force:true})}catch{}}
