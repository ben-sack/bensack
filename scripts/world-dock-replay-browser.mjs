import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {worldBrowser} from './world-browser-session.mjs'
const base=process.argv[2]||'http://127.0.0.1:3041',out='.screenshots/world-preview/dock-welcome/replay-fix'
mkdirSync(out,{recursive:true});const b=await worldBrowser({port:9458,width:981,height:1098,dpr:1.8}),api=`document.querySelector('canvas').__worldPreview`,snap=`${api}.inspectEntrance()`,results=[]
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
async function load(){await b.command('Page.navigate',{url:base+'/world-preview?entrance=1&seed=7'});await b.waitFor(`${api}?.inspectEntrance`,30000);await b.evaluate(`${api}.loaded`)}
async function finish(){await b.waitFor(`${snap}.phase==='autonomous'`,30000);const s=await b.evaluate(snap);assert.equal(s.reason,'completed');assert.equal(s.handoffs,1);assert.equal(s.petRequested,true);assert.equal(s.world.scale,.5);return s}
try{
 await b.command('Page.addScriptToEvaluateOnNewDocument',{source:`sessionStorage.setItem('sack.world-preview.intro.v1','1');localStorage.clear()`})
 await load()
 for(const phase of ['grip','peek','greet','depthWalk','groundedPet']){
  await b.waitFor(`${snap}.phase==='${phase}'${phase==='greet'?`&&${snap}.age>1.5`:''}`,20000)
  await b.screenshot(`${out}/actual-viewport-${phase}.png`)
 }
 results.push({actualReportedViewport:await finish()})
 assert.equal(await b.evaluate(`!!document.querySelector('[data-entrance-review] details')`),false)
 assert.ok(await b.evaluate(`document.querySelector('[data-entrance-review]').getBoundingClientRect().top>innerHeight*.5`))
 assert.equal(await b.evaluate(`sessionStorage.getItem('sack.world-preview.intro.v1')`),'1')
 // Reload the explicitly requested preview, including a previously visited Home.
 await load();await b.waitFor(`${snap}.phase==='greet'`,20000);await b.evaluate(`${api}.skipEntrance()`)
 assert.equal(await b.evaluate(`${snap}.reason`),'skipped')
 // Let real pointer navigation and real companion follow move Andy far away.
 await b.command('Input.dispatchMouseEvent',{type:'mousePressed',x:840,y:966,button:'left',clickCount:1})
 await b.command('Input.dispatchMouseEvent',{type:'mouseReleased',x:840,y:966,button:'left',clickCount:1})
 await b.evaluate(`${api}.advanceAutonomy(10)`)
 const before=await b.evaluate(`${api}.inspectBehavior()`);assert.ok(before.dog.x>600)
 await b.evaluate(`${api}.replayEntrance()`)
 await b.waitFor(`${snap}.phase==='groundApproach'`,20000)
 await b.screenshot(`${out}/distant-andy-approach.png`)
 let previous=null,velocities=[]
 while(true){
  const s=await b.evaluate(snap)
  if(s.phase!=='groundApproach')break
  const pose=await b.evaluate(`${api}.inspectBehavior()`)
  if(previous&&pose.world.state==='walk'&&previous.pose.world.state==='walk'){
   const dt=s.total-previous.s.total,dx=Math.abs(pose.world.x-previous.pose.world.x)
   if(dt>0&&dx>0)velocities.push(dx/dt)
  }
  previous={s,pose};await sleep(25)
 }
 const distant=await finish();assert.ok(velocities.length>10);assert.ok(velocities.every(v=>Math.abs(v-48)<1e-6))
 results.push({realCompanionBeforeReplay:before.dog,distant,groundApproachVelocity:[Math.min(...velocities),Math.max(...velocities)]})
 // Immediate replay is usable while Andy is finishing her previous wag.
 await b.evaluate(`${api}.replayEntrance()`);await b.waitFor(`${snap}.phase==='greet'`,20000);await b.evaluate(`${api}.skipEntrance()`)
 assert.equal(await b.evaluate(`${snap}.handoffs`),1)
 assert.deepEqual(b.errors,[]);assert.deepEqual(b.failures,[])
 writeFileSync(`${out}/results.json`,JSON.stringify({results,errors:b.errors,failures:b.failures},null,2));console.log(JSON.stringify({actualViewport:true,visitedSessionReplay:true,distantCompanion:true,groundApproachVelocity:[Math.min(...velocities),Math.max(...velocities)],errors:b.errors,failures:b.failures}))
}catch(error){console.error(JSON.stringify({error:String(error),state:await b.evaluate(snap).catch(()=>null),errors:b.errors,failures:b.failures},null,2));throw error}finally{await b.close()}
