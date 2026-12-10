// Dependency-free Chromium/CDP review harness. Runs against an existing dev server.
// Usage: node scripts/work-world-browser.mjs [http://127.0.0.1:3003]
import { spawn } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import assert from 'node:assert/strict'

const base = process.argv[2] || 'http://127.0.0.1:3000'
const output = join(process.cwd(), '.screenshots/world-preview/work')
mkdirSync(output, { recursive: true })
const profile = mkdtempSync(join(tmpdir(), 'sack-world-browser-'))
const port = 9379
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
  const pending = new Map(), errors = [], failures = []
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
  async function screenshot(name) {
    const { data } = await command('Page.captureScreenshot', { format: 'png' })
    writeFileSync(join(output, name + '.png'), Buffer.from(data, 'base64'))
  }
  await command('Emulation.setDeviceMetricsOverride', {width:1440,height:1000,deviceScaleFactor:1,mobile:false})
  await command('Page.navigate',{url:base+'/work'})
  if(process.argv.includes('--production')) {
    const c=`document.querySelector('[data-document-world]')`
    await waitFor(`${c}?.dataset.ready==='true'&&${c}.dataset.state==='sit'`)
    assert.equal(await evaluate(`!!${c}.__documentWorld`),false,'production has no motion review API')
    assert.equal(await evaluate(`${c}.dataset.running`),'true')
    await screenshot('production-initial')
    await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]})
    await waitFor(`${c}.dataset.running==='false'&&${c}.dataset.state==='sit'`)
    const still=await evaluate(`${c}.toDataURL()`);await sleep(300)
    assert.equal(await evaluate(`${c}.toDataURL()`),still)
    await command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false})
    await sleep(300);assert.equal(await evaluate(`${c}.dataset.actor`),'')
    assert.deepEqual(errors,[]);assert.deepEqual(failures,[])
    const results={production:true,reviewApiAbsent:true,reducedMotion:true,mobile:true,errors,failures}
    writeFileSync(join(output,'production-results.json'),JSON.stringify(results,null,2));console.log(JSON.stringify(results))
  } else {
  const api=`document.querySelector('[data-document-world]')?.__documentWorld`
  await waitFor(`${api}?.inspect().ready`)
  await waitFor(`${api}.inspect().placed&&!${api}.inspect().settling`,12000)
  const initial=await evaluate(`${api}.inspect()`)
  assert.equal(initial.stage,'sit');assert.equal(initial.support.kind,'work')
  const layout=()=>evaluate(`Array.from(document.querySelectorAll('[data-platform],main img')).map(e=>({tag:e.tagName,text:e.textContent,rect:e.getBoundingClientRect().toJSON()}))`)
  const before=await layout(),startScroll=await evaluate('scrollY')
  const css=await evaluate(`(()=>{const c=document.querySelector('[data-document-world]'),a=document.querySelector('a[href^="mailto:"]'),r=a.getBoundingClientRect();return {pointerEvents:getComputedStyle(c).pointerEvents,hidden:c.getAttribute('aria-hidden'),clickable:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('a')===a}})()`)
  assert.deepEqual(css,{pointerEvents:'none',hidden:'true',clickable:true})
  await screenshot('initial')
  const snapshots=[]
  async function advance(seconds) {
    const sample=await evaluate(`(()=>{${api}.advance(${seconds});const s=${api}.inspect();if(s.actor){const a=s.actor.pose;for(const b of s.geometry.blockers)if(a.x<b.x+b.w+4.9&&a.x+a.w>b.x-4.9&&a.y<b.y+b.h+4.9&&a.y+a.h>b.y-4.9)throw Error('content obstruction in '+s.stage)}return {stage:s.stage,support:s.support?.id,actor:s.actor}})()`)
    snapshots.push(sample);return sample
  }
  async function reach(stage,seconds=10) {
    for(let t=0;t<seconds;t+=.05){const s=await advance(.05);if(s.stage===stage)return s}
    throw Error('Did not reach '+stage)
  }
  for(const name of ['read','walk','stretch','hang']) {
    assert.equal(await evaluate(`${api}.review('${name}','document-0')`),true)
    await reach(name);await screenshot(name)
  }
  assert.equal(await evaluate(`${api}.review('drop','document-0')`),true)
  await advance(.04);await screenshot('drop');await reach('sit')
  assert.equal((await evaluate(`${api}.inspect()`)).support.id,'document-1')
  assert.equal(await evaluate(`${api}.review('descend','document-4')`),true)
  await reach('drop');await advance(.2);await screenshot('central-whitespace-drop')
  await reach('idle');assert.equal((await evaluate(`${api}.inspect()`)).support.id,'document-5')
  await screenshot('project-landing')
  assert.equal(await evaluate(`${api}.review('cross')`),true)
  await reach('cross');await advance(.1);await screenshot('project-crossing')
  await reach('idle');assert.equal((await evaluate(`${api}.inspect()`)).support.id,'document-6')
  // Content, image geometry and scroll are unchanged by all character actions.
  assert.deepEqual(await layout(),before);assert.equal(await evaluate('scrollY'),startScroll)
  // Each random action must continue to respect the measured exclusion zones.
  await evaluate(`${api}.review('sit','document-0')`)
  for(let i=0;i<100;i++)await advance(.5)
  const activeFrames=await evaluate('window.__worldReview.frames.size')
  assert.equal(activeFrames,1,'exactly one document world loop')
  await evaluate(`localStorage.setItem('theme','dark');window.dispatchEvent(new StorageEvent('storage',{key:'theme',newValue:'dark'}))`)
  await sleep(150);await evaluate(`${api}.review('read','document-0')`);await advance(.7);await screenshot('dark-read')
  await evaluate(`${api}.review('sit','document-0');scrollTo(0,document.body.scrollHeight)`)
  await sleep(250)
  assert.equal(await evaluate('window.__worldReview.frames.size'),0,'offscreen actor sleeps')
  assert.equal(await evaluate(`document.querySelector('[data-document-world]').dataset.running`),'false')
  await evaluate('scrollTo(0,0)');await sleep(100)
  await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]})
  await waitFor(`${api}.inspect().placed&&!${api}.inspect().settling`)
  const still=await evaluate(`document.querySelector('[data-document-world]').toDataURL()`)
  await sleep(300)
  assert.equal(await evaluate(`document.querySelector('[data-document-world]').toDataURL()`),still,'reduced motion stays still')
  assert.equal(await evaluate('window.__worldReview.frames.size'),0)
  await screenshot('reduced-motion')
  const responsive=[]
  for(const width of [900,640,620,390,320]) {
    await command('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:false})
    await sleep(350)
    const metrics=await evaluate(`(()=>{const c=document.querySelector('[data-document-world]'),before=document.documentElement.scrollWidth;c.style.display='none';const after=document.documentElement.scrollWidth;c.style.display='';return {width:innerWidth,scrollWidth:before,withoutWorld:after,placed:${api}.inspect().placed,running:c.dataset.running}})()`)
    assert.equal(metrics.scrollWidth,metrics.withoutWorld,'world adds no overflow')
    if(width<640){assert.equal(metrics.placed,false);assert.equal(metrics.running,'false')}
    responsive.push(metrics);await screenshot('width-'+width)
  }
  // Return to animated desktop, navigate away and revisit through the real Dock.
  await command('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:2,mobile:false})
  await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]})
  await waitFor(`${api}.inspect().placed&&!${api}.inspect().settling`)
  await screenshot('retina')
  assert.deepEqual(await evaluate(`(()=>{const c=document.querySelector('[data-document-world]');return [c.width,c.height]})()`),[2880,2000])
  await evaluate(`window.__retiredWorkCanvas=document.querySelector('[data-document-world="work"]');document.querySelector('button[aria-label="Craft"]').click()`)
  await waitFor(`!document.querySelector('[data-document-world="work"]')`);await sleep(150)
  assert.equal(await evaluate('!!window.__retiredWorkCanvas.__documentWorld'),false,'retired Work runtime is disposed')
  assert.equal(await evaluate(`!!document.querySelector('[data-document-world="craft"]')`),false,'Craft integration remains deferred')
  await waitFor('window.__worldReview.frames.size===0')
  await evaluate(`document.querySelector('button[aria-label="Work"]').click()`)
  await waitFor(`${api}?.inspect().placed&&!${api}.inspect().settling`)
  await sleep(100)
  assert.equal(await evaluate('window.__worldReview.frames.size'),1,'route return has one loop')
  assert.deepEqual(errors,[]);assert.deepEqual(failures,[])
  const results={states:[...new Set(snapshots.map(s=>s.stage))],samples:snapshots.length,responsive,activeFrames,retina:true,layoutPreserved:true,reducedMotion:true,offscreen:true,cleanup:true,errors,failures}
  writeFileSync(join(output,'results.json'),JSON.stringify(results,null,2))
  console.log(JSON.stringify(results,null,2))
  }
} finally {
  socket?.close(); chrome.kill('SIGTERM')
  await sleep(300)
  try { rmSync(profile, { recursive: true, force: true }) } catch {}
}
