import { dockClick } from './browser/dock.mjs'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { worldBrowser } from './world-browser-session.mjs'

const base=process.argv[2]||'http://127.0.0.1:3107'
const out=join(process.env.WORLD_ARTIFACT_DIR||'.screenshots/world-preview','home-startup-regression')
mkdirSync(out,{recursive:true})
const results=[]
const c=`document.querySelector('canvas[data-world-audio-interaction]')`
const html=await(await fetch(base)).text()
// Two release states (WORLD_PLAY_PRODUCTION): the header scene picker, or
// world play's reserved "edit scene" slot beside explore. Either way the
// control's place is static HTML and no scene choice is offered before the
// saved preference is resolved.
const picker=/aria-controls="world-scene-options"/.test(html)
if(picker)assert.match(html,/aria-controls="world-scene-options"/,'scene control is static HTML')
else{
  assert.match(html,/class="[^"]*playSlot/,'world play: the mark slot is static HTML')
  assert.doesNotMatch(html,/aria-label="edit scene"/,'world play: no scene control before the runtime is ready')
}
const control=picker?`document.querySelector('[aria-controls="world-scene-options"]')`:`document.querySelector('[class*="playSlot"]')`
const settled=picker?`!document.querySelector('#world-scene-options button').disabled`:`!!document.querySelector('button[aria-label="edit scene"]')`
assert.match(html,/<time>—:——:—— —<\/time>/,'clock fallback is hydration-safe static HTML')
for(const mode of ['delayed-movement','leave-before-scenery','leave-after-scenery','hidden-before-ready','motion-change-before-ready','critical-failure','optional-failure']){
 const b=await worldBrowser({consoleErrors:true}),held=[]
 try{
   await b.command('Page.addScriptToEvaluateOnNewDocument',{source:`(()=>{window.__draws=0;const clear=CanvasRenderingContext2D.prototype.clearRect;CanvasRenderingContext2D.prototype.clearRect=function(...args){if(this.canvas.hasAttribute('data-world-audio-interaction'))window.__draws++;return clear.apply(this,args)}})()`})
   if(mode==='hidden-before-ready')await b.command('Page.addScriptToEvaluateOnNewDocument',{source:`Object.defineProperty(document,'hidden',{get:()=>window.__hidden??false})`})
   const critical=['critical-failure','leave-before-scenery'].includes(mode)
   b.onEvent(event=>{if(event.method==='Fetch.requestPaused')held.push(event.params.requestId)})
   await b.command('Fetch.enable',{patterns:[{urlPattern:critical?'*/sprite-world/coastal/manifest.json':'*/sprite-world/traversal/atlas.png',requestStage:'Response'}]})
   await b.command('Page.navigate',{url:base+'/'})
   for(let i=0;i<200&&!held.length;i++)await sleep(25)
   assert.ok(held.length,'held an actual startup dependency')
   assert.equal(await b.evaluate(`!!${control}`),true)
   const controlTop=await b.evaluate(`${control}.getBoundingClientRect().top`)
   if(picker){
     await b.evaluate(`${control}.click()`)
     assert.equal(await b.evaluate(`document.querySelector('#world-scene-options').hidden`),false,'picker opens while initializing')
     assert.equal(await b.evaluate(`Array.from(document.querySelectorAll('#world-scene-options button')).every(b=>b.disabled&&!b.hasAttribute('aria-pressed'))`),true,'unresolved saved preference is never advertised or changed')
   }else assert.equal(await b.evaluate(`!!document.querySelector('button[aria-label="edit scene"],[aria-label$=" scene"]')`),false,'unresolved saved preference is never advertised or changed')
   if(!critical){
     await b.waitFor(`${c}?.dataset.sceneryReady==='true'&&${c}.dataset.revealing==='false'`)
     assert.equal(await b.evaluate(`${c}.hasAttribute('data-phase')`),false,'coherent scenery precedes interactive readiness')
     await b.screenshot(join(out,mode+'-early.png'))
   }
   if(mode==='hidden-before-ready')await b.evaluate(`window.__hidden=true;document.dispatchEvent(new Event('visibilitychange'))`)
   if(mode.startsWith('leave-')||mode==='motion-change-before-ready'){
     await b.evaluate(dockClick('Work'))
     await b.waitFor(`location.pathname==='/work'&&${c}.dataset.suspended==='true'`)
   }
   if(mode==='motion-change-before-ready'){
     await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]})
     await b.evaluate(`document.querySelector('#footer button[aria-label="Home"]').click()`)
     await b.waitFor(`location.pathname==='/'&&${c}.dataset.suspended==='false'`)
   }
   for(const requestId of held)await b.command(mode.includes('failure')?'Fetch.failRequest':'Fetch.continueRequest',mode.includes('failure')?{requestId,errorReason:'Failed'}:{requestId})
   await b.command('Fetch.disable')
   if(mode.startsWith('leave-')){
     await sleep(400)
     const before=await b.evaluate('__draws');await sleep(200)
     assert.equal(await b.evaluate('__draws'),before,'late completion does not draw while inactive')
     assert.equal(await b.evaluate(`${c}.width===0&&${c}.height===0`),true)
     await b.evaluate(`document.querySelector('#footer button[aria-label="Home"]').click()`)
     await b.waitFor(`${c}.dataset.phase==='andyEntering'`,20000)
   }else if(mode==='hidden-before-ready'){
     await b.waitFor(settled)
     assert.equal(await b.evaluate(`sessionStorage.getItem('sack.world-preview.intro.v1')`),null,'a hidden startup never consumes the welcome claim')
     const before=await b.evaluate('__draws');await sleep(200);assert.equal(await b.evaluate('__draws'),before,'hidden scene does not advance')
     await b.evaluate(`window.__hidden=false;document.dispatchEvent(new Event('visibilitychange'))`)
     await b.waitFor(`${c}.dataset.phase==='andyEntering'`,20000)
   }else if(mode==='motion-change-before-ready'){
     await b.waitFor(settled)
     assert.equal(await b.evaluate(`${c}.dataset.revealing`),'false')
     assert.equal(await b.evaluate(`${c}.dataset.phase`),'autonomous')
     assert.equal(await b.evaluate(`sessionStorage.getItem('sack.world-preview.intro.v1')`),null)
     const before=await b.evaluate('__draws');await sleep(200);assert.equal(await b.evaluate('__draws'),before,'reduced motion on an initializing return stays still')
   }else if(mode==='critical-failure'){
     await b.waitFor(`document.querySelector('[role="status"]')?.textContent.includes('could not load')`)
     assert.equal(await b.evaluate(`!!document.querySelector('header time')&&!!${control}`),true,'failed runtime preserves the shell')
     assert.equal(await b.evaluate(`${control}.getBoundingClientRect().top`),controlTop,'failure notice does not move the scene control')
   }else await b.waitFor(`${c}.dataset.phase==='andyEntering'`,20000)
   if(mode==='critical-failure'){
     assert.equal(b.errors.length,1,'only the deliberately failed critical fetch is reported')
     assert.match(String(b.errors[0]),/World preview:.*Failed to fetch/)
   }else assert.deepEqual(b.errors,[])
   assert.deepEqual(b.failures,[])
   results.push({mode,passed:true,errors:b.errors,failures:b.failures})
 }catch(error){results.push({mode,error:String(error.stack||error),errors:b.errors,failures:b.failures});process.exitCode=1}
 finally{await b.close();writeFileSync(join(out,'results.json'),JSON.stringify(results,null,2)+'\n')}
}
console.log(JSON.stringify(results,null,2))
