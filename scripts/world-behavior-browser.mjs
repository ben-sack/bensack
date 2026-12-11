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
const port = 9354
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
  const ready = `!!document.querySelector('canvas[data-phase]')?.__worldPreview&&${phase}&&${phase}!=='waitingForAssets'`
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
  await command('Page.addScriptToEvaluateOnNewDocument',{source:`window.__behaviorReviewDocument=crypto.randomUUID();sessionStorage.setItem('sack.world-preview.intro.v1','1')`})
  await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]})
  await viewport(1440,900)
  await command('Page.navigate',{url:base+'/world-preview'});await waitFor(ready)
  const api=`document.querySelector('canvas[data-phase]').__worldPreview`
  const inspect=`${api}.inspectBehavior()`
  const store=`JSON.parse(localStorage.getItem('sack.world-preview.scene.v1'))`
  assert.equal(await evaluate(`!!document.querySelector('[aria-label="behavior review"]')`),false,'ordinary homepage has no review panel')
  assert.equal(await evaluate("performance.getEntriesByType('resource').some(e=>['expression','manipulation','handling','fetch'].some(name=>e.name.includes('/sprite-world/'+name+'/')))"),false,'no eager expansion artwork')
  const clean=await evaluate(`(()=>{const d=${store};d.settings.scene='coastal';d.scenes.coastal.rocks=[];for(const c of d.scenes.coastal.clouds)c.weather={type:'none',intensity:.55};return d})()`)
  await command('Page.navigate',{url:base+'/world-preview?behaviors=1'});await waitFor(ready)
  async function fixture(rocks=[],theme='light'){
    const d=structuredClone(clean);d.scenes.coastal.rocks=rocks
    await evaluate(`localStorage.setItem('sack.world-preview.scene.v1',${JSON.stringify(JSON.stringify(d))});localStorage.setItem('theme',${JSON.stringify(theme)})`)
    const previousDocument=await evaluate('window.__behaviorReviewDocument')
    await command('Page.reload');await waitFor(`window.__behaviorReviewDocument!==${JSON.stringify(previousDocument)}&&${ready}`)
    await waitFor(`!!document.querySelector('[aria-label="behavior review"] summary')`)
    await evaluate(`document.querySelector('[aria-label="behavior review"] details').open=true`)
    // A fresh document can still be recovering from its entrance/resize.
    await evaluate(`${api}.setPaused(false)`)
    const ground=await evaluate(`({x:${inspect}.world.x+innerWidth/2-450,y:innerHeight*.88+12})`)
    await tap(ground.x,ground.y)
    await waitFor(`${inspect}.world.platform==='ground'&&${inspect}.world.state==='idle'`)
    await evaluate(`${api}.setPaused(true)`)
  }
  async function action(name,options={}){
    // Take ordinary ground intent before a new manual sequence. Without this,
    // autonomous pet/rest selection races the next CDP round trip after spawn
    // or place; the same intermittent rejection occurs on the baseline build.
    const state=await evaluate(inspect)
    if(!state.action.owner)await tap(state.world.x+1440/2-450,900*.88+12)
    assert.equal(await evaluate(`(async()=>{${api}.setPaused(false);return ${api}.requestAction(${JSON.stringify(name)},${JSON.stringify(options)})})()`),true,name+' admitted')
  }
  async function tap(x,y){await command('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:1});await command('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',clickCount:1})}
  await fixture()
  await evaluate(`${api}.setPaused(false)`)
  let actor=await evaluate(`${inspect}.world`)
  await tap(actor.x+1440/2-450,actor.y+900*.88-490-25)
  await waitFor(`${inspect}.action.owner==='expression'`)
  await waitFor(`${inspect}.action.frame==='front8'`)
  await screenshot('behavior-greet-light')
  await evaluate(`localStorage.setItem('theme','dark');window.dispatchEvent(new StorageEvent('storage',{key:'theme',newValue:'dark'}))`)
  assert.equal(await evaluate(`${inspect}.action.owner`),'expression','theme does not steal intent')
  await screenshot('behavior-greet-dark')
  await command('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape'})
  assert.equal(await evaluate(`${inspect}.action.owner`),null)
  results.push({label:'lazy artwork, actual Ben tap, greeting, theme mid-action and keyboard cancellation'})
  for(const [kind,center,theme] of [['push',560,'light'],['pull',300,'dark']]){
    await fixture([['boulder',center,490,55,.87,1]],theme)
    await action(kind,{index:0,weight:'light'})
    await waitFor(`${inspect}.action.contact!==null`)
    await screenshot('behavior-'+kind+'-'+theme)
    await waitFor(`${inspect}.action.owner===null`)
    const stored=await evaluate(`${store}.scenes.coastal.rocks[0][1]`)
    assert.ok(Math.abs(stored-center)>15,'actual object geometry moved and persisted')
  }
  results.push({label:'mirrored boulder silhouette contact, push/pull, geometry refresh and persistence'})
  await fixture()
  await evaluate(`${api}.setPaused(false)`)
  assert.equal(await evaluate(`${api}.spawnProp('stick')`),true)
  await action('pickup');await waitFor(`${inspect}.action.phase==='carry'`)
  await screenshot('behavior-carry-light')
  actor=await evaluate(`${inspect}.world`)
  await tap(actor.x+1440/2-450+45,900*.88-10)
  await waitFor(`${inspect}.world.x>${actor.x+25}`)
  await action('place');await waitFor(`${inspect}.action.owner===null`)
  assert.equal(await evaluate(`${inspect}.action.prop.state`),'ground')
  await action('pickup');await waitFor(`${inspect}.action.phase==='carry'`)
  await action('throw');await waitFor(`${inspect}.action.prop.state==='flight'`)
  await screenshot('behavior-throw-light')
  await waitFor(`${inspect}.action.prop.state==='ground'`)
  results.push({label:'pickup, real ground-tap carry, placement, ordinary throw and settling'})
  for(const theme of ['light','dark']){
    await fixture([],theme)
    if(theme==='dark'){
      await evaluate(`${api}.setPaused(false)`)
      // Below the paws: the old target hit Andy and requested petting, even on baseline.
      await tap(350+1440/2-450,900*.88+12)
      await waitFor(`${inspect}.world.x<365`)
      await evaluate(`${api}.setPaused(true)`)
    }
    await action('fetch')
    await waitFor(`${inspect}.action.phase==='return'`,30000)
    assert.equal(await evaluate(`${inspect}.action.prop.state`),'dogHeld')
    assert.equal(await evaluate(`${inspect}.dog.y`),490)
    await screenshot('behavior-fetch-return-'+theme)
    if(theme==='dark'){
      await evaluate(`${api}.cancelAction()`)
      assert.equal(await evaluate(`${inspect}.action.prop.state`),'flight','dog possession drops safely')
    }else{
      await waitFor(`${inspect}.action.completed===1`,20000)
      assert.equal(await evaluate(`${inspect}.action.prop.state`),'ground')
    }
    await evaluate(`${api}.setScene('alpine')`)
    await waitFor(`${inspect}.action.prop===null`)
  }
  results.push({label:'fetch light/dark, reward, return gait, dog-held cancellation and scene cleanup'})
  await viewport(390,844);await command('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1})
  await fixture()
  await evaluate(`${api}.setPaused(false)`)
  actor=await evaluate(`${inspect}.world`)
  await command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:actor.x+390/2-450,y:844*.88-25}]})
  await command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
  await waitFor(`${inspect}.action.owner==='expression'`)
  await screenshot('behavior-mobile-tap')
  await command('Page.setWebLifecycleState',{state:'frozen'});await command('Page.setWebLifecycleState',{state:'active'})
  await viewport(667,400);await waitFor(`${inspect}.action.owner===null`)
  assert.equal(await evaluate('document.documentElement.scrollWidth'),667)
  await screenshot('behavior-short-viewport')
  await command('Page.navigate',{url:base+'/work'});await waitFor(`location.pathname==='/work'&&document.readyState==='complete'`)
  await waitFor('window.__worldReview.frames.size===0&&window.__worldReview.listeners.length===0')
  results.push({label:'actual mobile tap, resize cancellation, short viewport and route lifecycle cleanup'})
  assert.deepEqual(errors,[]);assert.deepEqual(failures,[])
  writeFileSync(join(output,'behavior-browser-results.json'),JSON.stringify({base,results,errors,failures},null,2))
  console.log(JSON.stringify({checks:results.map(r=>r.label),errors,failures}))
} finally {
  socket?.close();chrome.kill('SIGTERM');await sleep(300)
  try{rmSync(profile,{recursive:true,force:true})}catch{}
}
