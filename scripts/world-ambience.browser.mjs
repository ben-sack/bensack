import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
const mobile = process.env.GRAPHITE_MOBILE === '1'
const development = process.env.GRAPHITE_DEVELOPMENT === '1'
const baseURL = process.env.GRAPHITE_BASE_URL || 'http://127.0.0.1:3037'
const profile = mkdtempSync(join(tmpdir(), 'graphite-chrome-'))
const chrome = spawn(process.env.GRAPHITE_CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new','--remote-debugging-port=9437',`--user-data-dir=${profile}`,'--no-first-run','--no-default-browser-check','--mute-audio','--autoplay-policy=document-user-activation-required','about:blank'], { stdio: 'ignore' })
let ws
try {
  let endpoint
  for(let i=0;i<50;i++) { try {endpoint=(await (await fetch('http://127.0.0.1:9437/json/version')).json()).webSocketDebuggerUrl;break} catch {await sleep(100)} }
  ws=new WebSocket(endpoint); await new Promise(r=>ws.onopen=r)
  let seq=0, session; const pending=new Map(), requests=[], errors=[]
  let intercept
  ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);if(m.error)p?.reject(Error(JSON.stringify(m.error)));else p?.resolve(m.result)}
    else if(m.method==='Network.requestWillBeSent' && m.params.request.url.includes('/sounds/ambience/')) requests.push(m.params.request.url)
    else if(m.method==='Fetch.requestPaused') intercept?.(m.params)
    else if(m.method==='Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text)
  }
  const send=(method,params={},root=false)=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params,...(!root&&session?{sessionId:session}:{})}))})
  const {targetId}=await send('Target.createTarget',{url:'about:blank'},true)
  session=(await send('Target.attachToTarget',{targetId,flatten:true},true)).sessionId
  for(const method of ['Page.enable','Runtime.enable','Network.enable'])await send(method)
  if (mobile) {
    await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:3,mobile:true})
    await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1})
  }
  await send('Page.addScriptToEvaluateOnNewDocument',{source:`
    window.__ambient=[];
    const connect=AudioNode.prototype.connect;
    AudioNode.prototype.connect=function(to,...args){this.__to=to;return connect.call(this,to,...args)};
    const start=AudioBufferSourceNode.prototype.start, stop=AudioBufferSourceNode.prototype.stop;
    AudioBufferSourceNode.prototype.start=function(...args){if(this.buffer?.duration>50){window.__ambient.push(this);this.addEventListener('ended',()=>this.__stopped=true)}return start.apply(this,args)};
    AudioBufferSourceNode.prototype.stop=function(...args){this.__stopped=true;return stop.apply(this,args)};
  `})
  const evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);return r.result.value}
  const until=async(expression)=>{for(let i=0;i<400;i++){if(await evaluate(expression))return;await sleep(100)}throw Error('Timed out: '+expression)}
  const click=async expression=>{const rect=await evaluate(`(()=>{const e=${expression};if(!e)throw Error('Missing click target');const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);if(mobile){await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[rect]});await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})}else{await send('Input.dispatchMouseEvent',{type:'mousePressed',...rect,button:'left',clickCount:1});await send('Input.dispatchMouseEvent',{type:'mouseReleased',...rect,button:'left',clickCount:1})}}
  const byLabel=label=>`document.querySelector('[aria-label="${label}"]')`
  const sceneToggle=`document.querySelector('[aria-controls="world-scene-options"]')`
  const customize=`[...document.querySelectorAll('button')].find(e=>e.textContent==='customize world')`
  const active='window.__ambient.filter(n=>!n.__stopped)'
  const stats=()=>evaluate(`${active}.map(n=>({duration:n.buffer.duration,gain:n.__to?.gain?.value,loop:n.loop,context:n.context.state}))`)
  await send('Page.navigate',{url:baseURL+'/world-preview'})
  await until(`document.querySelector('canvas')?.dataset.scene==='coastal' && !!(${sceneToggle})`)
  await sleep(800); assert.equal(requests.length,0);console.log('PASS: initial production load requests no ambience')
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:500,y:400})
  await send('Input.dispatchMouseEvent',{type:'mouseWheel',x:500,y:400,deltaY:100,deltaX:0})
  await sleep(200);assert.equal(requests.length,0);console.log('PASS: passive movement and scroll do not authorize ambience')
  assert.equal(await evaluate(`${sceneToggle}.getAttribute('aria-expanded')`),'false')
  assert.equal(await evaluate(`${byLabel('beach scene')}.getClientRects().length`),0)
  if (!development) {
    assert.equal(await evaluate(`!!(${customize})`),false)
    assert.equal(await evaluate(`!!document.querySelector('#world-settings')`),false)
    await click(byLabel('Toggle sound'));await until(`${active}.length===1`)
    assert.equal(await evaluate(`${byLabel('Toggle sound')}.getAttribute('aria-pressed')`),'true')
    await click(sceneToggle)
    assert.equal(await evaluate(`${sceneToggle}.getAttribute('aria-expanded')`),'true')
    assert.ok(await evaluate(`${byLabel('beach scene')}.getClientRects().length`)>0)
    await click(byLabel('alpine scene'));await until(`${active}.length===2`)
    await until(`document.querySelector('canvas')?.dataset.scene==='alpine'`)
    assert.equal(await evaluate(`${byLabel('alpine scene')}.getAttribute('aria-pressed')`),'true')
    await click(byLabel('beach scene'));await until(`document.querySelector('canvas')?.dataset.scene==='coastal' && !!(${sceneToggle})`)
    assert.equal(await evaluate(`${byLabel('beach scene')}.getAttribute('aria-pressed')`),'true')
    await click(sceneToggle)
    assert.equal(await evaluate(`${byLabel('beach scene')}.getClientRects().length`),0)
    await click(byLabel('Toggle sound'));await sleep(400)
    assert.equal((await stats()).length,0)
    await evaluate(`void(window.__previousWorldCanvas=document.querySelector('canvas'))`)
    await click(byLabel('Home'));await until(`location.pathname==='/' && document.querySelector('canvas')!==window.__previousWorldCanvas && !!document.querySelector('canvas')?.dataset.scene && !!(${sceneToggle})`)
    assert.equal(await evaluate(`!!(${customize})`),false)
    assert.equal(await evaluate(`!!document.querySelector('#world-settings')`),false)
    assert.equal(await evaluate(`${sceneToggle}.getAttribute('aria-expanded')`),'false')
    assert.deepEqual(errors,[])
    console.log('PASS: scene options start hidden, expand/collapse on click, and still switch scenes; production shows only the scene selector on both routes; alpine/beach switching and dock ambience work')
  } else {
    await until(`!!(${customize})`)
  assert.equal(await evaluate(`${byLabel('Toggle sound')}.getAttribute('aria-pressed')`),'false')
  await click(byLabel('Toggle sound')); await until(`${active}.length===1`);await sleep(2400)
  assert.equal(await evaluate(`${byLabel('Toggle sound')}.getAttribute('aria-pressed')`),'true')
  await click(customize)
  await click(sceneToggle)
  let state=await stats();assert.equal(state[0].context,'running');assert.ok(Math.abs(state[0].gain-.2)<.001);assert.ok(state[0].loop)
  assert.equal(requests.length,1);console.log('PASS: speaker starts off and its first click enables the saved preference and one coastal loop',state)
  // Verify the actual decoded MP3 seam in Chrome's Web Audio buffer.
  console.log('DECODED LOOP',await evaluate(`window.__ambient.map(n=>({duration:n.buffer.duration,samples:n.buffer.length,rate:n.buffer.sampleRate,seam:[0,1].map(c=>{const x=n.buffer.getChannelData(c);return {first:x[0],last:x[x.length-1],step:Math.abs(x[0]-x[x.length-1])}})}))`))
  await click(byLabel('alpine scene'));await until(`${active}.length===2`);await sleep(700)
  state=await stats();assert.ok(state.every(n=>n.gain>0&&n.gain<.2));assert.ok(state.reduce((s,n)=>s+n.gain,0)<.205);console.log('PASS: real Web Audio crossfade has complementary gains',state)
  await click(byLabel('coastal scene'));await sleep(300)
  await click(byLabel('alpine scene'));await sleep(300)
  assert.ok((await stats()).length<=2)
  await click(byLabel('Toggle sound'));await sleep(400);assert.equal((await stats()).length,0)
  console.log('PASS: rapid reversals and dock mute stop both tracks')
  await click(byLabel('Toggle sound'));await until(`${active}.length===1`);await sleep(2400)
  assert.equal((await stats())[0].duration,80);console.log('PASS: dock unmute restores latest scene')
  await click(byLabel('pause world'));await sleep(400);assert.equal((await stats()).length,0)
  await click(byLabel('resume world'));await until(`${active}.length===1`);await sleep(2400)
  const before=await evaluate('window.__ambient.length')
  await click(customize);await sleep(250);await click(customize);await sleep(250)
  assert.equal(await evaluate('window.__ambient.length'),before);console.log('PASS: pause/resume and customization preserve playback')
  await evaluate(`Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'))`)
  await sleep(100);assert.equal((await stats()).length,0)
  await evaluate(`Object.defineProperty(document,'hidden',{configurable:true,value:false});document.dispatchEvent(new Event('visibilitychange'))`)
  await until(`${active}.length===1`);console.log('PASS: visibility lifecycle pauses and resumes (simulated visibility event)')
  await click(byLabel('Work'));await until(`location.pathname==='/work'`);await sleep(300)
  assert.equal((await stats()).length,0);console.log('PASS: SPA navigation unloads world audio')
  const requestCount=requests.length
  await click(byLabel('Home'));await until(`location.pathname==='/' && !!(${customize})`);await sleep(300)
  assert.equal(requests.length,requestCount);assert.equal((await stats()).length,0)
  await click(customize);await until(`${active}.length===1`);console.log('PASS: homepage return stays silent until a new world interaction')
  await send('Page.reload');await until(`!!(${customize})`);await sleep(500)
  assert.equal((await stats()).length,0)
  assert.equal(await evaluate(`${byLabel('Toggle sound')}.getAttribute('aria-pressed')`),'false')
  await click(byLabel('Toggle sound'));await until(`${active}.length===1`)
  assert.equal(await evaluate(`${byLabel('Toggle sound')}.getAttribute('aria-pressed')`),'true')
  console.log('PASS: reload shows speaker off despite saved enable; first click starts audio')
  await evaluate(`localStorage.setItem('__sound_enabled__','false')`)
  await send('Page.reload');await until(`!!(${customize})`)
  const disabledCount=requests.length
  await click(customize);await sleep(500);assert.equal((await stats()).length,0);assert.equal(requests.length,disabledCount)
  await click(byLabel('Toggle sound'));await until(`${active}.length===1`);console.log('PASS: persisted mute blocks world gesture; explicit dock enable authorizes playback')
  await send('Network.setCacheDisabled',{cacheDisabled:true})
  let failures=0
  intercept=({requestId})=>{failures++;send('Fetch.fulfillRequest',{requestId,responseCode:404,body:''}).catch(()=>{})}
  await send('Fetch.enable',{patterns:[{urlPattern:'*/sounds/ambience/*'}]})
  await send('Page.navigate',{url:baseURL+'/world-preview'});await until(`!!(${customize})`)
  await click(customize);await sleep(700)
  assert.equal(failures,1);assert.equal((await stats()).length,0)
  await sleep(200);assert.equal(failures,1)
  await send('Fetch.disable');await click(customize);await until(`${active}.length===1`)
  console.log('PASS: missing asset stays silent without retries or world failure; next intentional interaction can recover')
  assert.deepEqual(errors,[]);console.log('PASS: no browser runtime exceptions; '+(mobile?'Chrome touch emulation':'desktop Chrome'))
  }
} finally {ws?.close();chrome.kill();await sleep(500);rmSync(profile,{recursive:true,force:true})}
