import {screenshotDirectory} from './browser/chrome.mjs'
import {worldBrowser} from './world-browser-session.mjs'
// Dependency-free Chromium/CDP smoke test for an existing optimized local server.
// Usage: node scripts/world-customization-browser.mjs [http://127.0.0.1:3001]
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import assert from 'node:assert/strict'

const base = process.argv[2] || 'http://127.0.0.1:3002'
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
  const ready = `!!document.querySelector('canvas[data-phase]')?.__worldPreview&&${phase}&&${phase}!=='waitingForAssets'`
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
  await command('Page.addScriptToEvaluateOnNewDocument',{source:`window.__behaviorReviewDocument=crypto.randomUUID();sessionStorage.setItem('sack.world-preview.intro.v1','1')`})
  await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]})
  await viewport(1440,900)
  await command('Page.navigate',{url:base+'/world-preview'});await waitFor(ready)
  const api=`document.querySelector('canvas[data-phase]').__worldPreview`
  const inspect=`${api}.inspectBehavior()`
  const store=`JSON.parse(localStorage.getItem('sack.world-preview.scene.v1'))`
  assert.equal(await evaluate(`!!document.querySelector('[aria-label="behavior review"]')`),false,'ordinary homepage has no review panel')
  assert.equal(await evaluate("performance.getEntriesByType('resource').some(e=>['expression','manipulation','handling','fetch'].some(name=>e.name.includes('/sprite-world/'+name+'/')))"),false,'no eager expansion artwork')
  const clean=await evaluate(`(()=>{const d=${store};d.settings.scene='coastal';d.scenes.coastal.rocks=[];for(const c of d.scenes.coastal.clouds)c.weather={type:'none',intensity:.55};return d})()`)
  // Startup verifies reduced-motion/lazy admission; motion scenarios must then
  // explicitly use a motion-enabled UA rather than animate under that preference.
  await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]})
  await command('Page.navigate',{url:base+'/world-preview?behaviors=1'});await waitFor(ready)
  async function fixture(rocks=[],theme='light'){
    const d=structuredClone(clean);d.scenes.coastal.rocks=rocks
    await evaluate(`localStorage.setItem('sack.world-preview.scene.v1',${JSON.stringify(JSON.stringify(d))});localStorage.setItem('theme',${JSON.stringify(theme)})`)
    const previousDocument=await evaluate('window.__behaviorReviewDocument')
    await command('Page.reload');await waitFor(`window.__behaviorReviewDocument&&window.__behaviorReviewDocument!==${JSON.stringify(previousDocument)}&&${ready}`)
    await waitFor(`!!document.querySelector('[data-world-preview-controls]')`)
    await evaluate(`document.querySelector('button[aria-label="Hide preview controls"]')?.click()`)
    // A fresh document can still be recovering from its entrance/resize.
    await evaluate(`${api}.setPaused(false)`)
    const ground=await evaluate(`({x:${inspect}.world.x+innerWidth/2-450,y:innerHeight*.88+12})`)
    await tap(ground.x,ground.y)
    await waitFor(`${inspect}.world.platform==='ground'&&${inspect}.world.state==='idle'`)
    await evaluate(`${api}.setPaused(true)`)
  }
  async function action(name,options={}){
    // Take ordinary ground intent before a new manual sequence. Without this,
    // autonomous pet/rest selection races the next CDP round trip after spawn
    // or place; the same intermittent rejection occurs on the baseline build.
    const state=await evaluate(inspect)
    if(!state.action.owner)await tap(state.world.x+1440/2-450,900*.88+12)
    assert.equal(await evaluate(`(async()=>{${api}.setPaused(false);return ${api}.requestAction(${JSON.stringify(name)},${JSON.stringify(options)})})()`),true,name+' admitted')
  }
  async function tap(x,y){await command('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:1});await command('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',clickCount:1})}
  await fixture()
  await evaluate(`${api}.setPaused(false)`)
  let actor=await evaluate(`${inspect}.world`)
  await tap(actor.x+1440/2-450,actor.y+900*.88-490-25)
  await waitFor(`${inspect}.action.owner==='expression'`)
  await waitFor(`${inspect}.action.frame==='front8'`)
  await screenshot('behavior-greet-light')
  await evaluate(`localStorage.setItem('theme','dark');window.dispatchEvent(new StorageEvent('storage',{key:'theme',newValue:'dark'}))`)
  assert.equal(await evaluate(`${inspect}.action.owner`),'expression','theme does not steal intent')
  await screenshot('behavior-greet-dark')
  await command('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape'})
  assert.equal(await evaluate(`${inspect}.action.owner`),null)
  results.push({label:'lazy artwork, actual Ben tap, greeting, theme mid-action and keyboard cancellation'})
  for(const [kind,center,theme] of [['push',560,'light'],['pull',300,'dark']]){
    await fixture([['boulder',center,490,55,.87,1]],theme)
    await action(kind,{index:0,weight:'light'})
    await waitFor(`${inspect}.action.contact!==null`)
    await screenshot('behavior-'+kind+'-'+theme)
    await waitFor(`${inspect}.action.owner===null`)
    const stored=await evaluate(`${store}.scenes.coastal.rocks[0][1]`)
    assert.ok(Math.abs(stored-center)>15,'actual object geometry moved and persisted')
  }
  results.push({label:'mirrored boulder silhouette contact, push/pull, geometry refresh and persistence'})
  await fixture()
  await evaluate(`${api}.setPaused(false)`)
  assert.equal(await evaluate(`${api}.spawnProp('stick')`),true)
  await action('pickup');await waitFor(`${inspect}.action.phase==='carry'`)
  await screenshot('behavior-carry-light')
  actor=await evaluate(`${inspect}.world`)
  await tap(actor.x+1440/2-450+45,900*.88-10)
  await waitFor(`${inspect}.world.x>${actor.x+25}`)
  await action('place');await waitFor(`${inspect}.action.owner===null`)
  assert.equal(await evaluate(`${inspect}.action.prop.state`),'ground')
  await action('pickup');await waitFor(`${inspect}.action.phase==='carry'`)
  await action('throw');await waitFor(`${inspect}.action.prop.state==='flight'`)
  await screenshot('behavior-throw-light')
  await waitFor(`${inspect}.action.prop.state==='ground'`)
  results.push({label:'pickup, real ground-tap carry, placement, ordinary throw and settling'})
  for(const theme of ['light','dark']){
    await fixture([],theme)
    if(theme==='dark'){
      await evaluate(`${api}.setPaused(false)`)
      // Below the paws: the old target hit Andy and requested petting, even on baseline.
      await tap(350+1440/2-450,900*.88+12)
      await waitFor(`${inspect}.world.x<365`)
      await evaluate(`${api}.setPaused(true)`)
    }
    await action('fetch')
    await waitFor(`${inspect}.action.phase==='return'`,30000)
    assert.equal(await evaluate(`${inspect}.action.prop.state`),'dogHeld')
    assert.equal(await evaluate(`${inspect}.dog.y`),490)
    await screenshot('behavior-fetch-return-'+theme)
    if(theme==='dark'){
      await evaluate(`${api}.cancelAction()`)
      assert.equal(await evaluate(`${inspect}.action.prop.state`),'flight','dog possession drops safely')
    }else{
      await waitFor(`${inspect}.action.completed===1`,20000)
      assert.equal(await evaluate(`${inspect}.action.prop.state`),'ground')
    }
    await evaluate(`${api}.setScene('alpine')`)
    await waitFor(`${inspect}.action.prop===null`)
  }
  results.push({label:'fetch light/dark, reward, return gait, dog-held cancellation and scene cleanup'})
  await viewport(390,844);await command('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1})
  await fixture()
  await evaluate(`${api}.setPaused(false)`)
  actor=await evaluate(`${inspect}.world`)
  await command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:actor.x+390/2-450,y:844*.88-25}]})
  await command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
  await waitFor(`${inspect}.action.owner==='expression'`)
  await screenshot('behavior-mobile-tap')
  await command('Page.setWebLifecycleState',{state:'frozen'});await command('Page.setWebLifecycleState',{state:'active'})
  await viewport(667,400);await waitFor(`${inspect}.action.owner===null`)
  assert.equal(await evaluate('document.documentElement.scrollWidth'),667)
  await screenshot('behavior-short-viewport')
  await command('Page.navigate',{url:base+'/work'});await waitFor(`location.pathname==='/work'&&document.readyState==='complete'`)
  await waitFor('window.__worldReview.frames.size===0&&window.__worldReview.listeners.length===0')
  results.push({label:'actual mobile tap, resize cancellation, short viewport and route lifecycle cleanup'})
  assert.deepEqual(errors,[]);assert.deepEqual(failures,[])
  writeFileSync(join(output,'behavior-browser-results.json'),JSON.stringify({base,results,errors,failures},null,2))
  console.log(JSON.stringify({checks:results.map(r=>r.label),errors,failures}))
} finally {await browser.close()}
