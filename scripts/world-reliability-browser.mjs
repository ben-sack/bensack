// Dependency-free Chromium/CDP review harness. Runs against an existing dev server.
// Usage: node scripts/world-reliability-browser.mjs [http://127.0.0.1:3003]
import { spawn } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import assert from 'node:assert/strict'

const base = process.argv[2] || 'http://127.0.0.1:3000'
const output = join(process.cwd(), '.screenshots/world-preview/optimization')
mkdirSync(output, { recursive: true })
const profile = mkdtempSync(join(tmpdir(), 'sack-world-browser-'))
const port = 9394
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
  '--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--hide-scrollbars',
  `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank',
], { stdio: 'ignore' })
let socket, blockedPattern=null
const requested=[]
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
    } else if (message.method === 'Fetch.requestPaused') {
      const p=message.params;command(blockedPattern&&p.request.url.includes(blockedPattern)?'Fetch.failRequest':'Fetch.continueRequest',blockedPattern&&p.request.url.includes(blockedPattern)?{requestId:p.requestId,errorReason:'Failed'}:{requestId:p.requestId})
    } else if(message.method==='Network.requestWillBeSent')requested.push(message.params.request.url)
    else if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails)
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
  await command('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false})
  await command('Page.navigate',{url:base+'/work'})
  const doc=`document.querySelector('[data-document-world]')?.__documentWorld`
  await waitFor(`${doc}?.inspect().placed&&!${doc}.inspect().settling`)
  const actorBottom=`(()=>{const s=${doc}.inspect(),canvas=document.querySelector('[data-document-world]'),rect=canvas.parentElement.getBoundingClientRect(),x=Math.round(rect.left+s.actor.x),d=canvas.getContext('2d').getImageData(Math.max(0,x-32),0,64,500).data;let bottom=-1;for(let y=0;y<500;y++)for(let x=0;x<64;x++)if(d[(y*64+x)*4+3]>12)bottom=y;return bottom})()`
  const beforeScroll=await evaluate(actorBottom)
  const card=await evaluate(`document.querySelector('[data-platform="project"]').getBoundingClientRect().toJSON()`)
  await command('Input.dispatchMouseEvent',{type:'mouseMoved',x:card.x+80,y:card.y+30})
  await evaluate('scrollTo(0,40)');await sleep(65)
  assert.ok(Math.abs(beforeScroll-(await evaluate(actorBottom))-40)<=3,'pending geometry must still track the scroll camera')
  await evaluate('scrollTo(0,0)');await sleep(250)
  await command('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false})
  await sleep(55)
  assert.deepEqual(await evaluate(`(()=>{const c=document.querySelector('[data-document-world]');return [c.width,c.height]})()`),[1280,900],'real resize updates the buffer without a stale scaled frame')
  await command('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false})
  await waitFor(`${doc}.inspect().placed&&!${doc}.inspect().settling`)
  assert.equal(requested.some(u=>u.includes('/expression/')||u.includes('/traversal/')),false,'optional poses absent from startup')
  assert.equal(requested.some(u=>u.includes('SignalField')),false,'ASCII chunk is archived')
  blockedPattern='/sprite-world/traversal/'
  await command('Fetch.enable',{patterns:[{urlPattern:'*/sprite-world/traversal/*'}]})
  assert.equal(await evaluate(`${doc}.review('read')`),false,'optional failure is contained')
  assert.equal(await evaluate(`${doc}.inspect().placed`),true,'existing seated actor remains')
  await command('Fetch.disable');blockedPattern=null
  assert.equal(await evaluate(`${doc}.review('read')`),true,'optional pack retries successfully')
  await screenshot('optional-failure-retry')
  // Theme assets commit together; a failed theme leaves the old illustration.
  await evaluate(`document.querySelector('button[aria-label="Home"]').click()`)
  const home=`document.querySelector('canvas[data-phase]')?.__worldPreview`
  await waitFor(`${home}&&document.querySelector('canvas[data-phase]').dataset.phase!=='waitingForAssets'`)
  await evaluate(`${home}.setPaused(true)`)
  blockedPattern='/nature/mountains-light.webp'
  await command('Fetch.enable',{patterns:[{urlPattern:'*/sprite-world/nature/mountains-light.webp'}]})
  await evaluate(`${home}.setScene('alpine')`)
  assert.equal(await evaluate(`document.querySelector('canvas[data-phase]').dataset.scene`),'coastal')
  await command('Fetch.disable');blockedPattern=null
  await evaluate(`${home}.setScene('alpine')`)
  assert.equal(await evaluate(`document.querySelector('canvas[data-phase]').dataset.scene`),'alpine')
  const hash=`(()=>{let h=0;for(const c of document.querySelector('canvas[data-phase]').toDataURL())h=(Math.imul(h,31)+c.charCodeAt(0))|0;return h})()`
  const before=await evaluate(hash)
  blockedPattern='/nature/mountains-dark.webp'
  await command('Fetch.enable',{patterns:[{urlPattern:'*/sprite-world/nature/mountains-dark.webp'}]})
  await evaluate(`${home}.setTheme(true)`)
  assert.equal(await evaluate(hash),before,'failed theme retains a complete prior frame')
  await command('Fetch.disable');blockedPattern=null
  await evaluate(`${home}.setTheme(true)`)
  assert.notEqual(await evaluate(hash),before,'retry draws the requested theme')
  // Latest intent wins even when switching back before an outstanding decode.
  await evaluate(`Promise.all([${home}.setTheme(false),${home}.setTheme(true),${home}.setTheme(false)])`)
  assert.equal(await evaluate(hash),before)
  await screenshot('theme-retry')
  await command('Page.navigate',{url:base+'/archive/density'})
  await waitFor(`!!document.querySelector('canvas')`)
  assert.equal(await evaluate(`!!document.querySelector('[data-document-world],canvas[data-phase]')`),false)
  assert.equal(requested.some(u=>u.includes('SignalField')),true,'density effect remains available only in its archive')
  assert.deepEqual(errors,[]);assert.deepEqual(failures,[])
  const result={optionalStartupAbsent:true,asciiArchived:true,optionalRetry:true,sceneRetry:true,themeRetry:true,latestThemeIntent:true,scrollDuringMeasurement:true,densityArchive:true,immediateResizeBuffer:true,errors,failures}
  writeFileSync(join(output,'reliability-results.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result))
}finally{socket?.close();chrome.kill('SIGTERM');await sleep(300);try{rmSync(profile,{recursive:true,force:true})}catch{}}
