import {screenshotDirectory} from './browser/chrome.mjs'
import {selectHomeScene} from './browser/home-scene.mjs'
import {worldBrowser} from './world-browser-session.mjs'
// Chromium/CDP acceptance checks against the coastal bird animation.
// Usage: node scripts/world-coastal-birds-browser.mjs [http://127.0.0.1:3001]
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import assert from 'node:assert/strict'

const base = process.argv[2] || 'http://127.0.0.1:3000'
const output = screenshotDirectory()
mkdirSync(output, { recursive: true })
const browser = await worldBrowser({consoleErrors:true,args:['--mute-audio']})
const {command,errors,failures} = browser
const results = [], resources = browser.requests
try {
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
    await evaluate(selectHomeScene('alpine'));await waitFor(`${data}.scene==='alpine'&&!${data}.destination`)
    const alpine=await capture('alpine unchanged',1)
    assert.equal(alpine.samples,0);assert.ok(alpine.native>20,'alpine still uses its original flap/glide renderer')
    await evaluate(selectHomeScene('coastal'));await waitFor(`${data}.scene==='coastal'&&!${data}.destination`)
    await capture('coastal after scene roundtrip',2)
    // CDP updates media matches before delivering MediaQueryList events. Wait
    // for that notification and its frame, not an assumed 200ms wall-clock slot.
    await evaluate(`(()=>{
      window.__birdReducedMotionReady=false;
      matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change',()=>{
        requestAnimationFrame(()=>{window.__birdReducedMotionReady=true})
      },{once:true});
    })()`)
    await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]})
    await waitFor(`window.__birdReducedMotionReady&&(!document.querySelector('canvas[data-phase]').__worldPreview||(()=>{const s=document.querySelector('canvas[data-phase]').__worldPreview.inspectHome().lifecycle;return s.paused&&!s.scheduler})())`)
    const still=await evaluate(`document.querySelector('canvas[data-phase]').toDataURL()`);await sleep(150)
    assert.ok(await evaluate(`document.querySelector('canvas[data-phase]').toDataURL()`)===still,'reduced motion stays static')
  }
  assert.deepEqual(errors,[]);assert.deepEqual(failures,[])
  writeFileSync(join(output,baseline?'coastal-birds-before.json':'coastal-birds-results.json'),JSON.stringify({results,errors,failures},null,2))
  console.log(JSON.stringify({results,errors,failures}))
}finally {await browser.close()}
