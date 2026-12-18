import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {worldBrowser} from './world-browser-session.mjs'
import {screenshotDirectory} from './browser/chrome.mjs'

// Development: the short first-visit welcome (with the Explore gate) is
// interruptible. Explore and a scene click at five moments: the reveal, Andy
// running, Ben climbing out of the dock, his greet, and the pet. Explore hands
// over into the ordinary wind-down; a click lands on the end state (Ben beside
// Andy, facing her), both through the short dissolve, with both characters
// always visible and Ben never left off the ground.
const base=process.argv[2]||'http://127.0.0.1:3000'
const args=['--mute-audio','--enable-unsafe-swiftshader','--use-angle=swiftshader']
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const home=`document.querySelector('canvas[data-world-audio-interaction]')`,api=`${home}.__worldPreview`
const exploreButton=`[...document.querySelectorAll('button')].find(b=>b.textContent==='explore')`
const inspect=`(()=>{const h=${api}.inspectHome();return {phase:h.welcome?.phase,reason:h.welcome?.reason,phases:h.welcome?.phases,visible:h.welcome?.visible,ben:h.ben,andy:h.andy}})()`
const moments=[['revealingScene',0],['andyEntering',.6],['pull',0],['greet',1],['groundedPet',.2]]
const results=[]
for(const action of ['explore','click'])for(const [phase,after] of moments){
  // A fresh browser per run: the welcome plays once per tab session.
  const b=await worldBrowser({consoleErrors:true,args,width:1440,height:900})
  try{
    await b.command('Page.navigate',{url:base+'/'})
    await b.waitFor(`!!(${api})?.inspectHome?.()?.welcome`,120000)
    await b.waitFor(`(${api}.inspectHome().welcome.phases||[]).includes(${JSON.stringify(phase)})`,60000)
    await sleep(after*1000)
    const before=await b.evaluate(inspect)
    if(before.phase==='autonomous'){results.push({action,phase,skipped:'welcome already over'});continue}
    if(action==='explore'){
      await b.waitFor(`!!${exploreButton}&&!${exploreButton}.disabled`,10000)
      await b.evaluate(`${exploreButton}.click()`)
    }else{
      // Open sky well away from both characters and the intro.
      for(const type of ['mouseMoved','mousePressed','mouseReleased'])await b.command('Input.dispatchMouseEvent',{type,x:1150,y:330,button:'left',clickCount:1})
    }
    await b.waitFor(`${api}.inspectHome().welcome.phase==='autonomous'`,2000)
    const after0=await b.evaluate(inspect)
    assert.ok(after0.visible?.ben!==false&&after0.visible?.andy!==false,`${action}@${phase}: both characters visible`)
    if(action==='click'){
      assert.equal(after0.reason,'fast-forwarded',`${action}@${phase}: lands on the end state`)
      assert.equal(after0.ben.platform,'ground',`${action}@${phase}: Ben on the ground`)
      assert.ok(Math.abs(after0.ben.x-after0.andy.x)<70,`${action}@${phase}: Ben beside Andy (${Math.round(after0.ben.x)} / ${Math.round(after0.andy.x)})`)
      assert.equal(Math.sign(after0.andy.x-after0.ben.x),after0.ben.facing,`${action}@${phase}: Ben faces Andy`)
      await sleep(600)
      const later=await b.evaluate(inspect)
      assert.equal(later.ben.platform,'ground')
    }else{
      // Ben is on the ground (or walking there through Home's own traversal).
      assert.ok(['ground',null,undefined].includes(after0.ben.platform)||after0.ben.y<=490,`${action}@${phase}: Ben grounded or descending`)
      await b.waitFor(`document.querySelector('[data-explore]')?.dataset.explore==='ready'`,180000)
    }
    await b.screenshot(screenshotDirectory(`explore-welcome-${action}-${phase}.png`))
    results.push({action,phase,before:before.phase,reason:after0.reason,ben:after0.ben&&{x:Math.round(after0.ben.x),y:Math.round(after0.ben.y),platform:after0.ben.platform,state:after0.ben.state},andy:after0.andy&&{x:Math.round(after0.andy.x),state:after0.andy.state}})
    assert.deepEqual(b.errors.filter(e=>!/WebGL|GPU stall|KHR_parallel/.test(e)),[])
  }finally{await b.close()}
}
writeFileSync(screenshotDirectory('explore-welcome.json'),JSON.stringify(results,null,2))
console.log(JSON.stringify(results))
