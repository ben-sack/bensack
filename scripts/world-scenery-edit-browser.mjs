// Dependency-free Chromium/CDP smoke test for an existing optimized local server.
// Usage: node scripts/world-scenery-edit-browser.mjs [http://127.0.0.1:3001]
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
const port = 9353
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
  const data=`document.querySelector('canvas[data-phase]').dataset`
  const store=`JSON.parse(localStorage.getItem('sack.world-preview.scene.v1'))`
  const tools=`document.querySelector('[aria-label="selected scenery"]')`
  const key='sack.world-preview.scene.v1'
  const btn=label=>`Array.from(document.querySelectorAll('button')).find(b=>b.getClientRects().length&&(b.getAttribute('aria-label')===${JSON.stringify(label)}||b.textContent.trim()===${JSON.stringify(label)}))`
  const clickAt=async label=>{
    const layer=label==='add cloud'?'clouds':label.includes('grass')?'ground':'rocks'
    const addition=label.startsWith('add ')?await evaluate(`(()=>{const scene=document.querySelector('canvas[data-phase]').dataset.scene;return {scene,count:${store}.scenes[scene].${layer}.length}})()`):null
    const p=await evaluate(`(()=>{const b=${btn(label)};b.scrollIntoView({block:'nearest'});const r=b.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;if(!b.contains(document.elementFromPoint(x,y)))throw Error('Blocked '+${JSON.stringify(label)});return{x,y}})()`)
    await command('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'left',clickCount:1})
    await command('Input.dispatchMouseEvent',{type:'mouseReleased',...p,button:'left',clickCount:1})
    if(addition)await waitFor(`${store}.scenes['${addition.scene}'].${layer}.length===${addition.count+1}`)
    if(['alpine scene','coastal scene'].includes(label))await waitFor(`document.querySelector('canvas[data-phase]').dataset.scene==='${label.split(' ')[0]}'&&!document.querySelector('canvas[data-phase]').dataset.destination`)
  }
  const mouse=(type,p,held=false)=>command('Input.dispatchMouseEvent',{type,...p,button:'left',...(held?{buttons:1}:{}),clickCount:1})
  const pressKey=async key=>{await command('Input.dispatchKeyEvent',{type:'keyDown',key,code:key});await command('Input.dispatchKeyEvent',{type:'keyUp',key,code:key})}
  let width=1440,height=900
  const point=(a,cloud=false)=>({x:Math.min(width/2+355,Math.max(width/2-355,a[1]*width/900)),y:cloud?a[2]+height*.88-490-a[3]/2:height*.88-a[3]/2})
  await viewport(width,height);await command('Page.navigate',{url:base+'/world-preview'});await waitFor(ready)
  const development=await evaluate(`!!document.querySelector('canvas[data-phase]').__worldPreview`)
  await clickAt('customize world');await clickAt('pause world')
  assert.equal(await evaluate(`!!document.querySelector('[aria-label="object horizontal position"],[aria-label="object vertical position"]')`),false)
  const baseline=await evaluate(store)
  // Track persisted writes: previews must remain transient until pointer release.
  await evaluate(`(()=>{const set=Storage.prototype.setItem;window.__editWrites=0;Storage.prototype.setItem=function(k,v){if(k==='${key}')window.__editWrites++;return set.call(this,k,v)}})()`)
  await clickAt('add driftwood');await waitFor(`${store}.scenes.coastal.rocks.length===${baseline.scenes.coastal.rocks.length+1}`)
  let log=await evaluate(`${store}.scenes.coastal.rocks.at(-1)`),p=point(log)
  const original=await evaluate(`localStorage.getItem('${key}')`)
  await evaluate('window.__editWrites=0')
  await mouse('mousePressed',p)
  for(let i=1;i<=5;i++)await mouse('mouseMoved',{x:p.x+i*16,y:p.y-i*12},true)
  assert.equal(await evaluate(`localStorage.getItem('${key}')`),original,'no persistence during drag')
  await screenshot('direct-edit-log-drag')
  await mouse('mouseReleased',{x:p.x+80,y:p.y-60})
  assert.equal(await evaluate('window.__editWrites'),1,'one persisted write on drop')
  let moved=await evaluate(`${store}.scenes.coastal.rocks.at(-1)`)
  assert.ok(Math.abs(moved[1]-log[1]-50)<1);assert.equal(moved[2],log[2],'log stays grounded')
  assert.equal(await evaluate(`${tools}.hidden`),false)
  // Escape rolls back both storage and the live draft, not just the inspector.
  p=point(moved);const committed=await evaluate(`localStorage.getItem('${key}')`)
  await mouse('mousePressed',p);await mouse('mouseMoved',{x:p.x-100,y:p.y},true);await pressKey('Escape')
  await mouse('mouseReleased',{x:p.x-100,y:p.y})
  assert.equal(await evaluate(`localStorage.getItem('${key}')`),committed)
  await mouse('mousePressed',p);await mouse('mouseMoved',{x:p.x+16,y:p.y},true);await mouse('mouseReleased',{x:p.x+16,y:p.y})
  assert.ok(Math.abs(await evaluate(`${store}.scenes.coastal.rocks.at(-1)[1]`)-moved[1]-10)<1,'cancel restored the actual live anchor')
  await clickAt('remove selected scenery')
  assert.equal(await evaluate(`${store}.scenes.coastal.rocks.length`),baseline.scenes.coastal.rocks.length)
  const fixed=await evaluate(`localStorage.getItem('${key}')`),boulder=await evaluate(`${store}.scenes.coastal.rocks[1]`)
  p=point(boulder);await evaluate('window.__editWrites=0')
  await mouse('mousePressed',p);await mouse('mouseMoved',{x:p.x,y:p.y-50},true);await mouse('mouseReleased',{x:p.x,y:p.y-50})
  assert.equal(await evaluate(`localStorage.getItem('${key}')`),fixed,'vertical-only ground gesture preserves even a clamped saved anchor')
  assert.equal(await evaluate('window.__editWrites'),0)
  results.push({label:'log direct drag, grounded movement, one save per drop, Escape rollback and floating removal'})
  await clickAt('add dune grass');let grass=await evaluate(`${store}.scenes.coastal.ground.at(-1)`);p=point(grass)
  await mouse('mousePressed',p);await mouse('mouseMoved',{x:p.x+64,y:p.y-80},true);await mouse('mouseReleased',{x:p.x+64,y:p.y-80})
  grass=await evaluate(`${store}.scenes.coastal.ground.at(-1)`);assert.ok(Math.abs(grass[1]-560)<1);assert.equal(grass[2],490)
  await evaluate('document.activeElement.blur()');await pressKey('ArrowRight')
  assert.ok(await evaluate(`${store}.scenes.coastal.ground.at(-1)[1]`)>grass[1],'keyboard movement without coordinates')
  await pressKey('Delete');assert.equal(await evaluate(`${store}.scenes.coastal.ground.length`),baseline.scenes.coastal.ground.length)
  results.push({label:'vegetation drag, keyboard movement and Delete removal'})
  await clickAt('add cloud');let cloud=await evaluate(`${store}.scenes.coastal.clouds.at(-1)`)
  p={x:cloud.x*width/900,y:cloud.y+height*.88-490-cloud.h/2}
  await mouse('mousePressed',p);await mouse('mouseMoved',{x:p.x+80,y:p.y+35},true);await mouse('mouseReleased',{x:p.x+80,y:p.y+35})
  const cloudMove=await evaluate(`${store}.scenes.coastal.clouds.at(-1)`)
  assert.ok(Math.abs(cloudMove.x-cloud.x-50)<1,JSON.stringify({cloud,cloudMove,paused:await evaluate(`document.querySelector('button[aria-label="resume world"]')!==null`)}));assert.ok(Math.abs(cloudMove.y-cloud.y-35)<1)
  await command('Page.reload');await waitFor(ready);await clickAt('customize world');await clickAt('pause world')
  assert.deepEqual(await evaluate(`${store}.scenes.coastal.clouds.at(-1)`),cloudMove,'drop survives reload')
  // Existing objects remain selectable directly, including after reloading.
  p={x:cloudMove.x*width/900,y:cloudMove.y+height*.88-490-cloudMove.h/2}
  await mouse('mousePressed',p);await mouse('mouseReleased',p);await clickAt('remove selected scenery')
  results.push({label:'two-axis cloud drag, reload and direct re-selection/removal'})
  // A viewport change and pointer cancellation roll back unfinished gestures.
  await clickAt('add driftwood');log=await evaluate(`${store}.scenes.coastal.rocks.at(-1)`);p=point(log)
  const saved=await evaluate(`localStorage.getItem('${key}')`)
  await mouse('mousePressed',p);await mouse('mouseMoved',{x:p.x+70,y:p.y},true)
  width=390;height=844;await viewport(width,height);await sleep(100);await mouse('mouseReleased',{x:220,y:700})
  assert.equal(await evaluate(`localStorage.getItem('${key}')`),saved,'resize rolls back incomplete placement')
  p=point(log)
  // Use a real touch sequence while edit mode has touch-action:none.
  await command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,...p}]})
  await command('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{id:1,x:p.x-24,y:p.y-25}]})
  await command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
  const touch=await evaluate(`${store}.scenes.coastal.rocks.at(-1)`)
  assert.ok(Math.abs(touch[1]-log[1]+24*900/width)<2);assert.equal(touch[2],490)
  await screenshot('direct-edit-mobile-touch')
  let r=await evaluate(`${tools}.getBoundingClientRect().toJSON()`);assert.ok(r.left>=0&&r.right<=width)
  p=point(touch);const touchSave=await evaluate(`localStorage.getItem('${key}')`)
  await command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,...p}]})
  await command('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{id:1,x:p.x+25,y:p.y}]})
  await command('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]})
  assert.equal(await evaluate(`localStorage.getItem('${key}')`),touchSave,'touch cancellation does not save')
  await clickAt('remove selected scenery')
  await evaluate(`localStorage.setItem('theme','dark');window.dispatchEvent(new StorageEvent('storage',{key:'theme',newValue:'dark'}))`);await sleep(350)
  await clickAt('add dune grass');grass=await evaluate(`${store}.scenes.coastal.ground.at(-1)`);p=point(grass)
  await mouse('mousePressed',p);await mouse('mouseMoved',{x:p.x-20,y:p.y},true);await mouse('mouseReleased',{x:p.x-20,y:p.y})
  assert.ok(Math.abs(await evaluate(`${store}.scenes.coastal.ground.at(-1)[1]`)-grass[1]+20*900/width)<2,'selected plant remains draggable over overlapping logs')
  await screenshot('direct-edit-mobile-dark');await clickAt('remove selected scenery')
  assert.equal(await evaluate('document.documentElement.scrollWidth'),width)
  results.push({label:'resize cancellation, mobile touch dragging, touch cancellation, visible remove button and dark theme'})
  await clickAt('add cloud');cloud=await evaluate(`${store}.scenes.coastal.clouds.at(-1)`)
  p={x:cloud.x*width/900,y:cloud.y+height*.88-490-cloud.h/2}
  await mouse('mousePressed',p);await mouse('mouseMoved',{x:p.x+12,y:p.y-18},true);await mouse('mouseReleased',{x:p.x+12,y:p.y-18})
  assert.ok(Math.abs(await evaluate(`${store}.scenes.coastal.clouds.at(-1).y`)-cloud.y+18)<2,'new mobile cloud spawns outside the controls and can be dragged')
  await clickAt('remove selected scenery')
  await clickAt('alpine scene');await clickAt('add rock')
  assert.equal(await evaluate(`${store}.scenes.alpine.rocks.length`),baseline.scenes.alpine.rocks.length+1)
  await clickAt('remove selected scenery');await clickAt('coastal scene')
  assert.deepEqual(await evaluate(`${store}.scenes.coastal`),baseline.scenes.coastal,'editing round trip restores exact original scene')
  results.push({label:'scene isolation and original saved layout preservation'})
  if(await evaluate(`!!document.querySelector('canvas[data-phase]').__worldPreview`)){
    width=1440;height=900;await viewport(width,height);await sleep(100)
    await evaluate(`document.querySelector('canvas[data-phase]').__worldPreview.selectObject('rocks:0')`)
    await evaluate(`document.querySelector('canvas[data-phase]').__worldPreview.seatObject('rocks:0')`);await click('resume world');await click('close')
    await waitFor(`${data}.activity==='ledgeDangle'`,22000)
    await click('customize world');log=await evaluate(`${store}.scenes.coastal.rocks[0]`);p=point(log)
    const actor=await evaluate(`${data}.actor.split(',').map(Number)`)
    await mouse('mousePressed',p)
    const samples=[]
    for(let i=1;i<=5;i++){
      await mouse('mouseMoved',{x:p.x+i*20,y:p.y},true)
      samples.push(await evaluate(`${data}.actor.split(',').map(Number)`))
    }
    await mouse('mouseReleased',{x:p.x+100,y:p.y})
    await waitFor(`Number(${data}.actor.split(',')[1])===490`,6000)
    assert.ok(samples.every(s=>Math.abs(s[0]-actor[0])<5),'moving a seated support never teleports Ben')
    assert.equal(await evaluate(`Number(${data}.dog.split(',')[1])`),490)
    await screenshot('direct-edit-occupied-log');await click('pause world')
    const placed=await evaluate(`${store}.scenes.coastal.rocks[0]`);p=point(placed)
    await mouse('mousePressed',p);await mouse('mouseMoved',{x:p.x-100,y:p.y},true);await mouse('mouseReleased',{x:p.x-100,y:p.y})
    assert.deepEqual(await evaluate(`${store}.scenes.coastal`),baseline.scenes.coastal)
    results.push({label:'dragging an occupied log releases Ben through physics without teleporting or making Andy jump',samples})
  }
  for(const route of ['/archive/ascii','/work','/play','/craft','/craft/flow-field-i']){
    await command('Page.navigate',{url:base+route})
    await waitFor(`location.pathname===${JSON.stringify(route)}&&document.readyState==='complete'`)
    assert.equal(await evaluate(`!!document.querySelector('canvas[data-phase]')`),false)
  }
  assert.deepEqual(errors,[]);assert.deepEqual(failures,[])
  writeFileSync(join(output,'direct-edit-browser-results-'+(development?'development':'production')+'.json'),JSON.stringify({base,results,errors,failures,existingRoutes:true},null,2))
  console.log(JSON.stringify({checks:results.map(r=>r.label),errors,failures,existingRoutes:true}))
} finally {
  socket?.close(); chrome.kill('SIGTERM')
  await sleep(300)
  try { rmSync(profile, { recursive: true, force: true }) } catch {}
}
