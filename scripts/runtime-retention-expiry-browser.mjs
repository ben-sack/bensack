import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { worldBrowser } from './world-browser-session.mjs'

// Exercise the actual ten-minute browser timers, not a shortened production TTL.
// The independent long-cycle test covers missed timers via deterministic clock jump.
const base=process.argv[2]||'http://127.0.0.1:3217'
const out=join(process.env.WORLD_ARTIFACT_DIR||'.screenshots/world-preview','runtime-retention-expiry')
mkdirSync(out,{recursive:true})
const b=await worldBrowser(),result={mode:'real-wall-clock-ten-minute-expiry'}
const h=`document.querySelector('canvas[data-world-audio-interaction]')`
const w=`document.querySelector('canvas[data-document-world="work"]')`
async function go(name){
 if(name==='Photos')await b.evaluate(`window.next.router.push('/photos')`)
 else await b.evaluate(`document.querySelector('#footer button[aria-label="${name}"]').click()`)
 await b.waitFor(`location.pathname==='${name==='Home'?'/':'/'+name.toLowerCase()}'`)
}
let watchdog,unsubscribe
try {
 await b.command('Page.navigate',{url:base+'/work'})
 await b.waitFor(`${w}?.dataset.state==='sit'`,30000)
 await go('Home');await b.waitFor(`${h}?.dataset.revealing==='false'`,30000)
 await go('Photos')
 await b.waitFor(`${h}?.width===0&&${w}?.width===0`)
 await b.command('Runtime.addBinding',{name:'retentionExpired'})
 const expired=new Promise((resolve,reject)=>{
   watchdog=setTimeout(()=>reject(Error('Real browser expiry exceeded 630 seconds')),630000)
   unsubscribe=b.onEvent(event=>{
     if(event.method==='Runtime.bindingCalled'&&event.params.name==='retentionExpired')resolve(JSON.parse(event.params.payload))
   })
 })
 await b.evaluate(`(()=>{
 const start=Date.now(),observer=new MutationObserver(()=>{
   if(!${h}&&!${w}){observer.disconnect();retentionExpired(JSON.stringify({elapsedMs:Date.now()-start,homeAbsent:true,workAbsent:true}))}
 });observer.observe(document.querySelector('main'),{childList:true,subtree:true})
 })()`)
 Object.assign(result,await expired)
 await b.evaluate(`(()=>{
 window.__workReturnStates=[];
 new MutationObserver(()=>{const c=${w};if(c?.dataset.state&&__workReturnStates.at(-1)!==c.dataset.state)__workReturnStates.push(c.dataset.state)})
 .observe(document.querySelector('main'),{childList:true,subtree:true,attributes:true,attributeFilter:['data-state']})
 })()`)
 await go('Work');await b.waitFor(`${w}?.dataset.state==='sit'`,30000)
 assert.equal(await b.evaluate(`__workReturnStates.includes('entrance')`),false,'consumed Work entrance is not replayed after eviction')
 assert.equal(await b.evaluate(`document.querySelector('main').innerText.toLowerCase().includes('education')`),true)
 result.workReconstructed=true
 await go('Home');await b.waitFor(`${h}?.dataset.revealing==='false'`,30000)
 result.homeReconstructed=true
 await b.screenshot(join(out,'home-reconstructed.png'))
 assert.deepEqual(b.errors,[]);assert.deepEqual(b.failures,[])
}catch(error){result.error=String(error.stack||error);process.exitCode=1}
finally {
 clearTimeout(watchdog);unsubscribe?.()
 writeFileSync(join(out,'results.json'),JSON.stringify(result,null,2)+'\n')
 console.log(JSON.stringify(result,null,2));await b.close()
}
