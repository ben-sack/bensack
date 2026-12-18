import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {worldBrowser} from './world-browser-session.mjs'
import {screenshotDirectory} from './browser/chrome.mjs'

// Development: Explore from each of Ben's activities, in both scenes. Home's
// runtime must wind him down in posture order (put the book away seated,
// stand fully, descend, walk) and hand over with Ben on his feet on the ground.
const base=process.argv[2]||'http://127.0.0.1:3000'
const args=['--mute-audio','--enable-unsafe-swiftshader','--use-angle=swiftshader']
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const home=`document.querySelector('canvas[data-world-audio-interaction]')`,api=`${home}.__worldPreview`
const exploreButton=`[...document.querySelectorAll('button')].find(b=>b.textContent==='explore')`
// Allowed successors while winding down; anything seated must leave through these.
const order={read:['readPutAway'],readPutAway:['ledgeStandUp'],sketch:['sketchPutAway'],sketchPutAway:['ledgeStandUp'],
  ledgeDangle:['ledgeStandUp'],ledgeSitDown:['ledgeStandUp','ledgeDangle'],groundSit:['groundStandUp','groundSitHold'],groundSitHold:['groundStandUp'],
  lieDown:['wakeUp','lieIdle','sleep'],lieIdle:['wakeUp'],sleep:['wakeUp']}
const results=[]
const b=await worldBrowser({consoleErrors:true,args,width:1280,height:900})
try {
  for(const scene of ['coastal','alpine'])for(const intention of ['read','sit','rest','sleep','none']){
    await b.command('Page.navigate',{url:base+'/'})
    await b.waitFor(`!!(${api})&&!!${exploreButton}&&!${exploreButton}.disabled`,120000)
    await b.evaluate(`${api}.skipEntrance?.()`)
    if(scene==='alpine'){await b.evaluate(`${api}.setScene('alpine')`);await b.waitFor(`${home}.dataset.scene==='alpine'&&!${home}.dataset.transitionProgress`,30000);await sleep(1000)}
    if(intention!=='none'){
      await b.evaluate(`${api}.reviewIntention(${JSON.stringify(intention)})`)
      try{await b.waitFor(`!!${home}.dataset.activity&&!/Down$|^lieDown$/.test(${home}.dataset.activity)`,90000)}catch{}
      await sleep(1200)
    }
    const seen=[]
    await b.evaluate(`window.__exploreHold=true`)
    await b.evaluate(`${exploreButton}.click()`)
    const t0=Date.now()
    while(Date.now()-t0<120000){
      const s=await b.evaluate(`({a:${home}.dataset.activity||'',t:${home}.dataset.traversal||'',x:${home}.dataset.actor,ready:document.querySelector('[data-explore]')?.dataset.explore==='ready'})`)
      if(seen.at(-1)?.a!==s.a)seen.push(s)
      if(s.ready)break
      await sleep(60)
    }
    const activities=seen.map(s=>s.a).filter(Boolean)
    for(let i=1;i<activities.length;i++)if(order[activities[i-1]])assert.ok(order[activities[i-1]].includes(activities[i]),`${scene}/${intention}: ${activities[i-1]} → ${activities[i]}`)
    const last=seen.at(-1)
    assert.ok(last.ready,`${scene}/${intention}: handed over`)
    const [,y,pose]=last.x.split(',')
    assert.equal(Number(y),490,`${scene}/${intention}: on the ground`);assert.ok(['idle','walk'].includes(pose),`${scene}/${intention}: on his feet`)
    await b.screenshot(screenshotDirectory(`explore-${scene}-${intention}.png`))
    await b.evaluate('window.__exploreGo?.()')
    results.push({scene,intention,activities,handover:last.x,seconds:(Date.now()-t0)/1000})
  }
  assert.deepEqual(b.errors.filter(e=>!/WebGL|GPU stall|KHR_parallel/.test(e)),[]);assert.deepEqual(b.failures,[])
  writeFileSync(screenshotDirectory('explore-states.json'),JSON.stringify(results,null,2))
  console.log(JSON.stringify(results))
} finally {await b.close()}
