import {screenshotDirectory} from './browser/chrome.mjs'
import assert from 'node:assert/strict'
import {writeFileSync,mkdirSync} from 'node:fs'
import {worldBrowser} from './world-browser-session.mjs'
const base=process.argv[2]||'http://127.0.0.1:3020',out=screenshotDirectory('living-v2')
mkdirSync(out,{recursive:true})
const b=await worldBrowser(),results=[]
try{
 await b.command('Page.addScriptToEvaluateOnNewDocument',{source:`sessionStorage.setItem('sack.world-preview.intro.v1','1');localStorage.clear()`})
 for(const scene of ['coastal','alpine']){
   await b.command('Page.navigate',{url:base+'/world-preview?autonomy=1&seed=7'})
   await b.waitFor(`document.querySelector('canvas')?.__worldPreview?.inspectAutonomy&&document.querySelector('canvas').dataset.phase==='autonomous'`,25000)
   await b.evaluate(`document.querySelector('canvas').__worldPreview.setScene('${scene}')`)
   await b.waitFor(`document.querySelector('canvas').dataset.scene==='${scene}'&&!document.querySelector('canvas').dataset.destination`)
   const saved=await b.evaluate(`localStorage.getItem('sack.world-preview.scene.v1')`)
   for(const seconds of [1,60,180,360]){
     const result=await b.evaluate(`document.querySelector('canvas').__worldPreview.advanceAutonomy(${seconds})`)
     results.push({scene,...result})
     await b.screenshot(out+'/'+scene+'-'+seconds+'.png')
   }
   assert.equal(await b.evaluate(`localStorage.getItem('sack.world-preview.scene.v1')`),saved,'autonomy does not rewrite customized scenery')
   assert.ok(await b.evaluate(`document.querySelector('canvas').__worldPreview.reviewIntention('read')`),'eligible elevated reading')
   await b.evaluate(`document.querySelector('canvas').__worldPreview.advanceAutonomy(25)`)
   let pose=await b.evaluate(`document.querySelector('canvas').__worldPreview.inspectBehavior()`)
   assert.equal(pose.world.platform.startsWith('natural-rock'),true);assert.equal(await b.evaluate(`document.querySelector('canvas').__worldPreview.inspectAutonomy().activity`),'read')
   await b.screenshot(out+'/'+scene+'-read.png')
   const seatX=pose.world.x
   assert.ok(await b.evaluate(`document.querySelector('canvas').__worldPreview.reviewIntention('sketch')`))
   await b.evaluate(`document.querySelector('canvas').__worldPreview.advanceAutonomy(2)`)
   pose=await b.evaluate(`document.querySelector('canvas').__worldPreview.inspectBehavior()`)
   assert.equal(pose.world.x,seatX,'compatible seated activity does not relocate')
   assert.equal(await b.evaluate(`document.querySelector('canvas').__worldPreview.inspectAutonomy().activity`),'sketch')
   await b.screenshot(out+'/'+scene+'-sketch.png')
   // Freeze and sample in one browser turn; separate CDP round trips allow a
   // legitimate animation frame between the old sample and the pause call.
   const {time:before,intention}=await b.evaluate(`(()=>{const api=document.querySelector('canvas').__worldPreview;api.setPaused(true);return api.inspectAutonomy()})()`)
   await new Promise(r=>setTimeout(r,150))
   const after=await b.evaluate(`document.querySelector('canvas').__worldPreview.inspectAutonomy().time`)
   assert.equal(before,after,'pause freezes simulation')
   assert.equal(await b.evaluate(`document.querySelector('canvas').__worldPreview.inspectAutonomy().intention`),intention,'pause preserves the current intention')
   await b.evaluate(`document.querySelector('canvas').__worldPreview.setPaused(false)`)
   await b.evaluate(`Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'))`)
   const hiddenTime=await b.evaluate(`document.querySelector('canvas').__worldPreview.inspectAutonomy().time`)
   await new Promise(r=>setTimeout(r,100))
   assert.equal(await b.evaluate(`document.querySelector('canvas').__worldPreview.inspectAutonomy().time`),hiddenTime,'visibility suspension freezes simulation')
   await b.evaluate(`delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))`)
   await b.command('Input.dispatchMouseEvent',{type:'mousePressed',x:370,y:792,button:'left',clickCount:1})
   await b.command('Input.dispatchMouseEvent',{type:'mouseReleased',x:370,y:792,button:'left',clickCount:1})
   pose=await b.evaluate(`document.querySelector('canvas').__worldPreview.inspectBehavior()`)
   assert.equal(pose.nav.mode,'target','manual click owns navigation')
   await b.evaluate(`document.querySelector('canvas').__worldPreview.advanceAutonomy(2)`)
   assert.equal(await b.evaluate(`document.querySelector('canvas').__worldPreview.inspectAutonomy().intention`),'still','planner honors manual navigation')
   await b.evaluate(`document.querySelector('canvas').__worldPreview.setEditing(true)`)
   assert.equal(await b.evaluate(`document.querySelector('canvas').__worldPreview.inspectAutonomy().intention`),'still')
   await b.evaluate(`document.querySelector('canvas').__worldPreview.setEditing(false)`)
   await b.command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false})
   await b.evaluate(`document.querySelector('canvas').__worldPreview.advanceAutonomy(10)`)
   pose=await b.evaluate(`document.querySelector('canvas').__worldPreview.inspectBehavior()`)
   assert.ok(Number.isFinite(pose.world.x)&&Number.isFinite(pose.world.y))
   await b.screenshot(out+'/'+scene+'-mobile.png')
   await b.command('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false})
   await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]})
   await b.waitFor(`!!document.querySelector('button[aria-label="resume world"]')`)
   assert.equal(await b.evaluate(`document.querySelector('canvas').__worldPreview.advanceAutonomy(1)`),null)
   await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]})
 }
 assert.deepEqual(b.errors,[]);assert.deepEqual(b.failures,[])
 writeFileSync(out+'/browser-report.json',JSON.stringify({results,errors:b.errors,failures:b.failures},null,2))
 console.log(JSON.stringify(results.map(r=>({scene:r.scene,seconds:r.seconds,stationary:r.stationary,intention:r.planner.intention,dwell:r.planner.dwell})),null,2))
}finally{await b.close()}
