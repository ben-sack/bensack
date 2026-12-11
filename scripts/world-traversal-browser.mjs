import {screenshotDirectory} from './browser/chrome.mjs'
import {worldBrowser} from './world-browser-session.mjs'
// Chromium/CDP acceptance checks against the development traversal preview.
// Usage: node scripts/world-traversal-browser.mjs [http://127.0.0.1:3000]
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
    window.__traversalFrames=[];
    const draw=CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage=function(image,...args){
      if(image?.src?.includes('/traversal/atlas.png'))window.__traversalFrames.push([args[0],args[1]]);
      return draw.call(this,image,...args)
    };
  `})
  const api=`document.querySelector('canvas[data-phase]').__worldPreview`
  const inspect=`${api}.inspectBehavior()`
  const settings=`localStorage.getItem('sack.world-preview.scene.v1')`
  await viewport(1440,900);await command('Page.navigate',{url:base+'/'});await waitFor(`${phase}==='perched'`)
  assert.equal(await evaluate(`performance.getEntriesByType('resource').some(e=>e.name.includes('/sprite-world/traversal/'))`),false)
  assert.equal(await evaluate(`!!document.querySelector('[aria-label="traversal review"]')`),false)
  await waitFor(`${phase}==='autonomous'`)
  async function groundClick(x){
    const point=await evaluate(`({x:${x}+innerWidth/2-450,y:innerHeight*.88-10})`)
    await command('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...point})
    await command('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...point})
  }
  await groundClick(857);await waitFor(`${inspect}.world.x>850`,18000)
  await screenshot('traversal-home-before-return')
  await groundClick(280);await waitFor(`${inspect}.world.x<320`,20000)
  assert.equal(await evaluate('window.__traversalFrames.length'),0,'normal Home keeps original hops and artwork')
  await screenshot('traversal-home-crossed-both-props')
  results.push({label:'real homepage entrance, no candidate assets, crosses nearer rock before farther log'})
  await command('Page.navigate',{url:base+'/world-preview?traversal=1'});await waitFor(ready)
  await waitFor(`!!${api}`)
  const before=await evaluate(settings)
  for(const [kind,height,dir,mirror] of [['driftwood',10,1,false],['boulder',12,-1,true],['driftwood',20,-1,true]]){
    const completed=await evaluate(`${inspect}.traversal.completed`)
    assert.ok(await evaluate(`${api}.reviewTraversal(${JSON.stringify({kind,height,dir,mirror})})`))
    if(height<=12){
      await waitFor(`${inspect}.traversal.frame==='stepUp2'`);await screenshot(`traversal-${kind}-${dir}-up`)
      const contact=await evaluate(inspect);assert.equal(contact.world.platform,undefined);assert.equal(contact.traversal.active,true)
      await waitFor(`${inspect}.traversal.frame==='stepDown2'`);await screenshot(`traversal-${kind}-${dir}-down`)
    }
    await waitFor(`!${inspect}.nav.goal&&${inspect}.world.platform==='ground'`,14000)
    assert.equal(await evaluate(`${inspect}.traversal.completed`),completed+(height<=12?2:0))
    assert.equal(await evaluate(`${inspect}.dog.y`),490)
    assert.equal(await evaluate(settings),before,'temporary fixture never persists')
    results.push({kind,height,dir,mirror,complete:true})
  }
  assert.ok(await evaluate(`${api}.reviewTraversal({kind:'driftwood',height:10,dir:1,seat:true})`))
  await waitFor(`document.querySelector('canvas[data-phase]').dataset.activity==='ledgeDangle'`,10000)
  await screenshot('traversal-seated')
  await waitFor(`!${inspect}.seating&&${inspect}.world.platform==='ground'`,35000)
  results.push({label:'step, supported seat, stand-up and step down in actual viewport'})
  await viewport(390,844)
  assert.ok(await evaluate(`${api}.reviewTraversal({kind:'boulder',height:10,dir:-1})`))
  await waitFor(`${inspect}.traversal.frame==='stepUp2'`);await screenshot('traversal-mobile-up')
  await viewport(667,400);await sleep(100)
  assert.equal(await evaluate(`${inspect}.traversal.active`),false,'resize cancels traversal')
  await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]})
  await waitFor(`Array.from(document.querySelectorAll('button')).some(b=>b.textContent==='resume demo')`)
  const still=await evaluate(`document.querySelector('canvas[data-phase]').toDataURL()`);await sleep(150)
  assert.equal(await evaluate(`document.querySelector('canvas[data-phase]').toDataURL()`),still)
  await click('clear fixture')
  assert.equal(await evaluate(settings),before)
  await command('Page.navigate',{url:base+'/world-preview'});await waitFor(ready)
  assert.equal(await evaluate(`performance.getEntriesByType('resource').some(e=>e.name.includes('/sprite-world/traversal/'))`),false)
  assert.deepEqual(errors,[]);assert.deepEqual(failures,[])
  console.log(JSON.stringify({results,errors,failures}))
}finally {await browser.close()}
