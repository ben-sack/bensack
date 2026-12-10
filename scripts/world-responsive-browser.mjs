// Responsive scenery and Dock hover regression review against an existing dev server.
// Usage: node scripts/world-responsive-browser.mjs [http://127.0.0.1:3000]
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
      const frames=new Set(),listeners=[],densityQueries=new Set();
      const media=window.matchMedia.bind(window);
      window.matchMedia=query=>{const result=media(query);if(query.includes('resolution:'))densityQueries.add(result);return result};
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
      window.__worldReview={frames,listeners,densityQueries};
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
  async function viewport(width, height, deviceScaleFactor = 1) {
    await command('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor, mobile: false })
    // CDP changes devicePixelRatio and resolution matches, but headless Chromium
    // emits neither resize nor MediaQueryList change for a DPR-only override.
    // Deliver that browser notification explicitly to test the app's listener.
    await evaluate(`for(const query of [...(window.__worldReview?.densityQueries || [])]) {
      if(!query.matches)query.dispatchEvent(new Event('change'))
    }`)
  }
  async function screenshot(name, clip) {
    const { data } = await command('Page.captureScreenshot', { format: 'png', ...(clip ? { clip } : {}) })
    writeFileSync(join(output, name + '.png'), Buffer.from(data, 'base64'))
  }
  async function metrics(label) {
    const value = await evaluate(`({
      width:innerWidth,height:innerHeight,scrollWidth:document.documentElement.scrollWidth,
      dpr:devicePixelRatio,
      canvasPixels:(()=>{const c=document.querySelector('canvas[data-phase]');return c?{width:c.width,height:c.height}:null})(),
      canvas:document.querySelector('canvas[data-phase]')?.getBoundingClientRect().toJSON(),
      phase:${phase},actor:document.querySelector('canvas[data-phase]')?.dataset.actor,
      copy:document.querySelector('p[class*="copy"]')?.getBoundingClientRect().toJSON(),
      theme:document.documentElement.className,
      linkClickable:(()=>{const a=document.querySelector('a[href="https://databricks.com"]');if(!a)return null;const r=a.getClientRects()[0];return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===a})()
    })`)
    assert.equal(value.scrollWidth, value.width, label + ': no horizontal overflow')
    if (value.canvas) { assert.equal(value.canvas.width, value.width); assert.equal(value.canvas.height, value.height); assert.equal(value.linkClickable, true) }
    if (value.canvasPixels) {
      assert.equal(value.canvasPixels.width, Math.round(value.width * Math.min(value.dpr, 2)))
      assert.equal(value.canvasPixels.height, Math.round(value.height * Math.min(value.dpr, 2)))
    }
    results.push({ label, ...value })
    return value
  }
  await viewport(1710,986)
  await command('Page.navigate',{url:base+'/world-preview'});await waitFor(ready);await waitFor(`${phase}==='autonomous'`)
  await click('customize world');await click('pause world')
  await evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.getAttribute('aria-label')==='alpine scene').click()`)
  await waitFor(`document.querySelector('canvas[data-phase]').dataset.scene==='alpine'`)
  await click('close')
  assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('#footer button')).map(b=>b.getAttribute('aria-label'))`),['Home','Work','Craft','Email','Toggle sound'])
  assert.equal(await evaluate(`document.querySelector('#footer').getBoundingClientRect().height`),50)
  assert.equal(await evaluate(`document.querySelector('#footer button').getBoundingClientRect().width`),36)
  for(const [width,height] of [[1710,986],[1440,900],[900,900],[620,986],[390,844],[320,844],[667,400]]){
    await viewport(width,height);await command('Input.dispatchMouseEvent',{type:'mouseMoved',x:width/2,y:10});await sleep(350)
    await screenshot(`responsive-${width}`);await metrics(`responsive ${width}x${height}`)
    if(width>720)continue
    for(const label of ['Home','Craft','Email']){
      const point=await evaluate(`(()=>{const b=document.querySelector('#footer button[aria-label="${label}"]');const track=document.querySelector('#footer').lastElementChild;track.scrollLeft=Math.max(0,b.parentElement.offsetLeft-track.clientWidth/2);const r=b.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`)
      await command('Input.dispatchMouseEvent',{type:'mouseMoved',...point});await sleep(200)
      for(let follow=0;follow<3;follow++){const center=await evaluate(`(()=>{const r=document.querySelector('#footer button[aria-label=\"${label}\"]').getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);await command('Input.dispatchMouseEvent',{type:'mouseMoved',...center});await sleep(150)}
      const bounds=await evaluate(`(()=>{
        const b=document.querySelector('#footer button[aria-label="${label}"]');const label=b.parentElement.querySelector(':scope > div');
        const visibility=el=>{const r=el.getBoundingClientRect();let l=0,t=0,right=innerWidth,bottom=innerHeight;const ancestors=[];for(let p=el.parentElement;p;p=p.parentElement){const s=getComputedStyle(p),q=p.getBoundingClientRect();if(s.overflowX!=='visible'){l=Math.max(l,q.left);right=Math.min(right,q.right)}if(s.overflowY!=='visible'){t=Math.max(t,q.top);bottom=Math.min(bottom,q.bottom)}if(s.overflowX!=='visible'||s.overflowY!=='visible')ancestors.push({tag:p.tagName,x:s.overflowX,y:s.overflowY,rect:q.toJSON()})}return{rect:r.toJSON(),visible:r.left>=l-1&&r.right<=right+1&&r.top>=t-1&&r.bottom<=bottom+1,clip:{l,t,right,bottom},ancestors}};
        return{button:visibility(b),label:label?visibility(label):null,scrollWidth:document.documentElement.scrollWidth}
      })()`)
      results.push({label:`dock ${width} ${label}`,bounds});await screenshot(`dock-${width}-${label.toLowerCase().replaceAll(' ','-')}`)
      console.log(JSON.stringify({width,label,iconVisible:bounds.button.visible,labelVisible:bounds.label?.visible}))
      assert.ok(bounds.button.visible,`${width} ${label} enlarged icon is visible`)
      assert.ok(bounds.label?.visible,`${width} ${label} hover label is visible`)
      assert.equal(bounds.scrollWidth,width,'no sideways page overflow')
      await command('Input.dispatchMouseEvent',{type:'mouseMoved',x:width/2,y:10});await sleep(250)
    }
  }
  // The extra scroll height must not intercept the world above the visible Dock.
  await viewport(390,844);await command('Input.dispatchMouseEvent',{type:'mouseMoved',x:195,y:10});await sleep(350)
  assert.equal(await evaluate(`document.elementFromPoint(innerWidth/2,innerHeight-145)?.tagName`),'CANVAS')
  // Theme preferences still apply while the Dock's theme control is hidden.
  assert.equal(await evaluate(`!!document.querySelector('#footer button[aria-label="Toggle theme"],#footer button[aria-label="Add some color"],#footer button[aria-label="GitHub"]')`),false)
  await evaluate(`localStorage.setItem('theme','dark');window.dispatchEvent(new StorageEvent('storage',{key:'theme',newValue:'dark'}))`);await sleep(100)
  assert.equal(await evaluate(`localStorage.getItem('theme')`),'dark')
  await sleep(500);await screenshot('responsive-dark-390')
  await viewport(1710,986);await sleep(200);await screenshot('responsive-dark-1710')
  results.push({label:'hidden Dock controls, stored theme and clear world hit area',passed:true})
  // Inspect the actual 2x pixel buffer, not a 1x screenshot of Retina scenery.
  for (const dark of [true, false]) {
    if (!dark) {
      await evaluate(`localStorage.setItem('theme','light');window.dispatchEvent(new StorageEvent('storage',{key:'theme',newValue:'light'}))`)
      await sleep(500)
      assert.equal(await evaluate(`localStorage.getItem('theme')`), 'light')
    }
    for (const width of [1710, 620]) {
      await viewport(width,986,2);await sleep(250)
      await metrics(`landscape ${width} 2x ${dark?'dark':'light'}`)
      await screenshot(`landscape-clean-${width}-retina-${dark?'dark':'light'}`,{x:0,y:335,width,height:651,scale:1})
    }
  }
  writeFileSync(join(output,'responsive-results.json'),JSON.stringify({results,errors,failures},null,2));assert.equal(errors.length,0);assert.equal(failures.length,0)
} finally {
  socket?.close(); chrome.kill('SIGTERM')
  await sleep(300)
  try { rmSync(profile, { recursive: true, force: true }) } catch {}
}
