import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {worldBrowser} from './world-browser-session.mjs'
const base=process.argv[2]||'http://127.0.0.1:3040',out='.screenshots/world-preview/dock-welcome'
mkdirSync(out,{recursive:true});const b=await worldBrowser({port:9451,width:1250,height:630})
try{
 await b.command('Page.navigate',{url:base+'/?entrance=1'})
 await b.waitFor(`document.querySelector('canvas')?.dataset.phase==='perched'`)
 const performance=await b.evaluate(`({navigation:performance.getEntriesByType('navigation')[0].toJSON(),resources:performance.getEntriesByType('resource').map(e=>({name:new URL(e.name).pathname,bytes:e.transferSize,duration:e.duration})),heap:performance.memory?.usedJSHeapSize})`)
 for(const route of ['/?entrance=1','/world-preview?entrance=1&autonomy=1']){
  if(route.startsWith('/world-preview')){await b.command('Page.navigate',{url:base+route});await b.waitFor(`document.querySelector('canvas')?.dataset.phase`)}
  assert.equal(await b.evaluate(`!!document.querySelector('[data-entrance-review]')`),false)
  assert.equal(await b.evaluate(`!!document.querySelector('canvas').__worldPreview`),false)
  assert.equal(await b.evaluate(`performance.getEntriesByType('resource').some(e=>e.name.includes('/expression/')||e.name.includes('dock-entrance'))`),false)
 }
 assert.deepEqual(b.errors,[]);assert.deepEqual(b.failures,[])
 writeFileSync(out+'/production.json',JSON.stringify({gating:true,performance,errors:b.errors,failures:b.failures},null,2))
 console.log(JSON.stringify({productionGating:true,resources:performance.resources.length,spriteRequests:performance.resources.filter(e=>e.name.includes('sprite-world')).length,errors:b.errors,failures:b.failures}))
}finally{await b.close()}
