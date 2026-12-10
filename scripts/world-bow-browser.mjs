// Dependency-free Chromium/CDP smoke test for an existing optimized local server.
// Usage: node scripts/world-customization-browser.mjs [http://127.0.0.1:3001]
import { spawn } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import assert from 'node:assert/strict'

const base = process.argv[2] || 'http://127.0.0.1:3002'
const output = join(process.cwd(), '.screenshots/world-preview')
mkdirSync(output, { recursive: true })
const profile = mkdtempSync(join(tmpdir(), 'sack-world-browser-'))
const port = 9357
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
  '--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--hide-scrollbars',
  `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank',
], { stdio: 'ignore' })
let socket
try {
  let connection
  for (let i = 0; i < 80; i++) {
    try { connection = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); break } catch { await sleep(100) }
  }
  assert.ok(connection?.webSocketDebuggerUrl, 'Chromium debugging endpoint')
  socket = new WebSocket(connection.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject })
  let sequence = 0, sessionId
  const pending = new Map(), errors = [], failures = [], results = []
  socket.onmessage = event => {
    const message = JSON.parse(event.data)
    if (message.id) {
      const p = pending.get(message.id)
      if (p) { pending.delete(message.id); message.error ? p.reject(Error(JSON.stringify(message.error))) : p.resolve(message.result) }
    } else if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails)
    else if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') errors.push(message.params.args.map(a => a.value || a.description).join(' '))
    else if (message.method === 'Network.responseReceived' && message.params.response.status >= 400) failures.push({ url: message.params.response.url, status: message.params.response.status })
  }
  function command(method, params = {}, attached = true) {
    return new Promise((resolve, reject) => {
      const id = ++sequence; pending.set(id, { resolve, reject })
      socket.send(JSON.stringify({ id, method, params, ...(attached && sessionId ? { sessionId } : {}) }))
    })
  }
  const { targetId } = await command('Target.createTarget', { url: 'about:blank' }, false)
  ;({ sessionId } = await command('Target.attachToTarget', { targetId, flatten: true }, false))
  await command('Page.enable'); await command('Runtime.enable'); await command('Network.enable')
  await command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] })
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
      window.__worldReview={frames,listeners};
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
      width:innerWidth,height:innerHeight,scrollWidth:document.documentElement.scrollWidth,
      canvas:document.querySelector('canvas[data-phase]')?.getBoundingClientRect().toJSON(),
      phase:${phase},actor:document.querySelector('canvas[data-phase]')?.dataset.actor,
      copy:document.querySelector('p[class*="copy"]')?.getBoundingClientRect().toJSON(),
      theme:document.documentElement.className,
      linkClickable:(()=>{const a=document.querySelector('a[href="https://databricks.com"]');if(!a)return null;const r=a.getClientRects()[0];return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===a})()
    })`)
    assert.equal(value.scrollWidth, value.width, label + ': no horizontal overflow')
    if (value.canvas) { assert.equal(value.canvas.width, value.width); assert.equal(value.canvas.height, value.height); assert.equal(value.linkClickable, true) }
    results.push({ label, ...value })
    return value
  }
  await command('Page.addScriptToEvaluateOnNewDocument',{source:`sessionStorage.setItem('sack.world-preview.intro.v1','1')`})
  await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]})
  await viewport(1440,900);await command('Page.navigate',{url:base+'/world-preview'});await waitFor(ready)
  const api=`document.querySelector('canvas[data-phase]').__worldPreview`,inspect=`${api}.inspectBehavior()`
  const store=`JSON.parse(localStorage.getItem('sack.world-preview.scene.v1'))`
  assert.equal(await evaluate(`performance.getEntriesByType('resource').some(e=>e.name.includes('/sprite-world/bow/'))`),false)
  const clean=await evaluate(`(()=>{const d=${store};d.settings.scene='coastal';d.scenes.coastal.rocks=[];for(const c of d.scenes.coastal.clouds)c.weather={type:'none',intensity:.55};return d})()`)
  async function fixture(theme='light'){
    await evaluate(`localStorage.setItem('sack.world-preview.scene.v1',${JSON.stringify(JSON.stringify(clean))});localStorage.setItem('theme',${JSON.stringify(theme)})`)
    await command('Page.navigate',{url:base+'/world-preview?behaviors=1'});await waitFor(ready)
  }
  const action=async(name,options={})=>{
    const ok=await evaluate(`(()=>{const api=${api},c=document.querySelector('canvas[data-phase]');api.setPaused(false);const r=c.getBoundingClientRect();c.dispatchEvent(new PointerEvent('pointerdown',{button:0,clientX:Math.min(650,450+innerWidth/2-45)+innerWidth/2-450+r.left,clientY:innerHeight*.88+8+r.top,pointerId:1,pointerType:'mouse',bubbles:true}));return api.requestAction(${JSON.stringify(name)},${JSON.stringify(options)})})()`)
    assert.equal(ok,true,name+' eligible: '+JSON.stringify(await evaluate(inspect)))
  }
  for(const theme of ['light','dark'])for(const facing of [-1,1]){
    await fixture(theme);const start=await evaluate(inspect)
    await action('playBow',{facing});await waitFor(`${inspect}.action.phase==='hold'`)
    const held=await evaluate(inspect);assert.equal(held.dog.x,start.dog.x);assert.equal(held.dog.y,490)
    await screenshot('andy-bow-'+theme+'-'+facing)
    await sleep(450);const later=await evaluate(inspect)
    assert.equal(later.dog.x,held.dog.x);assert.equal(later.dog.y,held.dog.y)
    assert.notEqual(later.action.dogFrame,held.action.dogFrame,'wag advances')
    assert.ok(later.world.x>start.world.x+10,'Ben keeps walking during bow')
    await waitFor(`${inspect}.action.bowCompleted===1&&${inspect}.action.owner===null`)
  }
  results.push({label:'real-time both themes/facings, fixed dog root, moving Ben, wag and reverse rise'})
  // Inspect approved atlas pixels independently of moving scenery: body is fixed.
  const pixels=await evaluate(`(async()=>{
    const m=await (await fetch('/sprite-world/bow/manifest.json')).json(),image=new Image();image.src='/sprite-world/bow/dog-bow.png';await image.decode();
    const c=document.createElement('canvas');c.width=352;c.height=240;const g=c.getContext('2d',{willReadFrequently:true});let first,differences=0;
    for(const id of m.animations.bowWag.frames){const f=m.frames[id];g.clearRect(0,0,352,240);g.drawImage(image,f.x,f.y,f.w,f.h,0,0,f.w,f.h);const p=g.getImageData(0,0,352,240).data;if(!first)first=p;else for(let y=0;y<240;y++)for(let x=140;x<352;x++)for(let k=0;k<4;k++)if(p[(y*352+x)*4+k]!==first[(y*352+x)*4+k])differences++}
    return differences;
  })()`)
  assert.equal(pixels,0,'body and forward paws remain byte-identical throughout wag')
  await fixture();await action('dogStretch');await waitFor(`${inspect}.action.phase==='hold'`)
  assert.equal(await evaluate(`${inspect}.action.dogFrame`),'bow5');await screenshot('andy-quiet-stretch')
  await sleep(350);assert.equal(await evaluate(`${inspect}.action.dogFrame`),'bow5')
  await evaluate(`${api}.cancelAction()`);assert.equal(await evaluate(`${inspect}.action.dogFrame`),null)
  results.push({label:'static stretch, exact held-body pixels and cancellation'})
  await fixture();await action('inviteFetch')
  await waitFor(`${inspect}.action.owner==='fetch'`,8000)
  await waitFor(`${inspect}.action.phase==='return'`,30000);await screenshot('andy-invitation-fetch-return')
  await waitFor(`${inspect}.action.completed===1`,20000)
  results.push({label:'bow invitation through completed existing fetch and pet reward'})
  await fixture();await action('playBow');await waitFor(`${inspect}.action.phase==='hold'`)
  await evaluate(`${api}.setScene('alpine')`);await waitFor(`${inspect}.action.owner===null`)
  assert.equal(await evaluate(`${inspect}.action.prop`),null)
  await fixture();await action('playBow');await waitFor(`${inspect}.action.phase==='hold'`)
  await evaluate(`${api}.setWeather('rain')`);assert.equal(await evaluate(`${inspect}.action.owner`),null)
  results.push({label:'scene/weather interruption releases pose and temporary ownership'})
  await viewport(390,844);await fixture();await action('playBow');await waitFor(`${inspect}.action.phase==='hold'`)
  // On touch, use the actual review button. The panel is opt-in only.
  await evaluate(`document.querySelector('[aria-label="behavior review"] details').open=true`)
  await command('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1})
  const touch=await evaluate(`(()=>{const b=Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='cancel action');b.scrollIntoView({block:'center'});const r=b.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`)
  await command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[touch]});await command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
  await waitFor(`${inspect}.action.owner===null`);await screenshot('andy-bow-mobile-touch-cancel')
  await fixture();await action('playBow');await viewport(667,400);await waitFor(`${inspect}.action.owner===null`)
  assert.equal(await evaluate('document.documentElement.scrollWidth'),667)
  await command('Page.navigate',{url:base+'/work'});await waitFor(`location.pathname==='/work'&&document.readyState==='complete'`)
  await waitFor('window.__worldReview.frames.size===0&&window.__worldReview.listeners.length===0')
  results.push({label:'mobile touch, resize cancellation, short viewport and unmount cleanup'})
  assert.deepEqual(errors,[]);assert.deepEqual(failures,[])
  writeFileSync(join(output,'bow-browser-results.json'),JSON.stringify({results,errors,failures},null,2))
  console.log(JSON.stringify({checks:results.map(r=>r.label),errors,failures}))
} finally{socket?.close();chrome.kill('SIGTERM');await sleep(300);try{rmSync(profile,{recursive:true,force:true})}catch{}}
