// Dependency-free Chromium/CDP review harness. Runs against an existing dev server.
// Usage: node scripts/world-graphite-browser.mjs [http://127.0.0.1:3000]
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
const port = 9348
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
  await viewport(1440,900);await command('Page.navigate',{url:base+'/world-preview'});await waitFor(ready)
  const api=`document.querySelector('canvas[data-phase]').__worldPreview`
  for(const theme of ['light','dark']){
    await evaluate(`localStorage.setItem('theme','${theme}');window.dispatchEvent(new StorageEvent('storage',{key:'theme',newValue:'${theme}'}))`);await sleep(100)
    for(const [from,to] of [['coastal','alpine'],['alpine','coastal']]){
      for(const p of [0,.25,.5,.75,1]){
        await evaluate(`${api}.reviewTransition('${from}','${to}',${p})`)
        await screenshot('graphite-'+from+'-'+to+'-'+theme+'-'+Math.round(p*100))
        if(p===0||p===1){
          const image=await evaluate(`document.querySelector('canvas[data-phase]').toDataURL()`)
          await evaluate(`${api}.reviewTransition('${p===0?from:to}','${p===0?from:to}',0)`)
          assert.equal(await evaluate(`document.querySelector('canvas[data-phase]').toDataURL()`),image,'exact native endpoint')
        }
      }
    }
  }
  const mask=await evaluate(`(()=>{
    const api=${api},checks=[];
    for(const group of ['far','waves','shore','sky','birds','ridge','trees','ground','props'])for(const erase of [false,true]){
      let old=null;
      for(const p of [0,.1,.25,.5,.75,.9,1]){
        const c=api.reviewMask(group==='ridge'||group==='trees'?'alpine':'coastal',group,p,erase),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
        const a=new Uint8Array(d.length/4);let sum=0,min=255,max=0;
        for(let i=0;i<a.length;i++){a[i]=d[i*4+3];sum+=a[i];min=Math.min(min,a[i]);max=Math.max(max,a[i]);if(old&&a[i]<old[i]-1)throw Error('mask regressed '+group+' '+p)}
        if(p===0&&max!==0)throw Error('mask zero endpoint');if(p===1&&min!==255)throw Error('mask full endpoint');old=a;
        checks.push({group,erase,p,coverage:sum/(a.length*255)});
      }
    }
    return checks;
  })()`)
  const signature=()=>evaluate(`(()=>{const c=${api}.reviewMask('alpine','trees',.5),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let hash=2166136261;for(let i=3;i<d.length;i+=4)hash=Math.imul(hash^d[i],16777619);return {width:c.width,height:c.height,hash:hash>>>0}})()`)
  const one=await signature()
  await command('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:2,mobile:false});await sleep(150)
  assert.deepEqual(await signature(),one,'mask geometry is independent of display DPR')
  await command('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false})
  await command('Page.reload');await waitFor(ready)
  assert.equal(await evaluate(`!!Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='my story')`),false,'sprite branch has no story controls')
  await click('customize world');await click('resume world')
  const data=`document.querySelector('canvas[data-phase]').dataset`
  await waitFor(`${data}.phase==='autonomous'&&Number(${data}.actor.split(',')[1])===490`)
  for(const name of ['alpine','coastal','meadow','coastal']){
    const before=Date.now()
    await evaluate(`${api}.setScene('${name}')`)
    await waitFor(`${data}.destination==='${name}'`)
    await waitFor(`Number(${data}.transitionProgress)>.3`)
    await click('pause world')
    const frozen=await evaluate(`${data}.transitionProgress`)
    await sleep(150);assert.equal(await evaluate(`${data}.transitionProgress`),frozen,'pause freezes masks and movement')
    await screenshot('picker-'+name+'-transition')
    await click('resume world')
    await waitFor(`${data}.scene==='${name}'&&!${data}.destination`,12000)
    assert.ok(Date.now()-before<6000,'scene change is brief')
    assert.equal(await evaluate(`JSON.parse(localStorage.getItem('sack.world-preview.scene.v1')).settings.scene`),name)
    assert.ok(await evaluate(`${data}.dog.split(',')[1]==='490.0'`),'Andy remains grounded')
    await waitFor(`Number(${data}.actor.split(',')[1])===490`)
  }
  // Resize and interruption finish a pending change safely; reduced motion is immediate.
  await evaluate(`${api}.setScene('alpine')`);await waitFor(`${data}.destination==='alpine'`)
  await viewport(390,844);await sleep(150)
  assert.equal(await evaluate(`${data}.scene`),'alpine');assert.equal(await evaluate(`${data}.destination`),'')
  await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});await sleep(100)
  await evaluate(`${api}.setScene('coastal')`)
  assert.equal(await evaluate(`${data}.scene`),'coastal');assert.equal(await evaluate(`${data}.destination`),'')
  await screenshot('picker-mobile-reduced-motion')
  assert.deepEqual(errors,[]);assert.deepEqual(failures,[])
  writeFileSync(join(output,'graphite-compositor-results.json'),JSON.stringify({mask,errors,failures},null,2))
  console.log(JSON.stringify({checkpointFrames:20,maskChecks:mask.length,exactNativeEndpoints:true,monotonic:true,dprInvariant:true,pickerScenes:3,pauseAndResize:true,reducedMotion:true,noStoryControls:true,errors,failures}))
} finally {
  socket?.close(); chrome.kill('SIGTERM')
  await sleep(300)
  try { rmSync(profile, { recursive: true, force: true }) } catch {}
}
