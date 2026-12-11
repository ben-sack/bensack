import assert from 'node:assert/strict'
import {writeFileSync,mkdirSync} from 'node:fs'
import {worldBrowser} from './world-browser-session.mjs'
const base=process.argv[2]||'http://127.0.0.1:3041',out='.screenshots/world-preview/dock-welcome'
mkdirSync(out,{recursive:true})
const b=await worldBrowser({port:9455,width:1250,height:900}),results=[]
const api=`document.querySelector('canvas').__worldPreview`,snap=`${api}.inspectEntrance()`
async function nav(){await b.command('Page.navigate',{url:base+'/world-preview?entrance=1&seed=7'});await b.waitFor(`${api}?.inspectEntrance`,30000);await b.evaluate(`${api}.loaded`)}
async function done(){await b.waitFor(`${snap}?.phase==='autonomous'`,35000);const s=await b.evaluate(snap);assert.equal(s.handoffs,1);assert.equal(s.root,null);assert.equal(s.world.platform,'ground');return s}
try{
 const {identifier}=await b.command('Page.addScriptToEvaluateOnNewDocument',{source:`sessionStorage.clear();localStorage.clear()`})
 await nav();const first=await done();assert.equal(first.reason,'completed')
 await b.command('Page.removeScriptToEvaluateOnNewDocument',{identifier})
 await nav();assert.equal((await done()).reason,'completed')
 const key=await b.evaluate(`sessionStorage.getItem('sack.world-preview.intro.v1')`)
 await b.evaluate(`${api}.replayEntrance()`);await b.waitFor(`${snap}.phase==='greet'`);await b.evaluate(`${api}.skipEntrance()`);await done()
 assert.equal(await b.evaluate(`sessionStorage.getItem('sack.world-preview.intro.v1')`),key)
 results.push({session:'explicit preview reloads replay; Home session claim remains isolated'})
 // The actual dock remains usable with keyboard, pointer, magnification and routing.
 await b.evaluate(`${api}.replayEntrance()`);await b.waitFor(`${snap}.phase==='greet'`)
 await b.evaluate(`document.querySelector('#footer button[aria-label="Work"]').focus()`)
 await b.command('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,text:'\r',unmodifiedText:'\r'})
 await b.command('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13})
 await b.waitFor(`location.pathname==='/work'`)
 assert.equal(await b.evaluate(`!!document.querySelector('canvas[data-phase]')`),false)
 results.push({navigation:'keyboard Work link disposes welcome'})
 await nav();await done();await b.evaluate(`${api}.replayEntrance()`);await b.waitFor(`${snap}.phase==='greet'`)
 await b.evaluate(`document.querySelector('#footer').style.opacity='0'`)
 assert.match((await done()).reason,/geometry/);results.push({dock:'hidden/moving shell aborts'})
 await nav();await done();await b.evaluate(`document.querySelector('#footer').removeAttribute('data-world-dock');${api}.replayEntrance()`)
 assert.match((await done()).reason,/timeout/);results.push({dock:'missing shell lookup times out'})
 // Decode failures are handled locally; no unhandled rejection or page error.
 await b.command('Network.setBlockedURLs',{urls:['*sprite-world/expression/*']})
 await nav();assert.match((await done()).reason,/artwork unavailable/);await b.command('Network.setBlockedURLs',{urls:[]});results.push({decode:'blocked expression safely declines'})
 // Delayed completion cannot reacquire ownership after a real input skip.
 await b.command('Fetch.enable',{patterns:[{urlPattern:'*sprite-world/expression/*',requestStage:'Request'}]})
 const held=[];const unsubscribe=b.onEvent(m=>{if(m.method==='Fetch.requestPaused')held.push(m.params.requestId)})
 await nav();await b.waitFor(`${snap}.phase==='waitingForDock'`)
 for(let i=0;i<40&&!held.length;i++)await new Promise(r=>setTimeout(r,25))
 assert.ok(held.length);await b.evaluate(`${api}.skipEntrance()`)
 for(const requestId of held)await b.command('Fetch.continueRequest',{requestId})
 await b.command('Fetch.disable');unsubscribe();await new Promise(r=>setTimeout(r,200));assert.equal((await done()).reason,'skipped');results.push({decode:'late completion remains cancelled'})
 // Storage denial uses the same module/session fallback without crashing.
 const blocked=await b.command('Page.addScriptToEvaluateOnNewDocument',{source:`Storage.prototype.getItem=function(){throw Error('blocked')};Storage.prototype.setItem=function(){throw Error('blocked')}`})
 await nav();assert.equal((await done()).reason,'completed');await b.command('Page.removeScriptToEvaluateOnNewDocument',{identifier:blocked.identifier});results.push({storage:'blocked storage completes with in-memory claim'})
 // A customized obstruction is retained, and the review declines its corridor.
 await nav();await done();await b.evaluate(`${api}.addObject('boulder')`)
 const obstacles=await b.evaluate(`${api}.inspectBehavior().obstacles`)
 const index=Math.max(...obstacles.map(o=>Number(o.id.split('-').at(-1))))
 await b.evaluate(`${api}.updateObject('rocks:${index}',{x:450,size:55})`)
 const saved=await b.evaluate(`localStorage.getItem('sack.world-preview.scene.v1')`)
 await b.evaluate(`${api}.replayEntrance({direction:-1,fixture:true})`)
 const blockedRoute=await done();assert.match(blockedRoute.reason,/corridor/);assert.equal(await b.evaluate(`localStorage.getItem('sack.world-preview.scene.v1')`),saved);results.push({customScenery:blockedRoute.reason})
 assert.deepEqual(b.errors,[]);assert.deepEqual(b.failures,[])
 writeFileSync(out+'/lifecycle.json',JSON.stringify({results,errors:b.errors,failures:b.failures},null,2));console.log(JSON.stringify(results,null,2))
}catch(e){console.error(JSON.stringify({results,error:String(e),errors:b.errors,failures:b.failures,state:await b.evaluate(snap).catch(()=>null)},null,2));throw e}finally{await b.close()}
