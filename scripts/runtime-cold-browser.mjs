import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { worldBrowser } from './world-browser-session.mjs'

// Alternating untouched/current production servers reduce machine-load drift.
const baseline=process.argv[2],current=process.argv[3]
if(!baseline||!current)throw Error('Usage: runtime-cold-browser.mjs <baseline URL> <current URL>')
const out=join(process.env.WORLD_ARTIFACT_DIR||'.screenshots/world-preview','runtime-cold')
mkdirSync(out,{recursive:true})
const results=[]
for(const label of ['baseline','current','current','baseline','current','baseline']) {
 const b=await worldBrowser(),result={label}
 try {
   await b.command('Page.addScriptToEvaluateOnNewDocument',{source:`(()=>{
     const r=window.__cold={decodes:0,fetches:0,first:null,coherent:null};
     const decode=HTMLImageElement.prototype.decode;HTMLImageElement.prototype.decode=function(){return decode.call(this).then(v=>{r.decodes++;return v})};
     const fetch=window.fetch;window.fetch=function(...a){if(String(a[0]).includes('/sprite-world/'))r.fetches++;return fetch.apply(this,a)};
     const clear=CanvasRenderingContext2D.prototype.clearRect;CanvasRenderingContext2D.prototype.clearRect=function(...a){
       const c=this.canvas;if(c.hasAttribute?.('data-world-audio-interaction')&&c.width>0){
         r.first??=performance.now();if(c.dataset.revealing==='false')r.coherent??=performance.now()
       }return clear.apply(this,a)
     };
   })()`})
   await b.command('Page.navigate',{url:(label==='baseline'?baseline:current)+'/'})
   await b.waitFor('window.__cold?.coherent>0',30000)
   Object.assign(result,await b.evaluate('window.__cold'))
   result.errors=b.errors;result.failures=b.failures
 }catch(error){result.error=String(error.stack||error);process.exitCode=1}
 finally{results.push(result);await b.close()}
}
writeFileSync(join(out,'results.json'),JSON.stringify(results,null,2)+'\n')
console.log(JSON.stringify(results,null,2))
