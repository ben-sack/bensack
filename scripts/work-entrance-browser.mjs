import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'
import assert from 'node:assert/strict'
import {screenshotDirectory} from './browser/chrome.mjs'
import {worldBrowser} from './world-browser-session.mjs'
// Work divider entrance acceptance on the real Work page and runtime.
// Usage (development server, review gate on): node scripts/work-entrance-browser.mjs http://127.0.0.1:3000
// Production gating is asserted by work-world-browser.mjs --production.

const base=process.argv[2]||'http://127.0.0.1:3000'
const output=screenshotDirectory('work-entrance');mkdirSync(join(output,'phases'),{recursive:true})
const browser=await worldBrowser({width:1440,height:1000,consoleErrors:true})
const {command,evaluate,waitFor,errors,failures}=browser
const C=`document.querySelector('[data-document-world="work"]')`,W=`${C}?.__documentWorld`,E=`${W}?.entrance`
const CLIMB=['hidden','gripReveal','grip','peek','pull','hoist','recover','climbEndpoint','settle','sitDown']
const CLIPPED=new Set(CLIMB.slice(0,7))
const results={cases:{},captures:[]}
// Visible-pixel sampler. Reads the actual canvas after the runtime's draw:
// silhouette bounds, pixels below the divider and overlap with text/media/chrome.
const SAMPLER=`(()=>{
  const add=EventTarget.prototype.addEventListener,remove=EventTarget.prototype.removeEventListener,frames=new Set(),listeners=[]
  const request=window.requestAnimationFrame.bind(window),cancel=window.cancelAnimationFrame.bind(window)
  window.requestAnimationFrame=cb=>{const owned=new Error().stack.includes('lib/world/');const id=request(t=>{frames.delete(id);cb(t)});if(owned)frames.add(id);return id}
  window.cancelAnimationFrame=id=>{frames.delete(id);cancel(id)}
  EventTarget.prototype.addEventListener=function(type,handler,options){if(new Error().stack.includes('lib/world/'))listeners.push({target:this,type,handler});return add.call(this,type,handler,options)}
  EventTarget.prototype.removeEventListener=function(type,handler,options){const i=listeners.findIndex(v=>v.target===this&&v.type===type&&v.handler===handler);if(i>=0)listeners.splice(i,1);return remove.call(this,type,handler,options)}
  const state=window.__entrance={samples:[],frames,listeners,on:true}
  const hit=(a,b)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y
  function sample(){
    const c=document.querySelector('[data-document-world="work"]'),api=c?.__documentWorld
    if(!api||!state.on)return
    const e=api.entrance.inspect(),s=api.inspect(),g=c.getContext('2d')
    // The actor layer is document-anchored: map viewport px through its actual origin.
    const cr=c.getBoundingClientRect(),dpr=cr.width?c.width/cr.width:1,ox=cr.left,oy=cr.top
    const record={t:performance.now(),phase:e.phase,stage:e.stage,state:c.dataset.state,frame:e.frame,starts:e.starts,handoffs:e.handoffs,
      running:c.dataset.running,clip:e.clipY!==null,root:e.root,scrollY,dpr,pixels:0,bbox:null,below:0,overlap:[]}
    let x0,y0,w,h,line=Infinity
    if(e.root){x0=Math.max(0,Math.floor((e.root.viewportX-70-ox)*dpr));y0=Math.max(0,Math.floor((e.root.viewportY-100-oy)*dpr));w=Math.min(c.width-x0,Math.ceil(140*dpr));h=Math.min(c.height-y0,Math.ceil(170*dpr));line=Math.ceil((e.root.viewportY-oy)*dpr-1e-6)}
    else {x0=0;y0=0;w=c.width;h=c.height}
    if(w<=0||h<=0){state.samples.push(record);return}
    const d=g.getImageData(x0,y0,w,h).data
    let l=1e9,t=1e9,r=-1,b=-1
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(d[(y*w+x)*4+3]>12){record.pixels++;l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);if(y0+y>=line)record.below++}
    if(r>=0){
      const box=record.bbox={x:ox+(x0+l)/dpr,y:oy+(y0+t)/dpr,w:(r-l+1)/dpr,h:(b-t+1)/dpr}
      const rect=c.parentElement.getBoundingClientRect()
      for(const q of s.geometry?.blockers??[]){const v={x:q.x+rect.left,y:q.y+rect.top,w:q.w,h:q.h};if(hit(box,v))record.overlap.push('content')}
      for(const el of document.querySelectorAll('header,nav,[role="navigation"],#footer')){const q=el.getBoundingClientRect();if(q.width&&hit(box,{x:q.left,y:q.top,w:q.width,h:q.height}))record.overlap.push('chrome')}
    }
    state.samples.push(record);if(state.samples.length>6000)state.samples.splice(0,1000)
  }
  // Read after the world's rAF callback has drawn this frame.
  ;(function loop(){request(()=>{loop();setTimeout(sample,0)})})()
})()`
await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:'light'}]})
await command('Page.addScriptToEvaluateOnNewDocument',{source:SAMPLER})

const inspect=()=>evaluate(`${E}.inspect()`)
const samples=async(clear=false)=>{const v=await evaluate(`window.__entrance.samples.slice()`);if(clear)await evaluate('window.__entrance.samples.length=0');return v}
const sequence=list=>list.map(s=>s.phase).filter((p,i,a)=>p!==a[i-1])
function verify(list,name,{complete=true,start=true}={}){
  const climb=list.filter(s=>s.stage==='entrance')
  for(const s of list){
    assert.deepEqual(s.overlap,[],`${name}: visible silhouette overlaps ${s.overlap} in ${s.phase}`)
    if(s.stage==='entrance'&&CLIPPED.has(s.phase))assert.equal(s.below,0,`${name}: pixels below the divider in ${s.phase}`)
  }
  if(start){
    // Nothing visible before the knuckles; no standing or seated flash.
    const first=list.find(s=>s.pixels>0)
    assert.ok(first,'actor became visible');assert.ok(['gripReveal','grip'].includes(first.phase),`${name}: first visible phase ${first.phase}`)
    assert.ok(first.bbox.h<=4.5,`${name}: first visible silhouette is only the grip (${first.bbox.h}px)`)
    for(const s of list.slice(0,list.indexOf(first)))assert.ok(['waiting','hidden','gripReveal','autonomous'].includes(s.phase)&&s.pixels===0)
  }
  // Once visible, every presented entrance frame has the figure: no blank flash.
  const shown=climb.findIndex(s=>s.pixels>0)
  if(shown>=0)for(const s of climb.slice(shown))if(s.running!=='false')assert.ok(s.pixels>0,`${name}: blank frame in ${s.phase}`)
  const roots=new Set(climb.filter(s=>s.root).map(s=>`${s.root.x},${s.root.y}`))
  assert.ok(roots.size<=1,`${name}: one fixed document root (${[...roots]})`)
  if(complete){
    const seq=sequence(climb)
    assert.deepEqual(seq.slice(seq.indexOf('hidden')),CLIMB,`${name}: phase sequence`)
    const after=list.filter(s=>s.stage!=='entrance'&&list.indexOf(s)>list.indexOf(climb.at(-1)))
    assert.ok(after.length,'handoff observed')
    assert.equal(`${after[0].root.x},${after[0].root.y}`,[...roots][0],`${name}: no root jump at handoff`)
    assert.ok(after[0].pixels>0,`${name}: no blank frame at handoff`)
  }
  return {samples:list.length,sequence:sequence(list),maxBelowAfterHandoff:Math.max(0,...list.filter(s=>s.stage!=='entrance').map(s=>s.below))}
}
const layout=()=>evaluate(`({scrollY,items:Array.from(document.querySelectorAll('[data-platform],main img,a')).map(e=>({tag:e.tagName,text:e.textContent,rect:e.getBoundingClientRect().toJSON()}))})`)
async function replay(options={}){
  const starts=(await inspect()).starts
  assert.equal(await evaluate(`${E}.replay(${JSON.stringify({mode:'climb',facing:1,...options})})`),true)
  if((options.mode??'climb')==='climb')await waitFor(`${E}.inspect().starts===${starts+1}`,8000)
}
const waitPhase=(phase,timeout=8000)=>waitFor(`${E}.inspect().phase===${JSON.stringify(phase)}`,timeout)
const released=(timeout=12000)=>waitFor(`${E}.inspect().stage!=='entrance'&&${E}.inspect().consumed`,timeout)
async function capture(name,root){
  const {data}=await command('Page.captureScreenshot',{format:'png',clip:{x:root.viewportX-70,y:root.viewportY-80,width:140,height:115,scale:4}})
  const file=join(output,'phases',name+'.png');writeFileSync(file,Buffer.from(data,'base64'));results.captures.push(file)
}

try{
  // 1. Natural first entrance, sampled from page load.
  await command('Page.navigate',{url:base+'/work'})
  await waitFor(`${E}?.inspect().phase==='hidden'`,30000)
  const before=await layout()
  await released()
  await sleep(500)
  const natural=await samples(true),first=await inspect()
  results.cases.natural=verify(natural,'natural')
  assert.equal(first.admission,'admitted');assert.equal(first.handoffs,1);assert.equal(first.starts,1);assert.equal(first.reason,'completed')
  assert.equal(first.support.kind,'work');assert.equal(first.support.id,'document-0','initial Experience divider')
  assert.deepEqual(await layout(),before,'content, links and scroll unchanged')
  assert.equal(await evaluate(`window.__entrance.frames.size`),1,'one Work loop')
  const clickable=await evaluate(`(()=>{const c=${C},a=document.querySelector('a[href^="mailto:"]'),r=a.getBoundingClientRect(),e=${E}.inspect();
    return {pointer:getComputedStyle(c).pointerEvents,link:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('a')===a,underActor:document.elementFromPoint(e.root.viewportX,e.root.viewportY-10)!==c}})()`)
  assert.deepEqual(clickable,{pointer:'none',link:true,underActor:true})
  const baselineListeners=await evaluate('window.__entrance.listeners.length')
  results.cases.natural.divider=first.divider;results.cases.natural.root=first.root;results.cases.natural.plan=first.plan

  // 2. Stepped phase captures: both facings, and 2x DPR. (The site forces its
  // light appearance, so dark artwork is not reachable on Work.)
  for(const [label,facing,dpr] of [['right',1,1],['left',-1,1],['right-dpr2',1,2]]){
    if(dpr!==1)await command('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:dpr,mobile:false}),await sleep(500)
    await replay({facing});await evaluate(`${E}.pause(true)`)
    const seen=new Set()
    for(let i=0;i<600;i++){
      const s=await evaluate(`(${E}.step(),${E}.inspect())`)
      const key=s.phase==='gripReveal'&&s.age>.12?'gripReveal-partial':s.phase==='sitDown'&&s.age>.25?'sitDown-squat':s.phase
      if(!seen.has(key)&&s.root){seen.add(key);await capture(`${label}-${String(seen.size).padStart(2,'0')}-${key}`,s.root)}
      if(s.stage!=='entrance'){for(let j=0;j<60;j++)await evaluate(`${E}.step()`);await capture(`${label}-${String(seen.size+1).padStart(2,'0')}-settled`,s.root);break}
    }
    assert.equal((await inspect()).facing,facing)
    await evaluate(`${E}.pause(false)`);verify(await samples(true),'stepped-'+label,{start:false})
    if(dpr!==1)await command('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false}),await sleep(500)
  }


  // 2b. Real-time motion evidence through the actual scheduler (no stepping).
  for(const rate of [.25,1]){
    await replay();await evaluate(`${E}.setRate(${rate})`)
    const frames=[],start=Date.now()
    while(Date.now()-start<(rate===1?5000:14000)){
      const s=await inspect()
      if(s.root){const {data}=await command('Page.captureScreenshot',{format:'jpeg',quality:85,clip:{x:s.root.viewportX-70,y:s.root.viewportY-80,width:140,height:115,scale:3}});frames.push({t:Date.now()-start,phase:s.phase,data})}
      if(s.stage!=='entrance'&&frames.length>5&&Date.now()-start>(rate===1?4200:13000))break
    }
    await evaluate(`${E}.setRate(1)`)
    const dir=join(output,`motion-${rate}x`);mkdirSync(dir,{recursive:true})
    frames.forEach((f,i)=>writeFileSync(join(dir,`${String(i).padStart(3,'0')}-${f.phase}.jpg`),Buffer.from(f.data,'base64')))
    const file=join(output,`motion-${rate}x.html`)
    writeFileSync(file,`<!doctype html><title>Work entrance ${rate}x</title><style>body{font:13px sans-serif;margin:24px}img{width:420px;image-rendering:pixelated;border:1px solid #ddd;display:block}</style><p>Real-time capture at ${rate}× through the production scheduler · <span id=p></span></p><img id=i><script>const f=${JSON.stringify(frames.map(f=>({t:f.t,p:f.phase,d:'data:image/jpeg;base64,'+f.data})))};let k=0,s=performance.now();(function l(n){const e=(n-s)%(f.at(-1).t+600);while(k<f.length-1&&f[k+1].t<=e)k++;if(f[k].t>e)k=0;i.src=f[k].d;p.textContent=f[k].p;requestAnimationFrame(l)})(s)</script>`)
    results.captures.push(file);results.cases['motion'+rate]={frames:frames.length,phases:[...new Set(frames.map(f=>f.phase))]}
    await samples(true)
  }

  // 3. Scrolling during the climb stays attached to the document.
  await replay();await waitPhase('peek')
  const s0=(await samples()).at(-1);await evaluate('scrollTo(0,40)');await sleep(120)
  const s1=(await samples()).at(-1)
  assert.ok(Math.abs((s0.bbox.y-s1.bbox.y)-40)<=1.5,`scroll moves the silhouette with the page (${s0.bbox.y} → ${s1.bbox.y})`)
  assert.deepEqual([s1.root.x,s1.root.y],[s0.root.x,s0.root.y])
  await evaluate('scrollTo(0,0)');await released();results.cases.scroll=verify(await samples(true),'scroll',{start:false})

  // 4. Offscreen suspension and resumption keep the same phase; no catch-up.
  await replay();await waitPhase('pull')
  await evaluate('scrollTo(0,document.body.scrollHeight)');await sleep(400)
  const parked=await inspect();await sleep(600)
  assert.equal(await evaluate(`${C}.dataset.running`),'false');assert.equal(await evaluate('window.__entrance.frames.size'),0,'offscreen climb sleeps')
  const still=await inspect();assert.equal(still.phase,parked.phase);assert.equal(still.age,parked.age,'no hidden simulation while offscreen')
  await evaluate('scrollTo(0,0)');await released()
  const resumed=await inspect();assert.equal(resumed.reason,'completed');assert.equal(resumed.starts,parked.starts,'no replay after resumption')
  results.cases.offscreen=verify(await samples(true),'offscreen',{start:false,complete:false})

  // 4b. Hidden tab mid-climb pauses without catch-up and resumes once.
  await replay();await waitPhase('hoist')
  await evaluate(`Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange'))`)
  await sleep(150);const hiddenAt=await inspect();await sleep(700)
  assert.equal(await evaluate(`${C}.dataset.running`),'false');assert.equal((await inspect()).age,hiddenAt.age,'hidden tab does not advance')
  await evaluate(`delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))`)
  await released();const visibleAgain=await inspect()
  assert.equal(visibleAgain.reason,'completed');assert.equal(visibleAgain.starts,hiddenAt.starts)
  results.cases.hiddenTab=verify(await samples(true),'hidden-tab',{start:false,complete:false})

  // 4c. Support removed mid-climb (its surface becomes unsettled): retire safely, never replay.
  await replay();await waitPhase('peek');const removedAt=await inspect()
  await evaluate(`document.querySelector('[data-platform="work"]').dataset.worldSettled='false'`)
  await waitFor(`${E}.inspect().stage!=='entrance'&&${E}.inspect().consumed`,6000);await sleep(600)
  const removed=await inspect()
  assert.equal(removed.reason,'geometry changed');assert.equal(removed.starts,removedAt.starts)
  assert.notEqual(removed.support?.id,'document-0','actor left the removed support')
  await evaluate(`(e=>{e.dataset.worldSettled='true';e.dispatchEvent(new Event('document-world-layout',{bubbles:true}))})(document.querySelector('[data-platform="work"]'))`)
  await sleep(600);assert.equal((await inspect()).starts,removedAt.starts,'restored support does not replay')
  results.cases.supportRemoved={...verify(await samples(true),'support-removed',{start:false,complete:false}),fallback:removed.support?.id??null,stage:removed.stage}

  // 5. Unrelated card hover, font and media reflow: remeasure, continue, never replay.
  for(const [name,trigger] of [['card-hover',async()=>{const r=await evaluate(`document.querySelectorAll('[data-platform="project"]')[1].getBoundingClientRect().toJSON()`);await command('Input.dispatchMouseEvent',{type:'mouseMoved',x:r.x+60,y:r.y+40})}],
    ['font-reflow',()=>evaluate(`document.fonts.dispatchEvent(new Event('loadingdone'))`)],
    ['media-reflow',()=>evaluate(`document.querySelector('main img, [data-platform="project"] img').dispatchEvent(new Event('load'))`)]]){
    await replay();await waitPhase('peek');const at=await inspect()
    await trigger();await released()
    const end=await inspect()
    assert.equal(end.reason,'completed',name);assert.equal(end.starts,at.starts,`${name} does not replay`);assert.equal(end.handoffs,at.handoffs+1)
    results.cases[name]=verify(await samples(true),name,{start:false})
    await command('Input.dispatchMouseEvent',{type:'mouseMoved',x:5,y:5})
  }

  // 6. DPR change mid-climb continues; a full 2× entrance keeps the clip exact.
  await replay();await waitPhase('peek')
  await command('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:2,mobile:false})
  await released();assert.equal((await inspect()).reason,'completed','DPR change keeps the unchanged divider')
  // Bounded document-anchored layer at the new DPR (never the 2880×2000 viewport).
  assert.deepEqual(await evaluate(`(()=>{const l=${W}.layer();return [${C}.width===l.w*2,${C}.height===l.h*2,l.h>0&&l.h<400]})()`),[true,true,true])
  await samples(true);await replay();await released()
  results.cases.dpr2=verify(await samples(true),'dpr2',{start:false})
  await command('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});await sleep(400)

  // 7. Resize mid-climb. A centered column keeps its container-relative divider
  // (the climb continues); a narrowing resize changes support and retires safely.
  await replay();await waitPhase('pull')
  await command('Emulation.setDeviceMetricsOverride',{width:1180,height:1000,deviceScaleFactor:1,mobile:false})
  await released();assert.equal((await inspect()).reason,'completed','unchanged divider survives a wide resize')
  results.cases.wideResize=verify(await samples(true),'wide-resize',{start:false})
  await command('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});await sleep(600)
  await replay();await waitPhase('pull');const resizeStart=await inspect()
  await command('Emulation.setDeviceMetricsOverride',{width:700,height:1000,deviceScaleFactor:1,mobile:false})
  await waitFor(`${W}.inspect().placed&&${E}.inspect().stage!=='entrance'`,6000);await sleep(800)
  const resized=await inspect()
  assert.equal(resized.reason,'geometry changed');assert.equal(resized.starts,resizeStart.starts,'resize never replays');assert.equal(resized.admission,'admitted')
  results.cases.resize={...verify(await samples(true),'resize',{start:false,complete:false}),reason:resized.reason,stage:resized.stage}
  await command('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});await sleep(600)

  // 8. Reduced motion mid-climb: still seated, and turning it off does not replay.
  await replay();await waitPhase('pull');const rmStart=await inspect()
  await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:'light'},{name:'prefers-reduced-motion',value:'reduce'}]})
  await waitFor(`${W}.inspect().placed&&!${W}.inspect().settling&&${C}.dataset.running==='false'`,6000)
  const reduced=await inspect();assert.equal(reduced.reason,'reduced motion changed');assert.equal(reduced.stage,'sit')
  const frame=await evaluate(`${C}.toDataURL()`);await sleep(300);assert.equal(await evaluate(`${C}.toDataURL()`),frame,'reduced motion stays still')
  await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:'light'},{name:'prefers-reduced-motion',value:'no-preference'}]})
  await sleep(1200);const after=await inspect()
  assert.notEqual(after.stage,'entrance');assert.equal(after.starts,rmStart.starts,'motion re-enabled does not replay')
  await samples(true)

  // 9. Stale optional decode: a held reading pack resolves mid-climb and must not start.
  const held=[];const off=browser.onEvent(m=>{if(m.method==='Fetch.requestPaused')held.push(m.params.requestId)})
  await command('Fetch.enable',{patterns:[{urlPattern:'*/sprite-world/traversal/*'}]})
  await evaluate(`(window.__staleRead=${W}.review('read','document-0'),true)`)
  await replay();await waitPhase('peek')
  for(const id of held)await command('Fetch.continueRequest',{requestId:id})
  await command('Fetch.disable');off()
  assert.equal(await evaluate('window.__staleRead'),false,'stale reading request is rejected')
  await released()
  const staleSamples=await samples(true)
  assert.equal(staleSamples.some(s=>s.state==='read'),false);assert.equal((await inspect()).reason,'completed')
  results.cases.staleAsync={held:held.length,...verify(staleSamples,'stale',{start:false})}

  // 10. Dev panel: replay, skip, pause/step and instant-seat rollback through the UI.
  const panel=`document.querySelector('[data-work-entrance-controls]')`
  assert.equal(await evaluate(`!!${panel}&&!${C}.parentElement.contains(${panel})`),true,'panel is outside measured content')
  await evaluate(`${panel}.querySelector('button[aria-controls]').click()`);await waitFor(`!!document.getElementById('work-entrance-panel')`)
  const button=text=>`[...${panel}.querySelectorAll('button')].find(b=>b.textContent.includes(${JSON.stringify(text)}))`
  await evaluate(`${button('Replay entrance')}.click()`);await waitPhase('peek')
  await evaluate(`${button('Pause')}.click()`);const paused=await inspect();assert.equal(paused.paused,true)
  await evaluate(`${button('Step one frame')}.click()`);assert.ok((await inspect()).total>paused.total)
  await evaluate(`${button('Resume')}.click()`);await evaluate(`${button('Skip')}.click()`)
  const skipped=await inspect();assert.equal(skipped.reason,'skipped');assert.equal(skipped.stage,'sit');assert.deepEqual(skipped.root,paused.root)
  await evaluate(`(()=>{const s=document.getElementById('work-entrance-mode');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(s,'instant');s.dispatchEvent(new Event('change',{bubbles:true}))})()`)
  await evaluate(`${button('Replay entrance')}.click()`);await waitFor(`${W}.inspect().placed&&${E}.inspect().mode==='instant'`)
  const instant=await inspect();assert.equal(instant.stage,'sit');assert.equal(instant.starts,skipped.starts,'instant-seat rollback never climbs')
  await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));document.getElementById('work-entrance-panel')?.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`)
  await samples(true)

  // 11. Route departure mid-climb and return. Work is retained (bounded): the
  // same runtime is suspended (hidden, inert, no loop, no backing store), and the
  // interrupted climb is consumed into a certified seat rather than replayed.
  await replay();await waitPhase('peek')
  const startsBefore=(await inspect()).starts
  await evaluate(`window.__retained=${C};document.querySelector('button[aria-label="Craft"]').click()`)
  await waitFor(`location.pathname==='/craft'&&window.__retained.dataset.suspended==='true'`);await sleep(200)
  assert.deepEqual(await evaluate(`(()=>{const c=window.__retained,b=c.closest('[data-retained-environment="work"]');return [c.isConnected,!!b?.hidden,!!b?.hasAttribute('inert'),c.width,c.height,c.dataset.running]})()`),
    [true,true,true,0,0,'false'],'suspended retained runtime')
  await waitFor('window.__entrance.frames.size===0')
  await evaluate('window.__entrance.samples.length=0')
  await evaluate(`document.querySelector('button[aria-label="Work"]').click()`)
  await waitFor(`${E}?.inspect().consumed&&${W}.inspect().placed&&${E}.inspect().stage!=='entrance'`,30000);await sleep(400)
  assert.equal(await evaluate(`${C}===window.__retained`),true,'same retained runtime')
  const ret=await inspect();assert.equal(ret.starts,startsBefore,'consumed climb is not replayed');assert.equal(ret.stage,'sit')
  const returned=await samples(true)
  assert.equal(returned.some(s=>s.stage==='entrance'),false,'no climb frames on return')
  results.cases.routeReturn=verify(returned,'route-return',{complete:false,start:false})
  assert.equal(await evaluate('window.__entrance.frames.size'),1,'route return has one loop')
  assert.equal(await evaluate('window.__entrance.listeners.length'),baselineListeners,'no duplicate listeners')

  // 12. Initial reduced motion and short height. (Compact widths use the review-gated
  // typography terrain in development; see work-typography-browser.mjs.)
  await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:'light'},{name:'prefers-reduced-motion',value:'reduce'}]})
  await command('Page.navigate',{url:base+'/work'});await waitFor(`${W}?.inspect().placed&&!${W}.inspect().settling`,30000);await sleep(500)
  const rm=await inspect();assert.equal(rm.admission,'reduced motion keeps the still seated pose');assert.equal(rm.starts,0);assert.equal(rm.stage,'sit')
  assert.equal((await samples(true)).some(s=>s.stage==='entrance'),false)
  await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:'light'},{name:'prefers-reduced-motion',value:'no-preference'}]})
  const suppressed=[]
  for(const [width,height] of [[1440,399]]){
    await command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false})
    await command('Page.navigate',{url:base+'/work'});await waitFor(`!!${C}`,30000);await sleep(3500)
    const s=await evaluate(`({placed:${W}?.inspect().placed??false,running:${C}.dataset.running,entrance:${C}.dataset.entrance??null})`)
    assert.equal(s.placed,false);suppressed.push({width,height,...s})
  }
  // Enlarging a short window makes the first eligible placement; it climbs once.
  await command('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false})
  await waitFor(`${E}?.inspect().consumed&&${E}.inspect().stage!=='entrance'`,30000)
  const grown=await inspect();assert.equal(grown.starts,1);assert.equal(grown.reason,'completed')
  results.cases.suppression=suppressed
  // Boundary widths: 639 now keeps the divider climb (its divider is wide), with no dead zone.
  const widths=[]
  for(const width of [1024,900,640,639]){
    await command('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false})
    await command('Page.navigate',{url:base+'/work'});await waitFor(`${E}?.inspect().consumed&&${E}.inspect().stage!=='entrance'`,30000);await sleep(300)
    const s=await inspect(),list=await samples(true)
    assert.equal(s.terrain,'divider');assert.equal(s.admission,'admitted',`divider climb at ${width}`)
    widths.push({width,admission:s.admission,reason:s.reason,support:s.support?.id,...(s.admission==='admitted'?verify(list,'width-'+width):{})})
    const shot=await command('Page.captureScreenshot',{format:'png'});writeFileSync(join(output,`width-${width}.png`),Buffer.from(shot.data,'base64'))
  }
  results.cases.widths=widths
  assert.deepEqual(errors,[]);assert.deepEqual(failures,[])
  results.errors=errors;results.failures=failures
  writeFileSync(join(output,'results.json'),JSON.stringify(results,null,2))
  console.log(JSON.stringify({...results,captures:results.captures.length},null,1))
}finally{await browser.close()}
