import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {worldBrowser} from './world-browser-session.mjs'
const base=process.argv[2]||'http://127.0.0.1:3041',out='.screenshots/world-preview/dock-welcome'
mkdirSync(out,{recursive:true})
const b=await worldBrowser({port:9454,width:1250,height:900}),results=[]
const api=`document.querySelector('canvas').__worldPreview`,snap=`${api}.inspectEntrance()`
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
async function navigate(width=1250,height=900,dpr=1){
 await b.command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:dpr,mobile:false})
 await b.command('Page.navigate',{url:base+'/world-preview?entrance=1&autonomy=1&seed=7'})
 await b.waitFor(`${api}?.inspectEntrance`,30000)
 await b.evaluate(`${api}.loaded`)
 await b.waitFor(`${snap}?.phase`,30000)
}
async function phase(name){await b.waitFor(`${snap}.phase==='${name}'`,18000)}
async function clean(){const s=await b.evaluate(snap);assert.equal(s.phase,'autonomous');assert.equal(s.root,null);assert.equal(s.handoffs,1);assert.equal(s.world.scale,.5);assert.equal(s.world.platform,'ground');return s}
try{
 await b.command('Page.addScriptToEvaluateOnNewDocument',{source:`sessionStorage.clear();localStorage.clear()`})
 // Actual native clips, DOM registration and planner handoff, in real time.
 for(const scene of ['coastal','alpine'])for(const dir of [-1,1]){
  await navigate()
  await b.evaluate(`${api}.skipEntrance();${api}.setScene('${scene}')`)
  await b.waitFor(`document.querySelector('canvas').dataset.scene==='${scene}'&&!document.querySelector('canvas').dataset.destination`)
  assert.ok(await b.evaluate(`${api}.replayEntrance({direction:${dir},fixture:true,posture:'${dir<0?'sit':'sleep'}'})`))
  const samples=[],captured=new Set(),start=Date.now()
  while(Date.now()-start<20000){
   const s=await b.evaluate(snap);samples.push(s)
   const label=s.phase==='greet'&&s.age>1.5?'greet':s.phase==='depthWalk'&&s.age>s.plan.duration*.45?'depth-mid':s.phase==='groundedPet'&&s.age>.5&&s.age<.7?'pet-contact':s.phase==='peek'?'peek':s.phase==='grip'?'grip':s.phase==='autonomous'?'handoff':null
   if(label&&!captured.has(label)){await b.screenshot(`${out}/${scene}-${dir}-${label}.png`);captured.add(label)}
   if(s.phase==='autonomous')break
   await sleep(25)
  }
  const end=await clean();assert.equal(end.reason,'completed');assert.ok(end.petRequested)
  assert.ok(captured.has('pet-contact')&&captured.has('depth-mid')&&captured.has('grip'))
  const walks=samples.filter(s=>s.phase==='depthWalk'),velocities=[]
  for(let i=1;i<walks.length;i++){
   const a=walks[i-1],c=walks[i],dt=c.age-a.age
   if(dt>0)velocities.push(Math.hypot(c.root.x-a.root.x,c.root.y-a.root.y)/dt)
  }
  assert.ok(velocities.length>5&&velocities.every(v=>Math.abs(v-48)<1e-6))
  const history=Object.fromEntries(end.history.map(h=>[h.phase,h.t]));assert.ok(Math.abs(history.depthWalk-history.greet-4.36)<.009)
  const planner=await b.evaluate(`${api}.inspectAutonomy()`);assert.equal(planner.companionInteractions.length,1);assert.ok(planner.cooldowns.social>117)
  results.push({scene,dir,end,velocity:[Math.min(...velocities),Math.max(...velocities)],planner,captured:[...captured]})
 }
 for(const [w,h,dpr]of [[981,1098,1.8],[1250,630,1],[390,700,2],[1400,520,1],[800,360,1],[320,700,1],[374,700,1],[667,700,1]]){
  await navigate(w,h,dpr);await phase('autonomous');const s=await clean()
  await b.screenshot(`${out}/viewport-${w}-${h}.png`)
  if(h<=520)assert.match(s.reason,/gap|outside|corridor/)
  else if(!s.plan)assert.match(s.reason,/corridor|outside/,'uncertified layouts explicitly decline')
  else assert.equal(s.plan.ok,true)
  results.push({viewport:[w,h,dpr],end:s})
 }
 // Every explicit phase yields immediately to a real user pointer destination.
 await navigate()
 for(const p of ['waitingForDock','gripReveal','grip','peek','pull','hoist','recover','climbEndpoint','dockSettle','greet','depthWalk','groundSettle','groundedPet']){
  await b.evaluate(`${api}.replayEntrance({direction:-1,fixture:true})`);await phase(p)
  await b.command('Input.dispatchMouseEvent',{type:'mousePressed',x:850,y:790,button:'left',clickCount:1})
  await b.command('Input.dispatchMouseEvent',{type:'mouseReleased',x:850,y:790,button:'left',clickCount:1})
  const s=await clean();assert.equal(s.reason,'interrupted');assert.equal(await b.evaluate(`${api}.inspectBehavior().nav.mode`),'target')
  results.push({interrupted:p,end:s})
 }
 // Lifecycle boundaries, repeated replay, real dock hover, and reduced motion.
 for(const [label,action]of [
  ['pause',`${api}.setPaused(true)`],['editing',`${api}.setEditing(true)`],
  ['hide',`Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'))`],
  ['weather',`${api}.setWeather('rain')`],['theme',`${api}.setTheme(true)`],
  ['skip',`${api}.skipEntrance()`],
 ]){
  await navigate();await phase('greet');await b.evaluate(action);await clean();results.push({lifecycle:label})
 }
 await navigate();await phase('greet')
 await b.command('Input.dispatchMouseEvent',{type:'mouseMoved',x:575,y:857})
 assert.equal(await b.evaluate(`${snap}.phase`),'greet','dock hover remains interactive without moving shell')
 await b.command('Emulation.setDeviceMetricsOverride',{width:390,height:700,deviceScaleFactor:2,mobile:false});await clean()
 await navigate();await phase('depthWalk')
 await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});await phase('autonomous');await clean()
 assert.equal(await b.evaluate(`${api}.replayEntrance()`),false)
 await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]})
 assert.deepEqual(b.errors,[]);assert.deepEqual(b.failures,[])
 writeFileSync(out+'/results.json',JSON.stringify({results,errors:b.errors,failures:b.failures,requests:b.requests.filter(s=>s.includes('sprite-world'))},null,2))
 console.log(JSON.stringify(results.map(r=>r.viewport?{viewport:r.viewport,reason:r.end.reason}:r.interrupted?{interrupted:r.interrupted}:r.lifecycle?{lifecycle:r.lifecycle}:{scene:r.scene,dir:r.dir,velocity:r.velocity,reason:r.end.reason}),null,2))
}catch(error){writeFileSync(out+'/partial-results.json',JSON.stringify(results,null,2));console.error(JSON.stringify({error:String(error),errors:b.errors,failures:b.failures,state:await b.evaluate(`({entrance:${snap},behavior:${api}.inspectBehavior()})`).catch(()=>null)},null,2));throw error}finally{await b.close()}
