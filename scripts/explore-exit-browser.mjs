import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {worldBrowser} from './world-browser-session.mjs'
import {screenshotDirectory} from './browser/chrome.mjs'
import {decodePNG} from './browser/png.mjs'

// City edges: the way out ("head home?") must end on Home's own frame. On a
// development server it drives the city through the dev review APIs
// (placeCar, driveFor, seekExit).
//
//   node scripts/explore-exit-browser.mjs <base> [--headed]
//
// Development server (review APIs) for the full way out below; against a
// production build it checks only what a visitor meets without driving
// there (see production()).
//
// Per viewport (1440×900, 390×844, and 1440 pressed during the first-visit
// welcome), coastal Home:
// - a pass through the door at speed never offers it; a slow arrival does:
//   the "Head home?" card, visible at rest, centred, clear of the drive pad;
// - Escape keeps exploring: it goes, and does not return in place, only
//   after leaving the mouth and coming back;
// - taking it plays the way out (seeked deterministically to its end);
// - the coast's last frame and Home's first frame after the hand-back match:
//   the header (clock line and copy; the clock and explore chip masked) is unchanged and the
//   two canvases at the swap instant meet the opening swap's bars (mean luma
//   within 1 level, ground band ≥ 40 dB) and no 8×8 block beyond the
//   opening's own worst (one Ben, one Andy, no car; Home's clouds and water
//   caught up to the coast's clock);
// - the stage's own keys have faded before the swap;
// - after the hand-back Andy stays on screen and settled (no run off and back).
const headed=process.argv.includes('--headed')
const base=process.argv.slice(2).find(a=>!a.startsWith('--'))||'http://127.0.0.1:3000'
const args=headed?['--mute-audio']:['--mute-audio','--enable-unsafe-swiftshader','--use-angle=swiftshader']
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const home=`document.querySelector('canvas[data-world-audio-interaction]')`
const exploreButton=`[...document.querySelectorAll('button')].find(b=>b.textContent==='explore')`
const intro=`(document.querySelector('[class*="_intro"]')||document.querySelector('time')?.closest('div'))`
const city=`document.querySelector('section[data-explore] canvas')?.__animeCity`
const key=`document.querySelector('[data-homeward]')`,primary=`document.querySelector('[data-homeward] [data-primary]')`

function luma(png){
  const {width,height,data}=decodePNG(png),L=new Float32Array(width*height)
  // Composite over the page's paper so a transparent sky compares as painted.
  for(let p=0,i=0;p<L.length;p++,i+=4){const al=data[i+3]/255,c=k=>data[i+k]*al+252*(1-al);L[p]=.2126*c(0)+.7152*c(1)+.0722*c(2)}
  return {width,height,L}
}
function region(a,b,[x0,y0,x1,y1],masks=[]){
  let changed=0,se=0,n=0
  for(let y=Math.max(0,Math.round(y0));y<Math.min(a.height,Math.round(y1));y++)for(let x=Math.max(0,Math.round(x0));x<Math.min(a.width,Math.round(x1));x++){
    if(masks.some(m=>x>=m[0]-2&&x<m[2]+2&&y>=m[1]-2&&y<m[3]+2))continue
    const d=a.L[y*a.width+x]-b.L[y*a.width+x];n++;se+=d*d;if(Math.abs(d)>2)changed++
  }
  const mse=se/Math.max(1,n)
  return {changed,n,psnr:+(mse?10*Math.log10(255*255/mse):99).toFixed(1)}
}
// Local damage: the worst 8×8 block's mean absolute difference and the mean
// luma step. A car left behind or a doubled Ben or Andy shows as a block far
// above a few levels; resampling noise in the water stays below.
function blocks(a,b,[x0,y0,x1,y1]){
  let worst=0,sum=0,n=0
  for(let by=Math.round(y0);by+8<=Math.min(a.height,y1);by+=8)for(let bx=Math.round(x0);bx+8<=Math.min(a.width,x1);bx+=8){
    let d=0
    for(let y=by;y<by+8;y++)for(let x=bx;x<bx+8;x++){const p=y*a.width+x;d+=Math.abs(a.L[p]-b.L[p]);sum+=b.L[p]-a.L[p];n++}
    worst=Math.max(worst,d/64)
  }
  return {worst:+worst.toFixed(2),step:+(sum/Math.max(1,n)).toFixed(3)}
}
async function shot(b){return Buffer.from((await b.command("Page.captureScreenshot",{format:"png"})).data,"base64")}

const results=[]
// A production build has no review APIs (car placement, seeking), and the
// way to the door can't be driven blind: there, check the gate as a visitor
// meets it (Explore, skip, take the wheel): the card is in the city, hidden
// and out of the tab order while the car is away from the door. The way out
// itself and its hand-back run on a development server of the same commit.
async function production(width,height){
  const b=await worldBrowser({consoleErrors:true,args,width,height,mobile:width<500,headed})
  try{
    await b.command('Page.navigate',{url:base+'/'})
    await b.waitFor(`!!${exploreButton}&&!${exploreButton}.disabled`,180000)
    await sleep(6000)
    await b.waitFor(`!!${exploreButton}&&!${exploreButton}.disabled`,60000)
    await b.evaluate(`${exploreButton}.click()`)
    await b.waitFor(`document.querySelector('section[data-explore]')?.dataset.explore==='ready'`,180000)
    await b.waitFor(`!!document.querySelector('section[data-explore] button[title=skip]')`,60000)
    await b.evaluate(`document.querySelector('section[data-explore] button[title=skip]').click()`)
    await b.waitFor(`!!document.querySelector('[data-take]')`,60000)
    await b.evaluate(`document.querySelector('[data-take]').click()`)
    await b.waitFor(`!!${key}`,30000)
    const card=await b.evaluate(`(()=>{const k=${key};return {shown:k.dataset.shown,hidden:k.getAttribute('aria-hidden'),visibility:getComputedStyle(k).visibility,tab:${primary}.tabIndex}})()`)
    assert.deepEqual(card,{shown:'false',hidden:'true',visibility:'hidden',tab:-1},`${width}: gate on, the card waits hidden away from the door`)
    assert.ok(await b.evaluate(`!${city}`),`${width}: no review APIs in production`)
    writeFileSync(screenshotDirectory(`explore-exit-production-${width}.png`),await shot(b))
    assert.deepEqual(b.errors.filter(e=>!/WebGL|GPU stall|KHR_parallel/.test(e)),[])
    results.push({production:true,width,card})
  }finally{await b.close()}
}
const probe=await worldBrowser({args,width:800,height:600})
let isProduction
try{
  await probe.command('Page.navigate',{url:base+'/'})
  await probe.waitFor(`!!${exploreButton}`,180000)
  // Only Next's development server serves its development build manifest.
  isProduction=!(await probe.evaluate(`fetch('/_next/static/development/_buildManifest.js').then(r=>r.ok,()=>false)`))
}finally{await probe.close()}
if(isProduction){
  for(const [w,h] of [[1440,900],[390,844]])await production(w,h)
  writeFileSync(screenshotDirectory('explore-exit.json'),JSON.stringify(results,null,2))
  console.log(JSON.stringify(results))
  process.exit(0)
}
// The last run presses Explore during the first-visit welcome, while Andy
// is still arriving: she must end settled beside Ben, not run off and back.
for(const [width,height,welcome] of [[1440,900,false],[390,844,false],[1440,900,true]]){
  const label=`${width}${welcome?' (welcome)':''}`,tag=`${width}${welcome?'-welcome':''}`
  const b=await worldBrowser({consoleErrors:true,args,width,height,mobile:width<500,headed})
  try{
    await b.command('Page.navigate',{url:base+'/'})
    await b.waitFor(`!!${exploreButton}&&!${exploreButton}.disabled`,180000)
    assert.ok(await b.evaluate(`!!${home}.__worldPreview`),'a development server (review APIs)')
    if(!welcome)await b.evaluate(`${home}.__worldPreview.skipEntrance?.()`)
    await sleep(welcome?4000:2500)
    await b.waitFor(`!!${exploreButton}&&!${exploreButton}.disabled`,60000)
    await b.evaluate(`${exploreButton}.click()`)
    await b.waitFor(`document.querySelector('section[data-explore]')?.dataset.explore==='ready'&&!!${city}`,180000)
    await b.waitFor(`${city}.opening().waiting===false`,120000)
    await b.evaluate(`${city}.command('tour')`)
    await sleep(400)
    await b.evaluate(`(${city}.command('drive'),${city}.play(false))`)
    // A pass through the mouth at speed: never offered.
    await b.evaluate(`${city}.placeCar({x:-6,z:-27.85,yaw:Math.PI/2,speed:16})`)
    await b.evaluate(`${city}.driveFor(1.4,[])`)
    assert.equal(await b.evaluate(`${city}.inspect().away`),'',`${label}: a pass at speed offers nothing`)
    // Slowing near the mouth: offered, visible at rest.
    await b.evaluate(`${city}.placeCar({x:10,z:-27.85,yaw:Math.PI/2,speed:4.5})`)
    await b.evaluate(`${city}.driveFor(2.2,[])`)
    await b.waitFor(`${key}?.dataset.shown==='true'`,10000)
    // Its fade-in (320 ms) can run slowly under software rendering.
    await b.waitFor(`getComputedStyle(${key}).opacity==='1'`,8000).catch(()=>{})
    const shown=await b.evaluate(`(()=>{const k=${key},s=getComputedStyle(k),r=k.querySelector('div').getBoundingClientRect(),p=document.querySelector('[data-pad]')?.getBoundingClientRect();
      return {opacity:s.opacity,visibility:s.visibility,tab:${primary}.tabIndex,centred:Math.abs((r.left+r.right)/2-innerWidth/2)<2,clear:!p||!p.height||r.bottom<=p.top}})()`)
    assert.deepEqual(shown,{opacity:'1',visibility:'visible',tab:0,centred:true,clear:true},`${label}: "head home?" shown at rest, centred, clear of the drive pad`)
    writeFileSync(screenshotDirectory(`explore-exit-${tag}-offer.png`),await shot(b))
    // Escape = keep exploring: it goes, stays gone while the car waits there,
    // and Explore itself is not left.
    await b.evaluate(`document.dispatchEvent(new KeyboardEvent('keydown',{code:'Escape',key:'Escape',bubbles:true}))`)
    await b.waitFor(`${key}.dataset.shown==='false'`,5000)
    await b.evaluate(`${city}.driveFor(3,[])`)
    assert.equal(await b.evaluate(`${key}.dataset.shown`),'false',`${label}: "keep exploring" does not nag again in place`)
    assert.ok(await b.evaluate(`!!document.querySelector('section[data-explore]')`),`${label}: Escape stayed in the city`)
    // Leave the mouth and come back: offered again.
    await b.evaluate(`${city}.placeCar({x:-10,z:-27.85,yaw:Math.PI/2,speed:0})`);await b.evaluate(`${city}.driveFor(.3,[])`)
    await b.evaluate(`${city}.placeCar({x:10,z:-27.85,yaw:Math.PI/2,speed:4.5})`);await b.evaluate(`${city}.driveFor(2.2,[])`)
    await b.waitFor(`${key}?.dataset.shown==='true'`,10000)
    await b.evaluate(`${primary}.click()`)
    await b.waitFor(`${city}.exit().waiting===false`,120000)
    await b.evaluate(`${city}.play(false)`)
    const {duration}=await b.evaluate(`${city}.exit()`)
    assert.ok(duration>8&&duration<30,`${label}: way out length ${duration}`)
    await b.evaluate(`${city}.seekExit(${duration-.001})`)
    await sleep(500)
    const keys=await b.evaluate(`getComputedStyle(document.querySelector('section[data-explore] [data-controls]')).opacity`)
    assert.equal(keys,'0',`${label}: the stage's keys have left before the swap`)
    const rects=await b.evaluate(`(()=>{const r=e=>{if(!e)return null;const q=e.getBoundingClientRect();return [q.left,q.top,q.right,q.bottom]};
      // The header: clock line, copy and explore, not the sky the intro box spans.
      const parts=[document.querySelector('time')?.parentElement,${intro}?.querySelector('p'),${exploreButton}].map(r).filter(Boolean)
      const box=[Math.min(...parts.map(p=>p[0])),Math.min(...parts.map(p=>p[1])),Math.max(...parts.map(p=>p[2])),Math.max(...parts.map(p=>p[3]))]
      return {intro:box,time:r(document.querySelector('time')),explore:r(${exploreButton}),dock:r(document.querySelector('#footer'))}})()`)
    const last=await shot(b)
    await b.evaluate(`${city}.seekExit(${duration+.01})`)
    await b.waitFor(`!document.querySelector('section[data-explore]')`,30000)
    await sleep(80)
    const first=await shot(b)
    writeFileSync(screenshotDirectory(`explore-exit-${tag}-last-coast.png`),last)
    writeFileSync(screenshotDirectory(`explore-exit-${tag}-first-home.png`),first)
    const a=luma(last),c=luma(first),k=a.width/width
    assert.equal(a.width,c.width);assert.equal(a.height,c.height)
    const scaled=r=>r&&r.map(v=>v*k)
    // The clock ticks and the explore chip shimmers on its own: masked, as in the hand-over check.
    const header=region(a,c,scaled(rects.intro),[scaled(rects.time),scaled(rects.explore)].filter(Boolean))
    // The scene from the two canvases at the swap instant (Home animates on
    // from there, so later screenshots differ by birds and foam in motion).
    const swap=await b.evaluate('window.__exploreReturn')
    assert.ok(swap?.coast&&swap?.home,`${label}: both frames of the hand-back`)
    const png=url=>Buffer.from(url.split(',')[1],'base64')
    writeFileSync(screenshotDirectory(`explore-exit-${tag}-swap-coast.png`),png(swap.coast))
    writeFileSync(screenshotDirectory(`explore-exit-${tag}-swap-home.png`),png(swap.home))
    const sa=luma(png(swap.coast)),sc=luma(png(swap.home)),sk=sa.width/width
    assert.equal(sa.width,sc.width,'same backing size');assert.equal(sa.height,sc.height,'same backing size')
    const sceneTop=Math.max(rects.intro[3]+8,height*.12),sceneBottom=rects.dock?Math.min(rects.dock[1]-6,height*.98):height*.9
    const band=[0,sceneTop*sk,sa.width,sceneBottom*sk]
    const scene=region(sa,sc,band)
    const local=blocks(sa,sc,band)
    // The opening's swap check uses the ground band [.62,.98] of the canvas.
    const ground=region(sa,sc,[0,sa.height*.62,sa.width,sa.height*.98]),groundStep=blocks(sa,sc,[0,sa.height*.62,sa.width,sa.height*.98]).step
    // Home goes on from there: Andy stays on screen (no run off and back).
    const track=[]
    for(let i=0;i<12;i++){track.push(await b.evaluate(`+${home}.dataset.dog.split(',')[0]`));await sleep(250)}
    const row={label,andy:[Math.min(...track),Math.max(...track)],width,duration:+duration.toFixed(2),header,scene,ground,local}
    results.push(row)
    assert.ok(header.changed<=4,`${label}: header unchanged across the hand-back (${header.changed} px)`)
    // The same bars as the opening's swap (explore-handover-browser): mean
    // luma within 1 level, ground band ≥ 40 dB. The worst 8×8 block stays at
    // the opening swap's own level (≈30 at 1440, measured 2026-12-21); a car
    // left on the sand or a second Ben/Andy is several times that.
    assert.ok(Math.abs(local.step)<1&&Math.abs(groundStep)<1,`${label}: no luma step across the hand-back (${local.step}, ground ${groundStep})`)
    assert.ok(ground.psnr>=40,`${label}: ground band continuous, one Ben and one Andy (${ground.psnr} dB)`)
    assert.ok(local.worst<=32,`${label}: no car or figure left over across the hand-back (worst block ${local.worst})`)
    assert.ok(Math.max(...track)-Math.min(...track)<60,`${label}: Andy settled after the hand-back (${track.join(',')})`)
    assert.deepEqual(b.errors.filter(e=>!/WebGL|GPU stall|KHR_parallel/.test(e)),[])
  }finally{await b.close()}
}
writeFileSync(screenshotDirectory('explore-exit.json'),JSON.stringify(results,null,2))
console.log(JSON.stringify(results))
