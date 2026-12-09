// Dependency-free Chromium/CDP review harness. Runs against an existing dev server.
// Usage: node scripts/world-preview-browser.mjs [http://127.0.0.1:3000]
import { spawn } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import assert from 'node:assert/strict'

const base = process.argv[2] || 'http://127.0.0.1:3000'
const output = join(process.cwd(), '.screenshots/world-preview')
mkdirSync(output, { recursive: true })
const profile = mkdtempSync(join(tmpdir(), 'sack-world-browser-'))
const port = 9341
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
  const click = text => evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()===${JSON.stringify(text)})?.click()`)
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
  await viewport(1440, 900)
  await command('Page.navigate', { url: base + '/world-preview' })
  await waitFor(ready)
  assert.equal(await evaluate('window.__worldReview.frames.size'), 1, 'one world animation loop')
  const listenerCount = await evaluate('window.__worldReview.listeners.length')
  assert.ok(listenerCount >= 7, 'tracked world event listeners')
  assert.equal(await evaluate(phase), 'perched')
  await screenshot('desktop-light-perched')
  await metrics('1440x900 light perched')
  const samples = []
  for (let i = 0; i < 90; i++) {
    samples.push(await evaluate(`({phase:${phase},actor:document.querySelector('canvas[data-phase]')?.dataset.actor})`))
    if (samples.at(-1).phase === 'autonomous') break
    await sleep(100)
  }
  assert.ok(samples.some(s => s.phase === 'dropping'), 'observed actual drop')
  assert.ok(samples.some(s => s.phase === 'landed'), 'observed landing')
  assert.equal(samples.at(-1).phase, 'autonomous')
  await screenshot('desktop-light-landed')
  results.push({ label: 'entrance samples', samples })

  // Existing Dock's theme action remains authoritative.
  const buttons = await evaluate(`Array.from(document.querySelectorAll('button')).map(b=>({label:b.getAttribute('aria-label'),text:b.textContent.trim()}))`)
  results.push({ label: 'shared Dock buttons', buttons })
  await evaluate(`localStorage.setItem('theme','dark'); window.dispatchEvent(new StorageEvent('storage',{key:'theme',newValue:'dark'}))`)
  await sleep(250)
  await viewport(1280, 720); await sleep(250)
  await screenshot('desktop-dark-1280')
  await metrics('1280x720 dark')

  await click('customize world')
  await click('pause world')
  assert.equal(await evaluate('window.__worldReview.frames.size'), 0, 'pause cancels animation frame')
  const still = await evaluate(`document.querySelector('canvas[data-phase]').dataset.actor`)
  await sleep(300)
  assert.equal(await evaluate(`document.querySelector('canvas[data-phase]').dataset.actor`), still)
  await evaluate(`(()=>{const selects=document.querySelectorAll('#world-settings select');selects[0].value='alpine';selects[0].dispatchEvent(new Event('change',{bubbles:true}));})()`)
  await evaluate(`(()=>{const selects=document.querySelectorAll('#world-settings select');selects[1].value='rain';selects[1].dispatchEvent(new Event('change',{bubbles:true}));})()`)
  await click('resume world'); await click('close'); await sleep(1500)
  await screenshot('desktop-dark-alpine-rain')
  assert.equal(await evaluate(`JSON.parse(localStorage.getItem('sack.world-preview.scene.v1')).settings.scene`), 'alpine')
  const cloud = await evaluate(`JSON.parse(localStorage.getItem('sack.world-preview.scene.v1')).scenes.alpine.clouds[0]`)
  const cloudPoint = { x: cloud.x * 1280 / 900, y: cloud.y + 720 * .88 - 490 - cloud.h / 2 }
  await command('Input.dispatchMouseEvent', { type: 'mousePressed', ...cloudPoint, button: 'left', clickCount: 1 })
  await command('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cloudPoint.x + 40, y: cloudPoint.y + 15, button: 'left', buttons: 1 })
  await command('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cloudPoint.x + 40, y: cloudPoint.y + 15, button: 'left', clickCount: 1 })
  const movedCloud = await evaluate(`JSON.parse(localStorage.getItem('sack.world-preview.scene.v1')).scenes.alpine.clouds[0]`)
  assert.ok(movedCloud.x > cloud.x + 10, 'dragged cloud position persists')
  results.push({label:'direct cloud interaction',response:'dragged and saved with rain source'})

  // Client-side leave/re-enter validates unmount and the tab-scoped guard.
  await evaluate(`window.next.router.push('/work')`)
  await waitFor(`location.pathname==='/work' && !document.querySelector('canvas[data-phase]')`)
  assert.equal(await evaluate('window.__worldReview.frames.size'), 0, 'unmount cancels animation frame')
  assert.equal(await evaluate('window.__worldReview.listeners.length'), 0, 'unmount removes all world listeners')
  await evaluate(`window.next.router.push('/world-preview')`)
  await waitFor(ready)
  assert.equal(await evaluate('window.__worldReview.frames.size'), 1)
  assert.equal(await evaluate('window.__worldReview.listeners.length'), listenerCount, 'route return has no duplicate listeners')
  assert.equal(await evaluate(phase), 'autonomous')
  await metrics('route return skips intro')
  await command('Page.reload')
  await waitFor(ready)
  assert.equal(await evaluate(phase), 'autonomous')
  await metrics('refresh skips intro, restores configuration')

  await viewport(390, 844); await sleep(250)
  await screenshot('mobile-dark-390')
  await metrics('390x844 dark')
  await evaluate(`localStorage.setItem('theme','light');window.dispatchEvent(new StorageEvent('storage',{key:'theme',newValue:'light'}))`)
  await sleep(200); await screenshot('mobile-light-390'); await metrics('390x844 light')
  // Default meadow composition, plus direct dog and cloud interactions.
  await click('customize world')
  await evaluate(`(()=>{const selects=document.querySelectorAll('#world-settings select');selects[0].value='meadow';selects[0].dispatchEvent(new Event('change',{bubbles:true}));})()`)
  await evaluate(`(()=>{const selects=document.querySelectorAll('#world-settings select');selects[1].value='none';selects[1].dispatchEvent(new Event('change',{bubbles:true}));})()`)
  await click('close'); await sleep(300)
  await screenshot('mobile-light-meadow')
  const dogPoint = await evaluate(`(()=>{const values=document.querySelector('canvas[data-phase]').dataset.dog.split(',').map(Number);return{x:values[0]+innerWidth/2-450,y:values[1]+innerHeight*.88-490-12}})()`)
  await command('Input.dispatchMouseEvent', { type: 'mousePressed', ...dogPoint, button: 'left', clickCount: 1 })
  await command('Input.dispatchMouseEvent', { type: 'mouseReleased', ...dogPoint, button: 'left', clickCount: 1 })
  await waitFor(`document.querySelector('canvas[data-phase]').dataset.dog.endsWith('wag')`)
  results.push({label:'direct Labrador interaction',response:'wag'})
  await evaluate(`document.querySelector('canvas[data-phase]').style.transform='translateY(200vh)'`)
  await sleep(200)
  assert.equal(await evaluate('window.__worldReview.frames.size'), 0, 'offscreen cancels loop')
  await evaluate(`document.querySelector('canvas[data-phase]').style.transform=''`)
  await sleep(200)
  assert.equal(await evaluate('window.__worldReview.frames.size'), 1, 'onscreen resumes one loop')
  results.push({label:'lifecycle',loops:1,listeners:listenerCount,unmount:'zero loops and listeners',offscreen:'suspended'})
  await viewport(667, 400); await sleep(200)
  await screenshot('short-667'); await metrics('667x400 short')

  await viewport(1440, 900)
  await command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await evaluate(`sessionStorage.removeItem('sack.world-preview.intro.v1')`)
  await command('Page.reload'); await waitFor(ready)
  assert.equal(await evaluate(phase), 'autonomous')
  await click('customize world')
  await waitFor(`Array.from(document.querySelectorAll('button')).some(b=>b.textContent==='resume world')`)
  const frozen = await evaluate(`document.querySelector('canvas[data-phase]').dataset.actor`)
  await sleep(300)
  assert.equal(await evaluate(`document.querySelector('canvas[data-phase]').dataset.actor`), frozen)
  results.push({ label: 'reduced motion', entrance: 'skipped', world: 'still', optIn: 'resume world available' })
  await command('Emulation.setEmulatedMedia', { features: [] })

  // Resize during the perch; reflow follows the text without replaying the intro.
  await evaluate(`sessionStorage.removeItem('sack.world-preview.intro.v1')`)
  await command('Page.reload'); await waitFor(`${phase}==='perched'`)
  await viewport(1280, 720); await sleep(200)
  assert.equal(await evaluate(phase), 'perched')
  await screenshot('desktop-perch-resized')
  await metrics('resize during perch')
  // A world pointer immediately interrupts the hold.
  await command('Input.dispatchMouseEvent', { type: 'mousePressed', x: 1000, y: 620, button: 'left', clickCount: 1 })
  await command('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 1000, y: 620, button: 'left', clickCount: 1 })
  await waitFor(`${phase}==='dropping'`)
  await waitFor(`${phase}==='autonomous'`)

  for (const route of ['/', '/work', '/play', '/craft', '/craft/flow-field-i']) {
    await command('Page.navigate', { url: base + route })
    await waitFor(`location.pathname===${JSON.stringify(route)} && document.readyState==='complete'`)
    assert.equal(await evaluate(`!!document.querySelector('canvas[data-phase]')`), false)
    results.push({ label: 'existing route', route, title: await evaluate('document.title') })
  }
  const report = { base, results, errors, failures }
  writeFileSync(join(output, 'browser-results.json'), JSON.stringify(report, null, 2))
  assert.equal(errors.length, 0, JSON.stringify(errors))
  assert.equal(failures.length, 0, JSON.stringify(failures))
  console.log(JSON.stringify({ checks: results.map(r => r.label), errors, failures, screenshots: output }, null, 2))
} finally {
  socket?.close(); chrome.kill('SIGTERM')
  await sleep(300)
  try { rmSync(profile, { recursive: true, force: true }) } catch {}
}
