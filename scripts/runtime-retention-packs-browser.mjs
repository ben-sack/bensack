import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { worldBrowser } from './world-browser-session.mjs'

// Development-only deterministic activity admission; production has no review API.
const base=process.argv[2]||'http://127.0.0.1:3219'
const out=join(process.env.WORLD_ARTIFACT_DIR||'.screenshots/world-preview','runtime-retention-packs')
mkdirSync(out,{recursive:true})
const b=await worldBrowser(),results=[]
const canvas=`document.querySelector('canvas[data-document-world="work"]')`
const api=`${canvas}.__documentWorld`
async function go(name){
 await b.evaluate(`document.querySelector('#footer button[aria-label="${name}"]').click()`)
 await b.waitFor(`location.pathname==='/${name.toLowerCase()}'`)
}
try {
 await b.command('Page.addScriptToEvaluateOnNewDocument',{source:`(()=>{
 window.__packDecodes=0;const decode=HTMLImageElement.prototype.decode;
 HTMLImageElement.prototype.decode=function(){return decode.call(this).then(v=>{__packDecodes++;return v})}
 })()`})
 await b.command('Page.navigate',{url:base+'/work'})
 await b.waitFor(`${api}?.inspect().stage==='sit'`,30000)
 for(const [name,path] of [['read','traversal/atlas.png'],['stretch','expression/atlas.webp']]) {
   let resolveHeld
   const held=new Promise(resolve=>{resolveHeld=resolve})
   const remove=b.onEvent(event=>{if(event.method==='Fetch.requestPaused')resolveHeld(event.params.requestId)})
   await b.command('Fetch.enable',{patterns:[{urlPattern:'*/sprite-world/'+path,requestStage:'Response'}]})
   await b.evaluate(`void ${api}.review('${name}','document-0')`)
   let timer
   const requestId=await Promise.race([held,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Missing optional pack request: '+path)),15000)})]).finally(()=>clearTimeout(timer))
   await go('Craft')
   await b.command('Fetch.continueRequest',{requestId});await b.command('Fetch.disable');remove()
   await sleep(500)
   assert.equal(await b.evaluate(`${canvas}.width===0&&${canvas}.height===0&&${canvas}.dataset.running==='false'`),true)
   assert.equal(await b.evaluate(`${api}.inspect().stage`),'waiting','late pack cannot reclaim inactive activity')
   await go('Work');await b.waitFor(`${api}.inspect().stage==='sit'`)
   const decoded=await b.evaluate('__packDecodes')
   await b.evaluate(`${api}.review('${name}','document-0')`)
   await b.waitFor(`${api}.inspect().stage==='${name}'`,10000)
   assert.equal(await b.evaluate('__packDecodes'),decoded,'safe completed pack is reused')
   await b.screenshot(join(out,name+'.png'))
   await go('Craft');await go('Work');await b.waitFor(`${api}.inspect().stage==='sit'`)
   results.push({name,lateCompletionSuspended:true,reused:true})
 }
 assert.deepEqual(b.errors,[]);assert.deepEqual(b.failures,[])
}catch(error){results.push({error:String(error.stack||error),errors:b.errors,failures:b.failures});process.exitCode=1}
finally{writeFileSync(join(out,'results.json'),JSON.stringify(results,null,2)+'\n');console.log(JSON.stringify(results,null,2));await b.close()}
