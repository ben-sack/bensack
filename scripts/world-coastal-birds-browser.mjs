// Chromium/CDP acceptance checks against the coastal bird animation.
// Usage: node scripts/world-coastal-birds-browser.mjs [http://127.0.0.1:3001]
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
const port = 9393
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
  const baseline=process.argv.includes('--record-baseline')
  await command('Page.addScriptToEvaluateOnNewDocument',{source:String.raw`
    window.__birdCapture=false;window.__birdDraws=[];window.__nativeBirds=0;
    const draw=CanvasRenderingContext2D.prototype.drawImage,landmarks=new Map();
    CanvasRenderingContext2D.prototype.drawImage=function(im,...args){
      const src=im?.src||'';
      if(window.__birdCapture&&this.canvas.matches?.('canvas[data-phase]')){
        if(/\/ambient\/bird-(flap|glide)-/.test(src))window.__nativeBirds++;
        const match=src.match(/\/coastal\/gull-(\d)-light\.webp$/);
        if(match){
          const frame=Number(match[1]);
          if(!landmarks.has(src)){
            const c=document.createElement('canvas');c.width=im.naturalWidth;c.height=im.naturalHeight;
            const g=c.getContext('2d');draw.call(g,im,0,0);const pixels=g.getImageData(0,0,c.width,c.height).data;
            const [cx,cy]=[[260,76],[249,69],[226,54],[217,60]][frame];let weight=0,xSum=0,ySum=0;
            for(let y=cy-3;y<=cy+3;y++)for(let x=cx-3;x<=cx+3;x++){
              const n=(y*c.width+x)*4,ink=pixels[n+3]/255*(255-(pixels[n]+pixels[n+1]+pixels[n+2])/3);
              if(ink<120)continue;weight+=ink;xSum+=(x+.5)*ink;ySum+=(y+.5)*ink;
            }
            landmarks.set(src,{x:xSum/weight,y:ySum/weight});
          }
          const point=landmarks.get(src),m=this.getTransform(),ratio=this.canvas.width/this.canvas.getBoundingClientRect().width;
          const px=args[0]+point.x/im.naturalWidth*args[2],py=args[1]+point.y/im.naturalHeight*args[3];
          window.__birdDraws.push({t:performance.now()/1000,frame,dir:m.a<0?-1:1,x:(m.a*px+m.c*py+m.e)/ratio,y:(m.b*px+m.d*py+m.f)/ratio});
        }
      }
      return draw.call(this,im,...args)
    };
  `})
  const data=`document.querySelector('canvas[data-phase]').dataset`
  async function capture(label,seconds=4){
    await evaluate('window.__birdDraws=[];window.__nativeBirds=0;window.__birdCapture=true')
    await sleep(seconds*1000)
    const samples=await evaluate('window.__birdCapture=false;({gulls:window.__birdDraws,native:window.__nativeBirds})')
    const summary={label,samples:samples.gulls.length,native:samples.native,directions:{}}
    for(const dir of [-1,1]){
      const birds=samples.gulls.filter(b=>b.dir===dir),starts=[],transitions=[]
      let excessX=0,excessY=0
      for(let i=1;i<birds.length;i++){
        const a=birds[i-1],b=birds[i],dt=b.t-a.t
        if(a.frame!==b.frame){
          transitions.push([a.frame,b.frame]);if(b.frame===0)starts.push(b.t)
          if(dt>0&&dt<.075&&Math.abs(b.x-a.x)<100){
            excessX=Math.max(excessX,Math.abs(b.x-a.x)-32*dt)
            excessY=Math.max(excessY,Math.abs(b.y-a.y)-7*dt)
          }
        }
      }
      const periods=starts.slice(1).map((t,i)=>t-starts[i])
      summary.directions[dir]={excessX,excessY,transitions:transitions.length,periods}
      if(!baseline&&birds.length){
        assert.ok(transitions.length>=5,label+': authored wing poses continue to cycle')
        assert.ok(excessX<.35&&excessY<.2,label+': head follows flight path without frame-boundary pops '+JSON.stringify(summary.directions[dir]))
        if(seconds>=4)for(const period of periods)assert.ok(Math.abs(period-.85)<.08,label+': same manifest cadence in both directions '+period)
      }
    }
    results.push(summary);return summary
  }
  await viewport(1440,900);await command('Page.navigate',{url:base+'/'});await waitFor(ready)
  await waitFor(`${data}.scene==='coastal'&&${data}.revealing==='false'&&!${data}.destination`)
  const initial=await capture('coastal 1440')
  assert.ok(initial.samples>100&&initial.native===0,'coastal draws only the supplied gull sprites')
  await screenshot(baseline?'coastal-birds-before':'coastal-birds-fixed')
  if(!baseline){
    for(const width of [390,2560]){
      await viewport(width,900);await sleep(300);await capture('coastal '+width,2)
      assert.equal(await evaluate('document.documentElement.scrollWidth'),width)
    }
    await click('scene');await click('alpine scene');await waitFor(`${data}.scene==='alpine'&&!${data}.destination`)
    const alpine=await capture('alpine unchanged',1)
    assert.equal(alpine.samples,0);assert.ok(alpine.native>20,'alpine still uses its original flap/glide renderer')
    await click('beach scene');await waitFor(`${data}.scene==='coastal'&&!${data}.destination`)
    await capture('coastal after scene roundtrip',2)
    await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]})
    await sleep(200) // Media-query change handlers run after the emulation command returns.
    const still=await evaluate(`document.querySelector('canvas[data-phase]').toDataURL()`);await sleep(150)
    assert.ok(await evaluate(`document.querySelector('canvas[data-phase]').toDataURL()`)===still,'reduced motion stays static')
  }
  assert.deepEqual(errors,[]);assert.deepEqual(failures,[])
  writeFileSync(join(output,baseline?'coastal-birds-before.json':'coastal-birds-results.json'),JSON.stringify({results,errors,failures},null,2))
  console.log(JSON.stringify({results,errors,failures}))
}finally{socket?.close();chrome.kill('SIGTERM');await sleep(300);try{rmSync(profile,{recursive:true,force:true})}catch{}}
