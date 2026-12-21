import {screenshotDirectory} from './browser/chrome.mjs'
import {selectHomeScene} from './browser/home-scene.mjs'
import {workHistory} from './browser/dock.mjs'
import {worldBrowser} from './world-browser-session.mjs'
// Dependency-free Chromium/CDP smoke test for an existing optimized local server.
// Usage: node scripts/world-home-browser.mjs [http://127.0.0.1:3001]
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import assert from 'node:assert/strict'

const base = process.argv[2] || 'http://127.0.0.1:3001'
const output = screenshotDirectory()
mkdirSync(output, { recursive: true })
const browser = await worldBrowser({consoleErrors:true})
const {command,errors,failures} = browser
const results = []
try {
  await command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] })
  await command('Page.addScriptToEvaluateOnNewDocument', { source: `
    (()=>{
      const frames=new Set(),listeners=[];
      const request=window.requestAnimationFrame.bind(window),cancel=window.cancelAnimationFrame.bind(window);
      window.requestAnimationFrame=callback=>{
        const owned=new Error().stack.includes('lib/world/');
        const id=request(now=>{frames.delete(id);callback(now)});
        if(owned)frames.add(id);return id;
      };
      window.cancelAnimationFrame=id=>{frames.delete(id);cancel(id)};
      const add=EventTarget.prototype.addEventListener,remove=EventTarget.prototype.removeEventListener;
      EventTarget.prototype.addEventListener=function(type,handler,options){
        if(new Error().stack.includes('lib/world/'))listeners.push({target:this,type,handler});
        return add.call(this,type,handler,options);
      };
      EventTarget.prototype.removeEventListener=function(type,handler,options){
        const index=listeners.findIndex(v=>v.target===this&&v.type===type&&v.handler===handler);
        if(index>=0)listeners.splice(index,1);
        return remove.call(this,type,handler,options);
      };
      window.__worldReview={frames,listeners,darkApplications:0};
      const themeObserver=new MutationObserver(()=>{
        const root=document.documentElement;if(!root)return;
        if(root.classList.contains('dark')||root.style.colorScheme==='dark')window.__worldReview.darkApplications++;
        themeObserver.disconnect();themeObserver.observe(root,{attributes:true,attributeFilter:['class','style']});
      });themeObserver.observe(document,{subtree:true,childList:true});
    })();
  ` })
  async function evaluate(expression) {
    const response = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    if (response.exceptionDetails) throw Error(JSON.stringify(response.exceptionDetails))
    return response.result.value
  }
  async function waitFor(expression, timeout = 18000) {
    const start = Date.now()
    while (Date.now() - start < timeout) { if (await evaluate(expression)) return; await sleep(100) }
    console.error(JSON.stringify({ errors, failures, page: await evaluate('document.body.innerText') }, null, 2))
    await screenshot('failure')
    throw Error(`Timed out: ${expression}`)
  }
  const phase = `document.querySelector('canvas[data-phase]')?.dataset.phase`
  const ready = `!!document.querySelector('canvas[data-phase]')`
  async function lightOnly(label) {
    assert.equal(await evaluate(`document.documentElement.style.colorScheme`),'light',label+': native controls stay light')
    assert.equal(await evaluate(`document.documentElement.classList.contains('dark')`),false,label+': light palette')
    assert.equal(await evaluate('window.__worldReview.darkApplications'),0,label+': no transient dark application')
    assert.equal(await evaluate(`!!document.querySelector('[aria-label="Toggle theme"]')`),false,label+': no inactive theme control')
  }
  const click = text => evaluate(`Array.from(document.querySelectorAll('button')).find(b=>${JSON.stringify(text)}==='close' ? b.getAttribute('aria-controls')==='world-settings' : b.textContent.trim()===${JSON.stringify(text)}||b.getAttribute('aria-label')===${JSON.stringify(text)})?.click()`)
  async function viewport(width, height) {
    await command('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
  }
  async function screenshot(name) {
    const { data } = await command('Page.captureScreenshot', { format: 'png' })
    writeFileSync(join(output, name + '.png'), Buffer.from(data, 'base64'))
  }
  async function metrics(label) {
    const value = await evaluate(`({
      width:parseFloat(getComputedStyle(document.documentElement).width),clientWidth:document.documentElement.clientWidth,height:innerHeight,scrollWidth:document.documentElement.scrollWidth,
      canvas:document.querySelector('canvas[data-phase]')?.getBoundingClientRect().toJSON(),
      phase:${phase},actor:document.querySelector('canvas[data-phase]')?.dataset.actor,
      copy:document.querySelector('p[class*="copy"]')?.getBoundingClientRect().toJSON(),
      theme:document.documentElement.className,
      linkClickable:(()=>{const a=document.querySelector('a[href="https://databricks.com"]');if(!a)return null;const r=a.getClientRects()[0];return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===a})()
    })`)
    assert.equal(value.scrollWidth, Math.round(value.width), label + ': no horizontal overflow beyond the layout content box')
    if (value.canvas) { assert.equal(value.canvas.width, value.width); assert.equal(value.canvas.height, value.height); assert.equal(value.linkClickable, true) }
    results.push({ label, ...value })
    return value
  }
  await command('Page.addScriptToEvaluateOnNewDocument',{source:`if(!sessionStorage.getItem('site-theme-review-seeded')){localStorage.setItem('theme','dark');sessionStorage.setItem('site-theme-review-seeded','1')}localStorage.setItem('sf:playground','1');localStorage.setItem('sf:scene','city')`})
  const data=`document.querySelector('canvas[data-phase]').dataset`
  const store=`JSON.parse(localStorage.getItem('sack.world-preview.scene.v1'))`
  const root=base+'/'
  await viewport(1440,900);await command('Page.navigate',{url:root});await waitFor(`${phase}==='revealingScene'`)
  await lightOnly('Home with saved dark preference and dark OS')
  assert.equal(await evaluate(`localStorage.getItem('theme')`),'dark','forcing light preserves the saved preference')
  assert.equal(await evaluate(`${data}.scene`),'coastal','fresh homepage defaults coastal despite old ASCII preferences')
  assert.equal(await evaluate(`document.querySelectorAll('canvas').length`),1,'no ASCII canvas under the homepage')
  assert.equal(await evaluate(`!!document.querySelector('[aria-label="pause world"],[aria-label="resume world"]')`),false,'no public pause control')
  assert.equal(await evaluate(`Array.from(document.querySelectorAll('button')).some(b=>b.textContent.trim()==='playground')`),false)
  assert.equal(await evaluate(`document.querySelector('meta[name="robots"]').content`),'index,follow')
  const canonical = new URL(await evaluate(`document.querySelector('link[rel="canonical"]').href`))
  assert.equal(canonical.pathname,'/')
  const main=await evaluate(`(()=>{const e=document.querySelector('main'),r=e.getBoundingClientRect(),s=getComputedStyle(e);return{width:r.width,x:r.x,padding:s.padding}})()`)
  // The site's stable scrollbar gutter reserves Linux layout space even when
  // Chrome hides the scrollbar and clientWidth still reports the outer viewport.
  // Compare full-bleed content to the root's CSS content box, not the gutter.
  const layoutWidth=await evaluate('parseFloat(getComputedStyle(document.documentElement).width)')
  assert.deepEqual(main,{width:layoutWidth,x:0,padding:'0px'})
  // The landscape sketches in first; the approved first-visit welcome then follows.
  assert.equal(await evaluate(`${data}.revealing`),'true')
  const ink=()=>evaluate(`(()=>{const c=document.querySelector('canvas[data-phase]'),r=c.width/c.getBoundingClientRect().width,y=Math.round((innerHeight*.88-210)*r),pixels=c.getContext('2d').getImageData(0,y,c.width,Math.round(140*r)).data;let sum=0;for(let i=3;i<pixels.length;i+=4)sum+=pixels[i];return sum})()`)
  // Screenshot serialization can consume the reveal's remaining duration.
  // Observe actual ink progress before requesting a capture, rather than
  // assuming a fixed 800ms wall-clock delay lands between two render phases.
  const blank=await ink();let partial=blank
  const revealStart=Date.now()
  while(Date.now()-revealStart<4000){
    const sample=await evaluate(`${data}.revealing`)
    if(sample!=='true')break
    partial=await ink()
    if(partial>blank)break
    await sleep(40)
  }
  await screenshot('home-sketch-drawing')
  await waitFor(`${data}.revealing==='false'`,4000)
  const complete=await ink()
  assert.ok(partial>blank&&complete>partial,'landscape gains graphite coverage rather than appearing fully on the first frame')
  assert.notEqual(await evaluate(phase),'perched','Home uses the first-visit welcome')
  await screenshot('home-coastal-perched')
  const welcomePhases=new Set();const welcomeStart=Date.now()
  while(Date.now()-welcomeStart<60000){const p=await evaluate(phase);welcomePhases.add(p);if(p==='autonomous')break;await sleep(50)}
  // With the Explore gate the shorter welcome starts Ben's climb during Andy's
  // run (no separate preBenHold); the approved welcome otherwise.
  // explore-welcome-browser covers the short one in detail.
  const shortWelcome=await evaluate(`[...document.querySelectorAll('button')].some(b=>b.textContent==='explore')`)
  const expected=shortWelcome?['environmentHold','andyEntering','greet','depthWalk']:['environmentHold','andyEntering','preBenHold','greet','depthWalk']
  assert.ok(expected.every(p=>welcomePhases.has(p)),'live welcome: hold, Andy arrives, then Ben greets and walks into the world: '+[...welcomePhases].join(' → '))
  assert.equal(await evaluate(phase),'autonomous')
  await screenshot('home-coastal-landed')
  const loadable=JSON.parse(readFileSync(join(process.env.WORLD_BUILD_DIR||join(process.cwd(),'.next'),'react-loadable-manifest.json')))
  const asciiFiles=Object.entries(loadable).filter(([key])=>key.includes('SignalField')).flatMap(([,value])=>value.files)
  const climbFiles=Object.entries(loadable).filter(([key])=>key.includes('WorkClimb')).flatMap(([,value])=>value.files)
  const resources=await evaluate(`performance.getEntriesByType('resource').map(e=>new URL(e.name).pathname)`)
  assert.ok(asciiFiles.length>0)
  assert.equal(asciiFiles.some(f=>resources.includes('/_next/'+f)),false,'ASCII code loads only on routes that use it')
  assert.equal(climbFiles.some(f=>resources.includes('/_next/'+f)),false,'the Work climb waits for the chooser')
  results.push({label:'real homepage: coastal default, first-visit welcome, single canvas, no pause or ASCII load, canonical metadata'})
  // Check the shared card on the local build, even when canonical URLs point to production.
  const imageURL = new URL('/og.png', canonical)
  assert.equal(new URL(await evaluate(`document.querySelector('meta[property="og:url"]').content`)).href, canonical.href)
  assert.equal(await evaluate(`document.querySelector('meta[property="og:image"]').content`), imageURL.href)
  assert.equal(await evaluate(`document.querySelector('meta[name="twitter:image"]').content`), imageURL.href)
  assert.equal(await evaluate(`document.querySelector('meta[name="twitter:card"]').content`), 'summary_large_image')
  const response = await fetch(new URL(imageURL.pathname, base))
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('content-type'), 'image/png')
  const card = Buffer.from(await response.arrayBuffer())
  assert.ok(card.equals(readFileSync('public/og.png')), 'the served preview matches the checked-in PNG')
  assert.deepEqual([card.readUInt32BE(16), card.readUInt32BE(20)], [1200, 630])
  assert.ok(card.length < 300_000, 'the shared preview stays under 300 KB')
  results.push({label:'Home link preview: Open Graph and Twitter metadata, 1200×630 PNG', bytes:card.length})
  // The homepage intentionally excludes the optional development controls.
  await command('Page.navigate',{url:root+'?behaviors=1'});await waitFor(ready)
  assert.equal(await evaluate(`!!document.querySelector('[aria-label="behavior review"]')`),false)
  assert.equal(await evaluate(`new URL(document.querySelector('link[rel="canonical"]').href).search`),'')
  assert.equal(await evaluate(`!!Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='customize world')`),false,'production never offers the development editor')
  await evaluate(selectHomeScene('alpine'));await waitFor(`${data}.scene==='alpine'&&!${data}.destination`)
  const saved=await evaluate(store)
  // Real Dock navigation proves that the retained runtime is suspended and restored:
  // hidden and inert, no frames, listeners or canvas backing store while Work is active.
  const offersExplore = await evaluate(`!!document.querySelector('button[data-car-audio-interaction]')`)
  const workTrigger = `document.querySelector('#footer button[aria-label="Work"]')`
  await evaluate(`${workTrigger}.click()`)
  if (offersExplore) {
    assert.equal(await evaluate(`document.querySelector('#work-choices').getAttribute('aria-label')`), 'Choose your path')
    assert.equal(await evaluate(`${workTrigger}.getAttribute('aria-expanded')`), 'true')
    assert.equal(await evaluate(`document.activeElement===document.querySelector('${workHistory}')`), true, 'Work history has initial focus')
    await waitFor(`document.querySelector('${workHistory} canvas')?.width > 0`)
    assert.equal(await evaluate('!!history.state?.__workChoice'),true,'the chooser owns one Back entry')
    await evaluate(`document.querySelector('${workHistory}').click()`)
  }
  await waitFor(`location.pathname==='/work'&&document.querySelector('[data-retained-home]')?.hidden===true&&document.querySelector('canvas[data-phase]')?.dataset.suspended==='true'`)
  assert.equal(await evaluate('!!history.state?.__workChoice'),false,'Work replaces the chooser history entry')
  assert.equal(await evaluate(`!!document.querySelector('#work-choices') || ${workTrigger}.hasAttribute('aria-haspopup') || ${workTrigger}.hasAttribute('data-dock-reveal')`), false, 'inactive Home releases the Work button')
  assert.deepEqual(await evaluate(`(()=>{const r=document.querySelector('[data-retained-home]'),c=r.querySelector('canvas');return [r.hasAttribute('inert'),getComputedStyle(r).display,c.width,c.height,r.querySelectorAll('header').length,document.querySelectorAll('link[rel="canonical"]').length]})()`),[true,'none',0,0,0,1],'suspended Home is inert, hidden, releases its backing store and metadata')
  await waitFor('window.__worldReview.frames.size===0&&window.__worldReview.listeners.length===0')
  await waitFor(`document.querySelector('[data-document-world="work"]')?.dataset.ready==='true'`)
  await lightOnly('Work after client navigation')
  assert.equal(await evaluate(`performance.getEntriesByType('resource').some(e=>e.name.includes('/sprite-world/graphite/atlas-dark.webp'))`),false,'Work sprites follow the forced light theme')
  await evaluate(`document.querySelector('#footer button[aria-label="Home"]').click()`)
  await waitFor(`location.pathname==='/'&&${phase}==='autonomous'`)
  assert.equal(await evaluate(`${data}.scene`),'alpine','explicit saved choices survive Home navigation')
  assert.deepEqual(await evaluate(`${store}.scenes`),saved.scenes)
  // One live Home canvas. Work is now retained too (bounded), so its single
  // canvas may remain, but only hidden, inert, suspended and without a backing store.
  assert.deepEqual(await evaluate(`(()=>{const all=[...document.querySelectorAll('canvas')],home=all.filter(c=>c.hasAttribute('data-world-audio-interaction')),rest=all.filter(c=>!home.includes(c))
    return {home:home.length,others:rest.map(c=>{const b=c.closest('[data-retained-environment="work"]');return {work:c.dataset.documentWorld,hidden:!!b?.hidden,inert:!!b?.hasAttribute('inert'),suspended:c.dataset.suspended,running:c.dataset.running,width:c.width,height:c.height}})}})()`),
    {home:1,others:[{work:'work',hidden:true,inert:true,suspended:'true',running:'false',width:0,height:0},
      // Work's viewport bird strip: allocated only while a flock is in view.
      {work:'work-sky',hidden:true,inert:true,width:0,height:0}]},'only Home is live; retained Work is fully suspended')
  await command('Page.reload');await waitFor(ready)
  assert.equal(await evaluate(`${data}.scene`),'alpine')
  results.push({label:'public scene picker, saved scene/layout restoration, Dock navigation and disposal'})
  await command('Page.navigate',{url:base+'/world-preview'});await waitFor(ready)
  assert.equal(await evaluate(`${data}.scene`),'alpine')
  assert.equal(await evaluate(`document.querySelector('meta[name="robots"]').content`),'noindex,follow')
  assert.equal(await evaluate(`new URL(document.querySelector('link[rel="canonical"]').href).pathname`),'/')
  await command('Page.navigate',{url:base+'/world-preview?behaviors=1'});await waitFor(ready)
  await waitFor(`!!document.querySelector('[aria-label="behavior review"]')`)
  await command('Page.navigate',{url:base+'/archive/ascii'})
  await waitFor(`location.pathname==='/archive/ascii'&&document.readyState==='complete'&&!!document.querySelector('canvas')`)
  assert.equal(await evaluate(`!!document.querySelector('canvas[data-phase]')`),false)
  assert.equal(await evaluate(`document.querySelectorAll('canvas').length`),1)
  assert.equal(await evaluate(`document.querySelector('meta[name="robots"]').content`),'noindex,follow')
  assert.equal(await evaluate(`new URL(document.querySelector('link[rel="canonical"]').href).pathname`),'/archive/ascii')
  await click('playground');await waitFor(`localStorage.getItem('sf:playground')==='0'`)
  await screenshot('ascii-playground-archive')
  await command('Page.navigate',{url:base+'/archive/density'})
  await waitFor(`!!document.querySelector('canvas')&&document.readyState==='complete'`)
  assert.equal(await evaluate(`!!document.querySelector('canvas[data-phase],[data-document-world]')`),false)
  assert.equal(await evaluate(`document.querySelector('meta[name="robots"]').content`),'noindex,follow')
  await screenshot('ascii-density-archive')
  await command('Page.navigate',{url:base+'/play'});await waitFor(`!!document.querySelector('canvas[aria-label="ASCII arcade game"]')`)
  await command('Page.navigate',{url:base+'/craft'});await waitFor(`location.pathname==='/craft'&&document.readyState==='complete'`)
  assert.equal(await evaluate(`!!document.querySelector('canvas[data-phase]')`),false)
  // Craft mounts only its own quiet sketchbook actor (no Work actor or sky strip).
  await waitFor(`document.querySelectorAll('[data-document-world="craft"]').length===1`)
  assert.equal(await evaluate(`document.querySelectorAll('[data-document-world]').length`),1,'Craft mounts exactly one document actor, its own')
  await lightOnly('Craft')
  await evaluate(`localStorage.removeItem('theme')`)
  await command('Page.reload');await waitFor(`document.readyState==='complete'&&document.documentElement.style.colorScheme==='light'`)
  await lightOnly('Craft with dark OS and no saved preference')
  assert.equal(await evaluate(`localStorage.getItem('theme')`),null,'light override does not create a saved preference')
  results.push({label:'site-wide light override: saved dark/system preferences, navigation, refresh, native controls and Work sprites; preferences retained'})
  results.push({label:'preview alias/review tools, unlisted ASCII archive and arcade/Craft preserved'})
  await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]})
  for(const [width,height] of [[320,844],[390,844],[667,400]]){
    await viewport(width,height);await command('Page.navigate',{url:root});await waitFor(ready)
    await evaluate(selectHomeScene('coastal'));await waitFor(`${data}.scene==='coastal'`)
    const contentWidth=await evaluate('parseFloat(getComputedStyle(document.documentElement).width)')
    assert.equal(await evaluate(`document.documentElement.scrollWidth`),Math.round(contentWidth),'no horizontal overflow beyond the reserved gutter')
    const box=await evaluate(`document.querySelector('canvas[data-phase]').getBoundingClientRect().toJSON()`)
    assert.equal(box.width,contentWidth);assert.equal(box.height,height)
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('main')).padding`),'0px')
    assert.equal(await evaluate(`!!document.querySelector('[aria-label="pause world"],[aria-label="resume world"]')`),false)
    assert.equal(await evaluate(`${data}.revealing`),'false','reduced motion shows native scenery immediately')
    const still=await evaluate(`document.querySelector('canvas[data-phase]').toDataURL()`);await sleep(150)
    assert.equal(await evaluate(`document.querySelector('canvas[data-phase]').toDataURL()`),still)
    await evaluate(`localStorage.setItem('theme','dark');window.dispatchEvent(new StorageEvent('storage',{key:'theme',newValue:'dark'}))`)
    await sleep(120);await lightOnly('Mobile Home with dark preference');await screenshot('home-coastal-saved-dark-'+width)
  }
  results.push({label:'320/390px mobile and short Home, forced light despite dark preference, full viewport, no pause and reduced motion'})
  assert.deepEqual(errors,[]);assert.deepEqual(failures,[])
  writeFileSync(join(output,'home-browser-results.json'),JSON.stringify({results,errors,failures},null,2))
  console.log(JSON.stringify({checks:results.map(r=>r.label),errors,failures}))
}catch(error){
  console.error(error)
  await browser.screenshot(join(output,'home-failure.png')).catch(()=>{})
  throw error
}finally {await browser.close()}
