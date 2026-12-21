import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {worldBrowser} from './world-browser-session.mjs'
import {screenshotDirectory} from './browser/chrome.mjs'

// Explore on Home (EXPLORE_PRODUCTION). Works against either build:
// gate off — no control and no Explore asset ever requested;
// gate on (EXPLORE_REVIEW=1 build) — lazy admission, hand-over, exit by the
// home control, Back and Esc with full disposal, reduced motion and phones.
const base=process.argv[2]||'http://127.0.0.1:3000'
// WebGL in headless Chrome needs SwiftShader; audio stays muted.
const args=['--mute-audio','--enable-unsafe-swiftshader','--use-angle=swiftshader']
const lazy=url=>/\/(graphite-3d|graphite-coast|graphite-city|graphite-between-worlds|anime-city)\//.test(new URL(url).pathname)
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const exploreButton=`[...document.querySelectorAll('button')].find(b=>b.textContent==='explore')`
const workButton=`document.querySelector('#footer button[aria-label="Work"]')`
const chooser=`document.querySelector('#work-choices')`
const home=`document.querySelector('canvas[data-world-audio-interaction]')`
const state=`(()=>({stage:!!document.querySelector('[data-explore]'),webgl:[...document.querySelectorAll('[data-explore] canvas')].length,
  suspended:${home}.dataset.suspended,width:${home}.width,explore:history.state?.__explore??null,
  scroll:document.scrollingElement.scrollWidth-innerWidth,intro:document.querySelector('h1')?.closest('div')?.style.visibility||''}))()`
const results={}

async function open(b,width,height){
  await b.command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<500})
  await b.command('Page.navigate',{url:base+'/'})
  await b.waitFor(`${home}?.dataset.phase&&${home}.dataset.phase!=='waitingForAssets'`,90000)
  await sleep(1500)
}
async function enter(b,fromDock=false){
  if(fromDock){
    await b.evaluate(`${workButton}.click()`)
    assert.equal(await b.evaluate(`${chooser}?.open`),true,'Work opens the chooser on Home')
    await b.waitFor(`${workButton}.hasAttribute('data-dock-reveal')`)
    assert.ok(await b.evaluate('!!history.state?.__workChoice'),'Back can dismiss the chooser')
    await b.evaluate(`${chooser}.querySelector('button[data-car-audio-interaction]').click()`)
  }else await b.evaluate(`${exploreButton}.click()`)
  await b.waitFor(`document.querySelector('[data-explore]')?.dataset.explore==='ready'`,180000)
  assert.equal(await b.evaluate(`!!${chooser} || ${workButton}.hasAttribute('data-dock-reveal')`),false,'Explore releases the chooser and Moonrise')
  const s=await b.evaluate(state)
  assert.equal(s.suspended,'true','one loop: Home suspends at the hand-over');assert.equal(s.width,0,'Home released its backing store')
  assert.ok(s.explore,'Back has an entry to leave by')
  assert.equal(await b.evaluate('!!history.state?.__workChoice'),false,'Explore owns its own entry')
  return s
}
async function left(b,how){
  await b.waitFor(`!document.querySelector('[data-explore]')&&${home}.dataset.suspended==='false'`,20000)
  const s=await b.evaluate(state)
  assert.equal(s.stage,false,how+': city disposed');assert.ok(s.width>0,how+': Home repainted');assert.equal(s.explore,null,how+': history back at Home')
  assert.equal(s.intro,'',how+': Home intro restored')
  assert.ok(await b.evaluate(`!!${exploreButton}&&!${exploreButton}.disabled`),how+': explore offered again')
  return s
}
const key=async(b,code)=>{for(const type of ['keyDown','keyUp'])await b.command('Input.dispatchKeyEvent',{type,code,key:code,windowsVirtualKeyCode:code==='Escape'?27:0})}

const b=await worldBrowser({consoleErrors:true,args,width:1280,height:900})
try {
  await open(b,1280,900)
  const gate=await b.evaluate(`!!${exploreButton}`)
  results.gate=gate
  await sleep(4000)
  assert.deepEqual(b.requests.filter(lazy),[],'no Explore assets before Explore')
  if(!gate){
    assert.equal(await b.evaluate(`document.querySelector('[data-explore]')`),null)
    assert.equal(await b.evaluate(`!!${chooser}`),false)
  } else {
    // The nav entrance stays on its own row above the scene picker or, with
    // world play on, shares it only with the reserved "edit scene" slot.
    assert.ok(await b.evaluate(`(()=>{
      const chip=${exploreButton},scene=document.querySelector('button[aria-controls="world-scene-options"]'),slot=document.querySelector('[class*="playSlot"]')
      const placed=scene?scene.textContent==='scene'&&chip.getBoundingClientRect().bottom<=scene.getBoundingClientRect().top
        :!!slot&&Math.abs(slot.getBoundingClientRect().top+slot.offsetHeight/2-(chip.getBoundingClientRect().top+chip.offsetHeight/2))<2&&slot.getBoundingClientRect().left>=chip.getBoundingClientRect().right
      return placed&&!document.querySelector('button[aria-controls="world-settings"]')
    })()`),'Explore above scene (or beside the play mark), customization remains development-only')
    const before=b.requests.length
    await enter(b)
    results.requestsOnExplore=b.requests.slice(before).length
    assert.ok(b.requests.slice(before).some(lazy),'Explore admits its packs only now')
    // Home control (from the city).
    await key(b,'Escape');await b.waitFor(`!!document.querySelector('nav[aria-label="Anime City"]')`,60000)
    await b.evaluate(`[...document.querySelectorAll('[data-explore] button')].find(b=>b.textContent==='home').click()`)
    results.control=await left(b,'home control')
    // Work's city choice uses the same hand-over and Back entry.
    await enter(b,true);await sleep(1500);await b.evaluate('history.back()');results.back=await left(b,'Back')
    await b.waitFor(`${workButton}.getAttribute('aria-expanded')==='false'`)
    assert.equal(await b.evaluate(`${chooser}.open || !!history.state?.__workChoice`),false,'one Back returns to plain Home')
    // Forward does not replay the city.
    await b.evaluate('history.forward()');await sleep(1500)
    assert.equal(await b.evaluate(`!!document.querySelector('[data-explore]')`),false,'Forward lands on Home')
    // Esc: the opening skips to the city, then Esc leaves.
    await enter(b);await key(b,'Escape');await b.waitFor(`!!document.querySelector('nav[aria-label="Anime City"]')`,60000)
    // A held stop opens its card; Esc closes a card before it leaves.
    for(let i=0;i<3&&await b.evaluate(`!!document.querySelector('[data-explore]')`);i++){await sleep(500);await key(b,'Escape')}
    results.escape=await left(b,'Esc')
    // Reduced motion: no opening; parked at the first highlight.
    await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]})
    await open(b,1280,900);await enter(b)
    await b.waitFor(`!!document.querySelector('nav[aria-label="Anime City"]')`,30000)
    results.reduced=await b.evaluate(`({drawing:[...document.querySelectorAll('[data-explore] canvas')][1]?.hidden,veil:document.querySelector('[data-veil]').width})`)
    assert.equal(results.reduced.veil,0,'reduced motion cuts without a dissolve')
    // The first hold uses the same local banner in the atlas and the card.
    // A development-only URL used to leave both blank in production.
    const banner=`document.querySelector('aside[data-art="streaming"] img')`
    await b.waitFor(`${banner}?.complete`)
    assert.equal(await b.evaluate(`${banner}.naturalWidth`),640,'the Disney Streaming crop decoded in the built site')
    await b.screenshot(screenshotDirectory('explore-reduced.png'))
    await b.evaluate(`[...document.querySelectorAll('[data-explore] button')].find(b=>b.textContent==='home').click()`);await left(b,'reduced')
    await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]})
    // Phones: no horizontal overflow; the city controls fit.
    for(const [w,h] of [[390,844],[320,568]]){
      await open(b,w,h);await enter(b);await key(b,'Escape')
      await b.waitFor(`!!document.querySelector('nav[aria-label="Anime City"]')`,60000)
      const fit=await b.evaluate(`(()=>{
        const bar=document.querySelector('nav[aria-label="Anime City"]'), r=bar.getBoundingClientRect()
        const targets=[...bar.querySelectorAll('button')].map(b=>b.getBoundingClientRect())
        return {scroll:document.scrollingElement.scrollWidth-innerWidth,left:r.left,right:innerWidth-r.right,
          height:r.height,minTarget:Math.min(...targets.map(t=>Math.min(t.width,t.height)))}
      })()`)
      assert.ok(fit.scroll<=0&&fit.left>=0&&fit.right>=0,w+' px: '+JSON.stringify(fit))
      assert.ok(fit.height<65&&fit.minTarget>=42,w+' px: one row with touch targets '+JSON.stringify(fit))
      await b.screenshot(screenshotDirectory(`explore-${w}.png`))
      await b.evaluate('history.back()');results[w]=await left(b,w+' px')
    }
  }
  const errors=b.errors.filter(e=>!/WebGL|GPU stall|KHR_parallel/.test(e))
  assert.deepEqual(errors,[]);assert.deepEqual(b.failures,[])
  writeFileSync(screenshotDirectory('explore.json'),JSON.stringify(results,null,2))
  console.log(JSON.stringify(results))
} finally {await b.close()}
