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
  await command('Page.addScriptToEvaluateOnNewDocument',{source:`sessionStorage.setItem('sack.world-preview.intro.v1','1');(()=>{const read=CanvasRenderingContext2D.prototype.getImageData;window.__editorPixelReads=0;CanvasRenderingContext2D.prototype.getImageData=function(...args){if(new Error().stack.includes('scenery-edit'))window.__editorPixelReads++;return read.apply(this,args)}})()`})
  const data=`document.querySelector('canvas[data-phase]').dataset`
  const store=`JSON.parse(localStorage.getItem('sack.world-preview.scene.v1'))`
  const tools=`document.querySelector('[aria-label="selected scenery"]')`
  const btn=label=>`Array.from(document.querySelectorAll('button')).find(b=>b.getAttribute('aria-label')===${JSON.stringify(label)}||b.textContent.trim()===${JSON.stringify(label)})`
  async function pointerClick(label){
    const p=await evaluate(`(()=>{const b=${btn(label)};if(!b)throw Error('Missing '+${JSON.stringify(label)});const r=b.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;if(!b.contains(document.elementFromPoint(x,y)))throw Error('Blocked '+${JSON.stringify(label)});return{x,y}})()`)
    await command('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'left',clickCount:1})
    await command('Input.dispatchMouseEvent',{type:'mouseReleased',...p,button:'left',clickCount:1})
  }
  const mouse=(type,p,held=false)=>command('Input.dispatchMouseEvent',{type,...p,button:'left',buttons:held?1:0,clickCount:1})
  async function pressKey(key){await command('Input.dispatchKeyEvent',{type:'keyDown',key,code:key});await command('Input.dispatchKeyEvent',{type:'keyUp',key,code:key})}
  const scale=value=>evaluate(`(()=>{const e=document.querySelector('[aria-label="scale selected object"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${value});e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))})()`)
  let width=1440,height=900
  await viewport(width,height);await command('Page.navigate',{url:base+'/world-preview'});await waitFor(ready)
  assert.equal(await evaluate('window.__editorPixelReads'),0,'no sprite reads outside editing')
  await screenshot('minimal-editor-normal-coastal-light')
  await pointerClick('pause world')
  const still=await evaluate(`document.querySelector('canvas[data-phase]').toDataURL()`);await sleep(120)
  assert.equal(await evaluate(`document.querySelector('canvas[data-phase]').toDataURL()`),still,'pause is available with editor closed')
  await pointerClick('customize world')
  const palettes={alpine:['cloud','rock','grass'],coastal:['cloud','driftwood','dune grass']}
  assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('#world-settings button[aria-label$=" scene"]')).map(b=>b.getAttribute('aria-label'))`),['alpine scene','coastal scene'])
  for(const scene of ['alpine','coastal']){
    await pointerClick(scene+' scene');await pressKey('Escape')
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('#world-settings button[aria-label^="add "]')).map(b=>b.getAttribute('aria-label').slice(4))`),palettes[scene])
    assert.equal(await evaluate(`!!document.querySelector('details,select,input[type="checkbox"]')`),false,'no centralized item form')
    const chrome=await evaluate(`(()=>{const s=getComputedStyle(document.querySelector('#world-settings'));return{background:s.backgroundColor,border:s.borderTopWidth,shadow:s.boxShadow}})()`)
    assert.deepEqual(chrome,{background:'rgba(0, 0, 0, 0)',border:'0px',shadow:'none'})
    await screenshot('minimal-editor-enabled-'+scene+'-light')
    const baseline=await evaluate(store)
    for(const label of palettes[scene]){
      const layer=label==='cloud'?'clouds':['rock','driftwood'].includes(label)?'rocks':'ground'
      const count=baseline.scenes[scene][layer].length
      await pointerClick('add '+label);await waitFor(`${store}.scenes.${scene}.${layer}.length===${count+1}`)
      await waitFor(`!${tools}.hidden`)
      assert.equal(await evaluate(`${tools}.textContent.trim()`),'','context controls have no headings or instructions')
      assert.equal(await evaluate(`${tools}.querySelectorAll('button').length`),2)
      const original=await evaluate(`${store}.scenes.${scene}.${layer}.at(-1)`)
      const value=label==='cloud'?48:label==='rock'?32:44
      await scale(value)
      const resized=await evaluate(`${store}.scenes.${scene}.${layer}.at(-1)`)
      assert.equal(layer==='clouds'?resized.h:resized[3],value)
      assert.equal(layer==='clouds'?resized.x:resized[1],layer==='clouds'?original.x:original[1],'scaling preserves position')
      await pointerClick('flip selected object horizontally')
      const flipped=await evaluate(`${store}.scenes.${scene}.${layer}.at(-1)`)
      assert.ok(layer==='clouds'?flipped.mirror:flipped[5])
      assert.equal(layer==='clouds'?flipped.x:flipped[1],layer==='clouds'?original.x:original[1],'flipping preserves position')
      await screenshot('minimal-editor-selected-'+scene+'-'+label.replace(' ','-')+'-light')
      await pointerClick('remove selected scenery');assert.equal(await evaluate(`${tools}.hidden`),true)
      assert.equal(await evaluate(`${store}.scenes.${scene}.${layer}.length`),count)
    }
    assert.deepEqual(await evaluate(`${store}.scenes.${scene}`),baseline.scenes[scene],'transform/delete round trip leaves original layout intact')
    results.push({label:scene+': palette, add/select, immediate scale, flip, delete and unchanged original layout'})
  }
  // A native pointer gesture on the slider never becomes an object drag.
  await pointerClick('add driftwood');const log=await evaluate(`${store}.scenes.coastal.rocks.at(-1)`)
  const track=await evaluate(`document.querySelector('[aria-label="scale selected object"]').getBoundingClientRect().toJSON()`)
  await mouse('mousePressed',{x:track.x+track.width*.35,y:track.y+track.height/2})
  await mouse('mouseMoved',{x:track.x+track.width*.7,y:track.y+track.height/2},true)
  assert.equal(await evaluate(`${tools}.hidden`),false,'native scale control never starts a scene drag')
  await mouse('mouseReleased',{x:track.x+track.width*.7,y:track.y+track.height/2})
  assert.equal(await evaluate(`${store}.scenes.coastal.rocks.at(-1)[1]`),log[1]);await pointerClick('remove selected scenery')
  // Cloud mirror is an optional backward-compatible field and survives reload.
  await pointerClick('add cloud');await pointerClick('flip selected object horizontally')
  const cloud=await evaluate(`${store}.scenes.coastal.clouds.at(-1)`)
  await command('Page.reload');await waitFor(ready);await pointerClick('pause world');await pointerClick('customize world')
  assert.equal(await evaluate(`${store}.scenes.coastal.clouds.at(-1).mirror`),true)
  const p={x:cloud.x*width/900,y:cloud.y+height*.88-490-cloud.h/2}
  await mouse('mousePressed',p);await mouse('mouseReleased',p);await waitFor(`!${tools}.hidden`)
  assert.equal(await evaluate(`${btn('flip selected object horizontally')}.getAttribute('aria-pressed')`),'true')
  await pressKey('Escape');assert.equal(await evaluate(`${tools}.hidden`),true)
  // Transparent cloud padding is not an interactive rectangle.
  const aspect=await evaluate(`(async()=>{const m=await(await fetch('/sprite-world/ambient/manifest.json')).json();const a=m.assets['${cloud.name}'];return a.width/a.height})()`)
  const corner={x:p.x-cloud.h*aspect/2+1,y:cloud.y+height*.88-490-cloud.h+1}
  await mouse('mouseMoved',corner)
  assert.equal(await evaluate(`document.querySelector('canvas[data-phase]').style.cursor`),'default')
  await mouse('mousePressed',corner);await mouse('mouseReleased',corner);assert.equal(await evaluate(`${tools}.hidden`),true)
  await mouse('mousePressed',p);await mouse('mouseReleased',p);await waitFor(`!${tools}.hidden`)
  await pointerClick('remove selected scenery')
  results.push({label:'native slider isolation, cloud flip persistence and sprite-aware transparent padding'})
  // Keyboard selection remains available without a visible selection dropdown.
  await evaluate(`document.querySelector('canvas[data-phase]').focus()`);await pressKey('Enter');await waitFor(`!${tools}.hidden`)
  const beforeKeys=await evaluate(`${store}.scenes.coastal.clouds[0].x`)
  await pressKey('ArrowRight');assert.ok(await evaluate(`${store}.scenes.coastal.clouds[0].x`)>beforeKeys)
  await evaluate(`document.querySelector('[aria-label=\"scale selected object\"]').focus()`);await pressKey('Escape');assert.equal(await evaluate(`${tools}.hidden`),true,'Escape also deselects from the contextual slider')
  await command('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',modifiers:8})
  await command('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',modifiers:8})
  assert.equal(Number(await evaluate(`document.querySelector('[aria-label=\"scale selected object\"]').value`)),await evaluate(`${store}.scenes.coastal.rocks.at(-1)[3]`),'reverse keyboard selection starts with the last item')
  await pressKey('Escape')
  const reads=await evaluate('window.__editorPixelReads');
  if(await evaluate(`!!document.querySelector('canvas[data-phase]').__worldPreview`))assert.ok(reads>0,'development run observes initial mask construction')
  await sleep(180)
  assert.equal(await evaluate('window.__editorPixelReads'),reads,'cached masks are not read back per frame')
  results.push({label:'keyboard selection/movement/deselection and cached alpha hit maps'})
  // Three visual states in both themes, on both scenes, with no editor card.
  for(const scene of ['alpine','coastal']){
    await pointerClick(scene+' scene')
    for(const theme of ['light','dark']){
      await evaluate(`localStorage.setItem('theme','${theme}');window.dispatchEvent(new StorageEvent('storage',{key:'theme',newValue:'${theme}'}))`);await sleep(350)
      await screenshot('minimal-editor-enabled-'+scene+'-'+theme)
      await pointerClick('customize world');await screenshot('minimal-editor-normal-'+scene+'-'+theme)
      await pointerClick('customize world');await pointerClick('add cloud');await screenshot('minimal-editor-selected-'+scene+'-'+theme);await pointerClick('remove selected scenery')
    }
  }
  // At edges and after resize, the one toolbar always stays within the viewport.
  for(const [w,h] of [[390,844],[320,740],[667,400],[1440,900]]){
    width=w;height=h;await viewport(w,h);await sleep(120)
    await pointerClick('add cloud');const c=await evaluate(`${store}.scenes.coastal.clouds.at(-1)`)
    const start={x:c.x*w/900,y:c.y+h*.88-490-c.h/2}
    await mouse('mousePressed',start);await mouse('mouseMoved',{x:w-2,y:start.y+30},true)
    assert.equal(await evaluate(`${tools}.hidden`),true,'toolbar gets out of the way while dragging')
    await mouse('mouseReleased',{x:w-2,y:start.y+30});await waitFor(`!${tools}.hidden`)
    const r=await evaluate(`${tools}.getBoundingClientRect().toJSON()`)
    assert.ok(r.left>=7.5&&r.right<=w-7.5&&r.top>=7.5&&r.bottom<=h-7.5,'toolbar never clips at '+w)
    assert.equal(await evaluate('document.documentElement.scrollWidth'),w)
    await screenshot('minimal-editor-edge-'+w)
    await pointerClick('remove selected scenery')
  }
  await pointerClick('customize world')
  assert.equal(await evaluate(`${tools}.hidden`),true);assert.equal(await evaluate(`!!document.querySelector('#world-settings')`),false)
  // Inactive editing cannot move props, even with a pointer drag over one.
  const frozen=await evaluate(`localStorage.getItem('sack.world-preview.scene.v1')`)
  await mouse('mousePressed',{x:390*width/900,y:height*.88-20});await mouse('mouseMoved',{x:390*width/900+50,y:height*.88-20},true);await mouse('mouseReleased',{x:390*width/900+50,y:height*.88-20})
  assert.equal(await evaluate(`localStorage.getItem('sack.world-preview.scene.v1')`),frozen)
  await pointerClick('resume world');await sleep(150);await pointerClick('pause world')
  results.push({label:'all scenes/themes and normal/empty/selected states, edge placement, resize and independent pause'})
  // Explicit insertion reveals an older hidden sky/ground layer rather than creating invisible objects.
  await evaluate(`(()=>{const d=${store};d.settings.layers.sky=false;d.settings.layers.ground=false;localStorage.setItem('sack.world-preview.scene.v1',JSON.stringify(d))})()`)
  await command('Page.reload');await waitFor(ready);await pointerClick('pause world');await pointerClick('customize world')
  await pointerClick('add cloud');await waitFor(`!${tools}.hidden`);assert.equal(await evaluate(`${store}.settings.layers.sky`),true);await pointerClick('remove selected scenery')
  await pointerClick('add dune grass');await waitFor(`!${tools}.hidden`);assert.equal(await evaluate(`${store}.settings.layers.ground`),true);await pointerClick('remove selected scenery')
  results.push({label:'explicit additions remain visible with older hidden-layer saves'})
  // Retired selections migrate once, including before the earlier coastal-default migration.
  for(const marker of [true,false]){
    const preserved=await evaluate(`(()=>{const d=${store};d.settings.scene='meadow';d.scenes.meadow.ground[0][1]=123;d.scenes.alpine.ground[0][1]=456;localStorage.setItem('sack.world-preview.scene.v1',JSON.stringify(d));${marker?"localStorage.setItem('sack.world-preview.coastal-default.v1','1')":"localStorage.removeItem('sack.world-preview.coastal-default.v1')"};return d.scenes})()`)
    await command('Page.reload');await waitFor(ready)
    await waitFor(`${data}.scene==='alpine'&&${store}.settings.scene==='alpine'`)
    assert.deepEqual(await evaluate(`${store}.scenes`),preserved,'retired scene migration preserves all saved layouts')
    await pointerClick('customize world')
    assert.equal(await evaluate(`!!document.querySelector('[aria-label="meadow scene"]')`),false)
    assert.equal(await evaluate(`document.querySelector('[aria-label="alpine scene"]').getAttribute('aria-pressed')`),'true')
  }
  results.push({label:'retired meadow selections migrate to alpine and preserve all layouts with either default-migration state'})
  for(const route of ['/archive/ascii','/work','/play','/craft','/craft/flow-field-i']){
    await command('Page.navigate',{url:base+route})
    await waitFor(`location.pathname===${JSON.stringify(route)}&&document.readyState==='complete'`)
    assert.equal(await evaluate(`!!document.querySelector('canvas[data-phase]')`),false)
    if(route==='/archive/ascii'){await waitFor(`!!document.querySelector('#footer button')`);await sleep(250);await screenshot('minimal-ascii-archive-reference')}
  }
  assert.deepEqual(errors,[]);assert.deepEqual(failures,[])
  writeFileSync(join(output,'customization-browser-results.json'),JSON.stringify({base,results,errors,failures,existingRoutes:true},null,2))
  console.log(JSON.stringify({checks:results.map(r=>r.label),errors,failures,existingRoutes:true}))
} finally {
  socket?.close(); chrome.kill('SIGTERM')
  await sleep(300)
  try { rmSync(profile, { recursive: true, force: true }) } catch {}
}
