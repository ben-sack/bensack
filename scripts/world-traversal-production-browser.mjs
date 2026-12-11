// Chromium/CDP acceptance checks against the optimized traversal preview.
// Usage: node scripts/world-traversal-production-browser.mjs [http://127.0.0.1:3001]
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
const port = 9365
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
  '--headless=new', '--mute-audio', '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--hide-scrollbars',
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
    window.__stepEnds=0;window.__poses=new Set();window.__human=null;
    new MutationObserver(records=>{for(const r of records)if(r.attributeName==='data-traversing'&&r.oldValue==='true'&&r.target.dataset.traversing==='false')window.__stepEnds++})
      .observe(document,{subtree:true,attributes:true,attributeOldValue:true,attributeFilter:['data-traversing']});
    const draw=CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage=function(image,...args){
      const src=image?.src||'';
      if(src.includes('/traversal/atlas.png'))window.__poses.add(args[0]);
      if(src.includes('/traversal/atlas.png')||src.endsWith('/graphite/atlas.webp')){const m=this.getTransform();window.__human={x:m.e,y:m.f}}
      return draw.call(this,image,...args)
    };
  `})
  const data=`document.querySelector('canvas[data-phase]').dataset`
  const settings=`localStorage.getItem('sack.world-preview.scene.v1')`
  await viewport(1440,900);await command('Page.navigate',{url:base+'/'});await waitFor(`${phase}==='perched'`)
  assert.equal(await evaluate(`'__worldPreview' in document.querySelector('canvas[data-phase]')`),false)
  assert.equal(await evaluate(`performance.getEntriesByType('resource').some(e=>e.name.includes('/sprite-world/mantle-'))`),false)
  await waitFor(`${phase}==='autonomous'`)
  async function groundClick(x){
    const point=await evaluate(`({x:${x}+innerWidth/2-450,y:innerHeight*.88-10})`)
    await command('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...point})
    await command('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...point})
  }
  await groundClick(857);await waitFor('window.__human?.x>1120',18000)
  await groundClick(280);await waitFor('window.__human?.x<590',20000)
  results.push({label:'optimized homepage: original entrance, no supported sheets on stock coastal or inspector, return crosses both colliders'})
  await click('scene');await click('alpine scene');await waitFor(`${data}.scene==='alpine'&&!${data}.destination`)
  await click('beach scene');await waitFor(`${data}.scene==='coastal'&&!${data}.destination`)
  await command('Page.navigate',{url:base+'/world-preview?traversal=1'});await waitFor(ready)
  await waitFor(`!!document.querySelector('[aria-label="traversal review"]')`)
  const before=await evaluate(settings)
  async function choose(name,value){await evaluate(`(()=>{const e=document.querySelector('select[aria-label="traversal ${name}"]');e.value='${value}';e.dispatchEvent(new Event('change',{bubbles:true}))})()`)}
  for(const [kind,height,dir] of [['driftwood',10,1],['boulder',12,-1],['driftwood',20,1]]){
    await choose('object',kind);await choose('height',height);await choose('direction',dir)
    await evaluate('window.__stepEnds=0;window.__poses.clear()');await click('cross object')
    if(height<=12){await waitFor('window.__stepEnds>=2',12000);assert.ok(await evaluate('window.__poses.size>=7'))}
    else{await waitFor('window.__human?.x>750',10000);assert.equal(await evaluate('window.__stepEnds'),0);assert.equal(await evaluate('window.__poses.size'),0)}
    assert.equal(await evaluate(settings),before,'review props remain session-only')
    results.push({kind,height,dir,optimizedCross:true})
  }
  await choose('height',10);await click('cross object');await waitFor(`${data}.traversing==='true'`)
  await click('pause demo');await waitFor(`${data}.traversing==='false'`)
  const still=await evaluate(`document.querySelector('canvas[data-phase]').toDataURL()`);await sleep(150)
  assert.equal(await evaluate(`document.querySelector('canvas[data-phase]').toDataURL()`),still)
  await click('clear fixture');assert.equal(await evaluate(settings),before)
  await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]})
  for(const width of [320,390,667]){
    await viewport(width,844);await command('Page.navigate',{url:base+'/'});await waitFor(ready)
    assert.equal(await evaluate('document.documentElement.scrollWidth'),width)
    assert.equal(await evaluate(`${data}.revealing`),'false')
    assert.equal(await evaluate(`performance.getEntriesByType('resource').some(e=>e.name.includes('/sprite-world/mantle-'))`),false)
    await screenshot('traversal-production-home-'+width)
  }
  assert.deepEqual(errors,[]);assert.deepEqual(failures,[])
  console.log(JSON.stringify({results,errors,failures}))
}finally{socket?.close();chrome.kill('SIGTERM');await sleep(300);try{rmSync(profile,{recursive:true,force:true})}catch{}}
