import {screenshotDirectory} from './browser/chrome.mjs'
import {selectHomeScene} from './browser/home-scene.mjs'
import {worldBrowser} from './world-browser-session.mjs'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
const base=process.argv[2]||'http://127.0.0.1:3022',out=screenshotDirectory('home-traversal')
mkdirSync(out,{recursive:true})
const b=await worldBrowser({dpr:2}),{command,evaluate,waitFor}=b
const canvas=`document.querySelector('canvas[data-phase]')`,data=`${canvas}.dataset`
try{
 await command('Page.addScriptToEvaluateOnNewDocument',{source:`(()=>{
  window.__homeClips={};const draw=CanvasRenderingContext2D.prototype.drawImage;
  CanvasRenderingContext2D.prototype.drawImage=function(im,...args){const src=im?.src||'',kind=src.includes('/mantle-up/')?'up':src.includes('/mantle-down/')?'down':null;
   if(src.includes('/graphite/')){const t=this.getTransform(),r=this.canvas.getBoundingClientRect();window.__homeHuman={x:t.e/2-r.width/2+450,y:t.f/2-(r.height*.88-490)}}
   if(kind){const dir=this.getTransform().a<0?-1:1,key=kind+'-'+dir;(__homeClips[key]??=new Set()).add(args[0]+':'+args[1])}
   return draw.call(this,im,...args)};
 })()`})
 await command('Page.navigate',{url:base+'/'})
 // Allow for the complete first-visit welcome before ordinary life begins.
 await waitFor(`${canvas}&&${data}.phase==='autonomous'`,60000)
 assert.equal(await evaluate(`${data}.scene`),'coastal','normal default scenery retained')
 assert.equal(await evaluate(`!!document.querySelector('[aria-label="traversal review"],[aria-label="behavior review"]')`),false)
 assert.equal(await evaluate(`'__worldPreview' in ${canvas}`),false)
 assert.ok(b.requests.some(url=>url.includes('/sprite-world/mantle-')),'live engine loads supported artwork for intentional stock-log visits')
 const original=await evaluate(`JSON.parse(localStorage.getItem('sack.world-preview.scene.v1')).scenes`)
 const click=async text=>evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.getClientRects().length&&(b.textContent.trim()===${JSON.stringify(text)}||b.getAttribute('aria-label')===${JSON.stringify(text)})).click()`)
 await evaluate(selectHomeScene('alpine'))
 await waitFor(`${data}.scene==='alpine'&&!${data}.destination&&${data}.phase==='autonomous'`)
 assert.ok(b.requests.some(url=>url.includes('/sprite-world/mantle-up/atlas.png')))
 assert.ok(b.requests.some(url=>url.includes('/sprite-world/mantle-down/atlas.png')))
 for(const x of [860,500]){
  const point=await evaluate(`(()=>{const r=${canvas}.getBoundingClientRect();return {x:r.x+r.width/2-450+${x},y:r.y+r.height*.88+12}})()`)
  for(const type of ['mousePressed','mouseReleased'])await command('Input.dispatchMouseEvent',{type,button:'left',clickCount:1,...point})
  const dir=x===860?1:-1
  await waitFor(`window.__homeHuman&&__homeHuman.x${dir>0?'>840':'<510'}&&Math.abs(__homeHuman.y-490)<.1&&${data}.traversing!=='true'`,20000)
  await b.screenshot(join(out,'normal-alpine-'+dir+'.png'))
 }
 assert.deepEqual(await evaluate(`JSON.parse(localStorage.getItem('sack.world-preview.scene.v1')).scenes`),original,'normal scenery sizes/positions and saved scenes unchanged')
 assert.equal(await evaluate('scrollY'),0)
 assert.equal(await evaluate('document.documentElement.style.colorScheme'),'light')
 const clips=await evaluate(`Object.fromEntries(Object.entries(__homeClips).map(([key,frames])=>[key,[...frames]]))`)
 await b.reload();await waitFor(`${canvas}&&${data}.scene==='alpine'&&${data}.phase==='autonomous'`)
 assert.equal(await evaluate(`!!document.querySelector('[aria-label="traversal review"],[aria-label="behavior review"]')`),false)
 assert.deepEqual(b.errors,[]);assert.deepEqual(b.failures,[])
 const result={homepage:true,normalScenery:true,noReviewControls:true,unchangedSavedScenes:true,clips,errors:b.errors,failures:b.failures}
 writeFileSync(join(out,'results.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result))
}finally{await b.close()}
