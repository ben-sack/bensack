import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'
import {worldBrowser} from './world-browser-session.mjs'

// Creative studio & public playground (production): Craft discovery, the
// directory's lazy admission, deep links and return paths, world sandbox
// persistence isolation and route isolation, motion studio playback/admission,
// ASCII/arcade lifecycle, reduced motion and compact layouts. Page-level only;
// no review APIs are used.
//   node scripts/creative-studio-browser.mjs <base> [--captures]
const base=process.argv[2]||'http://127.0.0.1:3000'
const captures=process.argv.includes('--captures')
const out=join(process.env.WORLD_ARTIFACT_DIR||'.screenshots/world-preview','creative-studio');mkdirSync(out,{recursive:true})
const result={base,checks:[],measures:{}}
const pass=name=>{result.checks.push(name);console.log('ok -',name)}
const b=await worldBrowser({width:1440,height:900})
const page=e=>b.evaluate(e)
const since=start=>b.requests.slice(start)
async function viewport(width,height=900,mobile=false){await b.command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile});await sleep(400)}
async function go(path,ready){await b.command('Page.navigate',{url:base+path});await b.waitFor(ready,40000)}
// Client-side navigation through Next's router (retention/isolation behave as for a Dock click).
async function push(path,ready){await page(`window.next.router.push(${JSON.stringify(path)})`);await b.waitFor(`location.pathname===${JSON.stringify(path.split('?')[0])}`,20000);if(ready)await b.waitFor(ready,40000)}
async function capture(name){if(!captures)return;const s=await b.command('Page.captureScreenshot',{format:'png'});writeFileSync(join(out,name+'.png'),Buffer.from(s.data,'base64'))}
const clickText=(selector,text)=>page(`(()=>{const el=[...document.querySelectorAll(${JSON.stringify(selector)})].find(e=>e.textContent.trim()===${JSON.stringify(text)});if(!el)return false;el.click();return true})()`)
const HOME_KEYS=`Object.fromEntries(Object.keys(localStorage).filter(k=>k.startsWith('sack.world-preview')).sort().map(k=>[k,localStorage.getItem(k)]))`
const SANDBOX=`(()=>{const k=Object.keys(sessionStorage).find(k=>k.startsWith('sack.playground.world.v1:sack.world-preview.scene.v1'));return k?JSON.parse(sessionStorage.getItem(k)):null})()`
const DRIFTWOOD=`(()=>{const l=${SANDBOX};return l?Object.values(l.scenes).reduce((n,s)=>n+s.rocks.filter(r=>r[0]==='driftwood').length,0):-1})()`
try{
 // 1. Craft: breadth visible early, studies unchanged, shelves lazy and inert.
 let start=b.requests.length
 await go('/craft',`document.querySelectorAll('[data-craft-study]').length===4`)
 assert.deepEqual(await page(`[...document.querySelectorAll('[data-craft-study] [data-number]')].map(n=>n.textContent)`),['01','02','03','05'])
 assert.ok(await page(`!!document.querySelector('a[href="/craft/studies"]')`),'full collection discoverable')
 const index=await page(`[...document.querySelectorAll('nav[aria-label="Craft contents"] a')].map(a=>[a.textContent.trim(),a.getAttribute('href')])`)
 assert.deepEqual(index.map(i=>i[0]),['studies','graphite','experiments','playground →'])
 for(const [,href] of index.slice(0,3))assert.ok(await page(`!!document.getElementById(${JSON.stringify(href.slice(1))})`),href+' anchor exists')
 assert.equal(index[3][1],'/craft/playground')
 const shelf=await page(`({exhibits:[...document.querySelectorAll('[data-craft-exhibit]')].map(e=>e.dataset.craftExhibit),lazy:[...document.querySelectorAll('[data-craft-exhibit] img')].every(i=>i.loading==='lazy'),
  supports:document.querySelectorAll('[data-platform="craft"]').length,top:document.querySelector('nav[aria-label="Craft contents"]').getBoundingClientRect().bottom})`)
 assert.deepEqual(shelf.exhibits,['world','motion','control','garage','between-worlds','ascii','generative','arcade']);assert.equal(shelf.lazy,true);assert.equal(shelf.supports,1)
 assert.ok(shelf.top<300,'the contents line is visible before the first study')
 assert.ok(!since(start).some(u=>/\/sprite-world\/(dog|coastal|nature|expression|bow)\/|\/garage\//.test(u)),'Craft loads no exhibit engine or vehicle assets')
 // The shorter landing deliberately brings shelves into Chromium's native
 // lazy-load distance. Keep lazy markup and asset/engine isolation assertions;
 // zero preview requests was a consequence of the old 18-study page length.
 const previewRequests=since(start).filter(u=>u.includes('/craft/previews/'))
 assert.ok(previewRequests.every(u=>/\/(world-coastal|motion|control|ascii|generative|garage|buddy-run)\.webp$/.test(u)),'only the seven static shelf captures may load')
 await capture('craft-desktop')
 pass('Craft: contents line, four canonical selected studies, lazy static shelves, one support hairline')

 // 1b. Approved arrival (production): first visit climbs, walks and sits on the
 // hairline's measured contact; a revisit in the same tab is seated at once.
 const ACTOR=`document.querySelector('canvas[data-document-world="craft"]')`
 const states=new Set()
 for(let i=0;i<200;i++){const st=await page(`${ACTOR}?.dataset.state||''`);states.add(st);if(['sit','sketch'].includes(st)&&states.has('entrance'))break;await sleep(60)}
 assert.ok(states.has('entrance'),'the first visit plays the arrival: '+[...states])
 await b.waitFor(`['sit','sketch'].includes(${ACTOR}.dataset.state)`,15000)
 const seat=await page(`(()=>{const [x,y]=${ACTOR}.dataset.actor.split(',').map(Number),box=document.querySelector('[data-craft-gallery]').getBoundingClientRect(),line=document.querySelector('[data-platform="craft"]').getBoundingClientRect();return {y,line:line.bottom-box.top,x,right:line.right-box.left,left:line.left-box.left}})()`)
 assert.ok(Math.abs(seat.y-seat.line)<.5&&seat.x>seat.left&&seat.x<seat.right,'seated on the hairline contact')
 assert.equal(await page(`sessionStorage.getItem('sack.craft.entrance.v1')`),'1','claimed for this tab session')
 await go('/craft',`!!${ACTOR}?.dataset.actor`)
 assert.ok(['sit','sketch','rest'].includes(await page(`${ACTOR}.dataset.state`)),'a revisit is already seated')
 // Client-side return: Ben is painted with the gallery, not after the 180 ms
 // convergence debounce (which read as him flashing back in).
 await page(`window.next.router.push('/craft/studies')`)
 await b.waitFor(`location.pathname==='/craft/studies'&&!document.querySelector('canvas[data-document-world="craft"]')`,15000)
 await page(`(()=>{window.__craftReturn=null;const t0=performance.now();let shown=null;const f=()=>{const g=document.querySelector('[data-platform="craft"]'),c=${ACTOR};if(g&&shown===null)shown=performance.now();if(shown!==null&&c?.width>0&&c.dataset.actor){window.__craftReturn=Math.round(performance.now()-shown);return}if(performance.now()-t0<5000)requestAnimationFrame(f)};requestAnimationFrame(f);window.next.router.push('/craft')})()`)
 await b.waitFor(`window.__craftReturn!==null`,10000)
 const returnGap=await page('window.__craftReturn')
 assert.ok(returnGap<120,`a client-side return paints the seated actor with the gallery (${returnGap} ms after it appeared)`)
 pass(`Craft arrival: plays once per tab session, ends seated on the measured hairline; revisits are seated (return gap ${returnGap} ms)`)

 // 2. Playground directory: seven exhibits, static previews, no engine starts.
 // Let Craft's own actor finish loading first, so its requests are not counted.
 await b.waitFor(`document.querySelector('canvas[data-document-world="craft"]')?.dataset.ready==='true'`,20000);await sleep(800)
 start=b.requests.length
 await page(`document.querySelector('nav[aria-label="Craft contents"] a[data-playground]').click()`)
 await b.waitFor(`location.pathname==='/craft/playground'&&document.querySelectorAll('[data-playground-exhibit]').length===8`,20000)
 await page(`window.scrollTo(0,document.body.scrollHeight)`);await sleep(900)
 const directory=await page(`({ids:[...document.querySelectorAll('[data-playground-exhibit]')].map(e=>e.dataset.playgroundExhibit),
  links:[...document.querySelectorAll('[data-playground-exhibit] a[aria-describedby]')].map(a=>a.getAttribute('href')),canvases:document.querySelectorAll('canvas').length,
  previews:[...document.querySelectorAll('[data-playground-exhibit] img')].map(i=>i.complete&&i.naturalWidth),
  hiddenPreviewLinks:[...document.querySelectorAll('[data-exhibit-preview]')].every(a=>a.tabIndex===-1&&a.getAttribute('aria-hidden')==='true')})`)
 assert.deepEqual(directory.ids,['world','motion','control','garage','between-worlds','ascii','generative','arcade'])
 assert.deepEqual(directory.links,['/craft/playground/world','/craft/playground/motion','/craft/playground/control','/craft/playground/garage','/craft/playground/between-worlds','/craft/playground/ascii','/craft/playground/generative','/play'])
 assert.equal(directory.canvases,0,'no exhibit runtime or canvas on the directory');assert.ok(directory.previews.every(w=>w===960));assert.equal(directory.hiddenPreviewLinks,true)
 const sprites=since(start).filter(u=>u.includes('/sprite-world/'))
 assert.deepEqual(sprites,[],'no sprite atlases or manifests')
 assert.deepEqual(since(start).filter(u=>u.includes('/garage/')),[],'no vehicle assets')
 result.measures.directoryRequests=since(start).length
 await capture('playground-desktop')
 pass('playground directory: seven exhibits with static previews, keyboard links only on titles, zero canvases, sprite or vehicle requests')

 // 3. Deep links and return paths.
 for(const [path,ready] of [['/craft/playground/generative','!!document.querySelector("[data-generative-lab] canvas")'],['/craft/playground/motion','!!document.querySelector("[data-motion-studio]")'],
  ['/craft/playground/ascii','!!document.querySelector("[data-ascii-exhibit]")'],['/craft/playground/world','!!document.querySelector("[data-world-sandbox]")'],['/play','!!document.querySelector("canvas")'],
  ['/craft/playground/control','!!document.querySelector("[data-control]")'],['/craft/playground/garage','!!document.querySelector("[data-garage]")']]) {
  await go(path,ready)
  assert.equal(await page(`document.querySelector('nav[aria-label="Breadcrumb"] a')?.getAttribute('href')`),'/craft/playground',path+' returns to the playground')
 }
 await page(`document.querySelector('nav[aria-label="Breadcrumb"] a').click()`)
 await b.waitFor(`location.pathname==='/craft/playground'`,15000)
 for(const path of ['/archive/ascii','/archive/density']){await go(path,'!!document.querySelector("canvas")')}
 pass('every exhibit deep-links and returns to the playground; archives still load')

 // 4. Generative lab: shareable seed, canonical families, the existing study view.
 await go('/craft/playground/generative?study=flow-field-ii&seed=0badc0',`new URLSearchParams(location.search).get('seed')==='0badc0'&&!!document.querySelector('[data-generative-lab] canvas')`)
 assert.equal(await page(`[...document.querySelectorAll('a')].find(a=>a.textContent.startsWith('open full view'))?.getAttribute('href')`),'/craft/flow-field-ii?seed=0badc0')
 await clickText('[aria-label="family"] button','curl flow')
 await b.waitFor(`new URLSearchParams(location.search).get('study')==='curl-flow-i'&&new URLSearchParams(location.search).get('seed')==='5d6cbc'`,10000)
 await clickText('button','new seed')
 await b.waitFor(`new URLSearchParams(location.search).get('seed')!=='5d6cbc'`,10000)
 assert.equal(await page(`document.querySelectorAll('canvas[data-genart-canvas]').length`),1,'one artwork at a time')
 pass('generative lab: seeded deep link, canonical family seeds, reseed updates the shareable URL, one canvas')

 // 5. World sandbox: one world, Home preferences untouched, reset scoped.
 await go('/',`document.querySelector('canvas')?.dataset.sceneryReady==='true'`)
 await b.waitFor(`!!localStorage.getItem('sack.world-preview.scene.v1')`,20000)
 const home=await page(HOME_KEYS)
 await push('/craft/playground/world',`document.querySelector('[data-world-sandbox]')?.dataset.worldSandbox==='ready'`)
 assert.equal(await page(`document.querySelectorAll('[data-retained-home]').length`),0,'retained Home is disposed: one world')
 assert.equal(await page(`document.querySelectorAll('canvas').length`),1)
 await b.waitFor(SANDBOX,10000)
 const before=await page(DRIFTWOOD)
 await clickText('button','arrange the world');await sleep(200)
 assert.ok(await page(`(()=>{const b=document.querySelector('button[aria-label="add driftwood"]');if(!b)return false;b.click();return true})()`),'add driftwood is offered on the beach')
 await b.waitFor(`${DRIFTWOOD}===${before+1}`,10000)
 assert.deepEqual(await page(HOME_KEYS),home,'Home layout and migration flag unchanged after editing')
 await clickText('button','done arranging')
 await clickText('button','reset sandbox')
 await b.waitFor(`document.querySelector('[data-world-sandbox]')?.dataset.worldSandbox==='ready'`,30000);await sleep(500)
 assert.equal(await page(DRIFTWOOD),before,'reset restores the default arrangement')
 assert.deepEqual(await page(HOME_KEYS),home,'reset never touches Home')
 await capture('sandbox-desktop')
 await push('/craft/playground',`document.querySelectorAll('[data-playground-exhibit]').length===8`)
 assert.equal(await page(`document.querySelectorAll('canvas').length`),0,'leaving disposes the sandbox world')
 await push('/',`document.querySelector('canvas')?.dataset.sceneryReady==='true'`)
 assert.deepEqual(await page(HOME_KEYS),home,'Home rebuilds from its own saved layout')
 pass('world sandbox: disposes retained Home, edits/reset only its tab namespace, Home layout byte-identical, released on exit')

 // 6. Motion studio: real playback semantics and lazy pack admission.
 // A fresh document without HTTP cache, so pack admission is observable
 // (Home already decoded the same atlases earlier in this session).
 await b.command('Network.setCacheDisabled',{cacheDisabled:true})
 start=b.requests.length
 await go('/craft/playground/motion',`document.querySelector('[data-motion-studio]')?.dataset.motionStudio==='playing'`)
 const label=()=>page(`document.querySelector('[data-frame-label]').textContent`)
 assert.ok(!since(start).some(u=>/\/sprite-world\/(dog|bow|expression|traversal)\//.test(u)),'only Ben’s base pack at first')
 await clickText('[aria-label="action"] button','walk');await sleep(700)
 const walking=new Set();for(let i=0;i<8;i++){walking.add(await label());await sleep(90)}
 assert.ok([...walking].every(l=>l.startsWith('walk'))&&walking.size>1,'walk frames advance')
 await clickText('[aria-label="playback"] button','pause');await sleep(150)
 const held=await label();await sleep(700);assert.equal(await label(),held,'pause holds the frame')
 await clickText('[aria-label="playback"] button','play')
 await clickText('[aria-label="kind"] button','gestures')
 await clickText('[aria-label="action"] button','wave')
 await b.waitFor(`document.querySelector('[data-frame-label]').textContent.startsWith('wave')`,10000)
 assert.ok(since(start).some(u=>u.includes('/sprite-world/expression/')),'gestures load the expression pack on demand')
 await page(`document.querySelector('button[aria-label="speed 0.25×"]').click()`);await sleep(100)
 assert.equal(await page(`document.querySelector('button[aria-label="speed 0.25×"]').getAttribute('aria-pressed')`),'true')
 await clickText('[aria-label="kind"] button','activities')
 await clickText('[aria-label="action"] button','sketch')
 await b.waitFor(`document.querySelector('[data-frame-label]').textContent.startsWith('ledge')||document.querySelector('[data-frame-label]').textContent.startsWith('sketch')`,10000)
 assert.ok(!since(start).some(u=>u.includes('/sprite-world/dog/')),'Andy is not loaded until chosen')
 await clickText('[aria-label="who"] button','andy')
 await b.waitFor(`document.querySelector('[data-frame-label]').textContent.startsWith('idle')&&document.querySelector('[data-motion-studio]').dataset.motionStudio==='playing'`,15000)
 assert.ok(since(start).some(u=>u.includes('/sprite-world/dog/atlas.webp')))
 await clickText('[aria-label="kind"] button','activities')
 await clickText('[aria-label="action"] button','play bow')
 await b.waitFor(`document.querySelector('[data-frame-label]').textContent.startsWith('bow')`,15000)
 await clickText('[aria-label="playback"] button','replay')
 await capture('motion-desktop')
 const backing=await page(`(()=>{const c=document.querySelector('[data-motion-studio] canvas');return c.width*c.height*4})()`)
 result.measures.motionBackingBytes=backing;assert.ok(backing<=720*280*4*4+1,'bounded backing store')
 await b.command('Network.setCacheDisabled',{cacheDisabled:false})
 await push('/craft/playground',`document.querySelectorAll('[data-playground-exhibit]').length===8`)
 assert.equal(await page(`document.querySelectorAll('canvas').length`),0)
 pass('motion studio: frames advance, pause holds, gestures/Andy/bow packs load only when chosen, bounded canvas released on exit')

 // 7. ASCII exhibit and arcade lifecycle.
 await push('/craft/playground/ascii',`document.querySelector('[data-ascii-exhibit]')?.dataset.asciiExhibit==='running'&&!!document.querySelector('canvas')`)
 await push('/craft/playground',`document.querySelectorAll('[data-playground-exhibit]').length===8`)
 assert.equal(await page(`document.querySelectorAll('canvas').length`),0,'ASCII field unmounted')
 await push('/play',`!!document.querySelector('canvas')`)
 assert.ok(await page(`!document.querySelector('nav[aria-label="Breadcrumb"]').hidden`))
 await push('/craft/playground',`document.querySelectorAll('[data-playground-exhibit]').length===8`)
 assert.equal(await page(`document.querySelectorAll('canvas').length`),0)
 pass('ASCII and arcade exhibits mount their own engine and release it on return')

 // 8. Reduced motion: still by default, explicit start.
 await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]})
 await go('/craft/playground/motion',`document.querySelector('[data-motion-studio]')?.dataset.motionStudio==='paused'`)
 const still=await page(`document.querySelector('[data-frame-label]').textContent`);await sleep(600)
 assert.equal(await page(`document.querySelector('[data-frame-label]').textContent`),still)
 await go('/craft/playground/ascii',`document.querySelector('[data-ascii-exhibit]')?.dataset.asciiExhibit==='waiting'`)
 assert.equal(await page(`document.querySelectorAll('canvas').length`),0,'no ASCII loop until started')
 await page(`document.querySelector('[data-start]').click()`)
 await b.waitFor(`document.querySelector('[data-ascii-exhibit]')?.dataset.asciiExhibit==='running'&&!!document.querySelector('canvas')`,15000)
 await go('/craft/playground/generative',`document.querySelector('[data-genart-canvas]')?.dataset.still==='ready'`)
 await b.command('Emulation.setEmulatedMedia',{features:[]})
 pass('reduced motion: motion studio and generative lab start still, ASCII waits for an explicit start')

 // 9. Compact layouts: no horizontal overflow, reachable controls.
 for(const width of [320,390]) {
  await viewport(width,844,true)
  for(const path of ['/craft','/craft/playground','/craft/playground/motion','/craft/playground/generative','/craft/playground/world']) {
   await go(path,'document.readyState==="complete"');await sleep(400)
   const m=await page(`({over:document.documentElement.scrollWidth-document.documentElement.clientWidth,small:[...document.querySelectorAll('main button, main a')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&r.height&&getComputedStyle(e).visibility!=='hidden'&&r.height<20}).map(e=>e.textContent.trim()).slice(0,5)})`)
   assert.ok(m.over<=0,`${path} fits ${width}px (overflow ${m.over})`)
   if(path==='/craft/playground'&&width===390)await capture('playground-mobile')
  }
 }
 assert.equal(await page(`document.querySelectorAll('canvas[data-document-world="craft"]').length`),0)
 pass('320 and 390 px: no horizontal overflow on Craft, the directory and exhibits')
 assert.deepEqual(b.errors,[],'no uncaught page errors')
 const missing=b.failures.filter(f=>!f.url.includes('ipinfo'))
 assert.deepEqual(missing,[],'no failed responses')
}finally{
 writeFileSync(join(out,'result.json'),JSON.stringify(result,null,2)+'\n')
 await b.close()
}
