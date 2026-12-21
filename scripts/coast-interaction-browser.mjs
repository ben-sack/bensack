import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {worldBrowser} from './world-browser-session.mjs'
import {screenshotDirectory} from './browser/chrome.mjs'

// The prompt arrives with a short animation; taps wait for it to settle.
// Trusted input only (real mouse clicks and touch taps, never element.click()),
// so a layer over the controls fails here. Home (gate-on build): the opening's
// skip/home through the whole opening, the tour bar after 20+ s of driving,
// and the end-of-tour prompt. `--lab` runs the same against the coast lab
// (development suite). A gate-off production build has nothing to check.
const base=process.argv[2]||'http://127.0.0.1:3000'
const lab=process.argv.includes('--lab')
const args=['--mute-audio','--enable-unsafe-swiftshader','--use-angle=swiftshader']
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const exploreButton=lab?`document.querySelector('button[data-explore]')`:`[...document.querySelectorAll('button')].find(b=>b.textContent==='explore')`
const bar=`document.querySelector('nav[aria-label="Anime City"]')`
const prompt=`document.querySelector('[aria-labelledby="tour-end-title"]')`
const opening=lab?`document.querySelector('[data-controls]')`:`document.querySelector('[data-explore] [data-controls]')`
const skipLabel=lab?'skip opening':'skip'
const stage=lab?`document.querySelector('[data-coast]')`:`document.querySelector('[data-explore]')`
const results={lab,widths:{}}

async function run(width,height,touch){
  const b=await worldBrowser({consoleErrors:true,args,width,height,mobile:touch})
  if(touch)await b.command('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5})
  // Exercise session routing on the real trusted Explore path in muted Chrome.
  await b.command('Page.addScriptToEvaluateOnNewDocument',{source:`
    Object.defineProperty(navigator,'audioSession',{value:{type:'auto'}})
  `})
  // Every activation, for diagnosing a failure.
  await b.command('Page.addScriptToEvaluateOnNewDocument',{source:`window.__presses=[];addEventListener('click',e=>__presses.push((e.target.closest?.('button,a')?.textContent||e.target.tagName).trim().slice(0,24)),true)`})
  const log=results.widths[width]={}
  // Centre of a visible button by label; it must be the element hit there.
  const pointAt=(scope,label)=>`(()=>{
    const s=${scope}
    const el=s&&[...s.querySelectorAll('button,a')].find(e=>e.offsetParent&&e.textContent.trim().replace(/\\s+/g,' ').includes(${JSON.stringify(label)}))
    if(!el)return null
    const r=el.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2,hit=document.elementFromPoint(x,y)
    return {x,y,hit:el===hit||el.contains(hit),top:hit&&(hit.tagName+'.'+String(hit.className).slice(0,40))}
  })()`
  const point=(scope,label)=>b.evaluate(pointAt(scope,label))
  async function press(scope,label,{unlessTour=false}={}){
    // Read the target and bar together. Only the late Skip can be satisfied
    // by the opening having finished since waitFor.
    const {p,before,tour}=await b.evaluate(`({
      p:${pointAt(scope,label)},before:window.__presses.length,tour:${bar}?.dataset.mode==='tour'
    })`)
    if(!p&&unlessTour&&tour)return
    assert.ok(p,`${width}px: "${label}" is shown`)
    assert.ok(p.hit,`${width}px: "${label}" is the element under its centre, not ${p.top}`)
    if(process.env.COAST_DEBUG)console.log(width,label,Math.round(p.x),Math.round(p.y))
    if(touch){
      for(const type of ['touchStart','touchEnd'])await b.command('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:p.x,y:p.y}]})
    }else for(const type of ['mouseMoved','mousePressed','mouseReleased'])await b.command('Input.dispatchMouseEvent',{type,x:p.x,y:p.y,button:'left',clickCount:1})
    // The click must land on the control aimed at, never one that moved under it.
    await b.waitFor(`(window.__presses||[]).length>${before}`,3000)
    const landed=await b.evaluate('window.__presses.at(-1)')
    assert.ok(landed.replace(/\s+/g,' ').includes(label)||label==='explore',`${width}px: tap on "${label}" landed on "${landed}"`)
  }
  const key=async(code,type,vk)=>b.command('Input.dispatchKeyEvent',{type,code,key:code.replace('Key','').toLowerCase(),windowsVirtualKeyCode:vk})
  async function open(){
    await b.command('Page.navigate',{url:base+(lab?'/craft/playground/coast':'/')})
    if(!lab){
      await b.waitFor(`document.querySelector('canvas[data-world-audio-interaction]')?.dataset.phase&&document.querySelector('canvas[data-world-audio-interaction]').dataset.phase!=='waitingForAssets'`,90000)
      await sleep(1500)
      if(!await b.evaluate(`!!${exploreButton}`))return false
    }
    await b.waitFor(`(()=>{const e=${exploreButton};return !!e&&!e.disabled})()`,180000)
    // Tag this document: leaving the city must never traverse into an earlier
    // load of the same URL (bfcache would restore that page mid-drive).
    log.document=await b.evaluate('window.__coastDocument=Math.random()')
    assert.equal(await b.evaluate('navigator.audioSession.type'),'auto','no playback request before Explore')
    await press('document','explore')
    if(!lab)await b.waitFor(`${stage}?.dataset.explore==='ready'`,180000)
    assert.equal(await b.evaluate('navigator.audioSession.type'),'playback','Explore requests playback')
    return true
  }
  async function home(){
    log.presses=await b.evaluate('window.__presses?.slice(-6)')
    await sleep(300)
    assert.equal(await b.evaluate('window.__coastDocument'),log.document,`${width}px: leaving stays in the same document (no history traversal into an earlier load)`)
    await b.waitFor(`!document.querySelector('[data-explore]')&&document.querySelector('canvas[data-world-audio-interaction]').dataset.suspended==='false'`,20000)
    assert.equal(await b.evaluate('navigator.audioSession.type'),'auto','leaving the city releases playback')
  }
  // 1. The opening: both controls hit-test at every stage; skip and home act.
  if(!await open()){results.gate=false;await b.close();return}
  if(touch&&!lab){
    // The drawing layer hides just before the coast ends. Hold a real touch
    // through the automatic switch, then lift over the incoming tour bar.
    // Chrome can synthesize a click on the new button at the same point.
    log.holds=[]
    try{
      for(const label of ['home',skipLabel]){
        await b.waitFor(`${stage}?.querySelector('canvas[role="img"]')?.hidden`,120000)
        const p=await point(opening,label)
        assert.ok(p?.hit&&await b.evaluate(`!${stage}.dataset.city`),`hold ${label} before the tour starts`)
        const before=await b.evaluate('__presses.length')
        await b.command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:p.x,y:p.y}]})
        await b.waitFor(`${stage}?.dataset.city==='true'`,30000)
        await sleep(700)
        await b.command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
        await sleep(750)
        const held=await b.evaluate(`({pressed:__presses.slice(${before}),mode:${bar}?.dataset.mode??(!${stage}?'home':'opening')})`)
        log.holds.push({label,...held})
        assert.ok(held.pressed.length<=1&&held.pressed.every(name=>name===label)
          &&(held.mode==='tour'||(label==='home'&&held.mode==='home')),
          `${width}px: holding ${label} across the tour switch must activate only ${label} or nothing, got ${JSON.stringify(held)}`)
        if(held.mode==='home')await home()
        else{await press(bar,'home');await home()}
        await open()
      }
    }catch(error){await b.close();throw error}
  }
  const moments=[]
  for(const wait of [300,5000,9000,9000]){
    await sleep(wait)
    // A frame boundary between these reads could pair an opening Skip with
    // a missing Home after the bar replaced both controls.
    const sample=await b.evaluate(`${bar} ? null : ({
      skip:${pointAt(opening,skipLabel)},leave:${pointAt(opening,lab?'restart':'home')}
    })`)
    if(!sample)break
    const {skip,leave}=sample
    moments.push({skip:skip&&skip.hit,leave:leave&&leave.hit})
    if(skip)assert.ok(skip.hit,`${width}px: ${skipLabel} is clickable in the opening (${skip.top})`)
    assert.ok(leave?.hit,`${width}px: ${lab?'restart':'home'} is clickable in the opening (${leave?.top})`)
  }
  log.opening=moments
  await b.waitFor(`!!(${opening})&&[...${opening}.querySelectorAll('button')].some(e=>e.textContent.trim()===${JSON.stringify(skipLabel)})||!!${bar}`,60000)
  await press(opening,skipLabel,{unlessTour:true})
  await b.waitFor(`!!${bar}`,30000)
  if(!lab){
    await press(bar,'home');await home()
    // Home from the middle of the opening.
    await open();await sleep(7000)
    if(!await b.evaluate(`!!${bar}`)){await press(opening,'home');await home();log.homeFromOpening=true}
    await open();await sleep(1500);await press(opening,'home');await home()
    await open();await sleep(1500);await press(opening,skipLabel);await b.waitFor(`!!${bar}`,60000)
  }
  // 2. Drive for 20+ s, then every tour-bar control still acts.
  await press(bar,'take the wheel')
  await b.waitFor(`${bar}?.dataset.mode==='drive'`,10000)
  await key('KeyW','keyDown',87)
  for(let i=0;i<8;i++){const [code,vk]=i%2?['KeyA',65]:['KeyD',68];await key(code,'keyDown',vk);await sleep(2600);await key(code,'keyUp',vk)}
  await key('KeyW','keyUp',87)
  await press(bar,'pause');await b.waitFor(`${bar}.textContent.includes('resume')`,5000)
  await press(bar,'resume');await b.waitFor(`${bar}.textContent.includes('pause')`,5000)
  await press(bar,'reset');await sleep(500);assert.equal(await b.evaluate(`${bar}.dataset.mode`),'drive')
  await press(bar,'replay tour');await b.waitFor(`${bar}?.dataset.mode==='tour'`,10000)
  // 3. The end of the tour: a prompt with every choice, never a dead stop.
  await press(bar,'skip');await b.waitFor(`!!${prompt}?.dataset.settled`,15000)
  log.focus=await b.evaluate(`document.activeElement?.textContent.trim()`)
  if(!touch)assert.match(log.focus,/take the wheel/,'focus lands on the primary')
  await sleep(1500)
  if(!lab)log.sound=await b.evaluate(`window.__carSound?.inspect?.()?.phase??'n/a (production)'`)
  await b.screenshot(screenshotDirectory(`coast-interaction-${lab?'lab':'home'}-${width}-end.png`))
  await press(prompt,'replay tour');await b.waitFor(`${bar}?.dataset.mode==='tour'`,10000)
  await press(bar,'skip');await b.waitFor(`!!${prompt}?.dataset.settled`,15000)
  if(!touch){
    // Just driving takes the wheel from the prompt.
    await key('KeyW','keyDown',87);await sleep(800);await key('KeyW','keyUp',87)
    await b.waitFor(`${bar}?.dataset.mode==='drive'&&!${prompt}`,5000)
    await press(bar,'replay tour');await b.waitFor(`${bar}?.dataset.mode==='tour'`,10000)
    await press(bar,'skip');await b.waitFor(`!!${prompt}?.dataset.settled`,15000)
  }
  if(lab){
    await press(prompt,'back to the coast');await sleep(1000);log.presses=await b.evaluate('__presses')
    // Development trace: the tap issued exactly one 'coast' and nothing else.
    log.commands=await b.evaluate(`(window.__viewCommands||[]).slice(-3).map(c=>c.action)`)
    assert.equal(log.commands.at(-1),'coast',`${width}px: 'back to the coast' commands the coast (${log.commands})`)
    await b.waitFor(`!${bar}&&!${prompt}`,20000)
  }
  else{await press(prompt,'back to home');await home()}
  assert.deepEqual(b.errors.filter(e=>!/WebGL|GPU stall|KHR_parallel/.test(e)),[]);assert.deepEqual(b.failures,[])
  await b.close()
}

// `--widths=390` (or 1280) runs one width, e.g. for repeated phone runs.
const widths=(process.argv.find(a=>a.startsWith('--widths='))?.slice(9).split(',')??['1280','390']).map(Number)
if(widths.includes(1280))await run(1280,800,false)
if(results.gate!==false&&widths.includes(390))await run(390,844,true)
writeFileSync(screenshotDirectory(`coast-interaction-${lab?'lab':'home'}.json`),JSON.stringify(results,null,2))
console.log(JSON.stringify(results))
