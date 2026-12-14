import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'
import assert from 'node:assert/strict'
import {screenshotDirectory} from './browser/chrome.mjs'
import {worldBrowser} from './world-browser-session.mjs'
// Compact Work typography terrain on the real Work page and runtime.
// Usage (development server; the typography review gate is on in development):
//   node scripts/work-typography-browser.mjs http://127.0.0.1:3000
// Production gating is asserted by work-world-browser.mjs --production.

const base=process.argv[2]||'http://127.0.0.1:3000'
const output=screenshotDirectory('work-typography');mkdirSync(join(output,'phases'),{recursive:true})
const PHONE={width:402,height:874,deviceScaleFactor:3,mobile:true}
const browser=await worldBrowser({width:402,height:874,dpr:3,mobile:true,consoleErrors:true})
const {command,evaluate,waitFor,errors,failures}=browser
const C=`document.querySelector('[data-document-world="work"]')`,W=`${C}?.__documentWorld`,E=`${W}?.entrance`
const CLIMB=['hidden','gripReveal','grip','peek','pull','hoist','recover','climbEndpoint','settle','sitDown']
const CLIPPED=new Set(CLIMB.slice(0,7))
const results={cases:{},captures:[]}
// Loop/listener accounting plus a pixel sampler over the actual world canvas.
await command('Page.addScriptToEvaluateOnNewDocument',{source:`(()=>{
  const add=EventTarget.prototype.addEventListener,remove=EventTarget.prototype.removeEventListener,frames=new Set(),listeners=[]
  const request=window.requestAnimationFrame.bind(window),cancel=window.cancelAnimationFrame.bind(window)
  window.requestAnimationFrame=cb=>{const owned=new Error().stack.includes('lib/world/');const id=request(t=>{frames.delete(id);cb(t)});if(owned)frames.add(id);return id}
  window.cancelAnimationFrame=id=>{frames.delete(id);cancel(id)}
  EventTarget.prototype.addEventListener=function(type,handler,options){if(new Error().stack.includes('lib/world/'))listeners.push({target:this,type,handler});return add.call(this,type,handler,options)}
  EventTarget.prototype.removeEventListener=function(type,handler,options){const i=listeners.findIndex(v=>v.target===this&&v.type===type&&v.handler===handler);if(i>=0)listeners.splice(i,1);return remove.call(this,type,handler,options)}
  const states=[];(function watch(){request(()=>{const v=document.querySelector('[data-document-world]')?.dataset.state;if(v&&states.at(-1)!==v)states.push(v);watch()})})()
  window.__typo={frames,listeners,states,pixels(contacts=[]){
    const c=document.querySelector('[data-document-world="work"]'),api=c.__documentWorld,e=api.entrance.inspect(),s=api.inspect()
    if(!e.root)return {count:0}
    const ox=e.root.viewportX-e.root.x,oy=e.root.viewportY-e.root.y,g=c.getContext('2d')
    // Document-anchored layer: viewport px map through the layer's actual origin.
    const cr=c.getBoundingClientRect(),dpr=cr.width?c.width/cr.width:1,lx=cr.left,ly=cr.top
    const x0=Math.max(0,Math.floor((e.root.viewportX-50-lx)*dpr)),y0=Math.max(0,Math.floor((e.root.viewportY-80-ly)*dpr)),w=Math.min(c.width-x0,Math.ceil(100*dpr)),h=Math.min(c.height-y0,Math.ceil(130*dpr))
    const data=g.getImageData(x0,y0,w,h).data,line=e.root.viewportY,sup=e.support?.id
    const boxes=s.geometry.blockers.map(b=>({x:b.x+ox,y:b.y+oy,w:b.w,h:b.h,support:b.surface===sup,contact:contacts.includes(b.surface),id:b.surface||'text'})),hits={}
    let count=0,below=0,overText=0,overSupportAbove=0,l=1e9,t=1e9,r=-1e9,bt=-1e9
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      if(data[(y*w+x)*4+3]<=24)continue
      const px=lx+(x0+x+.5)/dpr,py=ly+(y0+y+.5)/dpr;count++;l=Math.min(l,px);r=Math.max(r,px);t=Math.min(t,py);bt=Math.max(bt,py)
      if(py>line+.5)below++
      for(const b of boxes)if(px>=b.x&&px<=b.x+b.w&&py>=b.y&&py<=b.y+b.h){if(b.contact)continue;if(!b.support){overText++;hits[b.id]=(hits[b.id]||0)+1}else if(py<line-3)overSupportAbove++}
    }
    return {count,below,overText,overSupportAbove,hits,bounds:count?{x:l,y:t,w:r-l,h:bt-t}:null,phase:e.phase,frame:e.frame,root:e.root,stage:e.stage}
  }}
})()`})
const inspect=()=>evaluate(`${E}.inspect()`),pixels=(contacts=[])=>evaluate(`window.__typo.pixels(${JSON.stringify(contacts)})`)
async function crop(name,{dx=60,dy=70,w=120,h=105,scale=4}={}){
  const e=await inspect();if(!e.root)return
  const {data}=await command('Page.captureScreenshot',{format:'png',clip:{x:Math.max(0,e.root.viewportX-dx),y:e.root.viewportY-dy,width:w,height:h,scale}})
  writeFileSync(join(output,name+'.png'),Buffer.from(data,'base64'));results.captures.push(name+'.png')
}
async function full(name){const {data}=await command('Page.captureScreenshot',{format:'png'});writeFileSync(join(output,name+'.png'),Buffer.from(data,'base64'));results.captures.push(name+'.png')}
const autonomous=(t=30000)=>waitFor(`${E}?.inspect().phase==='autonomous'&&${E}.inspect().stage!=='entrance'`,t)
async function load(metrics=PHONE){
  await command('Emulation.setDeviceMetricsOverride',metrics)
  await command('Page.navigate',{url:base+'/work'});await waitFor(`!!${E}`,30000)
}
const layout=()=>evaluate(`(()=>{const c=${C},r=()=>[...document.querySelectorAll('[data-platform],[data-world-surface],a')].map(e=>e.getBoundingClientRect().toJSON());
  const before={rects:r(),sw:document.documentElement.scrollWidth,sy:scrollY};c.style.display='none';const hidden={rects:r(),sw:document.documentElement.scrollWidth};c.style.display='';return {same:JSON.stringify(before.rects)===JSON.stringify(hidden.rects),sw:before.sw,swHidden:hidden.sw,cw:document.documentElement.clientWidth,sy:before.sy}})()`)
try{
  await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:'light'},{name:'prefers-reduced-motion',value:'no-preference'}]})
  // 1. Initial phone load (iPhone 17 Pro logical width): admission only after every title settles.
  await load()
  let firstEntrance=null
  for(let i=0;i<400&&!firstEntrance;i++){
    const v=await evaluate(`(()=>{const e=${E}?.inspect();return e?.stage==='entrance'?{titles:[...document.querySelectorAll('[data-world-surface="title"]')].every(t=>t.textContent===t.dataset.worldText),e}:null})()`)
    if(v)firstEntrance=v;else await sleep(25)
  }
  assert.ok(firstEntrance,'compact Work climbs on initial load');assert.equal(firstEntrance.titles,true,'admission waits for settled title text')
  await autonomous()
  const natural=await inspect()
  assert.equal(natural.terrain,'typography');assert.equal(natural.policy,'responsive');assert.equal(natural.admission,'admitted')
  assert.equal(natural.support.id,'title:databricks-2025:0');assert.equal(natural.scale,.375)
  assert.deepEqual([natural.handoffs,natural.starts,natural.reason],[1,1,'completed'])
  assert.deepEqual(natural.history.map(h=>h.phase),[...CLIMB,'autonomous'])
  const word=natural.surfaces.find(s=>s.id===natural.support.id).word
  assert.ok(natural.root.x>word.x&&natural.root.x<word.x+word.w,'perched on the last word (Architect)')
  assert.ok(Math.abs(natural.contactY-natural.root.y)<1e-6,'root on the measured contact line')
  await waitFor(`window.__typo.states.includes('sit')`,3000) // the watcher samples one rAF after paint
  const states=await evaluate('window.__typo.states.filter(s=>s!=="waiting")')
  assert.deepEqual(states.slice(0,2),['entrance','sit']);assert.equal(states.filter(s=>s==='entrance').length,1)
  const seated=await pixels();assert.ok(seated.count>50);assert.equal(seated.overText,0,'no adjacent text obstruction');assert.equal(seated.overSupportAbove,0)
  const lay=await layout();assert.equal(lay.same,true,'no layout shift');assert.equal(lay.sw,lay.swHidden,'no new overflow');assert.equal(lay.sy,0,'no forced scroll')
  const access=await evaluate(`(()=>{const c=${C},a=document.querySelector('a[href^="mailto:"]'),r=a.getBoundingClientRect(),e=${E}.inspect();return {pointer:getComputedStyle(c).pointerEvents,link:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('a')===a,underActor:document.elementFromPoint(e.root.viewportX,e.root.viewportY-8)!==c,loops:window.__typo.frames.size}})()`)
  assert.deepEqual(access,{pointer:'none',link:true,underActor:true,loops:1})
  await crop('architect-seated');await full('phone-402-seated')
  results.cases.natural={support:natural.support,root:natural.root,contactY:natural.contactY,word,scale:natural.scale,seated,layout:lay}

  // 2. Deterministic replay: fixed root, no blank frame, hidden body behind the lettering.
  for(const [label,dpr] of [['dpr3',3],['dpr2',2]]){
    if(dpr!==3){await load({...PHONE,deviceScaleFactor:dpr});await autonomous()}
    await evaluate(`${E}.replay({mode:'climb'})`);await waitFor(`${E}.inspect().stage==='entrance'`,10000);await evaluate(`${E}.pause(true)`)
    const frames=[];let root=null,visible=false,sheet=[],lastPhase=''
    for(let i=0;i<900;i++){
      const p=await pixels();frames.push(p)
      if(p.stage!=='entrance'&&p.phase==='autonomous')break
      root??=p.root;assert.deepEqual([p.root.x,p.root.y],[root.x,root.y],'root never moves')
      if(p.count)visible=true;else assert.equal(visible,false,`blank frame after the climb became visible (${p.phase})`)
      if(CLIPPED.has(p.phase))assert.equal(p.below,0,`no pixel below the contact line in ${p.phase}`)
      assert.equal(p.overText,0,`no adjacent text under ${p.phase}`)
      if(label==='dpr3'&&p.phase!==lastPhase){lastPhase=p.phase;await crop(`phases/${String(sheet.length).padStart(2,'0')}-${p.phase}-${p.frame}`,{dx:40,dy:55,w:80,h:75});sheet.push(p.phase)}
      await evaluate(`${E}.step()`)
    }
    const first=frames.find(f=>f.count)
    assert.ok(first.bounds.h<=3.5,'first visible frame is only the gripping knuckles')
    const e=await inspect();assert.equal(e.reason,'completed');assert.equal(e.stage,'sit')
    await evaluate(`${E}.pause(false)`)
    results.cases['stepped-'+label]={frames:frames.length,firstVisible:first.bounds,phases:sheet}
  }

  // 3. Real-time flipbooks at 1x and 0.25x through the production scheduler.
  await load();await autonomous()
  for(const rate of [1,.25]){
    await evaluate(`${E}.setRate(${rate})`);await evaluate(`${E}.replay({mode:'climb'})`);await waitFor(`${E}.inspect().stage==='entrance'`,10000)
    const shots=[],start=Date.now()
    while(Date.now()-start<(rate===1?5000:15000)){
      const s=await inspect();if(s.root){const {data}=await command('Page.captureScreenshot',{format:'jpeg',quality:85,clip:{x:s.root.viewportX-45,y:s.root.viewportY-55,width:90,height:80,scale:3}});shots.push({t:Date.now()-start,p:s.phase,d:'data:image/jpeg;base64,'+data})}
      if(s.phase==='autonomous'&&Date.now()-start>(rate===1?3600:13000))break
    }
    const file=join(output,`entrance-${rate}x.html`);results.captures.push(`entrance-${rate}x.html`)
    writeFileSync(file,`<!doctype html><title>Compact Work entrance ${rate}x</title><style>body{font:13px sans-serif;margin:24px}img{width:360px;border:1px solid #ddd;display:block}</style><p>Real-time capture at ${rate}× (402×874 @3×) · <span id=p></span></p><img id=i><script>const f=${JSON.stringify(shots)};let k=0,s=performance.now();(function l(n){const e=(n-s)%(f.at(-1).t+600);while(k<f.length-1&&f[k+1].t<=e)k++;if(f[k].t>e)k=0;i.src=f[k].d;p.textContent=f[k].p;requestAnimationFrame(l)})(s)</script>`)
    await evaluate(`${E}.setRate(1)`);await autonomous()
  }

  // 4. Quiet poses on the Architect perch, cadence ownership and stale async requests.
  const poses={}
  for(const name of ['read','sketch','rest','walk','stretch','sit']){
    assert.equal(await evaluate(`${W}.review('${name}')`),true,name)
    await sleep(name==='walk'?900:name==='stretch'?1600:1500)
    const p=await pixels(),e=await inspect();assert.equal(p.overText,0,`${name} keeps adjacent text clear`)
    poses[name]={stage:e.stage,activity:e.activity,cadence:e.cadence?.frame??null,frame:e.frame}
    if(name==='read'||name==='sketch')assert.ok(e.cadence,`${name} uses the shared cadence controller`)
    await crop('pose-'+name)
  }
  await evaluate(`${W}.review('read');${W}.review('sit')`);await sleep(1500)
  assert.notEqual((await inspect()).activity,'read','a superseded read never starts')
  results.cases.poses=poses

  // 5. Routes: no strict vertical route at 402; upward is rejected with a reason.
  const routes=await evaluate(`${E}.routes()`)
  assert.equal(routes.candidates.some(r=>r.ok),false,'no autonomous vertical route at 402px')
  await evaluate(`${E}.diagnostics(true)`);await full('phone-402-diagnostics')
  // A lower title seats Ben between rows; climbing back up is rejected with its reason.
  assert.equal(await evaluate(`${W}.review('sit','title:disney-streaming-2024:0')`),true)
  const lower=await evaluate(`${E}.routes()`),up=lower.candidates.find(r=>r.up)
  assert.equal(up.ok,false);assert.match(up.reason,/through the lower title/)
  await full('phone-402-lower-diagnostics');await evaluate(`${E}.diagnostics(false)`)
  assert.equal((await pixels()).overText,0,'lower-title seat clears the row above');await crop('lower-title-seat')
  results.cases.routes402={top:routes.candidates,lower:lower.candidates}

  // 6. Scale comparison (review candidates) and dark actor sheet.
  for(const scale of [.375,.42,.5]){
    await evaluate(`${E}.replay({mode:'instant',scale:${scale}})`);await waitFor(`${E}.inspect().stage==='sit'&&${E}.inspect().scale===${scale}`,10000);await sleep(200)
    const p=await pixels();assert.equal(p.overText,0);await crop(`scale-${scale}`)
  }
  await evaluate(`${E}.replay({mode:'instant',scale:null})`);await waitFor(`${E}.inspect().stage==='sit'&&${E}.inspect().scale===.375`,10000)
  await evaluate(`${E}.theme(true)`);await sleep(800);await crop('theme-dark-sheet');await evaluate(`${E}.theme(false)`);await sleep(500);await crop('theme-light-sheet')

  // 7. Review-only step-off candidate at 440px: certified by trial, never autonomous.
  await load({...PHONE,width:440});await autonomous()
  const r440=await evaluate(`${E}.routes()`)
  assert.equal(r440.candidates.some(r=>r.ok),false,'strict policy keeps autonomy on the title')
  const cand=r440.candidates.find(r=>r.candidate?.ok);assert.ok(cand,'a relaxed review candidate exists at 440px')
  assert.equal(await evaluate(`${W}.review('step',null,{target:'${cand.target}',dir:${cand.dir},candidate:true})`),true)
  await evaluate(`${E}.pause(true)`)
  const path=[]
  for(let i=0;i<1200;i++){
    const p=await pixels([cand.target]),e=await inspect();path.push({stage:e.stage,support:e.support?.id})
    assert.equal(p.overText,0,`step candidate: ${e.stage} clears non-contact text ${JSON.stringify(p.hits)}`)
    if(e.support?.id===cand.target&&e.stage==='sit'&&e.activity==='ledgeDangle')break
    if(i%40===0&&i<400)await crop(`step-440-${String(i).padStart(3,'0')}`,{dx:70,dy:80,w:140,h:120,scale:3})
    for(let k=0;k<3;k++)await evaluate(`${E}.step()`)
  }
  const landed=await inspect();assert.equal(landed.support.id,cand.target);assert.equal(landed.activity,'ledgeDangle')
  assert.ok(path.some(p=>p.stage==='drop')&&path.some(p=>p.stage==='land'));await crop('step-440-landed',{dx:70,dy:80,w:140,h:120,scale:3})
  await evaluate(`${E}.pause(false)`)
  results.cases.step440={candidate:cand,stages:[...new Set(path.map(p=>p.stage))]}

  // 8. Wrapped title (test-only width constraint): one surface per rendered line. The
  // last line has the first line overhead, so the climb falls back to a line with headroom.
  await load();await autonomous()
  await evaluate(`(()=>{const t=document.querySelector('[data-world-surface-id="databricks-2025"]');t.style.display='inline-block';t.style.width='130px';t.dispatchEvent(new Event('document-world-layout',{bubbles:true}))})()`)
  await sleep(600);await evaluate(`${E}.replay({mode:'climb'})`);await autonomous()
  const wrapped=await inspect(),lines=wrapped.surfaces.filter(s=>s.id.startsWith('title:databricks-2025:'))
  assert.equal(lines.length,2,'wrapped title yields one surface per line');assert.deepEqual(lines.map(l=>l.label),['Specialist Solutions Architect','Specialist Solutions Architect'])
  assert.equal(wrapped.support.id,'title:databricks-2025:0','falls back to the first line, which has headroom')
  assert.match(wrapped.admission,/^admitted at a fallback contact/);assert.equal((await pixels()).overText,0)
  await crop('wrapped-title');results.cases.wrapped={admission:wrapped.admission,support:wrapped.support,lines}

  // 9. Orientation change and hysteresis: no replay, no flicker, scale set only while unplaced.
  await load();await autonomous()
  const seq=[]
  for(const [w,h] of [[874,402],[402,874],[548,874],[556,874],[560,874],[600,874],[556,874],[548,874]]){
    await command('Emulation.setDeviceMetricsOverride',{...PHONE,width:w,height:h});await sleep(900)
    await waitFor(`${E}.inspect().stage!=='entrance'&&(${E}.inspect().support||${E}.inspect().terrain==='none')`,8000)
    const e=await inspect();seq.push({w,h,terrain:e.terrain,scale:e.scale,starts:e.starts,support:e.support?.id})
    assert.equal(e.starts,1,'resizing never replays the entrance')
  }
  assert.deepEqual(seq.map(s=>s.terrain),['divider','typography','typography','typography','typography','divider','divider','typography'])
  assert.deepEqual(seq.map(s=>s.scale),[.5,.375,.375,.375,.375,.5,.5,.375])
  results.cases.resize=seq

  // 10. Responsive widths: terrain, overflow parity and suppression rules.
  const widths=[]
  for(const width of [320,375,390,402,430,440,639,640,720,900,1440]){
    await load({...PHONE,width,mobile:width<720,deviceScaleFactor:width<720?3:1});await waitFor(`${E}?.inspect().consumed&&${E}.inspect().stage!=='entrance'`,30000)
    const e=await inspect(),l=await layout()
    assert.equal(l.sw,l.swHidden,`no new overflow at ${width}`);assert.equal(l.same,true)
    assert.equal(e.terrain,width<550?'typography':'divider',`terrain at ${width}`)
    if(e.terrain==='typography')assert.equal(e.support.id,'title:databricks-2025:0')
    widths.push({width,terrain:e.terrain,admission:e.admission,support:e.support?.id,scale:e.scale,scrollWidth:l.sw,clientWidth:l.cw});await full('width-'+width)
  }
  results.cases.widths=widths
  await load({...PHONE,height:399});await sleep(3000)
  assert.equal(await evaluate(`${W}?.inspect().placed??false`),false,'short viewports stay suppressed')

  // 11. Reduced motion: one still seated pose, no climb and no running loop.
  await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:'light'},{name:'prefers-reduced-motion',value:'reduce'}]})
  await load();await waitFor(`${W}?.inspect().placed&&!${W}.inspect().settling`,30000);await sleep(500)
  const rm=await inspect();assert.equal(rm.terrain,'typography');assert.equal(rm.starts,0);assert.equal(rm.stage,'sit')
  assert.equal(await evaluate(`${C}.dataset.running`),'false')
  const still=await evaluate(`${C}.toDataURL()`);await sleep(400);assert.equal(await evaluate(`${C}.toDataURL()`),still)
  await crop('reduced-motion');results.cases.reducedMotion={admission:rm.admission,support:rm.support.id}
  await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:'light'},{name:'prefers-reduced-motion',value:'no-preference'}]})

  // 12. Offscreen suspension, route departure and return (one loop, one climb).
  await load();await autonomous()
  await evaluate('scrollTo(0,900)');await sleep(500);assert.equal(await evaluate(`${C}.dataset.running`),'false','offscreen actor stops the loop')
  await evaluate('scrollTo(0,0)');await sleep(500);assert.equal(await evaluate(`${C}.dataset.running`),'true')
  const listeners=await evaluate('window.__typo.listeners.length')
  const startsBefore=(await inspect()).starts
  await evaluate(`window.__old=${C};document.querySelector('button[aria-label="Craft"]').click()`)
  // Retained (bounded) Work: same runtime suspended, hidden, inert, no backing store.
  await waitFor(`location.pathname==='/craft'&&window.__old.dataset.suspended==='true'`);await sleep(200)
  assert.deepEqual(await evaluate(`(()=>{const c=window.__old,b=c.closest('[data-retained-environment="work"]');return [c.isConnected,!!b?.hidden,!!b?.hasAttribute('inert'),c.width,c.height,c.dataset.running]})()`),
    [true,true,true,0,0,'false'],'suspended');await waitFor('window.__typo.frames.size===0')
  await evaluate(`document.querySelector('button[aria-label="Work"]').click()`);await autonomous()
  assert.equal(await evaluate(`${C}===window.__old`),true,'same retained runtime')
  assert.equal(await evaluate('window.__typo.frames.size'),1,'one loop after return');assert.equal((await inspect()).starts,startsBefore,'consumed climb is not replayed')
  assert.equal(await evaluate('window.__typo.listeners.length'),listeners,'no leaked listeners')

  assert.deepEqual(errors,[]);assert.deepEqual(failures,[])
  results.errors=errors;results.failures=failures
  writeFileSync(join(output,'results.json'),JSON.stringify(results,null,2))
  console.log(JSON.stringify({...results,captures:results.captures.length},null,1))
}finally{await browser.close()}
