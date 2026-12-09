// Dependency-free Chromium/CDP smoke test for an existing optimized local server.
// Usage: node scripts/world-customization-browser.mjs [http://127.0.0.1:3001]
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
const port = 9350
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
  const data=`document.querySelector('canvas[data-phase]').dataset`
  const storage=`JSON.parse(localStorage.getItem('sack.world-preview.scene.v1'))`
  const button=label=>`Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()===${JSON.stringify(label)}||b.getAttribute('aria-label')===${JSON.stringify(label)})`
  async function pointerClick(label){
    const p=await evaluate(`(()=>{const b=${button(label)};if(!b)throw Error('Missing '+${JSON.stringify(label)});b.scrollIntoView({block:'nearest'});const r=b.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2,t=document.elementFromPoint(x,y);if(!b.contains(t))throw Error('Blocked button '+${JSON.stringify(label)});return{x,y}})()`)
    await command('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'left',clickCount:1})
    await command('Input.dispatchMouseEvent',{type:'mouseReleased',...p,button:'left',clickCount:1})
  }
  async function checkLayout(label){
    const layout=await evaluate(`(()=>{const copy=document.querySelector('p[class*=copy]').getBoundingClientRect(),toggle=${button('customize world')}.getBoundingClientRect(),panel=document.querySelector('#world-settings'),r=panel?.getBoundingClientRect();return{copy:copy.toJSON(),toggle:toggle.toJSON(),panel:r?.toJSON(),scroll:document.documentElement.scrollWidth,width:innerWidth,panelBackground:panel&&getComputedStyle(panel).backgroundColor,panelBorder:panel&&getComputedStyle(panel).borderTopWidth,checks:document.querySelectorAll('#world-settings input[type=checkbox]').length}})()`)
    assert.equal(layout.scroll,layout.width,label+': no horizontal overflow')
    assert.ok(layout.toggle.y>=layout.copy.bottom&&layout.toggle.y<layout.copy.bottom+70,label+': immediately below home copy')
    if(layout.panel){assert.ok(layout.panel.bottom<height,'panel stays in viewport');assert.equal(layout.panelBorder,'0px')}
    results.push({label,...layout})
  }
  let height=900
  await viewport(1440,900);await command('Page.navigate',{url:base+'/world-preview'});await waitFor(ready)
  await checkLayout('desktop collapsed')
  await screenshot('customize-inline-collapsed-light')
  await pointerClick('customize world');await pointerClick('pause world')
  await checkLayout('desktop expanded')
  assert.equal(await evaluate(`document.querySelectorAll('#world-settings input[type=checkbox]').length`),0,'no companion removal control')
  await pointerClick('alpine scene')
  const before=await evaluate(storage),count=before.scenes.alpine.clouds.length
  await pointerClick('add cloud');await waitFor(`${storage}.scenes.alpine.clouds.length===${count+1}`)
  await evaluate(`document.querySelector('details').open=true`)
  assert.ok(await evaluate(`document.querySelector('[aria-label="scenery object"]').value.startsWith('cloud:')`))
  async function range(label,value){await evaluate(`(()=>{const e=document.querySelector('[aria-label="'+${JSON.stringify(label)}+'"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${value});e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))})()`)}
  await range('object size',53)
  await evaluate(`(()=>{const s=document.querySelector('[aria-label="cloud weather"]');s.value='rain';s.dispatchEvent(new Event('change',{bubbles:true}))})()`)
  await evaluate(`document.querySelector('details').open=false`)
  const initial=await evaluate(`${storage}.scenes.alpine.clouds.at(-1)`)
  const from={x:initial.x*1440/900,y:initial.y+900*.88-490-initial.h/2}
  const to={x:610*1440/900,y:190+900*.88-490-initial.h/2}
  await command('Input.dispatchMouseEvent',{type:'mousePressed',...from,button:'left',clickCount:1})
  await command('Input.dispatchMouseEvent',{type:'mouseMoved',...to,button:'left',buttons:1})
  await command('Input.dispatchMouseEvent',{type:'mouseReleased',...to,button:'left',clickCount:1})
  const added=await evaluate(`${storage}.scenes.alpine.clouds.at(-1)`)
  assert.ok(Math.abs(added.x-610)<1);assert.ok(Math.abs(added.y-190)<1);assert.equal(added.h,53);assert.equal(added.weather.type,'rain')
  await screenshot('customize-inline-cloud-editor')
  await pointerClick('customize world')
  const p={x:610*1440/900,y:190+900*.88-490-53/2}
  await command('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'left',clickCount:1})
  await command('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x+40,y:p.y+12,button:'left',buttons:1})
  await command('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x+40,y:p.y+12,button:'left',clickCount:1})
  assert.ok(await evaluate(`${storage}.scenes.alpine.clouds.at(-1).x>620`),'new clouds drag and persist')
  await evaluate(`(()=>{const d=${storage};d.settings.dog=false;localStorage.setItem('sack.world-preview.scene.v1',JSON.stringify(d))})()`);
  await command('Page.reload');await waitFor(ready);await pointerClick('customize world');await pointerClick('pause world')
  await evaluate(`document.querySelector('details').open=true;const s=document.querySelector('[aria-label="scenery object"]');s.value=Array.from(s.options).filter(o=>o.value.startsWith('cloud:')).at(-1).value;s.dispatchEvent(new Event('change',{bubbles:true}))`)
  assert.equal(await evaluate(`document.querySelector('[aria-label="cloud weather"]').value`),'rain','cloud weather restores')
  await pointerClick('remove selected scenery')
  assert.deepEqual(await evaluate(`${storage}.scenes.alpine.clouds`),before.scenes.alpine.clouds,'remove restores exact original cloud configuration')
  assert.deepEqual(await evaluate(`${storage}.scenes.coastal`),before.scenes.coastal,'other scenes are untouched')
  assert.equal(await evaluate(`${storage}.settings.dog`),true,'old disabled companion saves return Andy to the world')
  results.push({label:'cloud creation, position/size/weather edits, dragging, reload and removal preserve scene data; Andy remains enabled'})
  await pointerClick('add driftwood');await waitFor(`${storage}.scenes.alpine.rocks.length===${before.scenes.alpine.rocks.length+1}`)
  await range('object size',44);await pointerClick('remove selected scenery')
  await pointerClick('add dune grass');await waitFor(`${storage}.scenes.alpine.ground.length===${before.scenes.alpine.ground.length+1}`)
  await pointerClick('remove selected scenery')
  results.push({label:'driftwood and dune grass creation, editing and removal'})
  await pointerClick('customize world')
  for(const [width,h] of [[1440,900],[390,844],[320,740],[667,400]]){
    height=h;await viewport(width,h);await sleep(100)
    for(const theme of ['light','dark']){
      await evaluate(`localStorage.setItem('theme','${theme}');window.dispatchEvent(new StorageEvent('storage',{key:'theme',newValue:'${theme}'}))`);await sleep(80)
      await checkLayout(width+' '+theme+' collapsed')
      await pointerClick('customize world');await sleep(220);await checkLayout(width+' '+theme+' expanded')
      await pointerClick('coastal scene');await pointerClick('alpine scene')
      await screenshot('customize-inline-'+width+'-'+theme)
      await pointerClick('customize world')
    }
  }
  // Keyboard toggling and reduced motion keep hidden controls out of the tab order.
  await evaluate(`${button('customize world')}.focus()`)
  await command('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,text:'\r',unmodifiedText:'\r'})
  await command('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13})
  await waitFor(`${button('customize world')}.getAttribute('aria-expanded')==='true'`,3000)
  await pointerClick('customize world')
  assert.equal(await evaluate(`!!document.querySelector('#world-settings')`),false)
  await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]})
  await pointerClick('customize world');await pointerClick('coastal scene');await pointerClick('alpine scene')
  assert.equal(await evaluate(data+".destination"),'')
  for(const route of ['/','/work','/play','/craft','/craft/flow-field-i']){
    await command('Page.navigate',{url:base+route})
    await waitFor(`location.pathname===${JSON.stringify(route)}&&document.readyState==='complete'`)
    assert.equal(await evaluate(`!!document.querySelector('canvas[data-phase]')`),false)
  }
  assert.deepEqual(errors,[]);assert.deepEqual(failures,[])
  writeFileSync(join(output,'customization-browser-results.json'),JSON.stringify({base,results,errors,failures,existingRoutes:true},null,2))
  console.log(JSON.stringify({checks:results.map(r=>r.label),errors,failures,existingRoutes:true}))
} finally {
  socket?.close(); chrome.kill('SIGTERM')
  await sleep(300)
  try { rmSync(profile, { recursive: true, force: true }) } catch {}
}
