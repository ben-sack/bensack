import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { worldBrowser } from './world-browser-session.mjs'

const base=process.argv[2]||'http://127.0.0.1:3217'
const out=join(process.env.WORLD_ARTIFACT_DIR||'.screenshots/world-preview','runtime-retention-matrix')
mkdirSync(out,{recursive:true})
const h=`document.querySelector('canvas[data-world-audio-interaction]')`
const w=`document.querySelector('canvas[data-document-world="work"]')`
const cases=[[1440,900,1],[640,900,1],[552,900,1],[551,900,1],[390,844,2],[402,874,3],[430,932,2],[320,300,2]]
const results=[]
async function go(b,name) {
 await b.evaluate(`document.querySelector('#footer button[aria-label="${name}"]').click()`)
 await b.waitFor(`location.pathname==='${name==='Home'?'/':'/'+name.toLowerCase()}'`)
}
for(const [width,height,dpr] of cases) {
 const b=await worldBrowser({width,height,dpr})
 const result={width,height,dpr}
 try {
   await b.command('Page.navigate',{url:base+'/work'})
   await b.waitFor(`window.next?.router?.isReady`)
   if(height>=400)await b.waitFor(`${w}?.dataset.state==='sit'`,30000)
   else await b.waitFor(`!!${w}`,10000)
   assert.equal(await b.evaluate(`!!${h}`),false,'Work first does not initialize Home')
   // Short/suppressed layouts may leave before Projects was revealed. Compare
   // the established return against actual SSG props, not that partial DOM.
   const before=await b.evaluate(`window.__retainedWork=${w};({images:Object.values(window.__NEXT_DATA__.props.pageProps.ogImages).filter(Boolean)})`)
   await go(b,'Home')
   await b.waitFor(`${h}?.dataset.revealing==='false'`,30000)
   assert.equal(await b.evaluate(`${w}.width===0&&${w}.height===0&&${w}.dataset.running==='false'`),true)
   assert.equal(await b.evaluate(`!document.querySelector('[data-work-entrance-controls]')`),true)
   // Change responsive terrain, DPR and motion preference while Work is inactive.
   const nextWidth=width<552?1440:402
   await b.command('Emulation.setDeviceMetricsOverride',{width:nextWidth,height:900,deviceScaleFactor:2,mobile:false})
   await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]})
   await go(b,'Work')
   await b.waitFor(`${w}.dataset.state==='sit'`,30000)
   assert.equal(await b.evaluate(`${w}===window.__retainedWork`),true)
   assert.equal(await b.evaluate(`${w}.dataset.running`),'false')
   assert.equal(await b.evaluate(`${h}.width===0&&${h}.height===0`),true)
   assert.deepEqual(await b.evaluate(`[...document.querySelectorAll('main img')].map(e=>e.getAttribute('src'))`),before.images)
   const documentState=await b.evaluate(`({
     sections:['Experience','Currently','Previously','Projects','Skills','Education'].every(s=>document.querySelector('main').innerText.toLowerCase().includes(s.toLowerCase())),
     canonical:document.querySelectorAll('link[rel=canonical]').length,
     hidden:document.querySelector('[data-retained-home]').hidden,
     inert:document.querySelector('[data-retained-home]').hasAttribute('inert'),
     actor:${w}.dataset.actor
   })`)
   assert.equal(documentState.sections,true);assert.equal(documentState.canonical,1);assert.equal(documentState.hidden,true);assert.equal(documentState.inert,true)
   await b.screenshot(join(out,`${width}-return-reflow.png`))
   // Browser history, not only Dock navigation.
   await b.evaluate('history.back()');await b.waitFor(`location.pathname==='/'`)
   await b.evaluate('history.forward()');await b.waitFor(`location.pathname==='/work'`)
   await b.waitFor(`${w}.dataset.state==='sit'`)
   if(width===1440) {
     await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]})
     await go(b,'Home')
     for(let i=0;i<10;i++) {
       const scene=i%2?'coastal':'alpine'
       await b.evaluate(`(()=>{
         document.querySelector('[aria-controls="world-scene-options"]').click();
         document.querySelector('#world-scene-options [aria-label="${scene==='coastal'?'beach':scene} scene"]').click()
       })()`)
       // Leave during loading or transition; completion cannot allocate hidden buffers.
       await go(b,'Work');await sleep(250)
       assert.equal(await b.evaluate(`${h}.width===0&&${h}.height===0`),true)
       await go(b,'Home')
       await b.waitFor(`${h}.dataset.scene==='${scene}'&&${h}.dataset.destination===''`,30000)
     }
     result.sceneInterruptions=10
   }
   result.state=documentState
   assert.deepEqual(b.errors,[]);assert.deepEqual(b.failures,[])
 }catch(error){result.error=String(error.stack||error);process.exitCode=1}
 finally{result.errors=b.errors;results.push(result);await b.close()}
}

{
 const b=await worldBrowser(),result={case:'rapid-navigation-during-work-establishment'}
 try {
   await b.command('Page.navigate',{url:base+'/work'})
   await b.waitFor(`window.next?.router?.isReady`)
   await go(b,'Home');await go(b,'Work');await go(b,'Craft');await go(b,'Work')
   await b.waitFor(`${w}?.dataset.state==='sit'`,30000)
   assert.equal(await b.evaluate(`['Currently','Projects','Skills','Education','Architect'].every(s=>document.querySelector('main').innerText.toLowerCase().includes(s.toLowerCase()))`),true)
   assert.equal(await b.evaluate(`${h}.width===0&&${h}.height===0`),true)
   result.completedDocument=true
   assert.deepEqual(b.errors,[]);assert.deepEqual(b.failures,[])
 }catch(error){result.error=String(error.stack||error);process.exitCode=1}
 finally{results.push(result);await b.close()}
}

// A real decode completes after route suspension. Hold only Home's first
// graphite response, not the browser's clock or the application lifecycle.
{
 const b=await worldBrowser(),result={case:'decode-completion-while-inactive'}
 let held=null
 const remove=b.onEvent(event=>{
   if(event.method==='Fetch.requestPaused') {
     if(!held)held=event.params.requestId
     else void b.command('Fetch.continueRequest',{requestId:event.params.requestId})
   }
 })
 try {
   await b.command('Fetch.enable',{patterns:[{urlPattern:'*/sprite-world/graphite/atlas.webp',requestStage:'Response'}]})
   await b.command('Page.navigate',{url:base+'/'})
   await b.waitFor(`!!${h}`)
   // Wait for network interception using the harness clock, without application polling hooks.
   const start=Date.now()
   while(!held&&Date.now()-start<10000)await sleep(25)
   assert.ok(held,'held an in-flight sprite response')
   await go(b,'Craft')
   await b.command('Fetch.continueRequest',{requestId:held})
   await b.command('Fetch.disable')
   await sleep(1500)
   assert.equal(await b.evaluate(`${h}.width===0&&${h}.height===0&&${h}.dataset.suspended==='true'`),true)
   result.claimsWhileInactive=await b.evaluate('Object.keys(sessionStorage)')
   await go(b,'Home')
   await b.waitFor(`${h}.dataset.phase==='andyEntering'`,30000)
   result.welcomePreserved=true
   assert.deepEqual(b.errors,[]);assert.deepEqual(b.failures,[])
 }catch(error){result.error=String(error.stack||error);process.exitCode=1}
 finally{remove();results.push(result);await b.close()}
}
{
 const b=await worldBrowser(),result={case:'review-and-archive-isolation'}
 try {
   await b.command('Page.navigate',{url:base+'/work'})
   await b.waitFor(`${w}?.dataset.state==='sit'`,30000)
   await go(b,'Home');await b.waitFor(`${h}?.dataset.revealing==='false'`,30000)
   await b.evaluate(`window.next.router.push('/dev')`)
   await b.waitFor(`location.pathname==='/dev'`)
   assert.equal(await b.evaluate(`!document.querySelector('[data-retained-home]')&&!${w}`),true)
   await b.evaluate(`window.next.router.push('/archive/density')`)
   await b.waitFor(`location.pathname==='/archive/density'`)
   assert.equal(await b.evaluate(`!document.querySelector('[data-retained-home]')&&!${w}`),true)
   await go(b,'Home')
   await b.waitFor(`${h}?.dataset.revealing==='false'`,30000)
   result.isolated=true
   assert.deepEqual(b.errors,[]);assert.deepEqual(b.failures,[])
 }catch(error){result.error=String(error.stack||error);process.exitCode=1}
 finally{results.push(result);await b.close()}
}
writeFileSync(join(out,'results.json'),JSON.stringify(results,null,2)+'\n')
console.log(JSON.stringify(results,null,2))
