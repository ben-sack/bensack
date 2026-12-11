import {screenshotDirectory} from './browser/chrome.mjs'
import {worldBrowser} from './world-browser-session.mjs'
// Dependency-free Chromium/CDP smoke test for an existing optimized local server.
// Usage: node scripts/world-customization-browser.mjs [http://127.0.0.1:3001]
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import assert from 'node:assert/strict'

const base = process.argv[2] || 'http://127.0.0.1:3001'
const output = screenshotDirectory()
mkdirSync(output, { recursive: true })
const browser = await worldBrowser({consoleErrors:true})
const {command,errors,failures} = browser
const results = []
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
  await command('Page.addScriptToEvaluateOnNewDocument',{source:`sessionStorage.setItem('sack.world-preview.intro.v1','1')`})
  await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]})
  await viewport(1440,900);await command('Page.navigate',{url:base+'/world-preview'});await waitFor(ready)
  assert.equal(await evaluate(`!!document.querySelector('[aria-label="behavior review"]')`),false)
  assert.equal(await evaluate(`document.querySelector('canvas[data-phase]').__worldPreview===undefined`),true,'production has no private inspector')
  assert.equal(await evaluate(`performance.getEntriesByType('resource').some(e=>['expression','manipulation','handling','fetch'].some(n=>e.name.includes('/sprite-world/'+n+'/')))`),false)
  await evaluate(`(()=>{const d=JSON.parse(localStorage.getItem('sack.world-preview.scene.v1'));d.scenes.coastal.rocks=[];d.settings.scene='coastal';localStorage.setItem('sack.world-preview.scene.v1',JSON.stringify(d))})()`)
  await command('Page.navigate',{url:base+'/world-preview?behaviors=1'});await waitFor(ready)
  await waitFor(`!!document.querySelector('[aria-label="behavior review"] details')`)
  await evaluate(`document.querySelector('[aria-label="behavior review"] details').open=true`)
  const statusText=`document.querySelector('[aria-label="behavior review"] output').textContent`
  await click('resume world');await click('greet');await waitFor(`${statusText}.includes('greet · greet')`)
  await sleep(650);await screenshot('behavior-production-greeting')
  await click('cancel action');await waitFor(`${statusText}.includes('cancelled · idle')`)
  await command('Page.reload');await waitFor(ready);await waitFor(`!!document.querySelector('[aria-label="behavior review"] details')`);await evaluate(`document.querySelector('[aria-label="behavior review"] details').open=true`);await click('resume world')
  await click('fetch');await waitFor(`${statusText}.includes('fetch · pickup')`)
  await waitFor(`${statusText}.includes('fetch · return · dogHeld')`,30000)
  await screenshot('behavior-production-fetch')
  await click('cancel action');await waitFor(`${statusText}.includes('idle · flight')`)
  await click('clear prop');await waitFor(`${statusText}.includes('prop cleared · idle')&&!${statusText}.includes('flight')`)
  await command('Page.reload');await waitFor(ready);await waitFor(`!!document.querySelector('[aria-label="behavior review"] details')`);await evaluate(`document.querySelector('[aria-label="behavior review"] details').open=true`);await click('resume world')
  await click('add tall rock');await click('push')
  await waitFor(`${statusText}.includes('push · move')`,25000)
  await screenshot('behavior-production-push')
  await waitFor(`${statusText}.includes('idle')`,15000)
  assert.equal(await evaluate(`['SpriteExpression','SpriteHandling','SpriteFetch','SpriteManipulation'].some(n=>n in window)`),false)
  assert.deepEqual(errors,[]);assert.deepEqual(failures,[])
  writeFileSync(join(process.cwd(),screenshotDirectory('behavior-production-results.json')),JSON.stringify({errors,failures,publicUI:true,lazy:true},null,2))
  console.log(JSON.stringify({publicReviewUI:true,greeting:true,fetch:true,dogHeldCancellation:true,tallRockPush:true,lazyArtwork:true,noPrivateInspector:true,errors,failures}))
} finally {await browser.close()}
