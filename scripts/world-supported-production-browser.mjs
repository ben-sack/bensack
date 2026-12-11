import {screenshotDirectory} from './browser/chrome.mjs'
import {worldBrowser} from './world-browser-session.mjs'
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
const base=process.argv[2]||'http://127.0.0.1:3022',out=screenshotDirectory('supported-production')
mkdirSync(out,{recursive:true})
const graphite=JSON.parse(readFileSync('public/sprite-world/graphite/manifest.json'))
const cells=names=>[...new Set(names.flatMap(n=>graphite.animations[n].frames).map(id=>graphite.frames[id].x+':'+graphite.frames[id].y))]
const sitCells=cells(['ledgeDangle']),jumpCells=cells(Object.keys(graphite.animations).filter(n=>/jump|^fall/i.test(n)))
const b=await worldBrowser({dpr:2}),{command,evaluate,waitFor}=b
const canvas=`document.querySelector('canvas[data-phase]')`,data=`${canvas}.dataset`
try{
 await command('Page.addScriptToEvaluateOnNewDocument',{source:`(()=>{
  window.__clips={up:[],down:[],core:[],transforms:{}};const draw=CanvasRenderingContext2D.prototype.drawImage;
  CanvasRenderingContext2D.prototype.drawImage=function(im,...args){const src=im?.src||'',kind=src.includes('/mantle-up/')?'up':src.includes('/mantle-down/')?'down':null;
   if(kind){__clips[kind].push({x:args[0],y:args[1],src});const m=this.getTransform();(__clips.transforms[kind]??=[]).push([m.a,m.d,m.e,m.f])}
   if(src.includes('/graphite/'))__clips.core.push(args[0]+':'+args[1]);
   return draw.call(this,im,...args)};
 })()`})
 await command('Page.navigate',{url:base+'/?supported=1&traversal=1&behaviors=1'})
 await waitFor(`${canvas}&&${data}.phase&&${data}.phase!=='waitingForAssets'`)
 assert.equal(await evaluate(`!!document.querySelector('[aria-label="traversal review"],[aria-label="behavior review"]')`),false)
 assert.equal(b.requests.some(url=>/sprite-world\/mantle-/.test(url)),false)
 await command('Page.navigate',{url:base+'/world-preview?behaviors=1&supported=1'})
 await waitFor(`!!document.querySelector('[aria-label="traversal height"]')&&!!Array.from(document.querySelectorAll('[aria-label="traversal review"] button')).find(b=>b.textContent.trim()==='cross object'&&!b.disabled)`)
 assert.equal(await evaluate(`'__worldPreview' in ${canvas}`),false,'production has no inspector')
 const select=async(label,value)=>evaluate(`(()=>{const s=document.querySelector('select[aria-label="${label}"]');s.value='${value}';s.dispatchEvent(new Event('change',{bubbles:true}))})()`)
 const click=async text=>evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.getClientRects().length&&b.textContent.trim()===${JSON.stringify(text)}).click()`)
 const results=[],seatingResults=[]
 for(const kind of ['boulder','driftwood'])for(const dir of [-1,1])for(const dark of [false,true]){
  await select('traversal height',21);await select('traversal object',kind);await select('traversal direction',dir)
  await evaluate(`(()=>{const e=Array.from(document.querySelectorAll('[aria-label="traversal review"] label')).find(l=>l.textContent.includes('dark artwork')).querySelector('input');if(e.checked!==${dark})e.click()})()`)
  await evaluate(`__clips={up:[],down:[],core:[],transforms:{}}`);await click('cross object')
  await waitFor(`__clips.up.length>0&&__clips.down.length>0&&${data}.traversing==='false'`,15000)
  const clips=await evaluate('__clips')
  for(const k of ['up','down']){
   const cells=new Set(clips[k].map(f=>f.x+':'+f.y));assert.equal(cells.size,7,kind+': '+k+' all seven native frames')
   assert.ok(clips[k].every(f=>f.src.endsWith(dark?'atlas-dark.png':'atlas.png')))
   assert.equal(new Set(clips.transforms[k].map(t=>JSON.stringify(t))).size,1,'fixed surface transform throughout clip')
  }
  assert.equal(await evaluate('document.documentElement.style.colorScheme'),'light','specimen theme never changes site theme')
  await b.screenshot(join(out,kind+'-'+dir+'-'+(dark?'dark':'light')+'.png'))
  results.push({kind,dir,dark,frames:[7,7],fixedOrigin:true});console.log(JSON.stringify(results.at(-1)))
  await evaluate(`__clips={up:[],down:[],core:[],transforms:{}}`);await click('sit on object')
  await waitFor(`__clips.up.length>0&&__clips.core.some(c=>${JSON.stringify(sitCells)}.includes(c))`,15000)
  const seated=await evaluate('__clips')
  assert.equal(new Set(seated.up.map(f=>f.x+':'+f.y)).size,7,'seating completes the supported ascent')
  assert.equal(seated.core.some(c=>jumpCells.includes(c)),false,'seating never draws a jump/fall pose')
  assert.equal(seated.down.length,0,'seating holds the top before leaving')
  await b.screenshot(join(out,'sit-'+kind+'-'+dir+'-'+(dark?'dark':'light')+'.png'))
  seatingResults.push({kind,dir,dark,supportedAscent:true,noJump:true});console.log(JSON.stringify(seatingResults.at(-1)))
 }
 await click('clear fixture')
 assert.deepEqual(b.errors,[]);assert.deepEqual(b.failures,[])
 writeFileSync(join(out,'results.json'),JSON.stringify({results,seatingResults,homepageReviewGate:true,inspectorAbsent:true,errors:b.errors,failures:b.failures},null,2))
}finally{await b.close()}
