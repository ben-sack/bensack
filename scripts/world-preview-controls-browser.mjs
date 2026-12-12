import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {worldBrowser} from './world-browser-session.mjs'
import {PREVIEW_ANIMATIONS} from '../lib/world/preview-config.mjs'
const base=process.argv[2]||'http://127.0.0.1:3041',out='.screenshots/world-preview/controls'
mkdirSync(out,{recursive:true});const b=await worldBrowser({port:9460,width:1280,height:900}),results=[]
const api=`document.querySelector('canvas').__worldPreview`,state=`${api}.inspectPreview()`
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
async function click(text){await b.evaluate(`(()=>{const b=[...document.querySelectorAll('[data-world-preview-controls] button')].find(b=>b.textContent.trim()===${JSON.stringify(text)});if(!b||b.disabled)throw Error('Unavailable button '+${JSON.stringify(text)});b.click()})()`)}
async function select(selector,value){await b.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.value=${JSON.stringify(String(value))};e.dispatchEvent(new Event('change',{bubbles:true}))})()`)}
async function start(id){
 await select('#preview-animation',id);await click('Play animation')
 await b.waitFor(`!${state}.busy&&${state}.take==='${id}'`,20000)
 const s=await b.evaluate(state)
 assert.match(s.message,/is playing/,'take admitted: '+id+' / '+s.message)
 assert.equal(await b.evaluate('location.search'),'','all takes work without URL flags')
 return s
}
async function stop(){await click('Stop')}
try{
 await b.command('Page.addScriptToEvaluateOnNewDocument',{source:`localStorage.clear();sessionStorage.setItem('sack.world-preview.intro.v1','1')`})
 await b.command('Page.navigate',{url:base+'/dev'})
 await b.waitFor(`${api}?.runPreview&&${state}.ready`,30000)
 const saved=await b.evaluate(`localStorage.getItem('sack.world-preview.scene.v1')`)
 assert.equal(await b.evaluate(`document.querySelectorAll('[aria-label="Dev controls"]').length`),1)
 assert.equal(await b.evaluate(`${state}.autonomy`),false)
 assert.equal(await b.evaluate(`${api}.inspectEntrance().phase`),'autonomous','plain preview waits for Play')
 assert.equal(await b.evaluate(`document.querySelectorAll('#preview-animation option:not([disabled])').length`),30)
 await b.screenshot(out+'/desktop-library.png')
 // Real React controls: welcome, freeze, one native frame, slow rate and resume.
 await start('welcome');await b.waitFor(`${api}.inspectEntrance().phase==='peek'`)
 await click('Pause');assert.equal(await b.evaluate(`document.querySelector('button[aria-label="resume world"]')!==null`),true)
 const before=await b.evaluate(`${api}.inspectEntrance()`);await sleep(180)
 assert.equal((await b.evaluate(`${api}.inspectEntrance()`)).age,before.age)
 await click('Step one frame');const stepped=await b.evaluate(`${api}.inspectEntrance()`)
 assert.ok(Math.abs(stepped.age-before.age-1/120)<1e-8)
 assert.equal(stepped.phase,'peek','frame step retains entrance ownership')
 await b.screenshot(out+'/paused-frame-step.png')
 await select('select[aria-label="Playback speed"]',.5);assert.equal(await b.evaluate(`${state}.rate`),.5)
 await click('Resume');await b.waitFor(`${api}.inspectEntrance().phase==='greet'`)
 assert.equal(await b.evaluate(`${api}.inspectEntrance().handoffs`),0)
 await select('select[aria-label="Playback speed"]',1)
 await b.waitFor(`${api}.inspectEntrance().phase==='autonomous'`,20000)
 assert.equal(await b.evaluate(`${api}.inspectEntrance().petRequested`),true)
 results.push({take:'welcome',pauseRetainsOwner:true,fixedStep:1/120,slowRate:true})
 console.log('PASS welcome, freeze, frame step, slow rate and resume')
 const from=process.argv.find(a=>a.startsWith('--from='))?.slice(7),recipes=from?PREVIEW_ANIMATIONS.slice(PREVIEW_ANIMATIONS.findIndex(r=>r.id===from)):PREVIEW_ANIMATIONS
 for(const recipe of recipes.filter(r=>!r.unavailable&&r.id!=='welcome')){
  const first=await start(recipe.id)
  if(['walk','run','jump'].includes(recipe.id))await b.waitFor(`${api}.inspectBehavior().world.state==='${recipe.id}'`,5000)
  if(['idle','sit','rest','sleep'].includes(recipe.id)){
   const expected={idle:'idle',sit:'groundSitHold',rest:'lieIdle',sleep:'sleep'}[recipe.id]
   await b.waitFor(`${state}.phase==='${expected}'`,16000)
  }else if(recipe.kind==='study'){
   await b.waitFor(`${state}.phase==='${recipe.id}'`,30000)
   assert.equal(await b.evaluate(`${api}.inspectBehavior().world.platform`),'traversal-review')
  }else if(recipe.kind==='traversal'){
   await b.waitFor(`!${api}.inspectBehavior().traversal.active&&${state}.phase==='ready'`,20000)
  }else await b.waitFor(`${state}.complete===true`,recipe.kind==='fetch'||recipe.kind==='homeWelcome'?60000:18000)
  const end=await b.evaluate(state)
  if(['greet','pet','read','sketch','climb','playBow','fetch'].includes(recipe.id))await b.screenshot(`${out}/${recipe.id}.png`)
  results.push({take:recipe.id,first,end})
  console.log('PASS '+recipe.label)
  await stop()
 }
 assert.equal(await b.evaluate(`localStorage.getItem('sack.world-preview.scene.v1')`),saved,'takes and temporary fixtures never rewrite saved scenery')
 // Hidden traversal knobs must not contaminate a later seated study take.
 await select('#preview-animation','cross');await select('select[aria-label="Preview surface height"]',10)
 await b.evaluate(`(()=>{const labels=[...document.querySelectorAll('[data-world-preview-controls] label')];labels.find(l=>l.textContent.includes('Review dark artwork')).querySelector('input').click()})()`)
 await start('read');await b.waitFor(`${state}.phase==='read'`,30000)
 assert.equal(await b.evaluate(`${api}.inspectBehavior().obstacles.find(p=>p.id==='traversal-review').y`),469)
 assert.notEqual(await b.evaluate(`document.querySelector('canvas').getContext('2d').getImageData(0,0,1,1).data[0]`),24)
 await stop();results.push({studyFixtureIndependent:true})
 // Direction and scene controls work without location changes.
 await select('select[aria-label="Preview scene"]','alpine')
 await b.waitFor(`document.querySelector('canvas').dataset.scene==='alpine'&&!document.querySelector('canvas').dataset.destination`)
 await select('select[aria-label="Animation direction"]',-1)
 await start('greet');assert.equal(await b.evaluate(`${api}.inspectBehavior().world.facing`),-1);await stop()
 results.push({scene:'alpine',leftFacing:true})
 // Expand human-readable diagnostics, and restart a seeded runtime in place.
 await b.evaluate(`(()=>{const d=[...document.querySelectorAll('[data-world-preview-controls] details')].find(d=>d.querySelector('summary').textContent==='Inspect current take');d.open=true})()`)
 await click('Refresh details');assert.equal(await b.evaluate(`document.querySelector('[data-world-preview-controls] dl')?.textContent.includes('Frame')`),true)
 await b.evaluate(`(()=>{const d=[...document.querySelectorAll('[data-world-preview-controls] details')].find(d=>d.querySelector('summary').textContent==='Reproducible simulation');d.open=true;const e=document.querySelector('#preview-seed');const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;set.call(e,'17');e.dispatchEvent(new Event('input',{bubbles:true}))})()`)
 await click('Restart world');await b.waitFor(`${api}?.inspectPreview&&${state}.ready&&${state}.seed===17`,30000)
 assert.equal(await b.evaluate('location.search'),'','seed restart needs no URL editing or navigation')
 results.push({seed:17,inPlaceRestart:true})
 // Keyboard collapse restores launcher focus; mobile uses the same controls.
 await b.evaluate(`document.querySelector('#preview-animation').focus()`)
 await b.command('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27})
 await b.waitFor(`!document.querySelector('#world-preview-panel')`)
 assert.match(await b.evaluate('document.activeElement.textContent'),/Preview controls/)
 await b.command('Emulation.setDeviceMetricsOverride',{width:390,height:700,deviceScaleFactor:2,mobile:false})
 await b.command('Page.navigate',{url:base+'/dev'});await b.waitFor(`${api}?.runPreview&&${state}.ready`,30000)
 assert.equal(await b.evaluate(`!!document.querySelector('#world-preview-panel')`),false)
 await click('Preview controlsdev')
 const rect=await b.evaluate(`document.querySelector('#world-preview-panel').getBoundingClientRect().toJSON()`)
 assert.ok(rect.x>=0&&rect.right<=390&&rect.y>=0&&rect.bottom<=620)
 await b.screenshot(out+'/mobile-panel.png')
 await select('#preview-animation','read');assert.equal(await b.evaluate(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Play animation').disabled`),true)
 await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]})
 await select('#preview-animation','greet');await b.waitFor(`document.querySelector('[data-world-preview-controls]').textContent.includes('Reduced motion')`);assert.equal(await b.evaluate(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Play animation').disabled`),true)
 assert.match(await b.evaluate(`document.querySelector('[data-world-preview-controls]').textContent`),/Reduced motion/)
 results.push({mobileFits:true,contactSizeGate:true,reducedMotion:true,keyboard:true})
 assert.deepEqual(b.errors,[]);assert.deepEqual(b.failures,[])
 writeFileSync(out+'/'+(from?'subset-'+from:'results')+'.json',JSON.stringify({results,errors:b.errors,failures:b.failures},null,2));console.log('PASS controls, layout preservation, keyboard, mobile and reduced motion')
}catch(error){await b.screenshot(out+'/failure.png');console.error(JSON.stringify({error:String(error),state:await b.evaluate(state).catch(()=>null),errors:b.errors,failures:b.failures},null,2));throw error}finally{await b.close()}
