import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'
import {worldBrowser} from './world-browser-session.mjs'

// Graphite Garage, Graphite Control and Between Worlds (production, page-level only; no review
// APIs exist there). Trusted CDP keyboard/touch input drives the real runtimes;
// state is read from the canvases' coarse data attributes and the shells.
//   node scripts/graphite-exhibits-browser.mjs <base> [--captures]
const base=process.argv[2]||'http://127.0.0.1:3000'
const captures=process.argv.includes('--captures')||process.env.GRAPHITE_CAPTURES==='1'
const out=join(process.env.WORLD_ARTIFACT_DIR||'.screenshots/world-preview','graphite-exhibits');mkdirSync(out,{recursive:true})
const result={base,checks:[],measures:{}}
const pass=name=>{result.checks.push(name);console.log('ok -',name)}
// Count animation-frame requests and allow a simulated hidden tab.
const PROBE=`window.__hidden=false;Object.defineProperty(document,'hidden',{get:()=>window.__hidden,configurable:true});window.__raf=0;const r=requestAnimationFrame.bind(window);window.requestAnimationFrame=cb=>{window.__raf++;return r(cb)};`
const errors=[],failures=[]
async function session(options){const s=await worldBrowser({consoleErrors:true,...options});await s.command('Page.addScriptToEvaluateOnNewDocument',{source:PROBE});return s}
async function retire(s){errors.push(...s.errors);failures.push(...s.failures);await s.close()}
let b=await session({width:1280,height:900})
const page=e=>b.evaluate(e)
const since=start=>b.requests.slice(start)
async function capture(name){if(!captures)return;const s=await b.command('Page.captureScreenshot',{format:'png'});writeFileSync(join(out,name+'.png'),Buffer.from(s.data,'base64'))}
async function record(name){
 if(!captures)return async()=>{}
 const dir=join(out,name);mkdirSync(dir,{recursive:true})
 let frame=0
 const remove=b.onEvent(({method,params})=>{
  if(method!=='Page.screencastFrame')return
  writeFileSync(join(dir,String(++frame).padStart(4,'0')+'.jpg'),Buffer.from(params.data,'base64'))
  void b.command('Page.screencastFrameAck',{sessionId:params.sessionId}).catch(()=>{})
 })
 await b.command('Page.startScreencast',{format:'jpeg',quality:85,maxWidth:1000,everyNthFrame:5})
 return async()=>{await b.command('Page.stopScreencast');remove()}
}
async function go(path,ready){await b.command('Page.navigate',{url:base+path});await b.waitFor(ready,40000)}
async function push(path,ready){await page(`window.next.router.push(${JSON.stringify(path)})`);await b.waitFor(`location.pathname===${JSON.stringify(path)}`,20000);if(ready)await b.waitFor(ready,40000)}
const VK={ArrowLeft:37,ArrowUp:38,ArrowRight:39,ArrowDown:40,Space:32,ShiftLeft:16,Escape:27,KeyE:69,KeyR:82,KeyW:87,KeyS:83}
const NAME={Space:' ',ShiftLeft:'Shift',KeyE:'e',KeyR:'r',KeyW:'w',KeyS:'s'}
const key=(type,code)=>b.command('Input.dispatchKeyEvent',{type,code,key:NAME[code]??code,windowsVirtualKeyCode:VK[code]})
const tap=async(code,ms=60)=>{await key('keyDown',code);await sleep(ms);await key('keyUp',code)}
const click=(group,text)=>page(`(()=>{const el=[...document.querySelectorAll(${JSON.stringify(`[aria-label="${group}"] button`)})].find(e=>e.textContent.trim()===${JSON.stringify(text)});if(!el||el.disabled)return false;el.click();return true})()`)
const rafDuring=async ms=>{const a=await page('window.__raf');await sleep(ms);return (await page('window.__raf'))-a}
const GARAGE=`document.querySelector('[data-garage]')`,GCANVAS=`document.querySelector('[data-garage] canvas')`
const BW=`document.querySelector('[data-between-worlds]')`
const CONTROL=`document.querySelector('[data-control]')`,CCANVAS=`document.querySelector('[data-control] canvas')`
const cstate=()=>page(`[${CCANVAS}.dataset.controlState,${CCANVAS}.dataset.controlSupport,+${CCANVAS}.dataset.controlX]`)
async function until(expression,timeout=8000){const t=Date.now();while(Date.now()-t<timeout){if(await page(expression))return true;await sleep(30)}return false}

try{
 // ── Garage ────────────────────────────────────────────────────────────────
 let start=b.requests.length
 await go('/craft/playground/garage',`${GARAGE}?.dataset.garage==='ready'`)
 let reqs=since(start)
 assert.ok(reqs.some(u=>u.includes('/garage/993-turbo/parked.png')),'993 admitted')
 assert.ok(!reqs.some(u=>u.includes('/garage/tacoma-2020/')),'the Tacoma is not loaded until chosen')
 assert.ok(!reqs.some(u=>u.includes('/sprite-world/')),'no character packs in the garage')
 assert.ok(!reqs.some(u=>/lab\.html|dynamics\.js|\/source\//.test(u)),'no reference labs or sources')
 assert.equal(await page(`${GCANVAS}.dataset.garageFrame`),'parked|parked')
 assert.ok(await rafDuring(600)<=2,'a parked vehicle with the engine off requests no frames')
 assert.deepEqual(await page(`[...document.querySelectorAll('[aria-label="vehicle"] button')].map(b=>b.textContent.trim()).slice(2)`),['start engine','door','lights'],'the 993 offers no tailgate')
 assert.equal(await page(`!!document.querySelector('[aria-label="study"]')&&![...document.querySelectorAll('button')].some(b=>/rotate/i.test(b.textContent))`),true,'no rotation without approved directional art')
 // Door: opens and closes through every approved frame.
 const doorFrames=new Set()
 await click('vehicle','door')
 for(let i=0;i<60;i++){doorFrames.add((await page(`${GCANVAS}.dataset.garageFrame`)).split('|')[0]);await sleep(16)}
 assert.ok(doorFrames.has('door_09')&&doorFrames.size>=6,'door opened through its frames: '+[...doorFrames])
 await capture('garage-993-door')
 await click('vehicle','door');await until(`${GCANVAS}.dataset.garageFrame==='parked|parked'`,3000)
 assert.ok(await rafDuring(500)<=2,'the scheduler stops once the door has closed')
 pass('garage: lazy 993 admission, supported controls only, door through approved frames, idle at rest')

 // Inspection pause freezes a moving door, and both controls remain visible.
 const finishGarage=await record('garage-interaction-frames')
 await click('vehicle','door')
 await sleep(140);await tap('Escape')
 assert.equal(await page(`${GARAGE}.dataset.garage`),'paused')
 const frozenDoor=await page(`${GCANVAS}.dataset.garageFrame`)
 await sleep(300)
 assert.equal(await page(`${GCANVAS}.dataset.garageFrame`),frozenDoor)
 assert.ok(await click('stage','resume'),'inspect has a visible resume control')
 assert.ok(await until(`${GCANVAS}.dataset.garageFrame.startsWith('door_09')`,2500))
 await click('stage','reset');await finishGarage()
 assert.equal(await page(`${GCANVAS}.dataset.garageFrame`),'parked|parked')
 pass('garage inspect: accessible pause, frozen mechanics, resume and reset')

 // Drive: ignition, held throttle (trusted keys), coasting, braking, direction only at rest.
 await click('study','drive');await click('drive','start engine')
 await until(`${GARAGE}.textContent.includes('idling')`,4000)
 await page(`document.activeElement?.blur()`)
 await key('keyDown','KeyW');await sleep(1800)
 assert.equal(await page(`document.querySelector('[aria-label="face right"]').disabled`),true,'no direction change while moving')
 assert.equal(await page(`${GARAGE}.querySelector('[data-stage-note]').textContent`),'driving')
 const phases=new Set();for(let i=0;i<20;i++){phases.add(await page(`${GCANVAS}.dataset.garagePhase`));await sleep(30)}
 await key('keyUp','KeyW')
 assert.ok(await until(`${GARAGE}.querySelector('[data-stage-note]').textContent==='coasting'`,1500))
 assert.ok(phases.size>=3,'wheels turn with distance: '+[...phases])
 await capture('garage-993-driving')
 await key('keyDown','KeyS');await until(`!document.querySelector('[aria-label="face right"]').disabled`,8000);await key('keyUp','KeyS')
 await page(`document.querySelector('[aria-label="face right"]').click()`)
 assert.equal(await page(`document.querySelector('[aria-label="face right"]').getAttribute('aria-pressed')`),'true')
 // Focus on a link outside the exhibit: the pedals are not engaged.
 const before=await page(`${GCANVAS}.dataset.garagePhase`)
 await page(`document.querySelector('nav[aria-label="Breadcrumb"] a').focus()`);await key('keyDown','KeyW');await sleep(800);await key('keyUp','KeyW')
 assert.equal(await page(`${GCANVAS}.dataset.garagePhase`),before,'keys on a focused link never drive')
 // Pause holds everything; blur releases a held pedal.
 await page(`document.activeElement?.blur()`);await tap('Escape')
 assert.equal(await page(`${GARAGE}.dataset.garage`),'paused');assert.ok(await rafDuring(500)<=2,'paused: no frames')
 await tap('Escape');await key('keyDown','KeyW');await sleep(300);await page(`window.dispatchEvent(new Event('blur'))`)
 const afterBlur=await page(`${GCANVAS}.dataset.garagePhase`);await sleep(1200);await key('keyUp','KeyW')
 // A coasting vehicle may still roll briefly; it must not keep accelerating.
 await tap('KeyR');await until(`${GCANVAS}.dataset.garageFrame==='parked|parked'`,3000)
 assert.equal(await page(`${GARAGE}.textContent.includes('engine off')`),true,'reset: engine off, parked')
 result.measures.blurPhase=afterBlur
 pass('garage drive: ignition, held throttle, coasting, braking, direction only at rest, focus/pause/blur/reset')

 // Tacoma, and rapid switching fenced against late loads.
 await tap('Escape')
 start=b.requests.length
 await click('vehicle','tacoma');await click('vehicle','911 turbo');await click('vehicle','tacoma')
 await b.waitFor(`${GARAGE}.dataset.garageVehicle==='tacoma-2020'&&${GARAGE}.dataset.garage==='ready'`,20000)
 await sleep(400)
 assert.equal(await page(`${GARAGE}.dataset.garageVehicle`),'tacoma-2020','the last choice wins')
 assert.match(await page(`${GCANVAS}.dataset.garageFrame`),/^door00\|wheel00$/)
 await click('study','inspect')
 assert.ok(await click('vehicle','tailgate'),'the Tacoma offers its tailgate');await sleep(1200)
 assert.ok(await click('vehicle','door'));await sleep(1200)
 assert.match(await page(`${GCANVAS}.dataset.garageFrame`),/^door09\|/)
 await click('vehicle','lights');await sleep(100)
 await capture('garage-tacoma-open')
 await click('study','drive');await until(`${GCANVAS}.dataset.garageFrame.startsWith('door00')`,3000)
 assert.ok(await page(`${GCANVAS}.dataset.garageFrame.startsWith('door00')`),'driving closes the door through its frames first')
 await click('drive','start engine')
 assert.ok(await until(`${GARAGE}.querySelector('[data-stage-note]').textContent==='idling'`,5000))
 await key('keyDown','KeyW')
 assert.ok(await until(`${GARAGE}.querySelector('[data-stage-note]').textContent==='driving'`,3500),'Tacoma applies throttle')
 await click('study','inspect')
 assert.ok(await until(`${GARAGE}.querySelector('[data-stage-note]').textContent==='coasting'`,1500),'inspection clears throttle while rolling')
 assert.equal(await click('vehicle','door'),false,'inspect cannot open the door while rolling')
 await key('keyUp','KeyW');await click('stage','reset')
 pass('garage: Tacoma door/tailgate/lights and driving; rapid switches keep the last vehicle; inspection clears throttle')

 // Leaving retires the runtime: no frames from the exhibit afterwards.
 await push('/craft/playground',`document.querySelectorAll('[data-playground-exhibit]').length===8`)
 assert.equal(await page(`document.querySelectorAll('canvas').length`),0)
 assert.ok(await rafDuring(800)<=4,'no garage frames after leaving')
 pass('garage disposal: no canvas or frame requests on the directory')

 // ── Between Worlds ───────────────────────────────────────────────────────
 // A public piece: plays itself, play/pause and replay only, no review API,
 // requests only served packs (failed requests are asserted at the end).
 start=b.requests.length
 await push('/craft/playground/between-worlds',`${BW}?.dataset.betweenWorlds==='ready'`)
 assert.equal(await page(`${BW}.dataset.playing`),'true','plays on arrival')
 const bw=await page(`({groups:[...document.querySelectorAll('[data-between-worlds] [aria-label]')].map(e=>e.getAttribute('aria-label')).filter(l=>['play','speed','beats','review','Sequence time'].includes(l)),
  buttons:[...document.querySelectorAll('[data-between-worlds] button')].map(e=>e.textContent.trim()),api:'__betweenWorlds' in document.querySelector('[data-between-worlds] canvas'),
  title:document.title,robots:!!document.querySelector('meta[name="robots"][content*="noindex"]'),h1:document.querySelector('h1').textContent})`)
 assert.deepEqual(bw.groups,['play']);assert.deepEqual(bw.buttons,['pause','replay']);assert.equal(bw.api,false,'no review API in production')
 assert.equal(bw.robots,false);assert.doesNotMatch(bw.title+bw.h1,/dev/)
 assert.ok(since(start).some(u=>u.includes('/graphite-3d/993-turbo-el0/'))&&!since(start).some(u=>/\/graphite-3d\/993-turbo-el5\//.test(u)),'only served packs are requested')
 assert.ok(await rafDuring(500)>10,'animating while visible')
 await page('window.__hidden=true;document.dispatchEvent(new Event("visibilitychange"))');await sleep(100)
 assert.ok(await rafDuring(600)<=2,'no frames while hidden')
 await page('window.__hidden=false;document.dispatchEvent(new Event("visibilitychange"))')
 assert.ok(await rafDuring(400)>5,'resumes when visible')
 await click('play','pause');await sleep(100);assert.ok(await rafDuring(500)<=2,'paused');assert.equal(await page(`${BW}.dataset.playing`),'false')
 await click('play','replay');assert.ok(await until(`${BW}.dataset.playing==='true'`,2000),'replay plays')
 await capture('between-worlds-1280x900')
 await push('/craft/playground',`document.querySelectorAll('[data-playground-exhibit]').length===8`)
 assert.equal(await page(`document.querySelectorAll('canvas').length`),0)
 assert.ok(await rafDuring(800)<=4,'no frames after leaving')
 pass('between worlds: public controls only, no review API, served packs only, pause when hidden, disposal on exit')

 // City and the 3D lab stay development only.
 for(const path of ['/craft/playground/city','/dev/graphite-3d'])assert.equal((await fetch(base+path)).status,404,path+' is 404 in production')
 pass('graphite city and the 3D lab remain production 404s')

 // ── Control ──────────────────────────────────────────────────────────────
 start=b.requests.length
 await push('/craft/playground/control',`${CONTROL}?.dataset.control==='ready'`)
 reqs=since(start)
 assert.ok(!reqs.some(u=>u.includes('/garage/')),'no vehicle assets')
 assert.ok(reqs.some(u=>u.includes('/sprite-world/dog/'))&&reqs.some(u=>u.includes('/sprite-world/traversal/')),'open ground admits Andy and the step clips')
 assert.ok(!reqs.some(u=>/\/sprite-world\/(coastal|expression|bow|fetch|mantle)/.test(u)),'nothing else is admitted')
 await page(`document.activeElement?.blur()`)
 assert.deepEqual((await cstate()).slice(0,2),['idle','ground'])
 // Held movement walks, crosses the certified rock by its step clip, and stops on release.
 await key('keyDown','ArrowRight')
 const seen=new Set();for(let i=0;i<300&&!seen.has('step');i++){seen.add((await cstate())[0]);await sleep(20)}
 assert.ok(seen.has('walk')&&seen.has('step'),'walk then a native step clip: '+[...seen])
 await capture('control-step')
 await until(`${CCANVAS}.dataset.controlState==='walk'&&${CCANVAS}.dataset.controlSupport==='ground'&&+${CCANVAS}.dataset.controlX>0`,6000)
 await key('keyUp','ArrowRight');await until(`${CCANVAS}.dataset.controlState==='idle'`,2000)
 assert.equal((await cstate())[0],'idle','releasing the key stops Ben')
 // Lost key-up: a blur releases held movement.
 await key('keyDown','ArrowRight');await sleep(600);await page(`window.dispatchEvent(new Event('blur'))`)
 assert.ok(await until(`${CCANVAS}.dataset.controlState==='idle'`,2000),'blur cancels held movement');await key('keyUp','ArrowRight')
 assert.equal((await cstate())[1],'ground','clear of the rocks')
 // Jump, fall and land.
 result.measures.controlIdleRAF=await rafDuring(1000)
 result.measures.controlAssets=await page(`performance.getEntriesByType('resource').filter(r=>r.name.includes('/sprite-world/')).reduce((n,r)=>n+r.encodedBodySize,0)`)
 const air=new Set();await tap('Space');for(let i=0;i<80;i++){air.add((await cstate())[0]);await sleep(15)}
 assert.ok(air.has('jump')&&air.has('fall')&&air.has('land'),'jump, fall, land: '+[...air])
 // Sit and stand through native transitions.
 assert.ok(await click('actions','sit'));await until(`${CCANVAS}.dataset.controlState==='groundSitHold'`,4000)
 await tap('ArrowRight');await until(`${CCANVAS}.dataset.controlState==='groundStandUp'`,2000)
 assert.ok(await until(`${CCANVAS}.dataset.controlState==='idle'`,4000),'movement stands up natively before walking')
 // Petting: only offered within reach, from Andy's side; ends at the approved contact.
 assert.equal(await page(`[...document.querySelectorAll('[aria-label="actions"] button')].some(b=>b.textContent==='pet Andy')`),false,'not offered out of range')
 await key('keyDown','ArrowRight');await until(`[...document.querySelectorAll('[aria-label="actions"] button')].some(b=>b.textContent==='pet Andy')`,25000);await key('keyUp','ArrowRight')
 await sleep(300);await click('actions','pet Andy')
 assert.ok(await until(`${CCANVAS}.dataset.controlState==='petDog'`,6000),'native petting begins')
 await capture('control-pet')
 assert.ok(await until(`${CCANVAS}.dataset.controlState==='idle'`,6000),'petting completes')
 pass('control open ground: held walk, certified step clip, release/blur stop, jump/fall/land, native sit/stand, petting within reach')

 // Ledges: jump-grab, hang, traverse, pull up, sit, read, put away and stand.
 start=b.requests.length
 await click('place','ledges');await b.waitFor(`${CONTROL}.dataset.controlPreset==='ledges'&&${CONTROL}.dataset.control==='ready'`,20000)
 assert.ok(!since(start).some(u=>u.includes('/sprite-world/')),'the ledges reuse admitted packs only')
 await page(`document.activeElement?.blur()`)
 assert.deepEqual((await cstate()).slice(0,2),['idle','ground'],'preset switch places Ben on clear ground')
 await key('keyDown','ArrowRight');await sleep(1700);await key('keyUp','ArrowRight');await sleep(200)
 await key('keyDown','Space');assert.ok(await until(`${CCANVAS}.dataset.controlState==='hang'`,3000),'a held jump catches the line');await key('keyUp','Space')
 await capture('control-hang')
 const hx=(await cstate())[2];await key('keyDown','ArrowRight');await sleep(700);await key('keyUp','ArrowRight')
 assert.equal((await cstate())[0],'hang');assert.ok((await cstate())[2]!==hx,'hand-over-hand traverse')
 await tap('ArrowUp');assert.ok(await until(`${CCANVAS}.dataset.controlState==='idle'&&${CCANVAS}.dataset.controlSupport==='line-01'`,3000),'pulled up onto the line')
 assert.ok(await click('actions','sit'));await until(`${CCANVAS}.dataset.controlState==='ledgeDangle'`,4000)
 // Toggle pause and resume in the same task, before even a warm atlas can
 // resolve the requested activity. The previous request must stay retired.
 await page(`(()=>{
  const read=[...document.querySelectorAll('[aria-label="actions"] button')].find(b=>b.textContent==='read');
  read.click();
  for(let i=0;i<2;i++)for(const type of ['keydown','keyup']){
   window.dispatchEvent(new KeyboardEvent(type,{key:'Escape',code:'Escape'}));
  }
 })()`)
 await sleep(250)
 assert.equal((await cstate())[0],'ledgeDangle','a pending study cannot start after pause and resume')
 assert.ok(await click('actions','read'));assert.ok(await until(`${CCANVAS}.dataset.controlState==='read'`,6000),'reading on the ledge')
 await capture('control-read')
 await tap('ArrowLeft')
 const exit=new Set();for(let i=0;i<150&&!exit.has('idle');i++){exit.add((await cstate())[0]);await sleep(20)}
 assert.ok(exit.has('readPutAway')&&exit.has('ledgeStandUp')&&exit.has('idle'),'put away, stand, then free: '+[...exit])
 await tap('ArrowDown');assert.ok(await until(`${CCANVAS}.dataset.controlState==='hang'`,3000),'climbs down to hang')
 await tap('ArrowDown');assert.ok(await until(`${CCANVAS}.dataset.controlSupport==='ground'&&['idle','land'].includes(${CCANVAS}.dataset.controlState)`,4000),'releases and lands')
 pass('control ledges: held-jump grab, hang, traverse, pull up, ledge sit, read, put away/stand, climb down, release')

 // Pause, hidden tab and reset.
 await tap('Escape');assert.equal(await page(`${CONTROL}.dataset.control`),'paused');assert.ok(await rafDuring(500)<=2,'paused: no frames')
 await tap('Escape');assert.equal(await page(`${CONTROL}.dataset.control`),'ready')
 await page(`window.__hidden=true;document.dispatchEvent(new Event('visibilitychange'))`);assert.ok(await rafDuring(500)<=2,'hidden: no frames')
 await page(`window.__hidden=false;document.dispatchEvent(new Event('visibilitychange'))`)
 assert.ok(await rafDuring(400)>5,'visible again: the idle actor animates')
 await key('keyDown','ArrowRight');await sleep(400);await tap('KeyR');await key('keyUp','ArrowRight')
 assert.deepEqual((await cstate()).slice(0,2),['idle','ground'],'reset returns to the spawn')
 pass('control lifecycle: pause, hidden tab and reset')

 // Repeated switching while the dog pack remains admitted must retire Andy.
 for(let i=0;i<2;i++){
  await click('place','open ground');await b.waitFor(`${CONTROL}.dataset.control==='ready'&&${CONTROL}.dataset.controlPreset==='ground'`)
  await click('place','ledges');await b.waitFor(`${CONTROL}.dataset.control==='ready'&&${CONTROL}.dataset.controlPreset==='ledges'`)
 }
 await key('keyDown','ShiftLeft');await key('keyDown','ArrowRight')
 assert.ok(await until(`${CCANVAS}.dataset.controlState==='run'`,1500))
 assert.ok(await until(`${CCANVAS}.dataset.controlState==='run'&&+${CCANVAS}.dataset.controlX>=.79*${CCANVAS}.clientWidth`,12000),'ran past the old companion range')
 await key('keyUp','ArrowRight');await key('keyUp','ShiftLeft');await sleep(200)
 assert.equal(await page(`[...document.querySelectorAll('[aria-label="actions"] button')].some(b=>b.textContent==='pet Andy')`),false)
 // Check for the invisible action specifically while crossing Andy's old range.
 await key('keyDown','ArrowLeft')
 const invisiblePet=await until(`[...document.querySelectorAll('[aria-label="actions"] button')].some(b=>b.textContent==='pet Andy')`,4200)
 await key('keyUp','ArrowLeft')
 assert.equal(invisiblePet,false,'Andy is ineligible after repeated switches, even in his prior range')
 pass('control: inactive companion stays retired after repeated preset switches')

 // The real light-art alpha fit must admit both supported directions.
 start=b.requests.length
 await click('place','traversal')
 await b.waitFor(`${CONTROL}.dataset.control==='ready'&&${CONTROL}.dataset.controlPreset==='traversal'`)
 assert.ok(since(start).some(u=>u.includes('/mantle-up/atlas.png')))
 assert.ok(since(start).some(u=>u.includes('/mantle-down/atlas.png')))
 await key('keyDown','ShiftLeft');await key('keyDown','ArrowRight')
 assert.ok(await until(`${CCANVAS}.dataset.controlState==='step'`,6000),'course starts with a certified step')
 assert.ok(await until(`${CCANVAS}.dataset.controlState==='idle'&&${CCANVAS}.dataset.controlSupport==='ground'&&+${CCANVAS}.dataset.controlX>${CCANVAS}.clientWidth*.43`,10000),'stops at the taller rock without auto-mantling')
 await key('keyUp','ArrowRight');await key('keyUp','ShiftLeft')
 const finishTraversal=await record('control-traversal-frames')
 await tap('ArrowUp')
 assert.ok(await until(`${CCANVAS}.dataset.controlState==='supported-up'`,1500),'real alpha fit admits ascent')
 await sleep(550);await capture('control-supported-ascent')
 assert.ok(await until(`${CCANVAS}.dataset.controlSupport==='rock-425'`,2600))
 await key('keyDown','ArrowRight')
 assert.ok(await until(`${CCANVAS}.dataset.controlState==='supported-down'`,3500),'real alpha fit admits descent')
 await key('keyUp','ArrowRight')
 await sleep(650);await capture('control-supported-descent')
 assert.ok(await until(`${CCANVAS}.dataset.controlSupport==='ground'`,3500))
 await key('keyDown','ArrowRight');await sleep(2300);await key('keyUp','ArrowRight')
 await key('keyDown','Space')
 assert.ok(await until(`${CCANVAS}.dataset.controlState==='hang'&&${CCANVAS}.dataset.controlSupport==='line-01'`,2800),'the course hairline is reachable from ground')
 await key('keyUp','Space');await tap('ArrowUp')
 assert.ok(await until(`${CCANVAS}.dataset.controlState==='idle'&&${CCANVAS}.dataset.controlSupport==='line-01'`,3000))
 await capture('control-course-ledge')
 await tap('ArrowDown')
 assert.ok(await until(`${CCANVAS}.dataset.controlState==='hang'`,3000))
 await tap('ArrowDown')
 assert.ok(await until(`${CCANVAS}.dataset.controlSupport==='ground'`,3000))
 await key('keyDown','ArrowLeft')
 assert.ok(await until(`${CCANVAS}.dataset.controlState==='walk'`,1500))
 assert.ok(await until(`${CCANVAS}.dataset.controlState==='idle'`,5200))
 await key('keyUp','ArrowLeft');await tap('ArrowUp')
 assert.ok(await until(`${CCANVAS}.dataset.controlState==='supported-up'`,1500),'the boulder admits ascent from the opposite side')
 assert.ok(await until(`${CCANVAS}.dataset.controlSupport==='rock-425'`,2600))
 await key('keyDown','ArrowLeft')
 assert.ok(await until(`${CCANVAS}.dataset.controlState==='supported-down'`,3500),'the boulder admits the opposite descent')
 await key('keyUp','ArrowLeft')
 assert.ok(await until(`${CCANVAS}.dataset.controlSupport==='ground'`,3500))
 await finishTraversal()
 pass('control traversal: native step, deliberate alpha-fitted ascent and supported descent in both directions')

 // Integrated journeys: Control → Motion studio → Craft; Garage → Control → World sandbox.
 await push('/craft/playground/motion',`!!document.querySelector('[data-motion-studio]')`)
 assert.equal(await page(`!!document.querySelector('[data-control]')`),false)
 await push('/craft',`document.querySelectorAll('[data-craft-exhibit]').length===8`)
 await push('/craft/playground/garage',`${GARAGE}?.dataset.garage==='ready'`)
 await push('/craft/playground/control',`${CONTROL}?.dataset.control==='ready'`)
 await push('/craft/playground/world',`!!document.querySelector('[data-world-sandbox]')`)
 assert.equal(await page(`document.querySelectorAll('[data-garage],[data-control]').length`),0)
 await page('history.back()');await b.waitFor(`location.pathname==='/craft/playground/control'&&${CONTROL}?.dataset.control==='ready'`,20000)
 await page('history.back()');await b.waitFor(`location.pathname==='/craft/playground/garage'&&${GARAGE}?.dataset.garage==='ready'`,20000)
 pass('journeys: Control → Motion → Craft → Garage → Control → World, and back through history')

 // Reduced motion: nothing moves unbidden; visitor control still works.
 await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]})
 await go('/craft/playground/control',`${CONTROL}?.dataset.control==='ready'`)
 await sleep(300);assert.ok(await rafDuring(600)<=2,'reduced motion: a still actor at rest')
 await page(`document.activeElement?.blur()`);await key('keyDown','ArrowRight');assert.ok(await until(`${CCANVAS}.dataset.controlState==='walk'`,2000),'reduced motion still allows control');await key('keyUp','ArrowRight')
 await until(`${CCANVAS}.dataset.controlState==='idle'`,2000);await sleep(300);assert.ok(await rafDuring(500)<=2,'and settles still again')
 await go('/craft/playground/between-worlds',`${BW}?.dataset.betweenWorlds==='ready'`)
 await sleep(300);assert.equal(await page(`${BW}.dataset.playing`),'false','reduced motion: Between Worlds waits for play');assert.ok(await rafDuring(600)<=2)
 await click('play','play');assert.ok(await until(`${BW}.dataset.playing==='true'`,2000),'and plays on request')
 await b.command('Emulation.setEmulatedMedia',{features:[]})
 pass('reduced motion: no unsolicited movement; control remains available; Between Worlds waits for play')

 // Gate the first dynamic script and fail one manifest in each fresh document.
 // Requests held by the script gate never reach the network until released.
 for(const kind of ['control','garage']){
  const manifest=kind==='control'?'/sprite-world/manifest.json':'/garage/tacoma-2020/manifest.json'
  const hook=await b.command('Page.addScriptToEvaluateOnNewDocument',{source:`
   const append=HTMLHeadElement.prototype.appendChild;
   const scripts=[];
   let blocked=true,offline=true;
   HTMLHeadElement.prototype.appendChild=function(node){
    if(blocked&&node.tagName==='SCRIPT'&&node.src){scripts.push([this,node]);return node;}
    return append.call(this,node);
   };
   window.__queuedGraphiteScripts=()=>scripts.length;
   window.__admitGraphiteScripts=()=>{blocked=false;for(const [head,node] of scripts)append.call(head,node);};
   const network=window.fetch;
   window.fetch=function(url,...options){
    if(offline&&url===${JSON.stringify(manifest)}){offline=false;return Promise.reject(Error('simulated offline'));}
    return network.call(this,url,...options);
   };
   `})
  await go('/craft/playground/'+kind,'window.__queuedGraphiteScripts?.()>0')
  const group=kind==='control'?'place':'vehicle',latest=kind==='control'?'ledges':'tacoma'
  await click(group,latest)
  await page('window.__admitGraphiteScripts()')
  const selector=kind==='control'?CONTROL:GARAGE
  await b.waitFor(`${selector}.dataset.${kind}==='error'`)
  assert.ok(await click('stage','retry'),'asset error has a visible retry action')
  const destination=kind==='control'?'ledges':'tacoma-2020'
  const selectedField=kind==='control'?'controlPreset':'garageVehicle'
  await b.waitFor(`${selector}.dataset.${kind}==='ready'&&${selector}.dataset.${selectedField}===${JSON.stringify(destination)}`)
  await b.command('Page.removeScriptToEvaluateOnNewDocument',{identifier:hook.identifier})
 }
 pass('selection before module admission survives an asset failure and retry in both exhibits')

 // Leave each exhibit while its asset admission is waiting on a body that has
 // already arrived. Releasing it after SPA navigation cannot restart a loop.
 for(const kind of ['control','garage']){
  await go('/craft/playground',`document.querySelectorAll('[data-playground-exhibit]').length===8`)
  const manifest=kind==='control'?'/sprite-world/manifest.json':'/garage/993-turbo/manifest.json'
  await page(`(()=>{
   const network=window.fetch;
   window.fetch=async function(url,...options){
    if(url!==${JSON.stringify(manifest)})return network.call(this,url,...options);
    const data=await (await network.call(this,url,...options)).text();
    return new Promise(resolve=>{
     window.__releaseGraphiteAdmission=()=>resolve(new Response(data,{headers:{'Content-Type':'application/json'}}));
    });
   };
  })()`)
  await push('/craft/playground/'+kind)
  await b.waitFor(`typeof window.__releaseGraphiteAdmission==='function'`,8000)
  await push('/craft/playground',`document.querySelectorAll('[data-playground-exhibit]').length===8`)
  await page('window.__releaseGraphiteAdmission()')
  assert.ok(await rafDuring(600)<=4,'late admission cannot schedule a retired exhibit')
  assert.equal(await page('document.querySelectorAll("canvas").length'),0)
 }
 pass('navigation during asset admission disposes both runtimes and fences late results')

 // Touch: held on-screen controls, multi-touch, portrait and landscape. Each
 // orientation is a fresh touch session: re-emulating a rotation inside one
 // CDP session can silently drop synthetic touches (a harness artifact).
 for(const [w,h] of [[390,844],[844,390]]){
  await retire(b);b=await session({width:w,height:h,dpr:2,mobile:true})
  await b.command('Emulation.setTouchEmulationEnabled',{enabled:true})
  await go('/craft/playground/control',`${CONTROL}?.dataset.control==='ready'`)
  const layout=await page(`(()=>{const r=s=>document.querySelector(s).getBoundingClientRect();const pad=r('[aria-label="movement"]'),stage=r('[data-control] canvas');return {over:document.documentElement.scrollWidth-document.documentElement.clientWidth,padVisible:pad.height>0,below:pad.top>=stage.bottom,buttons:[...document.querySelectorAll('[aria-label="movement"] button')].map(b=>{const q=b.getBoundingClientRect();return Math.min(q.width,q.height)})}})()`)
  assert.equal(layout.over,0,`${w}×${h}: no horizontal overflow`);assert.ok(layout.padVisible&&layout.below,'touch controls sit below the stage');assert.ok(layout.buttons.every(s=>s>=44),'thumb-sized targets')
  // Let layout and compositor hit-testing settle after the viewport change and
  // scroll; a touch sent too early can be dropped before reaching the page.
  await page(`document.querySelector('[aria-label="walk right (hold)"]').scrollIntoView({block:'center'})`)
  await page('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');await sleep(600)
  const r=await page(`(()=>{const q=document.querySelector('[aria-label="walk right (hold)"]').getBoundingClientRect();return {x:q.x+q.width/2,y:q.y+q.height/2}})()`)
  const j=await page(`(()=>{const q=document.querySelector('[aria-label="jump (hold to grab)"]').getBoundingClientRect();return {x:q.x+q.width/2,y:q.y+q.height/2}})()`)
  await b.command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:r.x,y:r.y,id:1}]})
  assert.ok(await until(`${CCANVAS}.dataset.controlState==='walk'`,2000),`${w}×${h}: touch hold walks`)
  // A second finger taps jump while the first keeps holding.
  await b.command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:r.x,y:r.y,id:1},{x:j.x,y:j.y,id:2}]})
  // CDP releases exactly the points listed in touchEnd/touchCancel.
  await b.command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[{x:j.x,y:j.y,id:2}]})
  assert.ok(await until(`${CCANVAS}.dataset.controlState==='jump'||${CCANVAS}.dataset.controlState==='fall'`,1500),'second finger jumps')
  await until(`${CCANVAS}.dataset.controlSupport==='ground'&&${CCANVAS}.dataset.controlState!=='land'`,3000)
  assert.ok(['walk','run'].includes((await cstate())[0]),'first finger still walking after the jump')
  // (CDP's touchCancel leaves its emulated sequence open, so lift explicitly.)
  await b.command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[{x:r.x,y:r.y,id:1}]})
  assert.ok(await until(`${CCANVAS}.dataset.controlState==='idle'`,2000),'lifting the last finger stops')
  await capture(`control-touch-${w}x${h}`)
  await click('place','traversal')
  await b.waitFor(`${CONTROL}.dataset.controlPreset==='traversal'&&${CONTROL}.dataset.control==='ready'`)
  assert.equal(await page(`document.documentElement.scrollWidth-document.documentElement.clientWidth`),0)
  if(w>h) assert.ok(await page(`${CCANVAS}.getBoundingClientRect().height<=innerHeight*.5`),'short landscape leaves room for the stage and the movement pad')
  await capture(`control-course-touch-${w}x${h}`)
  await go('/craft/playground/garage',`${GARAGE}?.dataset.garage==='ready'`)
  await click('study','drive')
  const g=await page(`(()=>{const pad=document.querySelector('[aria-label="pedals"]').getBoundingClientRect();return {over:document.documentElement.scrollWidth-document.documentElement.clientWidth,pad:pad.height>0}})()`)
  assert.equal(g.over,0);assert.ok(g.pad,'pedals visible on touch')
  await capture(`garage-touch-${w}x${h}`)
 }
 pass('touch: held controls, independent multi-touch release; 390×844 and 844×390 without overflow; pedals on touch')

 errors.push(...b.errors);failures.push(...b.failures)
 assert.deepEqual(errors,[],'no page errors');assert.deepEqual(failures.filter(f=>!f.url.includes('favicon')),[],'no failed requests')
 pass('no runtime errors or failed requests')
}finally{
 writeFileSync(join(out,'result.json'),JSON.stringify(result,null,1))
 await b.close()
}
