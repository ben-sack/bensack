import {screenshotDirectory} from './browser/chrome.mjs'
import {worldBrowser} from './world-browser-session.mjs'
// Dependency-free Chromium/CDP review harness. Runs against an existing dev server.
// Usage: node scripts/work-world-browser.mjs [http://127.0.0.1:3003]
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import assert from 'node:assert/strict'

const base = process.argv[2] || 'http://127.0.0.1:3000'
const output = screenshotDirectory('work')
mkdirSync(output, { recursive: true })
const browser = await worldBrowser({consoleErrors:true})
const {command,errors,failures} = browser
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
      // Every presented Work actor state, to prove production never climbs.
      const states=[];(function watch(){request(()=>{const c=document.querySelector('[data-document-world]');const v=c?.dataset.state;if(v&&states.at(-1)!==v)states.push(v);watch()})})();
      window.__worldReview={frames,listeners,states};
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
  await command('Emulation.setDeviceMetricsOverride', {width:1440,height:1000,deviceScaleFactor:1,mobile:false})
  await command('Page.navigate',{url:base+'/work'})
  if(process.argv.includes('--production')) {
    const c=`document.querySelector('[data-document-world]')`
    await waitFor(`${c}?.dataset.ready==='true'&&${c}.dataset.state==='sit'`)
    assert.equal(await evaluate(`!!${c}.__documentWorld`),false,'production has no motion review API')
    // The approved divider climb runs once, then hands off to the seat; no review UI.
    await sleep(1500)
    const states=await evaluate('window.__worldReview.states.filter(s=>s!=="waiting")')
    assert.deepEqual(states.slice(0,2),['entrance','sit'],'production climbs from behind the divider, then sits');assert.equal(states.filter(s=>s==='entrance').length,1)
    assert.equal(await evaluate(`${c}.dataset.entrance===undefined&&!document.querySelector('[data-work-entrance-controls]')`),true,'no entrance review state or controls')
    assert.equal(await evaluate(`${c}.dataset.running`),'true')
    await screenshot('production-initial')
    await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]})
    await waitFor(`${c}.dataset.running==='false'&&${c}.dataset.state==='sit'`)
    const still=await evaluate(`${c}.toDataURL()`);await sleep(300)
    assert.equal(await evaluate(`${c}.toDataURL()`),still)
    await command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false})
    // Approved compact typography: a still seat on the Architect title (reduced motion is on).
    await waitFor(`${c}.dataset.state==='sit'&&${c}.dataset.actor!==''`)
    assert.equal(await evaluate(`${c}.dataset.running`),'false');await screenshot('production-compact')
    assert.deepEqual(errors,[]);assert.deepEqual(failures,[])
    const results={production:true,reviewApiAbsent:true,reducedMotion:true,mobile:true,errors,failures}
    writeFileSync(join(output,'production-results.json'),JSON.stringify(results,null,2));console.log(JSON.stringify(results))
  } else {
  const api=`document.querySelector('[data-document-world]')?.__documentWorld`
  await waitFor(`${api}?.inspect().ready`)
  // Development enables the gated divider climb; existing checks start after its single handoff.
  await waitFor(`${api}.inspect().placed&&!${api}.inspect().settling&&${api}.inspect().stage!=='entrance'`,20000)
  const initial=await evaluate(`${api}.inspect()`)
  assert.equal(initial.stage,'sit');assert.equal(initial.support.kind,'work')
  assert.deepEqual([initial.entrance.reason,initial.entrance.handoffs,initial.entrance.starts],['completed',1,1],'gated entrance hands off once')
  const layout=()=>evaluate(`Array.from(document.querySelectorAll('[data-platform],main img')).map(e=>({tag:e.tagName,text:e.textContent,rect:e.getBoundingClientRect().toJSON()}))`)
  const before=await layout(),startScroll=await evaluate('scrollY')
  const css=await evaluate(`(()=>{const c=document.querySelector('[data-document-world]'),a=document.querySelector('a[href^="mailto:"]'),r=a.getBoundingClientRect();return {pointerEvents:getComputedStyle(c).pointerEvents,hidden:c.getAttribute('aria-hidden'),clickable:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('a')===a}})()`)
  assert.deepEqual(css,{pointerEvents:'none',hidden:'true',clickable:true})
  await screenshot('initial')
  const snapshots=[]
  async function advance(seconds) {
    const sample=await evaluate(`(()=>{${api}.advance(${seconds});const s=${api}.inspect();if(s.actor){const a=s.actor.pose;for(const b of s.geometry.blockers)if(a.x<b.x+b.w+4.9&&a.x+a.w>b.x-4.9&&a.y<b.y+b.h+4.9&&a.y+a.h>b.y-4.9)throw Error('content obstruction in '+s.stage)}return {stage:s.stage,support:s.support?.id,actor:s.actor}})()`)
    snapshots.push(sample);return sample
  }
  async function reach(stage,seconds=10) {
    for(let t=0;t<seconds;t+=.05){const s=await advance(.05);if(s.stage===stage)return s}
    throw Error('Did not reach '+stage)
  }
  for(const name of ['read','walk','stretch','hang']) {
    assert.equal(await evaluate(`${api}.review('${name}','document-0')`),true)
    await reach(name);await screenshot(name)
  }
  assert.equal(await evaluate(`${api}.review('drop','document-0')`),true)
  await advance(.04);await screenshot('drop');await reach('sit')
  assert.equal((await evaluate(`${api}.inspect()`)).support.id,'document-1')
  assert.equal(await evaluate(`${api}.review('descend','document-4')`),true)
  await reach('drop');await advance(.2);await screenshot('central-whitespace-drop')
  await reach('idle');assert.equal((await evaluate(`${api}.inspect()`)).support.id,'document-5')
  await screenshot('project-landing')
  assert.equal(await evaluate(`${api}.review('cross')`),true)
  await reach('cross');await advance(.1);await screenshot('project-crossing')
  await reach('idle');assert.equal((await evaluate(`${api}.inspect()`)).support.id,'document-6')
  // Content, image geometry and scroll are unchanged by all character actions.
  assert.deepEqual(await layout(),before);assert.equal(await evaluate('scrollY'),startScroll)
  // Each random action must continue to respect the measured exclusion zones.
  await evaluate(`${api}.review('sit','document-0')`)
  for(let i=0;i<100;i++)await advance(.5)
  const activeFrames=await evaluate('window.__worldReview.frames.size')
  assert.equal(activeFrames,1,'exactly one document world loop')
  await evaluate(`localStorage.setItem('theme','dark');window.dispatchEvent(new StorageEvent('storage',{key:'theme',newValue:'dark'}))`)
  await sleep(150);await evaluate(`${api}.review('read','document-0')`);await advance(.7);await screenshot('dark-read')
  await evaluate(`${api}.review('sit','document-0');scrollTo(0,document.body.scrollHeight)`)
  await sleep(250)
  assert.equal(await evaluate('window.__worldReview.frames.size'),0,'offscreen actor sleeps')
  assert.equal(await evaluate(`document.querySelector('[data-document-world]').dataset.running`),'false')
  await evaluate('scrollTo(0,0)');await sleep(100)
  await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]})
  await waitFor(`${api}.inspect().placed&&!${api}.inspect().settling`)
  const still=await evaluate(`document.querySelector('[data-document-world]').toDataURL()`)
  await sleep(300)
  assert.equal(await evaluate(`document.querySelector('[data-document-world]').toDataURL()`),still,'reduced motion stays still')
  assert.equal(await evaluate('window.__worldReview.frames.size'),0)
  await screenshot('reduced-motion')
  const responsive=[]
  for(const width of [900,640,620,390,320]) {
    await command('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:false})
    await sleep(350)
    const metrics=await evaluate(`(()=>{const c=document.querySelector('[data-document-world]'),before=document.documentElement.scrollWidth;c.style.display='none';const after=document.documentElement.scrollWidth;c.style.display='';return {width:innerWidth,scrollWidth:before,withoutWorld:after,placed:${api}.inspect().placed,running:c.dataset.running,terrain:${api}.inspect().entrance.terrain}})()`)
    assert.equal(metrics.scrollWidth,metrics.withoutWorld,'world adds no overflow')
    // Development applies the review-gated responsive terrain (no compact dead zone):
    // wide dividers below 640px keep the divider world; compact rows use title typography.
    // Production keeps the shipped compact suppression (asserted in --production above).
    assert.equal(metrics.placed,true);assert.equal(metrics.terrain,width<550?'typography':'divider');assert.equal(metrics.running,'false','reduced motion')
    responsive.push(metrics);await screenshot('width-'+width)
  }
  // Return to animated desktop, navigate away and revisit through the real Dock.
  await command('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:2,mobile:false})
  await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]})
  await waitFor(`${api}.inspect().placed&&!${api}.inspect().settling`)
  await screenshot('retina')
  // Document-anchored actor layer: a DPR-2 backing of a bounded pose band, not the viewport.
  assert.deepEqual(await evaluate(`(()=>{const c=document.querySelector('[data-document-world]'),l=${api}.layer(),r=c.parentElement.getBoundingClientRect();return [c.width===l.w*2,c.height===l.h*2,l.h>0&&l.h<400,l.w<=r.width,getComputedStyle(c).position]})()`),[true,true,true,true,'absolute'])
  await evaluate(`window.__retiredWorkCanvas=document.querySelector('[data-document-world="work"]');document.querySelector('button[aria-label="Craft"]').click()`)
  // Retained (bounded) Work: the same runtime suspends, hidden, inert, no backing store.
  await waitFor(`location.pathname==='/craft'&&window.__retiredWorkCanvas.dataset.suspended==='true'`);await sleep(150)
  assert.deepEqual(await evaluate(`(()=>{const c=window.__retiredWorkCanvas,b=c.closest('[data-retained-environment="work"]');return [c.isConnected,!!b?.hidden,!!b?.hasAttribute('inert'),c.width,c.height,c.dataset.running]})()`),
    [true,true,true,0,0,'false'],'retired Work runtime is suspended')
  assert.equal(await evaluate(`!!document.querySelector('[data-document-world="craft"]')`),false,'Craft integration remains deferred')
  await waitFor('window.__worldReview.frames.size===0')
  await evaluate(`document.querySelector('button[aria-label="Work"]').click()`)
  await waitFor(`${api}?.inspect().placed&&!${api}.inspect().settling&&${api}.inspect().stage!=='entrance'`,20000)
  await sleep(100)
  assert.equal(await evaluate('window.__worldReview.frames.size'),1,'route return has one loop')
  assert.equal(await evaluate(`document.querySelector('[data-document-world="work"]')===window.__retiredWorkCanvas`),true,'same retained runtime')
  assert.equal(await evaluate(`${api}.inspect().entrance.starts`),1,'Work climbs once per document session, not again on return')
  assert.deepEqual(await evaluate(`(()=>{const c=document.querySelector('[data-document-world]'),l=${api}.layer(),r=c.parentElement.getBoundingClientRect();return [c.width===l.w*2,c.height===l.h*2,l.h>0&&l.h<400,l.w<=r.width,getComputedStyle(c).position]})()`),[true,true,true,true,'absolute'],'bounded layer restored at current DPR')
  assert.deepEqual(errors,[]);assert.deepEqual(failures,[])
  const results={states:[...new Set(snapshots.map(s=>s.stage))],samples:snapshots.length,responsive,activeFrames,retina:true,layoutPreserved:true,reducedMotion:true,offscreen:true,cleanup:true,errors,failures}
  writeFileSync(join(output,'results.json'),JSON.stringify(results,null,2))
  console.log(JSON.stringify(results,null,2))
  }
} finally {await browser.close()}
