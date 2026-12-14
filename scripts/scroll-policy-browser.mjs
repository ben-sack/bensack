import assert from 'node:assert/strict'
import {writeFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'
import {worldBrowser} from './world-browser-session.mjs'
import {decodePNG} from './browser/png.mjs'

// Scroll synchronization and viewport policy (production server, page-level
// instrumentation only, so it also runs against a baseline build).
//  Work: rendered compositor frames keep Ben on his divider during wheel,
//        reversal, slow, loaded-main-thread and touch scrolling; a pure scroll
//        repaints nothing; offscreen sleep/return; resize/reflow/route return.
//  Home: wheel/touch/programmatic scroll attempts never move the scene or cut
//        the welcome short; Work and Craft stay scrollable while Home is
//        retained; route/back/forward leave no stale lock; short-viewport fallback.
// Usage: node scripts/scroll-policy-browser.mjs <base> [label] [--report-only]
const base=process.argv[2]||'http://127.0.0.1:3000',label=process.argv[3]&&!process.argv[3].startsWith('--')?process.argv[3]:'current'
const strict=!process.argv.includes('--report-only')
const out=join(process.env.WORLD_ARTIFACT_DIR||'.screenshots/world-preview','scroll-policy',label);mkdirSync(out,{recursive:true})
const results={label,base,work:{},home:{},errors:[]}
const check=(ok,message)=>{if(strict)assert.ok(ok,message);else if(!ok)(results.failures??=[]).push(message)}

const W=`document.querySelector('[data-document-world="work"]')`
const H=`document.querySelector('canvas[data-world-audio-interaction]')`
// Paint counter per layer, keyed by the canvas role (read-only wrappers).
const PROBE=`(()=>{const m=window.__paints={work:0,sky:0,home:0};
 const wrap=name=>{const f=CanvasRenderingContext2D.prototype[name];CanvasRenderingContext2D.prototype[name]=function(...a){const c=this.canvas,k=c?.dataset?.documentWorld==='work'?'work':c?.dataset?.documentWorld==='work-sky'?'sky':c?.hasAttribute?.('data-world-audio-interaction')?'home':null;if(k&&name==='clearRect')m[k]++;return f.apply(this,a)}}
 wrap('clearRect')})()`
// Work registration in the DOM: the layer's actual origin against its anchor.
const REGISTRATION=`(()=>{const c=${W},r=c.parentElement.getBoundingClientRect(),b=c.getBoundingClientRect(),m=/translate\\(([-\\d.]+)px, ?([-\\d.]+)px\\)/.exec(c.style.transform||'')
 const [x,y]=(c.dataset.actor||',').split(',').map(Number),ly=m?Number(m[2]):NaN,lx=m?Number(m[1]):NaN
 const dividers=[...document.querySelectorAll('[data-platform="work"]')].map(e=>e.getBoundingClientRect().bottom-r.top)
 return {state:c.dataset.state,running:c.dataset.running,actor:[x,y],layer:[lx,ly,b.width,b.height],backing:[c.width,c.height],position:getComputedStyle(c).position,
  layerError:+Math.max(Math.abs(b.top-(r.top+ly)),Math.abs(b.left-(r.left+lx))).toFixed(3),
  supportError:dividers.length?+Math.min(...dividers.map(d=>Math.abs(d-y))).toFixed(3):null,scrollY,
  rootOverflow:getComputedStyle(document.documentElement).overflowY,policy:document.querySelector('main')?.dataset.scrollPolicy??null}})()`

// Any stationary seated stage (Work's quiet cadences are irregular by design).
const SEATED=`['sit','rest','read','sketch'].includes(${W}?.dataset.state)`
async function seated(b,timeout=90000){await b.waitFor(`${SEATED}&&${W}.dataset.running==='true'`,timeout);await sleep(800)}

// Actor offset against the compositor's own scroll offset, per presented frame.
// The head-row detector assumes one pose, so a run during which Ben changes
// activity (autonomy is never paused in production) is repeated.
async function renderedAttachment(b,name,options){
 for(let attempt=1;;attempt++){
  await b.evaluate('scrollTo(0,0)');await seated(b)
  const states=window_states(b);const result=await renderedRun(b,name,options);const changed=(await states())
  if(!changed||attempt===3){results.work['rendered-'+name]={...result,attempts:attempt,poseChanged:changed}
   check(result.measured>=10&&result.scrolled>=4,`${name}: enough scrolled frames measured (${result.measured}/${result.scrolled})`)
   check(changed||result.max!==null&&result.max<=1,`${name}: actor stays within 1 CSS px of its divider in every presented frame (max ${result.max})`)
   return result}
 }
}
function window_states(b){
 const start=b.evaluate(`(()=>{const c=${W};window.__poses=[c.dataset.state];window.__poseWatch=new MutationObserver(()=>{if(window.__poses.at(-1)!==c.dataset.state)window.__poses.push(c.dataset.state)});window.__poseWatch.observe(c,{attributes:true,attributeFilter:['data-state']})})()`)
 return async()=>{await start;return b.evaluate('window.__poseWatch.disconnect(),window.__poses.length>1')}
}
async function renderedRun(b,name,{jank=0,drive}){
 const info=await b.evaluate(REGISTRATION),rect=await b.evaluate(`${W}.parentElement.getBoundingClientRect().toJSON()`)
 const ax=Math.round(rect.left+info.actor[0]),frames=[]
 const off=b.onEvent(m=>{if(m.method==='Page.screencastFrame'){frames.push(m.params);b.command('Page.screencastFrameAck',{sessionId:m.params.sessionId}).catch(()=>{})}})
 if(jank)await b.evaluate(`(()=>{const loop=()=>{const s=performance.now();while(performance.now()-s<${jank});window.__jank=requestAnimationFrame(loop)};window.__jank=requestAnimationFrame(loop)})()`)
 const paints=await b.evaluate('window.__paints.work')
 await b.command('Page.startScreencast',{format:'png',everyNthFrame:1});await sleep(300)
 await drive(rect);await sleep(600)
 await b.command('Page.stopScreencast');off()
 if(jank)await b.evaluate('cancelAnimationFrame(window.__jank)')
 const top=img=>{const scale=img.width/innerW,x0=Math.round((ax-9)*scale),x1=Math.round((ax+9)*scale)
  for(let y=0;y<img.height;y++){let n=0;for(let x=x0;x<=x1;x++){const o=(y*img.width+x)*4;if(img.data[o]<200||img.data[o+1]<200)n++}if(n>0&&n<(x1-x0+1)*.9)return y/scale}return null}
 const innerW=await b.evaluate('innerWidth'),innerH=await b.evaluate('innerHeight')
 const decoded=frames.map(f=>({meta:f.metadata,img:decodePNG(Buffer.from(f.data,'base64'))}))
 const s0=decoded[0].meta.scrollOffsetY,t0=top(decoded[0].img),rows=[]
 for(const [i,f] of decoded.entries()){
  const dC=-(f.meta.scrollOffsetY-s0);if(t0+dC<8||t0+dC>innerH-140)continue
  const t=top(f.img);rows.push({i,scroll:f.meta.scrollOffsetY,err:t===null?null:+((t-t0)-dC).toFixed(2)})
 }
 const errs=rows.map(r=>Math.abs(r.err??Infinity)).sort((a,b)=>a-b),worst=rows.reduce((w,r)=>Math.abs(r.err??1e9)>Math.abs(w?.err??-1)?r:w,null)
 if(worst)writeFileSync(join(out,`${name}-worst.png`),Buffer.from(frames[worst.i].data,'base64'))
 return {frames:frames.length,measured:rows.length,scrolled:new Set(rows.map(r=>r.scroll)).size,max:errs.at(-1)??null,p95:errs[Math.floor(errs.length*.95)]??null,
  over1:errs.filter(e=>e>1).length,paints:(await b.evaluate('window.__paints.work'))-paints}
}

const wheel=(b,dy,x,y)=>b.command('Input.dispatchMouseEvent',{type:'mouseWheel',x,y,deltaX:0,deltaY:dy})

async function work(){
 const b=await worldBrowser({width:1440,height:900,dpr:1,consoleErrors:true})
 try{
  await b.command('Page.addScriptToEvaluateOnNewDocument',{source:PROBE})
  await b.command('Page.navigate',{url:base+'/work'});await seated(b)
  const r0=await b.evaluate(REGISTRATION);results.work.initial=r0
  check(r0.policy==='document'&&r0.rootOverflow!=='hidden','Work keeps a normally scrollable document')
  check(r0.position==='absolute','actor layer is document-anchored')
  check(r0.layerError<=.5&&r0.supportError<=.01,`seated root registered to the divider (${r0.layerError}, ${r0.supportError})`)
  check(r0.backing[0]*r0.backing[1]<1440*900/3,`actor backing store is bounded (${r0.backing})`)
  const at=(rect,dx=40)=>[Math.round(rect.left+dx),450]
  await renderedAttachment(b,'rapid-reversals',{drive:async rect=>{const [x,y]=at(rect);for(let k=0;k<8;k++)for(let i=0;i<4;i++){await wheel(b,k%2?-40:40,x,y);await sleep(16)}for(let k=0;k<10;k++){await wheel(b,k%2?-120:120,x,y);await sleep(30)}}})
  await renderedAttachment(b,'slow',{drive:async rect=>{const [x,y]=at(rect);for(let i=0;i<16;i++){await wheel(b,10,x,y);await sleep(33)}for(let i=0;i<16;i++){await wheel(b,-10,x,y);await sleep(33)}}})
  await renderedAttachment(b,'continuous-loaded-main-thread',{jank:30,drive:async rect=>{const [x,y]=at(rect);for(let i=0;i<24;i++){await wheel(b,i<12?14:-14,x,y);await sleep(8)}}})
  await renderedAttachment(b,'trackpad-like',{drive:async rect=>{const [x,y]=at(rect);for(const d of [2,4,8,12,16,12,8,4,2,1,-3,-8,-14,-18,-14,-8,-3,-1])for(let i=0;i<2;i++){await wheel(b,d,x,y);await sleep(10)}}})
  await renderedAttachment(b,'programmatic',{drive:async()=>{for(const y of [30,90,150,60,0,120,0]){await b.evaluate(`scrollTo(0,${y})`);await sleep(50)}}})
  await b.evaluate('scrollTo(0,0)');await sleep(300)

  // A pure scroll repaints nothing: still pose (reduced motion) so only scroll could paint.
  await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]})
  await b.waitFor(`${SEATED}&&${W}.dataset.running==='false'`,60000);await sleep(500)
  const before=await b.evaluate('window.__paints.work')
  for(let i=0;i<40;i++){await b.evaluate(`scrollTo(0,${(i%8)*15})`);await sleep(20)}
  results.work.scrollPaints=(await b.evaluate('window.__paints.work'))-before
  check(results.work.scrollPaints===0,`40 visible scroll steps repaint the actor 0 times (${results.work.scrollPaints})`)
  const still=await b.evaluate(REGISTRATION);check(still.layerError<=.5&&still.supportError<=.01,'still pose stays registered after scrolling')
  await b.evaluate('scrollTo(0,0)')
  await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]})
  await seated(b)

  // Offscreen: loop stops, pose and placement are retained, return resumes in place.
  const parked=await b.evaluate(REGISTRATION)
  await b.evaluate('scrollTo(0,document.documentElement.scrollHeight)');await sleep(500)
  const away=await b.evaluate(REGISTRATION);check(away.running==='false','offscreen actor sleeps')
  await b.evaluate('scrollTo(0,0)');await sleep(500)
  const back=await b.evaluate(REGISTRATION)
  results.work.offscreen={parked:parked.actor,away:away.running,back:back.actor,running:back.running}
  check(back.running==='true'&&back.actor[1]===parked.actor[1],'returns on the same support without relocation')
  check(back.layerError<=.5&&back.supportError<=.01,'returning actor is registered')

  // Height-only viewport change (mobile browser chrome) keeps the seat in place.
  await b.command('Emulation.setDeviceMetricsOverride',{width:1440,height:820,deviceScaleFactor:1,mobile:false});await sleep(400)
  const chrome=await b.evaluate(REGISTRATION);check(chrome.actor.join()===back.actor.join()&&chrome.supportError<=.01,'viewport height change keeps Ben seated in place')
  // Resize while scrolled: geometry is remeasured from layout, not scroll.
  await b.evaluate('scrollTo(0,80)');await sleep(200)
  await b.command('Emulation.setDeviceMetricsOverride',{width:1180,height:900,deviceScaleFactor:2,mobile:false})
  await b.waitFor(SEATED,60000);await sleep(800)
  const resized=await b.evaluate(REGISTRATION);results.work.resizedWhileScrolled=resized
  check(resized.layerError<=.5&&resized.supportError<=.01&&resized.backing[0]===resized.layer[2]*2,'resize while scrolled re-registers at DPR 2')
  // Real reflow while seated: content above the dividers grows.
  await b.evaluate(`(()=>{const s=document.createElement('div');s.style.height='37px';s.id='__spacer';const r=${W}.parentElement.firstElementChild;r.insertBefore(s,r.firstChild)})()`)
  await sleep(1500);await b.waitFor(SEATED,60000)
  const reflowed=await b.evaluate(REGISTRATION);results.work.reflowed=reflowed
  check(reflowed.layerError<=.5&&reflowed.supportError<=.01,'layout change while seated re-certifies the support')
  await b.evaluate(`document.getElementById('__spacer').remove()`);await sleep(1500)
  await b.command('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});await sleep(800)

  // Navigation away (scrolled) and return through the Dock; Work is retained.
  await b.evaluate('scrollTo(0,400)');await sleep(200)
  await b.evaluate(`document.querySelector('#footer button[aria-label="Craft"]').click()`)
  await b.waitFor(`location.pathname==='/craft'`)
  await sleep(500)
  const craft=await b.evaluate(`({policy:document.querySelector('main').dataset.scrollPolicy,overflow:getComputedStyle(document.documentElement).overflowY,canScroll:document.documentElement.scrollHeight>innerHeight,work:[${W}?.width,${W}?.height]})`)
  await b.evaluate('scrollTo(0,300)');await sleep(100);craft.scrolled=await b.evaluate('scrollY')
  results.work.craft=craft
  check(craft.policy==='document'&&craft.overflow!=='hidden'&&craft.scrolled>0,'Craft scrolls normally')
  check(craft.work[0]===0&&craft.work[1]===0,'retained Work holds no backing store')
  await b.evaluate(`document.querySelector('#footer button[aria-label="Work"]').click()`)
  await b.waitFor(`location.pathname==='/work'`);await seated(b)
  const returned=await b.evaluate(REGISTRATION);results.work.returned=returned
  check(returned.layerError<=.5&&returned.supportError<=.01,'route return re-seats a registered actor')
  results.work.errors=b.errors.map(String);check(b.errors.length===0,'no Work runtime errors')
 }finally{await b.close()}
}

// Compact typography (phone): DOM registration sampled every frame during touch scrolling.
async function workPhone(){
 const b=await worldBrowser({width:402,height:874,dpr:3,mobile:true,consoleErrors:true})
 try{
  await b.command('Page.addScriptToEvaluateOnNewDocument',{source:PROBE})
  await b.command('Page.navigate',{url:base+'/work'});await seated(b)
  const r=await b.evaluate(REGISTRATION);results.work.phone=r
  check(r.position==='absolute'&&r.layerError<=.5,'compact perch layer is anchored')
  check(r.backing[0]*r.backing[1]<804*1748/4,`compact backing store is bounded (${r.backing})`)
  await b.evaluate(`(()=>{const s=window.__reg=[];const c=${W};(function f(){const r=c.parentElement.getBoundingClientRect(),b=c.getBoundingClientRect(),m=/translate\\(([-\\d.]+)px, ?([-\\d.]+)px\\)/.exec(c.style.transform);s.push(Math.abs(b.top-(r.top+Number(m[2]))));if(s.length<600)requestAnimationFrame(f)})()})()`)
  for(const d of [160,-160,120,-120])await b.command('Input.synthesizeScrollGesture',{x:200,y:500,yDistance:-d,speed:2400,gestureSourceType:'touch'})
  const reg=await b.evaluate('window.__reg');results.work.phoneTouch={samples:reg.length,max:Math.max(...reg)}
  check(Math.max(...reg)<=.5,'touch scrolling keeps the compact layer registered every frame')
  await b.evaluate('scrollTo(0,0)');await sleep(400)
  check((await b.evaluate(REGISTRATION)).state!=='waiting','no relocation or replay after touch scrolling')
 }finally{await b.close()}
}

const homeState=b=>b.evaluate(`(()=>{const c=${H},d=document.documentElement;return {scrollY,scrollX,canvasTop:c?.getBoundingClientRect().top,overflow:getComputedStyle(d).overflowY,
 overscroll:getComputedStyle(d).overscrollBehaviorY,policy:document.querySelector('main').dataset.scrollPolicy,fits:d.scrollHeight<=d.clientHeight,phase:c?.dataset.phase}})()`)
const PHASES=`(()=>{const log=window.__phases=[];let c=null;const watch=()=>{const n=document.querySelector('canvas[data-world-audio-interaction]');if(n&&n!==c){c=n;new MutationObserver(()=>{if(log.at(-1)!==c.dataset.phase)log.push(c.dataset.phase)}).observe(c,{attributes:true,attributeFilter:['data-phase']})}requestAnimationFrame(watch)};watch()})()`

async function home(name,metrics,attempt){
 const b=await worldBrowser({...metrics,consoleErrors:true})
 try{
  await b.command('Page.addScriptToEvaluateOnNewDocument',{source:PHASES})
  await b.command('Page.navigate',{url:base+'/'});await b.waitFor(`!!${H}&&${H}.width>0`,30000)
  const initial=await homeState(b),log=[]
  // Scroll attempts throughout the welcome: reveal, Andy, dock climb and greeting.
  const start=Date.now()
  while(Date.now()-start<9000){await attempt(b,metrics);const s=await homeState(b);log.push([s.scrollY,s.scrollX,s.canvasTop]);await sleep(250)}
  await b.waitFor(`${H}.dataset.phase==='autonomous'`,60000)
  const phases=await b.evaluate('window.__phases'),after=await homeState(b)
  results.home[name]={initial,after,phases,moved:log.filter(([y,x,t])=>y||x||t).length}
  check(initial.policy==='contained'&&initial.overflow==='hidden'&&initial.overscroll==='none'&&initial.fits,`${name}: Home is viewport-contained`)
  check(results.home[name].moved===0,`${name}: scroll attempts never move the scene`)
  check(phases.indexOf('groundedPet')>phases.indexOf('gripReveal')&&phases.indexOf('gripReveal')>=0,`${name}: welcome completes through the dock and petting (${phases.join(' → ')})`)
  check(b.errors.length===0,`${name}: no runtime errors`)
  return b
 }catch(error){await b.close();throw error}
}

async function homeRoutes(){
 const b=await home('desktop-wheel',{width:1440,height:900,dpr:1},async(b,m)=>{
  for(const [dx,dy] of [[0,120],[0,-120],[80,0],[0,400],[-80,-400]])await b.command('Input.dispatchMouseEvent',{type:'mouseWheel',x:m.width/2,y:m.height*.6,deltaX:dx,deltaY:dy})
  await b.evaluate('scrollTo(0,300)')})
 try{
  // Home → Work: normal scrolling while Home stays retained (hidden).
  await b.evaluate(`document.querySelector('#footer button[aria-label="Work"]').click()`);await b.waitFor(`location.pathname==='/work'`);await sleep(1200)
  await b.evaluate('scrollTo(0,500)');await sleep(100)
  const work=await homeState(b);work.retained=await b.evaluate(`document.querySelector('[data-retained-home]')?.dataset.retainedHome`)
  check(work.policy==='document'&&work.overflow!=='hidden'&&work.scrollY>0&&work.retained==='suspended','Work scrolls while Home is retained')
  // Work (scrolled) → Home: origin re-established, no shift, no replay.
  await b.evaluate(`document.querySelector('#footer button[aria-label="Home"]').click()`);await b.waitFor(`location.pathname==='/'`);await sleep(300)
  const returned=await homeState(b)
  check(returned.scrollY===0&&returned.canvasTop===0&&returned.policy==='contained'&&returned.phase==='autonomous','Work → Home re-establishes the scroll origin without replay')
  // Browser back/forward.
  await b.evaluate('history.back()');await b.waitFor(`location.pathname==='/work'`);await sleep(500)
  const backWork=await homeState(b);await b.evaluate('scrollTo(0,200)');await sleep(50);backWork.scrolled=await b.evaluate('scrollY')
  check(backWork.policy==='document'&&backWork.overflow!=='hidden'&&backWork.scrolled>0,'back to Work restores normal scrolling')
  await b.evaluate('history.forward()');await b.waitFor(`location.pathname==='/'`);await sleep(300)
  const forward=await homeState(b)
  check(forward.scrollY===0&&forward.canvasTop===0&&forward.overflow==='hidden','forward to Home is contained at its origin')
  // Home → Craft → Home.
  await b.evaluate(`document.querySelector('#footer button[aria-label="Craft"]').click()`);await b.waitFor(`location.pathname==='/craft'`);await sleep(800)
  await b.evaluate('scrollTo(0,400)');await sleep(50)
  const craft=await homeState(b);check(craft.policy==='document'&&craft.scrollY>0,'Craft scrolls while Home is retained')
  await b.evaluate(`document.querySelector('#footer button[aria-label="Home"]').click()`);await b.waitFor(`location.pathname==='/'`);await sleep(300)
  const home2=await homeState(b);check(home2.scrollY===0&&home2.canvasTop===0,'Craft → Home contained')
  // Accessibility: zoomed text scaling (layout shrink) keeps Home contained.
  await b.command('Emulation.setDeviceMetricsOverride',{width:960,height:600,deviceScaleFactor:1.5,mobile:false});await sleep(400)
  const zoom=await homeState(b);check(zoom.fits&&zoom.scrollY===0,'browser zoom keeps Home within its viewport')
  results.home.routes={work,returned,backWork,forward,craft,home2,zoom}
 }finally{await b.close()}
}

async function homeMobile(){
 const touch=async(b,m)=>{for(const d of [300,-300])await b.command('Input.synthesizeScrollGesture',{x:m.width/2,y:m.height*.62,yDistance:-d,speed:1800,gestureSourceType:'touch'})}
 const b=await home('mobile-touch',{width:390,height:844,dpr:3,mobile:true},touch)
 try{
  // Orientation change and browser-chrome resize (genuine viewport changes) stay contained.
  await b.command('Emulation.setDeviceMetricsOverride',{width:390,height:760,deviceScaleFactor:3,mobile:true});await sleep(300)
  const chrome=await homeState(b);check(chrome.fits&&chrome.scrollY===0,'browser chrome resize stays contained')
  await b.command('Emulation.setDeviceMetricsOverride',{width:844,height:390,deviceScaleFactor:3,mobile:true,screenOrientation:{type:'landscapePrimary',angle:90}});await sleep(400)
  const landscape=await homeState(b);results.home.landscape=landscape
  // Below the 400px world minimum the deliberate fallback scrolls (no clipped ground).
  check(landscape.overflow!=='hidden'&&landscape.overscroll==='none','short landscape viewport uses the scrollable fallback')
  await b.command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:3,mobile:true,screenOrientation:{type:'portraitPrimary',angle:0}});await sleep(400)
  const portrait=await homeState(b);check(portrait.fits&&portrait.overflow==='hidden'&&portrait.scrollY===0,'portrait return is contained at its origin')
  results.home.orientation={chrome,landscape,portrait}
 }finally{await b.close()}
}

async function homeReducedMotion(){
 const b=await worldBrowser({width:1440,height:900,dpr:1})
 try{
  await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]})
  await b.command('Page.navigate',{url:base+'/'});await b.waitFor(`!!${H}&&${H}.width>0`,30000)
  for(let i=0;i<6;i++)await wheel(b,200,720,500)
  const s=await homeState(b);results.home.reducedMotion=s
  check(s.scrollY===0&&s.overflow==='hidden','reduced motion Home is contained')
 }finally{await b.close()}
}

try{
 await work();await workPhone();await homeRoutes();await homeMobile();await homeReducedMotion()
}catch(error){results.errors.push(String(error.stack||error));throw error}
finally{writeFileSync(join(out,'results.json'),JSON.stringify(results,null,2));console.log(JSON.stringify(results,null,1))}
