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
const port = 9342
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
  const pending = new Map(), errors = [], failures = [], results = [], resources = []
  socket.onmessage = event => {
    const message = JSON.parse(event.data)
    if (message.id) {
      const p = pending.get(message.id)
      if (p) { pending.delete(message.id); message.error ? p.reject(Error(JSON.stringify(message.error))) : p.resolve(message.result) }
    } else if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails)
    else if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') errors.push(message.params.args.map(a => a.value || a.description).join(' '))
    else if (message.method === 'Network.requestWillBeSent') resources.push(message.params.request.url)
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
  await command('Page.addScriptToEvaluateOnNewDocument',{source:`
    (()=>{let clock=0;const real=window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame=fn=>{const owned=new Error().stack.includes('lib/world/');
      return real(now=>{if(owned){clock=Math.max(now,clock+(window.__coastalFast?50:0));fn(clock)}else fn(now)})};})();
  `})
  const storage=`JSON.parse(localStorage.getItem('sack.world-preview.scene.v1'))`
  const actor=`document.querySelector('canvas[data-phase]').dataset.actor`
  const action=`document.querySelector('canvas[data-phase]').dataset.activity`
  const setScene=value=>evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.getAttribute('aria-label')===${JSON.stringify(value+' scene')}).click()`)
  const selectObject=id=>evaluate(`(()=>{const s=document.querySelector('[aria-label="scenery object"]');s.value=${JSON.stringify(id)};s.dispatchEvent(new Event('change',{bubbles:true}))})()`)
  const range=(label,value)=>evaluate(`(()=>{const e=document.querySelector('[aria-label=${JSON.stringify(label)}]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${value});e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))})()`)
  async function seatAndWatch(label){
    await click('sit on object');await click('close')
    let minY=490,samples=[]
    for(let i=0;i<240;i++){
      const sample=await evaluate(`({actor:${actor},action:${action}})`)
      samples.push(sample);minY=Math.min(minY,Number(sample.actor.split(',')[1]))
      if(sample.action==='ledgeDangle')break
      await sleep(50)
    }
    assert.equal(samples.at(-1).action,'ledgeDangle',label+': seated')
    assert.ok(minY>440,label+': low hop')
    await screenshot(label)
    results.push({label,minY,samples})
  }
  await viewport(1440,900)
  await command('Page.navigate',{url:base+'/world-preview'});await waitFor(ready)
  assert.equal(resources.filter(url=>/coastal\/.*\.webp/.test(url)).length,38,'the default coastal scene loads its artwork')
  await waitFor(`${phase}==='autonomous'`)
  await click('customize world');await click('pause world');await setScene('coastal')
  await waitFor(`${storage}?.settings.scene==='coastal'`)
  assert.equal(resources.filter(url=>/coastal\/.*\.webp/.test(url)).length,38)
  assert.equal(await evaluate('window.__worldReview.frames.size'),0)
  await click('close');await screenshot('coastal-desktop-light')
  await evaluate(`localStorage.setItem('theme','dark');window.dispatchEvent(new StorageEvent('storage',{key:'theme',newValue:'dark'}))`)
  await sleep(200);await screenshot('coastal-desktop-dark')
  await evaluate(`localStorage.setItem('theme','light');window.dispatchEvent(new StorageEvent('storage',{key:'theme',newValue:'light'}))`)
  await click('customize world');await click('resume world');await click('close')
  const before=await evaluate(`document.querySelector('canvas[data-phase]').toDataURL()`)
  await sleep(600)
  const after=await evaluate(`document.querySelector('canvas[data-phase]').toDataURL()`)
  assert.notEqual(before,after,'ambient scene animates')
  await evaluate('window.__coastalFast=true')
  await click('customize world');await evaluate(`document.querySelector('details').open=true`);await selectObject('rocks:0')
  await seatAndWatch('coastal-default-log-seat')
  await waitFor(`${action}==='ledgeStandUp'`,18000)
  await waitFor(`${actor}.endsWith('490.0,idle')`,10000)
  results.push({label:'default log stand-up and descent'})

  await click('customize world');await evaluate(`document.querySelector('details').open=true`);await selectObject('rocks:0')
  await evaluate(`document.querySelector('canvas[data-phase]').__worldPreview.updateObject('rocks:0',{x:520,y:480})`);await range('object size',45)
  await evaluate(`Array.from(document.querySelectorAll('label')).find(l=>l.textContent.trim()==='mirror').querySelector('input').click()`)
  const custom=await evaluate(`${storage}.scenes.coastal.rocks[0]`)
  assert.deepEqual(custom,['driftwood',520,480,45,.92,1])
  await seatAndWatch('coastal-moved-mirrored-log-seat')
  // Editing an occupied support releases the actor instead of keeping a stale seat.
  await click('customize world');await evaluate(`document.querySelector('details').open=true`);await range('object size',39)
  await waitFor(`${actor}.includes('490.0')`)
  assert.notEqual(await evaluate(action),'ledgeDangle')
  await click('pause world')
  await click('add driftwood')
  await waitFor(`${storage}.scenes.coastal.rocks.length===3`)
  await click('remove object');assert.equal(await evaluate(`${storage}.scenes.coastal.rocks.length`),2)
  await click('add dune grass');await waitFor(`${storage}.scenes.coastal.ground.length===6`)
  await evaluate(`document.querySelector('canvas[data-phase]').__worldPreview.updateObject(document.querySelector('[aria-label=\"scenery object\"]').value,{x:600})`)
  assert.equal(await evaluate(`${storage}.scenes.coastal.ground.at(-1)[1]`),600)
  await click('close')
  await command('Page.reload');await waitFor(ready);await click('customize world');await click('pause world')
  assert.deepEqual(await evaluate(`${storage}.scenes.coastal.rocks[0]`),['driftwood',520,480,39,.92,1])
  assert.equal(await evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.getAttribute('aria-label')==='coastal scene').getAttribute('aria-pressed')`),'true')
  for(const name of ['alpine','meadow','coastal']){
    await setScene(name);await waitFor(`${storage}.settings.scene===${JSON.stringify(name)}`)
  }
  results.push({label:'three scenes, object edits and reload persistence'})

  // Real old-format storage: retain customized alpine, migrate the new scene.
  await evaluate(`(()=>{const d=${storage};delete d.scenes.coastal;d.settings.scene='alpine';d.scenes.alpine.rocks[0][1]=711;localStorage.setItem('sack.world-preview.scene.v1',JSON.stringify(d));sessionStorage.setItem('sack.world-preview.intro.v1','1')})()`)
  await command('Page.reload');await waitFor(ready);await click('customize world');await click('pause world');await setScene('coastal')
  await waitFor(`${storage}.settings.scene==='coastal'`)
  assert.equal(await evaluate(`${storage}.scenes.alpine.rocks[0][1]`),711)
  assert.equal(await evaluate(`${storage}.scenes.coastal.birds.length`),2)
  results.push({label:'old v1 storage migration with preserved alpine edit'})

  for(const [width,height] of [[390,844],[320,740],[667,400],[1710,986]]){
    await viewport(width,height);await sleep(150);await click('close');await screenshot('coastal-'+width+'-light');await metrics('coastal '+width+'x'+height)
    await evaluate(`localStorage.setItem('theme','dark');window.dispatchEvent(new StorageEvent('storage',{key:'theme',newValue:'dark'}))`)
    await sleep(100);await screenshot('coastal-'+width+'-dark')
    await evaluate(`localStorage.setItem('theme','light');window.dispatchEvent(new StorageEvent('storage',{key:'theme',newValue:'light'}))`)
    await click('customize world')
  }
  await viewport(1440,900);await setScene('alpine');await click('resume world');await click('close')
  // Wait for a ground frame, then request the personal journey through the picker.
  await waitFor(`${actor}.includes('490.0')`)
  const start=await evaluate(actor)
  await click('customize world');await setScene('coastal')
  await waitFor(`document.querySelector('[role="status"]')?.textContent.includes('moving to coastal')`)
  await click('pause world')
  const pausedJourney=await evaluate(actor)
  await sleep(150);assert.equal(await evaluate(actor),pausedJourney)
  assert.equal(await evaluate('window.__worldReview.frames.size'),0)
  await click('resume world');await click('close');await sleep(700);await screenshot('coastal-walk-through')
  await waitFor(`document.querySelector('canvas[data-phase]').dataset.scene==='coastal'&&!document.querySelector('canvas[data-phase]').dataset.destination`)
  const end=await evaluate(actor)
  assert.notEqual(start,end,'same actor walks through the environment change')
  assert.equal(await evaluate('window.__worldReview.frames.size'),1,'still one simulation loop')
  results.push({label:'alpine to coastal walk-through',start,end})

  await evaluate(`sessionStorage.removeItem('sack.world-preview.intro.v1')`)
  await command('Page.reload');await waitFor(`${phase}==='perched'`)
  await screenshot('coastal-typography-perch')
  await waitFor(`${phase}==='autonomous'`)
  assert.ok(await evaluate(`${actor}.includes('490.0')`),'coastal entrance lands on ground')
  results.push({label:'typography entrance in saved coastal environment'})

  await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]})
  await command('Page.reload');await waitFor(ready)
  assert.equal(await evaluate('window.__worldReview.frames.size'),0)
  const still=await evaluate(`document.querySelector('canvas[data-phase]').toDataURL()`)
  await sleep(300);assert.equal(await evaluate(`document.querySelector('canvas[data-phase]').toDataURL()`),still)
  await click('customize world');await setScene('alpine');await setScene('coastal')
  await waitFor(`${storage}.settings.scene==='coastal'`)
  assert.equal(await evaluate('window.__worldReview.frames.size'),0,'reduced motion switches remain still')
  results.push({label:'coastal reduced motion'})
  await evaluate(`window.next.router.push('/work')`)
  await waitFor(`location.pathname==='/work'&&!document.querySelector('canvas[data-phase]')`)
  assert.equal(await evaluate('window.__worldReview.frames.size'),0)
  assert.equal(await evaluate('window.__worldReview.listeners.length'),0)
  const report={base,results,errors,failures,coastalRequests:resources.filter(url=>url.includes('/coastal/'))}
  writeFileSync(join(output,'coastal-browser-results.json'),JSON.stringify(report,null,2))
  assert.deepEqual(errors,[]);assert.deepEqual(failures,[])
  console.log(JSON.stringify({checks:results.map(r=>r.label),errors,failures},null,2))

} finally {
  socket?.close(); chrome.kill('SIGTERM')
  await sleep(300)
  try { rmSync(profile, { recursive: true, force: true }) } catch {}
}
