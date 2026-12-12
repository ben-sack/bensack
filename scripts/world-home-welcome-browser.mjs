import assert from 'node:assert/strict'
import {writeFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'
import {worldBrowser} from './world-browser-session.mjs'

// First-visit Home welcome and retained-Home continuity on the real development
// Home (the review gate enables the sequence only outside production).
// Ordering is asserted from recorded state transitions, not screenshots.
// Usage: node scripts/world-home-welcome-browser.mjs http://127.0.0.1:3000
const base=process.argv[2]||'http://127.0.0.1:3000'
const out=join(process.env.WORLD_ARTIFACT_DIR||'.screenshots/world-preview','home-welcome');mkdirSync(out,{recursive:true})
const width=Number(process.env.WORLD_WIDTH||1440),height=Number(process.env.WORLD_HEIGHT||900)
const b=await worldBrowser({width,height,consoleErrors:true}),results=[]
const canvas=`document.querySelector('canvas[data-world-audio-interaction]')`,api=`${canvas}?.__worldPreview`,home=`${api}.inspectHome()`
// In-page recorder: every phase change with visibility, actor and reveal state.
const recorder=`(()=>{if(window.__welcome)return;const log=window.__welcome=[];let c=null
 const sample=()=>{const a=c?.__worldPreview;if(!a?.inspectHome)return;const h=a.inspectHome(),r=c.getBoundingClientRect()
  log.push({t:performance.now(),phase:c.dataset.phase,ben:h.ben,andy:h.andy,reveal:h.reveal.active,arrival:h.welcome?.arrival,age:h.welcome?.age,screenLeft:-(r.width/2-450),tuning:h.tuning})}
 const watch=()=>{const next=document.querySelector('canvas[data-world-audio-interaction]');if(next&&next!==c){c=next;new MutationObserver(sample).observe(c,{attributes:true,attributeFilter:['data-phase']})}}
 new MutationObserver(watch).observe(document,{subtree:true,childList:true});watch()
 // Sample Andy's gait while she owns the entrance, through the existing frames.
 const gait=()=>{const a=c?.__worldPreview;if(a?.inspectHome){const h=a.inspectHome();if(h.welcome?.phase==='andyEntering')(window.__gaits??=new Set()).add(h.andy.state)}requestAnimationFrame(gait)};requestAnimationFrame(gait)})()`
const phases=()=>b.evaluate(`(window.__welcome||[]).map(e=>e.phase)`)
const log=()=>b.evaluate(`window.__welcome||[]`)
async function fresh(path='/',{reduced=false}={}){
 await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:reduced?'reduce':'no-preference'}]})
 await b.command('Page.navigate',{url:base+path});await b.waitFor(`document.readyState!=='loading'`)
 await b.evaluate(`sessionStorage.clear();localStorage.clear()`)
 await b.command('Page.reload');await b.waitFor(`document.readyState!=='loading'`);await b.evaluate(recorder)
}
const dock=label=>b.evaluate(`document.querySelector('#footer button[aria-label="${label}"]').click()`)
const claimed=()=>b.evaluate(`sessionStorage.getItem('sack.world-preview.intro.v1')==='1'`)
const autonomous=(t=60000)=>b.waitFor(`${canvas}?.dataset.phase==='autonomous'`,t)
const ORDER=['revealingScene','environmentHold','andyEntering','andySettling','preBenHold','gripReveal','grip','peek','pull','hoist','recover','climbEndpoint','dockSettle','greet','depthWalk']
try{
 await b.command('Page.addScriptToEvaluateOnNewDocument',{source:recorder})
 // 1. Complete first-visit sequence.
 await fresh('/');await b.waitFor(`${api}?.inspectHome`,60000);await autonomous()
 const entries=await log(),seq=entries.map(e=>e.phase)
 let at=-1;for(const p of ORDER){const i=seq.indexOf(p);assert.ok(i>at,`${p} follows the previous phase: ${seq.join(' → ')}`);at=i}
 assert.ok(seq.includes('groundedPet'),'Ben pets Andy where safe: '+seq.join(' → '))
 assert.equal(seq.at(-1),'autonomous')
 for(const e of entries.filter(e=>['revealingScene','environmentHold'].includes(e.phase)))assert.deepEqual([e.ben.visible,e.andy.visible],[false,false],'both actors hidden while the scene establishes')
 const hold=entries.find(e=>e.phase==='environmentHold');assert.equal(hold.reveal,false,'environment hold begins only after the actual reveal completes')
 const enter=entries.find(e=>e.phase==='andyEntering')
 assert.equal(enter.reveal,false);assert.ok(enter.andy.visible&&!enter.ben.visible,'Andy enters alone')
 assert.ok(enter.andy.x<enter.screenLeft,'Andy begins beyond the left viewport edge: '+enter.andy.x+' < '+enter.screenLeft)
 assert.ok(enter.arrival.x>enter.screenLeft,'and runs to a visible destination')
 const gaits=await b.evaluate(`[...(window.__gaits||[])]`);assert.ok(gaits.includes('trot'),'native trot run: '+gaits);assert.ok(gaits.every(g=>['trot','walk','idle'].includes(g)),'only native locomotion: '+gaits)
 const settle=entries.find(e=>e.phase==='andySettling'),pre=entries.find(e=>e.phase==='preBenHold'),grip=entries.find(e=>e.phase==='gripReveal')
 assert.ok(!settle.ben.visible&&!pre.ben.visible,'Ben stays hidden until his dock entrance')
 assert.ok(['idle','wag','sit'].includes(pre.andy.state),'Andy settled before Ben begins: '+pre.andy.state)
 assert.ok((grip.t-pre.t)/1000>=pre.tuning.preBenHold-.05,'pre-Ben hold elapsed')
 const final=await b.evaluate(home)
 assert.equal(final.welcome.handoffs,1);assert.equal(final.welcome.dockHandoffs,1);assert.match(final.welcome.reason,/^completed/)
 assert.ok(final.ben.visible&&final.andy.visible);assert.equal(final.owner==='Welcome',false)
 assert.equal(await claimed(),true,'the visible welcome consumed this tab session')
 await b.screenshot(join(out,'complete.png'))
 results.push({welcome:seq,gaits,arrival:enter.arrival,ms:Math.round(entries.at(-1).t-entries[0].t)})
 // 2. Home → Work: one suspended runtime, no frames/listeners/observers, hidden and inert.
 await sleep(1500)
 const before=await b.evaluate(home)
 await b.evaluate(`window.__draws=0;const clear=CanvasRenderingContext2D.prototype.clearRect;CanvasRenderingContext2D.prototype.clearRect=function(...a){if(this.canvas.hasAttribute('data-world-audio-interaction'))window.__draws++;return clear.apply(this,a)}`)
 await dock('Work');await b.waitFor(`location.pathname==='/work'&&document.querySelector('[data-document-world="work"]')?.dataset.ready==='true'`,30000)
 const away=await b.evaluate(`(()=>{const r=document.querySelector('[data-retained-home]'),c=${canvas};return {state:r?.dataset.retainedHome,hidden:r?.hidden,inert:r?.hasAttribute('inert'),display:getComputedStyle(r).display,suspended:c?.dataset.suspended,width:c?.width,focusable:!!r?.querySelector('a,button')&&r.querySelector('a,button')===document.activeElement,headerCount:document.querySelectorAll('[data-retained-home] header').length,title:document.title}})()`)
 assert.deepEqual([away.state,away.hidden,away.inert,away.display,away.suspended,away.width,away.headerCount],['suspended',true,true,'none','true',0,0])
 const suspendedState=await b.evaluate(home);assert.equal(suspendedState.lifecycle.scheduler,false);assert.equal(suspendedState.lifecycle.suspends,1)
 const draws0=await b.evaluate('window.__draws');await sleep(1500);assert.equal(await b.evaluate('window.__draws'),draws0,'Home does not draw while Work is active')
 // Resize while away: Home must revalidate on return.
 await b.command('Emulation.setDeviceMetricsOverride',{width:width-200,height,deviceScaleFactor:1,mobile:false});await sleep(300)
 await b.command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});await sleep(300)
 // 3. Work → Home: same runtime, actors where they were, no reveal/welcome replay, no new decode.
 await dock('Home');await b.waitFor(`location.pathname==='/'`)
 const back=await b.evaluate(`(()=>{const c=${canvas};return {width:c.width,css:c.getBoundingClientRect().width,suspended:c.dataset.suspended,revealing:c.dataset.revealing,phase:c.dataset.phase}})()`)
 assert.deepEqual([back.width>0,back.suspended,back.revealing,back.phase],[true,'false','false','autonomous'])
 const after=await b.evaluate(home)
 assert.equal(after.lifecycle.resumes,1);assert.equal(after.lifecycle.scheduler,true)
 assert.equal(after.assets.imageMisses,before.assets.imageMisses,'no new image admission on return');assert.equal(after.assets.manifestMisses,before.assets.manifestMisses)
 assert.ok(Math.abs(after.ben.x-before.ben.x)<40&&Math.abs(after.andy.x-before.andy.x)<40,'actors continue from their places, not spawn points')
 assert.equal(await b.evaluate(`(window.__welcome||[]).filter(e=>e.phase==='andyEntering').length`),1,'no replay on return')
 await b.screenshot(join(out,'return-from-work.png'))
 results.push({retained:{before:{ben:before.ben.x,andy:before.andy.x},suspended:{ben:suspendedState.ben.x,andy:suspendedState.andy.x},after:{ben:after.ben.x,andy:after.andy.x},assets:after.assets}})
 // Craft cycle too.
 await dock('Craft');await b.waitFor(`location.pathname==='/craft'`);await sleep(600)
 await dock('Home');await b.waitFor(`location.pathname==='/'&&${canvas}.dataset.suspended==='false'`)
 assert.equal((await b.evaluate(home)).lifecycle.resumes,2)
 // 4. Refresh after the welcome: no replay.
 await b.reload();await b.waitFor(`${api}?.inspectHome`,60000);await autonomous(20000)
 assert.equal((await phases()).includes('andyEntering'),false,'refresh does not replay the welcome')
 results.push({refresh:'no replay'})
 // 5. Leaving during Andy's arrival consumes the welcome and returns to a coherent world.
 await b.evaluate(`${api}.resetWelcomeClaim()`);await b.reload();await b.waitFor(`${api}?.inspectHome`,60000)
 await b.waitFor(`${canvas}.dataset.phase==='andyEntering'`,20000);await sleep(400)
 await dock('Work');await b.waitFor(`location.pathname==='/work'`)
 const mid=await b.evaluate(home);assert.equal(mid.welcome.phase,'autonomous');assert.match(mid.welcome.reason,/interrupted/)
 assert.ok(mid.andy.visible&&mid.ben.visible&&mid.andy.x>-(width/2-450)&&mid.ben.platform==='ground','coherent, visible, onscreen actors')
 await dock('Home');await b.waitFor(`location.pathname==='/'`);await sleep(800)
 const resumed=await b.evaluate(home)
 assert.equal(resumed.welcome.phase,'autonomous');assert.equal(resumed.welcome.handoffs,1,'exactly one release');assert.equal(await claimed(),true)
 results.push({interruptedDuringAndy:{reason:mid.welcome.reason,andy:mid.andy.x,ben:mid.ben.x}})
 // 6. Direct interaction during the reveal releases the welcome cleanly.
 await b.evaluate(`${api}.resetWelcomeClaim()`);await b.reload();await b.waitFor(`${canvas}?.dataset.phase==='revealingScene'`,60000)
 const box=await b.evaluate(`${canvas}.getBoundingClientRect().toJSON()`)
 for(const type of ['mousePressed','mouseReleased'])await b.command('Input.dispatchMouseEvent',{type,x:box.width/2+120,y:box.height*.88+12,button:'left',clickCount:1})
 await autonomous(5000);const clicked=await b.evaluate(home)
 assert.ok(clicked.ben.visible&&clicked.andy.visible);assert.match(clicked.welcome.reason,/interrupted/)
 results.push({pointerDuringReveal:clicked.welcome.reason})
 // 7. Direct Work entry, then first Home visit: plays once.
 await fresh('/work');await b.waitFor(`document.querySelector('[data-document-world="work"]')?.dataset.ready==='true'`,30000)
 assert.equal(await b.evaluate(`!!document.querySelector('[data-retained-home]')`),false,'Home is created lazily')
 await dock('Home');await b.waitFor(`${canvas}?.dataset.phase==='andyEntering'`,30000)
 await b.evaluate(`${api}.skipEntrance()`);await autonomous(5000);results.push({workFirst:'welcome plays on first Home visit'})
 // 8. Reduced motion: established static scene, no claim consumed.
 await fresh('/',{reduced:true});await b.waitFor(`${api}?.inspectHome`,60000);await autonomous(10000)
 const still=await b.evaluate(home)
 assert.ok(still.ben.visible&&still.andy.visible);assert.equal(still.reveal.active,false);assert.equal(await claimed(),false,'reduced motion does not consume the session welcome')
 assert.equal((await phases()).includes('andyEntering'),false)
 results.push({reducedMotion:'static established scene'})
 await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]})
 // 9. Development replay never consumes or reads the production claim.
 await fresh('/dev');await b.waitFor(`${api}?.runPreview&&${api}.inspectPreview().ready`,60000)
 assert.equal(await b.evaluate(`${api}.inspectEntrance().phase`),'autonomous','/dev waits for Play')
 assert.equal(await b.evaluate(`${api}.runPreview('andyArrival',{environmentHold:0})`),true)
 await b.waitFor(`${api}.inspectPreview().complete===true`,30000)
 assert.equal(await claimed(),false,'review replay leaves the Home claim untouched')
 results.push({devReplay:'isolated'})
 assert.deepEqual(b.errors,[]);assert.deepEqual(b.failures,[])
 writeFileSync(join(out,'results.json'),JSON.stringify({results,errors:b.errors},null,2))
 console.log(JSON.stringify(results,null,1))
}catch(error){
 console.error(JSON.stringify({results,error:String(error?.stack||error),errors:b.errors,failures:b.failures,state:await b.evaluate(home).catch(()=>null),log:await log().catch(()=>null)},null,1))
 await b.screenshot(join(out,'failure.png')).catch(()=>{});process.exitCode=1
}finally{await b.close()}
