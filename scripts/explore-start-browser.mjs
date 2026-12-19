import {writeFileSync} from 'node:fs'
import {worldBrowser} from './world-browser-session.mjs'
import {screenshotDirectory} from './browser/chrome.mjs'

// Explore's press on a phone: how soon the scene answers and how soon the
// car is on screen, under DevTools' network presets with a 4× slower CPU.
//
//   node scripts/explore-start-browser.mjs <base> [--label=name]
//     [--profiles=fast4g,slow4g] [--widths=390,1440]
//
// Against an `EXPLORE_REVIEW=1` production build. Each run is a fresh
// browser (cold cache). Home loads under the same throttling; the press is a
// real tap (390) or a hover then click (1440). Per run it records, from the
// press: the pressed label (mark 'explore:ack', the frame after the click),
// the pressed label state, on touch the finger-down tone, the hand-over (the coast replaces Home and the car
// drives on), and every Explore request before the hand-over with its
// transfer size, then when the turn's packs were in (mark 'explore:packs')
// and how long the launch held for them (from mark 'explore:hold'). Writes <label>.json beside the captures. Measurement only:
// no assertions beyond the hand-over arriving within the time limit.
const arg=(name,fallback)=>process.argv.find(a=>a.startsWith(`--${name}=`))?.split('=')[1]??fallback
const base=process.argv.slice(2).find(a=>!a.startsWith('--'))||'http://127.0.0.1:3000'
const label=arg('label','explore-start')
// Chrome DevTools presets (throughput in bytes/s, latency in ms).
const PROFILES={
  fast4g:{latency:165,downloadThroughput:9e6*.9/8,uploadThroughput:1.5e6*.9/8},
  slow4g:{latency:562.5,downloadThroughput:1.6e6*.9/8,uploadThroughput:750e3*.9/8},
}
const profiles=arg('profiles','fast4g,slow4g').split(',')
const widths=arg('widths','390,1440').split(',').map(Number)
const args=['--mute-audio','--enable-unsafe-swiftshader','--use-angle=swiftshader']
const lazy=url=>/\/(graphite-3d|graphite-coast|graphite-city|graphite-between-worlds|anime-city|_next\/static\/chunks)\//.test(new URL(url).pathname)
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const home=`document.querySelector('canvas[data-world-audio-interaction]')`
const button=`[...document.querySelectorAll('button')].find(b=>b.dataset.exploreButton!==undefined||b.textContent==='explore')`
// Per animation frame, from the press: label and stage changes.
const recorder=`(()=>{
  const b=${button},r=window.__exploreStart={press:0,label:0,shown:0,text:b.textContent,color:getComputedStyle(b).color}
  addEventListener('pointerdown',()=>{if(!r.press)r.press=performance.now()},{capture:true})
  addEventListener('click',()=>{if(!r.press)r.press=performance.now()},{capture:true})
  const tick=()=>{
    if(r.press){
      const now=performance.now(),x=${button}
      if(!r.label&&(!x||x.textContent!==r.text||getComputedStyle(x).visibility==='hidden'||x.getAttribute('aria-busy')==='true'))r.label=now
      // Touch only (a pointer already shows the hover tone): the finger-down tone.
      if(!r.tone&&x&&getComputedStyle(x).color!==r.color)r.tone=now
      if(!r.shown&&document.querySelector('[data-explore]')?.dataset.explore==='ready')r.shown=now
    }
    if(!r.shown)requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
})()`

async function run(profile,width){
  const mobile=width<500,height=mobile?844:900
  const b=await worldBrowser({width,height,dpr:mobile?3:1,mobile,args})
  const network=new Map()
  const off=b.onEvent(m=>{
    if(m.method==='Network.requestWillBeSent')network.set(m.params.requestId,{url:m.params.request.url,sent:Date.now(),bytes:0})
    else if(m.method==='Network.loadingFinished'){const n=network.get(m.params.requestId);if(n){n.done=Date.now();n.bytes=m.params.encodedDataLength}}
  })
  try{
    await b.command('Network.setCacheDisabled',{cacheDisabled:true})
    await b.command('Network.emulateNetworkConditions',{offline:false,...PROFILES[profile]})
    await b.command('Emulation.setCPUThrottlingRate',{rate:4})
    if(mobile)await b.command('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5})
    const opened=Date.now()
    await b.command('Page.navigate',{url:base+'/'})
    await b.waitFor(`${home}?.dataset.phase&&${home}.dataset.phase!=='waitingForAssets'&&!!${button}&&!${button}.disabled`,600000)
    const homeReady=Date.now()-opened
    await sleep(1500)
    const homeBytes=[...network.values()].reduce((s,n)=>s+n.bytes,0)
    await b.evaluate(recorder)
    const box=await b.evaluate(`(()=>{const r=${button}.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`)
    let pressed
    if(mobile){
      pressed=Date.now()
      await b.command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[box]})
      await sleep(90)
      await b.command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
    }else{
      // A pointer resting on the label before the click (intent).
      await b.command('Input.dispatchMouseEvent',{type:'mouseMoved',...box})
      await sleep(250)
      pressed=Date.now()
      await b.command('Input.dispatchMouseEvent',{type:'mousePressed',...box,button:'left',clickCount:1})
      await b.command('Input.dispatchMouseEvent',{type:'mouseReleased',...box,button:'left',clickCount:1})
    }
    const hovered=mobile?0:250
    await b.waitFor(`window.__exploreStart.shown>0`,900000)
    const r=await b.evaluate(`(()=>{const r=window.__exploreStart,m=n=>performance.getEntriesByName(n).at(-1)?.startTime
      return {press:r.press,label:r.label-r.press,tone:r.tone?r.tone-r.press:null,shown:r.shown-r.press,ack:m('explore:ack')?m('explore:ack')-r.press:null,
        coast:m('explore:coast')?m('explore:coast')-r.press:null}})()`)
    const handover=pressed+r.shown
    // Explore's requests (from intent on) that finished before the hand-over.
    const intent=pressed-hovered-50
    const before=[...network.values()].filter(n=>n.sent>=intent&&lazy(n.url)&&n.done&&n.done<=handover+50)
      .map(n=>({url:new URL(n.url).pathname,kB:Math.round(n.bytes/1024),sent:n.sent-pressed,done:n.done-pressed}))
      .sort((a,b)=>a.done-b.done)
    const pending=[...network.values()].filter(n=>n.sent>=intent&&lazy(n.url)&&(!n.done||n.done>handover+50))
      .map(n=>({url:new URL(n.url).pathname,sent:n.sent-pressed}))
    const transfer=before.reduce((s,n)=>s+n.kB,0)
    const shot=screenshotDirectory(`${label}-${profile}-${width}.png`)
    await b.screenshot(shot)
    // The turn's packs: when they were in, and whether the launch held for them.
    await b.waitFor(`performance.getEntriesByName('explore:packs').length>0`,900000)
    const marks=await b.evaluate(`(()=>{const m=n=>performance.getEntriesByName(n).at(-1)?.startTime??null
      return {packs:m('explore:packs'),hold:m('explore:hold'),press:window.__exploreStart.press}})()`)
    const packs=[...network.values()].filter(n=>n.sent>=intent&&/\/graphite-(3d|coast)\//.test(new URL(n.url).pathname))
      .map(n=>({url:new URL(n.url).pathname,kB:Math.round(n.bytes/1024),sent:n.sent-pressed,done:n.done?n.done-pressed:null}))
    return {profile,width,homeReadyMs:homeReady,homeKB:Math.round(homeBytes/1024),
      ackMs:r.ack==null?null:Math.round(r.ack),labelMs:Math.round(r.label),toneMs:mobile&&r.tone!=null?Math.round(r.tone):null,coastLoadedMs:r.coast==null?null:Math.round(r.coast),
      carOnScreenMs:Math.round(r.shown),transferBeforeKB:transfer,requestsBefore:before,startedAfter:pending,
      packsReadyMs:Math.round(marks.packs-marks.press),holdMs:marks.hold==null?0:Math.round(marks.packs-marks.hold),
      packsKB:packs.reduce((s,n)=>s+n.kB,0),packs}
  }finally{off();await b.close()}
}

const results=[]
for(const profile of profiles)for(const width of widths){
  const result=await run(profile,width)
  results.push(result)
  console.log(JSON.stringify({profile,width,homeReadyMs:result.homeReadyMs,ackMs:result.ackMs,labelMs:result.labelMs,toneMs:result.toneMs,
    carOnScreenMs:result.carOnScreenMs,transferBeforeKB:result.transferBeforeKB,packsReadyMs:result.packsReadyMs,holdMs:result.holdMs,packsKB:result.packsKB}))
}
const out=screenshotDirectory(`${label}.json`)
writeFileSync(out,JSON.stringify(results,null,2))
console.log('wrote',out)
