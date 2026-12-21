import {screenshotDirectory} from './browser/chrome.mjs'
import {selectHomeScene} from './browser/home-scene.mjs'
import {worldBrowser} from './world-browser-session.mjs'
// Chromium/CDP acceptance checks against the optimized rock navigation fix.
// Usage: node scripts/world-ground-navigation-browser.mjs [http://127.0.0.1:3001]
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
  await command('Page.addScriptToEvaluateOnNewDocument',{source:`
    window.__human=null;
    const draw=CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage=function(image,...args){
      if(image?.src?.endsWith('/graphite/atlas.webp')){const m=this.getTransform();window.__human={x:m.e,y:m.f}}
      return draw.call(this,image,...args)
    };
  `})
  const data=`document.querySelector('canvas[data-phase]').dataset`
  await viewport(1440,900);await command('Page.navigate',{url:base+'/'});await waitFor(`${phase}==='perched'`)
  assert.equal(await evaluate(`'__worldPreview' in document.querySelector('canvas[data-phase]')`),false)
  await waitFor(`${phase}==='autonomous'`)
  async function groundClick(x){
    const point=await evaluate(`({x:${x}+innerWidth/2-450,y:innerHeight*.88-10})`)
    await command('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...point})
    await command('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...point})
  }
  await groundClick(857);await waitFor('window.__human?.x>1120',18000)
  await groundClick(280);await waitFor('window.__human?.x<590',20000)
  await screenshot('rock-fix-crossed-both-props')
  results.push({label:'optimized homepage: original entrance and return across both coastal colliders'})
  await evaluate(selectHomeScene('alpine'));await waitFor(`${data}.scene==='alpine'&&!${data}.destination`)
  await evaluate(selectHomeScene('coastal'));await waitFor(`${data}.scene==='coastal'&&!${data}.destination`)
  assert.equal(await evaluate(`!!document.querySelector('[aria-label="traversal review"]')`),false)
  assert.equal(await evaluate(`performance.getEntriesByType('resource').some(e=>e.name.includes('/sprite-world/traversal/'))`),false)
  await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]})
  for(const width of [320,390,667]){
    await viewport(width,844);await command('Page.navigate',{url:base+'/'});await waitFor(ready)
    assert.equal(await evaluate('document.documentElement.scrollWidth'),width)
    assert.equal(await evaluate(`${data}.revealing`),'false')
    const still=await evaluate(`document.querySelector('canvas[data-phase]').toDataURL()`);await sleep(150)
    assert.equal(await evaluate(`document.querySelector('canvas[data-phase]').toDataURL()`),still)
  }
  assert.deepEqual(errors,[]);assert.deepEqual(failures,[])
  console.log(JSON.stringify({results,errors,failures}))
}finally {await browser.close()}
