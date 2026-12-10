// Dependency-free Chromium/CDP smoke test for an existing optimized local server.
// Usage: node scripts/world-hover-browser.mjs [http://127.0.0.1:3001]
import { spawn } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import assert from 'node:assert/strict'

const base = process.argv[2] || 'http://127.0.0.1:3001'
const output = join(process.cwd(), '.screenshots/world-preview')
mkdirSync(output, { recursive: true })
const profile = mkdtempSync(join(tmpdir(), 'sack-world-browser-'))
const port = 9351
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
  const tag=`document.querySelector('[class*=nameTag]')`
  const data=`document.querySelector('canvas[data-phase]').dataset`
  const mouse=async(x,y)=>command('Input.dispatchMouseEvent',{type:'mouseMoved',x,y,button:'none'})
  await viewport(1440,900);await command('Page.navigate',{url:base+'/world-preview'});await waitFor(`${phase}==='perched'`)
  await click('customize world');await click('pause world');await click('close')
  async function locate(name){
    const points=await evaluate(`(()=>{
      const data=${data},d=data[${JSON.stringify(name==='Ben'?'actor':'dog')}];
      if(d){const [x,y]=d.split(',').map(Number);return[{x:x+innerWidth/2-450+2,y:y+innerHeight*.88-490-16}]}
      if(${JSON.stringify(name)}==='Ben'&&data.phase==='perched')return Array.from(document.querySelectorAll('[data-world-perch]')).map(e=>{const range=document.createRange();range.selectNodeContents(e);const r=Array.from(range.getClientRects()).at(-1);return{x:r.right-4,y:r.top-12}}).reverse();
      return Array.from({length:Math.ceil((innerWidth-48)/6)},(_,i)=>({x:24+i*6,y:innerHeight*.88-(${JSON.stringify(name)}==='Ben'?28:16)}));
    })()`)
    for(const p of points){await mouse(p.x,p.y);if(await evaluate(`${tag}&&!${tag}.hidden&&${tag}.textContent===${JSON.stringify(name)}`))return p}
    throw Error('Could not hover '+name)
  }
  for(const theme of ['light','dark']){
    await evaluate(`localStorage.setItem('theme','${theme}');window.dispatchEvent(new StorageEvent('storage',{key:'theme',newValue:'${theme}'}))`);await sleep(350)
    for(const name of ['Ben','Andy']){
      const p=await locate(name)
      const label=await evaluate(`({text:${tag}.textContent,rect:${tag}.getBoundingClientRect().toJSON(),events:getComputedStyle(${tag}).pointerEvents})`)
      assert.equal(label.events,'none');assert.equal(label.text,name);assert.ok(label.rect.bottom<p.y&&label.rect.top>=0)
      await screenshot('hover-'+name.toLowerCase()+'-'+theme)
      await mouse(8,8);assert.equal(await evaluate(`${tag}.hidden`),true,'leaving the character hides the tag')
      results.push({label:name+' '+theme,...label})
    }
  }
  await locate('Ben')
  // Mouse crossing into the copy removes the canvas tooltip too.
  const link=await evaluate(`(()=>{const r=document.querySelector('p[class*=copy] a').getBoundingClientRect();return{x:r.x+5,y:r.y+10}})()`)
  await mouse(link.x,link.y);assert.equal(await evaluate(`${tag}.hidden`),true)
  await click('customize world');await click('resume world');await click('close');await waitFor(`${phase}==='autonomous'`)
  await click('customize world');await click('pause world');await click('close')
  await locate('Ben');await screenshot('hover-ben-grounded')
  // Starting an ordinary scene walk with a stationary pointer must not leave a sticky tag.
  await click('customize world');await click('resume world')
  if(await evaluate(`${data}.actor!==undefined`)){
    await locate('Ben')
    await evaluate(`document.querySelector('canvas[data-phase]').__worldPreview.setScene('alpine')`)
    await waitFor(`${tag}.hidden`,7000)
    results.push({label:'stationary pointer clears when Ben walks away'})
  }
  await click('pause world');await click('close')
  await locate('Andy')
  await command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:100,y:400}]})
  await command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
  assert.equal(await evaluate(`${tag}.hidden`),true,'touch does not leave a sticky hover label')
  await mouse(8,8)
  await viewport(390,844);await sleep(150)
  await locate('Andy');const r=await evaluate(`${tag}.getBoundingClientRect().toJSON()`)
  assert.ok(r.left>=0&&r.right<=390,'tag remains in mobile viewport')
  await screenshot('hover-andy-mobile')
  for(const route of ['/archive/ascii','/work','/play','/craft','/craft/flow-field-i']){
    await command('Page.navigate',{url:base+route})
    await waitFor(`location.pathname===${JSON.stringify(route)}&&document.readyState==='complete'`)
    assert.equal(await evaluate(`!!document.querySelector('canvas[data-phase]')`),false)
  }
  assert.deepEqual(errors,[]);assert.deepEqual(failures,[])
  writeFileSync(join(output,'hover-browser-results.json'),JSON.stringify({base,results,errors,failures,existingRoutes:true},null,2))
  console.log(JSON.stringify({checks:results.map(r=>r.label),errors,failures,existingRoutes:true}))
} finally {
  socket?.close(); chrome.kill('SIGTERM')
  await sleep(300)
  try { rmSync(profile, { recursive: true, force: true }) } catch {}
}
