import {screenshotDirectory} from './browser/chrome.mjs'
import {worldBrowser} from './world-browser-session.mjs'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'
import assert from 'node:assert/strict'
const base=process.argv[2]||'http://127.0.0.1:3021',out=screenshotDirectory('supported')
mkdirSync(out,{recursive:true})
const b=await worldBrowser({dpr:2}),{command,evaluate,waitFor}=b
const api=`document.querySelector('canvas[data-phase]')?.__worldPreview`,state=`${api}.inspectBehavior()`
const ready=`${api}&&document.querySelector('canvas[data-phase]').dataset.phase&&document.querySelector('canvas[data-phase]').dataset.phase!=='waitingForAssets'`
try{
 await command('Page.addScriptToEvaluateOnNewDocument',{source:`(()=>{
  window.__supported={images:{},samples:[],enabled:false};
  const draw=CanvasRenderingContext2D.prototype.drawImage;
  CanvasRenderingContext2D.prototype.drawImage=function(image,...args){const result=draw.call(this,image,...args),src=image?.src||'';
   if(__supported.enabled&&/mantle-(up|down)\\//.test(src))queueMicrotask(()=>{
    const c=this.canvas,s=c.__worldPreview?.inspectBehavior();if(!s?.traversal.active)return;
    const key=(src.includes('mantle-down')?'down':'up')+'-'+s.traversal.frame;
    __supported.samples.push(s);
    if(!__supported.images[key]){const crop=document.createElement('canvas'),dpr=c.width/innerWidth;crop.width=520;crop.height=360;
     const g=crop.getContext('2d');g.fillStyle=getComputedStyle(document.body).backgroundColor;g.fillRect(0,0,520,360);g.drawImage(c,(innerWidth/2-130)*dpr,(innerHeight*.88-140)*dpr,260*dpr,180*dpr,0,0,520,360);__supported.images[key]=crop.toDataURL()}
   });return result};
 })()`})
 await command('Page.navigate',{url:base+'/world-preview?behaviors=1&supported=1'});await waitFor(ready)
 await waitFor(`!!document.querySelector('[aria-label="traversal review"]')`)
 const saved=await evaluate(`localStorage.getItem('sack.world-preview.scene.v1')`),results=[]
 const reliabilityOnly=process.argv.includes('--reliability-only'),cases=[]
 for(const kind of ['boulder','driftwood'])for(const dir of [-1,1])for(const dark of [false,true])cases.push({kind,dir,dark,height:21,mirror:false})
 if(!process.argv.includes('--probe')&&!process.argv.includes('--calibration'))for(const height of [21,21.5])for(const kind of ['boulder','driftwood'])for(const dir of [-1,1])cases.push({kind,dir,height,mirror:true,dark:dir<0})
 for(const options of reliabilityOnly?[]:cases){
  await evaluate(`window.__supported={images:{},samples:[],enabled:true}`)
  assert.equal(await evaluate(`${api}.reviewTraversal(${JSON.stringify(options)})`),true)
  if(process.argv.includes('--calibration')){await evaluate(`${api}.setPaused(true)`);const support=await evaluate(`${api}.inspectTraversalSupport()`);console.log(JSON.stringify({options,support}));results.push({options,support});continue}
  await waitFor(`!${state}.nav.goal&&!${state}.traversal.active`,16000)
  const capture=await evaluate(`({...__supported,state:${state}})`)
  const kinds=[...new Set(capture.samples.map(s=>s.traversal.kind))]
  for(const sample of capture.samples){assert.equal(sample.world.platform,undefined);assert.equal(sample.world.vy,0);assert.equal(sample.world.state,'idle')}
  assert.equal(await evaluate('scrollY'),0,'review never scrolls')
  results.push({options,kinds,last:capture.state,calibrations:capture.samples.filter((s,i,a)=>i===0||s.traversal.kind!==a[i-1].traversal.kind).map(s=>({kind:s.traversal.kind,calibration:s.traversal.calibration}))})
  const prefix=Object.entries(options).map(([k,v])=>k+'-'+v).join('_')
  for(const [name,data] of Object.entries(capture.images))writeFileSync(join(out,prefix+'_'+name+'.png'),Buffer.from(data.split(',')[1],'base64'))
  console.log(JSON.stringify(results.at(-1)))
  if(!process.argv.includes('--probe'))assert.deepEqual(kinds,['up','down'])
  assert.equal(await evaluate(`localStorage.getItem('sack.world-preview.scene.v1')`),saved,'fixtures never persist')
 }
 const reliability={}
 if(!process.argv.includes('--probe')&&!process.argv.includes('--calibration')){
  const prepare=async(options={})=>assert.equal(await evaluate(`${api}.reviewTraversal(${JSON.stringify({kind:'boulder',height:21,dir:1,mode:'down',...options})})`),true)
  for(const event of ['pause','reset','viewport','visibility','motion']){
   await prepare();await waitFor(`${state}.traversal.kind==='down'`)
   if(event==='pause')await evaluate(`${api}.setPaused(true)`)
   if(event==='reset')await evaluate(`${api}.clearTraversalReview()`)
   if(event==='viewport')await command('Emulation.setDeviceMetricsOverride',{width:1024,height:768,deviceScaleFactor:2,mobile:false})
   if(event==='visibility')await evaluate(`Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'))`)
   if(event==='motion')await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]})
   await waitFor(`!${state}.traversal.active`);reliability[event]=true
   if(event==='pause')await b.screenshot(join(out,'interrupted-descent.png'))
   if(event==='motion'){assert.equal(await evaluate(`${api}.reviewTraversal({height:21})`),false);await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]})}
   if(event==='visibility')await evaluate(`delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))`)
   if(event==='viewport')await command('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:2,mobile:false})
  }
  await prepare();await waitFor(`${state}.traversal.active`)
  assert.equal(await evaluate(`${api}.requestAction('playBow')`),false,'Andy action cannot steal a supported human action')
  await evaluate(`${api}.clearTraversalReview()`);await waitFor(`${state}.world.platform==='ground'`)
  const point=await evaluate(`({x:innerWidth/2-450+560,y:innerHeight*.88-10})`)
  for(const type of ['mousePressed','mouseReleased'])await command('Input.dispatchMouseEvent',{type,button:'left',clickCount:1,...point})
  await waitFor(`!${state}.nav.goal&&${state}.world.state==='idle'&&['idle','wag'].includes(${state}.dog.state)`)
  assert.equal(await evaluate(`${api}.requestAction('dogStretch',{facing:1})`),true);await waitFor(`${state}.action.owner===null`,10000);reliability.andyOwnership=true
  for(const height of [20.5,30]){
   const completed=await evaluate(`${state}.traversal.completed`);await prepare({mode:'cross',height});await waitFor(`${state}.world.state==='jump'`)
   if(height===30)await b.screenshot(join(out,'oversized-fallback.png'))
   await waitFor(`!${state}.nav.goal&&${state}.world.platform==='ground'`)
   assert.equal(await evaluate(`${state}.traversal.completed`),completed);reliability['fallback'+height]=true
  }
  // New world instance and no browser cache: exercise optional dark-sheet failure/retry.
  await command('Network.setCacheDisabled',{cacheDisabled:true});await b.reload();await waitFor(ready)
  await command('Fetch.enable',{patterns:[{urlPattern:'*/sprite-world/mantle-down/atlas.png'}]})
  let unblock
  const held=new Promise(resolve=>{unblock=resolve})
  const removeHeld=b.onEvent(m=>{if(m.method==='Fetch.requestPaused')unblock(m.params.requestId)})
  await evaluate(`void (window.__fixturePending=${api}.reviewTraversal({kind:'boulder',height:21}))`)
  const requestId=await Promise.race([held,sleep(10000).then(()=>{throw Error('No held atlas request')})])
  await evaluate(`${api}.cancelAction()`);await command('Fetch.continueRequest',{requestId})
  assert.equal(await evaluate('window.__fixturePending'),false,'newer user intent cancels pending fixture publication')
  assert.equal(await evaluate(`${state}.obstacles.some(p=>p.id==='traversal-review')`),false)
  await command('Fetch.disable');removeHeld();reliability.pendingIntent=true
  await b.reload();await waitFor(ready)
  await command('Fetch.enable',{patterns:[{urlPattern:'*/sprite-world/mantle-down/atlas.png'}]})
  const removePair=b.onEvent(m=>{if(m.method==='Fetch.requestPaused')command('Fetch.failRequest',{requestId:m.params.requestId,errorReason:'Failed'})})
  assert.equal(await evaluate(`${api}.reviewTraversal({kind:'boulder',height:21})`),false)
  await command('Fetch.disable');removePair()
  await prepare({mode:'up'});await waitFor(`!${state}.traversal.active&&${state}.world.platform==='traversal-review'`);reliability.optionalPairRetry=true

  await command('Fetch.enable',{patterns:[{urlPattern:'*/sprite-world/mantle-down/atlas-dark.png'}]})
  let fail=true
  const remove=b.onEvent(m=>{if(m.method==='Fetch.requestPaused')command(fail?'Fetch.failRequest':'Fetch.continueRequest',{requestId:m.params.requestId,...(fail?{errorReason:'Failed'}:{})})})
  assert.equal(await evaluate(`${api}.reviewTraversal({kind:'boulder',height:21,dark:true})`),false)
  assert.equal(await evaluate(`${state}.traversal.active`),false)
  fail=false;await prepare({dark:true});await waitFor(`${state}.traversal.kind==='down'`)
  await command('Fetch.disable');remove();reliability.optionalRetry=true
  await evaluate(`${api}.clearTraversalReview()`)
  await prepare();await waitFor(`${state}.traversal.active`);await evaluate(`${api}.setScene('alpine')`)
  await waitFor(`!${state}.traversal.active&&!${state}.obstacles.some(p=>p.id==='traversal-review')`);reliability.sceneChange=true
  // Review query flags never expose fixture controls on Home. Supported sheets remain scene-aware.
  const mark=b.requests.length
  await command('Page.navigate',{url:base+'/?supported=1&traversal=1&behaviors=1'});await waitFor(ready)
  assert.equal(await evaluate(`!!document.querySelector('[aria-label="traversal review"],[aria-label="behavior review"]')`),false)
  assert.equal(b.requests.slice(mark).some(url=>/sprite-world\/mantle-/.test(url)),false)
  reliability.homeGate=true
  console.log(JSON.stringify({reliability}))
 }
 await b.screenshot(join(out,reliabilityOnly?'home-gate.png':'world-review.png'))
 assert.deepEqual(b.errors,[]);assert.deepEqual(b.failures,[])
 writeFileSync(join(out,reliabilityOnly?'reliability-results.json':'results.json'),JSON.stringify({results,reliability,errors:b.errors,failures:b.failures},null,2))
}finally{await b.close()}
