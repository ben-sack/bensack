import {screenshotDirectory} from './browser/chrome.mjs'
import {worldBrowser} from './world-browser-session.mjs'
// Dependency-free Chromium/CDP smoke test for an existing optimized local server.
// Usage: node scripts/world-preview-production-browser.mjs [http://127.0.0.1:3001]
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
  const data=`document.querySelector('canvas[data-phase]').dataset`
  await viewport(1440,900);await command('Page.navigate',{url:base+'/world-preview'});await waitFor(ready)
  assert.equal(await evaluate(`${data}.scene`),'coastal')
  assert.equal(await evaluate(`'__worldPreview' in document.querySelector('canvas[data-phase]')`),false)
  assert.equal(await evaluate(`document.body.innerText.includes('my story')`),false)
  await click('customize world');await click('pause world')
  const select=name=>evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.getAttribute('aria-label')===${JSON.stringify(name+' scene')}).click()`)
  await select('alpine');await click('resume world');await waitFor(`${data}.phase==='autonomous'`)
  for(const name of ['coastal','alpine']){
    await select(name);await waitFor(`${data}.destination==='${name}'`)
    await sleep(600);await click('pause world')
    const still=await evaluate(`document.querySelector('canvas[data-phase]').toDataURL()`)
    await sleep(150);assert.equal(await evaluate(`document.querySelector('canvas[data-phase]').toDataURL()`),still)
    await screenshot('production-picker-'+name)
    await click('resume world');await waitFor(`${data}.scene==='${name}'&&!${data}.destination`)
    assert.equal(await evaluate(`JSON.parse(localStorage.getItem('sack.world-preview.scene.v1')).settings.scene`),name)
  }
  await evaluate(`localStorage.setItem('theme','dark');window.dispatchEvent(new StorageEvent('storage',{key:'theme',newValue:'dark'}))`)
  await select('coastal');await waitFor(`${data}.scene==='coastal'&&!${data}.destination`)
  await screenshot('production-picker-coastal-dark')
  results.push({label:'optimized sprite-only picker: two landscapes, textured transitions, pause/resume, persistence and dark theme'})
  await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]})
  for(const [width,height] of [[390,844],[667,400]]){
    await viewport(width,height);await select('alpine');await waitFor(`${data}.scene==='alpine'&&!${data}.destination`)
    await select('coastal');await waitFor(`${data}.scene==='coastal'&&!${data}.destination`)
    assert.equal(await evaluate('document.documentElement.scrollWidth'),width)
    await screenshot('production-picker-reduced-'+width)
  }
  results.push({label:'optimized mobile/short reduced-motion scene selection'})
  for(const route of ['/archive/ascii','/work','/play','/craft','/craft/flow-field-i']){
    await command('Page.navigate',{url:base+route})
    await waitFor(`location.pathname===${JSON.stringify(route)}&&document.readyState==='complete'`)
    assert.equal(await evaluate(`!!document.querySelector('canvas[data-phase]')`),false)
  }
  assert.deepEqual(errors,[]);assert.deepEqual(failures,[])
  writeFileSync(join(output,'sprite-production-results.json'),JSON.stringify({base,results,errors,failures,existingRoutes:true},null,2))
  console.log(JSON.stringify({checks:results.map(r=>r.label),errors,failures,existingRoutes:true}))
} finally {await browser.close()}
