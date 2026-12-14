import {screenshotDirectory} from './browser/chrome.mjs'
import {worldBrowser} from './world-browser-session.mjs'
// Dependency-free Chromium/CDP review harness. Runs against an existing dev server.
// Usage: node scripts/world-reliability-browser.mjs [http://127.0.0.1:3003]
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import assert from 'node:assert/strict'

const base = process.argv[2] || 'http://127.0.0.1:3000'
const output = screenshotDirectory('optimization')
mkdirSync(output, { recursive: true })
const browser = await worldBrowser({consoleErrors:true})
const {command,errors,failures,requests:requested} = browser
let blockedPattern=null
const blockedRequests=[],interceptionErrors=[]
const removeInterception=browser.onEvent(event=>{
  if(event.method!=='Fetch.requestPaused')return
  const {requestId,request}=event.params
  const blocked=blockedPattern&&request.url.includes(blockedPattern)
  if(blocked)blockedRequests.push(request.url)
  void command(blocked?'Fetch.failRequest':'Fetch.continueRequest',
    {requestId,...(blocked?{errorReason:'Failed'}:{})}).catch(error=>interceptionErrors.push(error.message))
})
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
  async function screenshot(name) {
    const { data } = await command('Page.captureScreenshot', { format: 'png' })
    writeFileSync(join(output, name + '.png'), Buffer.from(data, 'base64'))
  }
  await command('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false})
  await command('Page.navigate',{url:base+'/work'})
  const doc=`document.querySelector('[data-document-world]')?.__documentWorld`
  // Development runs the gated Work entrance first; measure the settled seat.
  await waitFor(`${doc}?.inspect().placed&&!${doc}.inspect().settling&&${doc}.inspect().stage!=='entrance'`,20000)
  const actorBottom=`(()=>{const s=${doc}.inspect(),canvas=document.querySelector('[data-document-world]'),rect=canvas.parentElement.getBoundingClientRect(),layer=canvas.getBoundingClientRect(),x=Math.round(rect.left+s.actor.x-layer.left),h=Math.min(500,canvas.height),d=canvas.getContext('2d').getImageData(Math.max(0,x-32),0,64,h).data;let bottom=-1;for(let y=0;y<h;y++)for(let x=0;x<64;x++)if(d[(y*64+x)*4+3]>12)bottom=y;return bottom<0?-1:layer.top+bottom})()`
  const beforeScroll=await evaluate(actorBottom)
  const card=await evaluate(`document.querySelector('[data-platform="project"]').getBoundingClientRect().toJSON()`)
  await command('Input.dispatchMouseEvent',{type:'mouseMoved',x:card.x+80,y:card.y+30})
  await evaluate('scrollTo(0,40)');await sleep(65)
  // Viewport-space bottom of the painted actor (the layer is document-anchored).
  assert.ok(Math.abs(beforeScroll-(await evaluate(actorBottom))-40)<=3,'pending geometry must still track the scroll camera')
  await evaluate('scrollTo(0,0)');await sleep(250)
  await command('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false})
  await sleep(55)
  assert.deepEqual(await evaluate(`(()=>{const c=document.querySelector('[data-document-world]'),b=c.getBoundingClientRect(),r=c.parentElement.getBoundingClientRect();return [c.width===Math.round(b.width),c.height===Math.round(b.height),b.width<=r.width,c.height<400]})()`),[true,true,true,true],'real resize keeps a bounded, unscaled actor layer')
  await command('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false})
  await waitFor(`${doc}.inspect().placed&&!${doc}.inspect().settling`)
  assert.equal(requested.some(u=>u.includes('/expression/')||u.includes('/traversal/')),false,'optional poses absent from startup')
  assert.equal(requested.some(u=>u.includes('SignalField')),false,'ASCII chunk is archived')
  blockedPattern='/sprite-world/traversal/'
  await command('Fetch.enable',{patterns:[{urlPattern:'*/sprite-world/traversal/*'}]})
  assert.equal(await evaluate(`${doc}.review('read')`),false,'optional failure is contained')
  assert.equal(await evaluate(`${doc}.inspect().placed`),true,'existing seated actor remains')
  await command('Fetch.disable');blockedPattern=null
  assert.ok(blockedRequests.some(u=>u.includes('/traversal/')),'the failure fixture actually intercepted the optional pack')
  assert.equal(await evaluate(`${doc}.review('read')`),true,'optional pack retries successfully')
  await screenshot('optional-failure-retry')
  // Theme assets commit together; a failed theme leaves the old illustration.
  await evaluate(`document.querySelector('button[aria-label="Home"]').click()`)
  const home=`document.querySelector('canvas[data-phase]')?.__worldPreview`
  await waitFor(`${home}&&document.querySelector('canvas[data-phase]').dataset.phase!=='waitingForAssets'`)
  await evaluate(`${home}.setPaused(true)`)
  blockedPattern='/nature/mountains-light.webp'
  await command('Fetch.enable',{patterns:[{urlPattern:'*/sprite-world/nature/mountains-light.webp'}]})
  await evaluate(`${home}.setScene('alpine')`)
  assert.equal(await evaluate(`document.querySelector('canvas[data-phase]').dataset.scene`),'coastal')
  await command('Fetch.disable');blockedPattern=null
  assert.ok(blockedRequests.some(u=>u.includes('mountains-light.webp')),'the scene failure fixture was exercised')
  await evaluate(`${home}.setScene('alpine')`)
  assert.equal(await evaluate(`document.querySelector('canvas[data-phase]').dataset.scene`),'alpine')
  const hash=`(()=>{let h=0;for(const c of document.querySelector('canvas[data-phase]').toDataURL())h=(Math.imul(h,31)+c.charCodeAt(0))|0;return h})()`
  const before=await evaluate(hash)
  blockedPattern='/nature/mountains-dark.webp'
  await command('Fetch.enable',{patterns:[{urlPattern:'*/sprite-world/nature/mountains-dark.webp'}]})
  await evaluate(`${home}.setTheme(true)`)
  assert.equal(await evaluate(hash),before,'failed theme retains a complete prior frame')
  await command('Fetch.disable');blockedPattern=null
  assert.ok(blockedRequests.some(u=>u.includes('mountains-dark.webp')),'the theme failure fixture was exercised')
  await evaluate(`${home}.setTheme(true)`)
  assert.notEqual(await evaluate(hash),before,'retry draws the requested theme')
  // Latest intent wins even when switching back before an outstanding decode.
  await evaluate(`Promise.all([${home}.setTheme(false),${home}.setTheme(true),${home}.setTheme(false)])`)
  assert.equal(await evaluate(hash),before)
  await screenshot('theme-retry')
  await command('Page.navigate',{url:base+'/archive/density'})
  await waitFor(`!!document.querySelector('canvas')`)
  assert.equal(await evaluate(`!!document.querySelector('[data-document-world],canvas[data-phase]')`),false)
  assert.equal(requested.some(u=>u.includes('SignalField')),true,'density effect remains available only in its archive')
  assert.deepEqual(errors,[]);assert.deepEqual(failures,[]);assert.deepEqual(interceptionErrors,[])
  const result={optionalStartupAbsent:true,asciiArchived:true,optionalRetry:true,sceneRetry:true,themeRetry:true,latestThemeIntent:true,scrollDuringMeasurement:true,densityArchive:true,immediateResizeBuffer:true,errors,failures}
  writeFileSync(join(output,'reliability-results.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result))
}finally {removeInterception();await browser.close()}
