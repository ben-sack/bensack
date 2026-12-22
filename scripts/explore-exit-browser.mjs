import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {worldBrowser} from './world-browser-session.mjs'
import {screenshotDirectory} from './browser/chrome.mjs'
import {decodePNG} from './browser/png.mjs'

// City edges: the way out ("head home?") must end on Home's own frame. On a
// development server it drives the city through the dev review APIs
// (placeCar, driveFor, seekExit); on a production build (--headed) it drives
// there as a visitor does and takes the whole way home in real time.
//
//   node scripts/explore-exit-browser.mjs <base> [--headed]
//
// Development server (review APIs) for the full way out below; a production
// build drives it with trusted keys (see production()).
//
// Per viewport (1440×900, 390×844, and 1440 pressed during the first-visit
// welcome), coastal Home:
// - the entrance road is coloured at every distance (no white wash);
// - a pass through the door at speed never offers it; driving into the door
//   at full throttle brakes the car to rest short of the bound (no contact,
//   no rebound) and pauses the drive: the "Head home?" card, visible at rest,
//   centred, clear of the drive pad, while the car holds still with the
//   throttle held (≥ 5 s);
// - Escape keeps exploring: the car is released exactly where it rests and
//   is drivable; pressing on against the line neither moves it nor offers it
//   again; it returns only after leaving the mouth and coming back;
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
// Headed runs play the way home in real time: keep a covered window drawing.
const args=headed?['--mute-audio','--disable-backgrounding-occluded-windows','--disable-renderer-backgrounding','--disable-background-timer-throttling']:['--mute-audio','--enable-unsafe-swiftshader','--use-angle=swiftshader']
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
// Paper share: neutral near-white pixels (the coast's paper, .988) in the
// lower 70% of the frame, outside the car's own box. Ben's wash measured
// 0.19 and the old far-edge paper 0.97; the coloured city stays under 0.05
// (white shop signs, a white van alongside, road marks).
function whiteShare(png,[x0,y0,x1,y1],skip){
  const {width,data}=decodePNG(png)
  let n=0,w=0
  for(let y=Math.round(y0);y<Math.round(y1);y++)for(let x=Math.round(x0);x<Math.round(x1);x++){
    if(skip&&x>=skip[0]&&x<skip[2]&&y>=skip[1]&&y<skip[3])continue
    const i=(y*width+x)*4,r=data[i],g=data[i+1],b=data[i+2];n++
    if(Math.min(r,g,b)>=243&&Math.max(r,g,b)-Math.min(r,g,b)<=4)w++
  }
  return +(w/Math.max(1,n)).toFixed(4)
}
const header=async b=>b.evaluate(`(()=>{const r=e=>{if(!e)return null;const q=e.getBoundingClientRect();return [q.left,q.top,q.right,q.bottom]};
  const parts=[document.querySelector('time')?.parentElement,${intro}?.querySelector('p'),${exploreButton}].map(r).filter(Boolean)
  return {intro:[Math.min(...parts.map(p=>p[0])),Math.min(...parts.map(p=>p[1])),Math.max(...parts.map(p=>p[2])),Math.max(...parts.map(p=>p[3]))],
    time:r(document.querySelector('time')),explore:r(${exploreButton})}})()`)
// A production build has no review APIs (car placement, seeking): there the
// whole way home is driven as a visitor does, with trusted keys in real time
// (so headed, on the GPU; software rendering runs the car slower than the
// clock). Take the wheel, "reset" (the car waits on the avenue above the
// quay, facing the sea), drive down to the seawall, reverse turning toward
// the entrance, then drive east at full throttle until the exit's brake
// stops the car in the entrance road's mouth (the throttle stays held as
// the card comes up). City traffic can block a run: then reset and try
// again (up to four times).
// Stillness without review APIs: the chase camera follows the car, so any
// car movement slides the road, its marks and the kerbs under it. Share of
// changed 8×8 blocks in the frame's lower 40% (road and pavement; the bay's
// moving water lies above it), outside the card and the car itself (its
// brake lamps light while it presses against the line).
function moved(p,q,skip){
  const a=luma(p),b=luma(q);let n=0,c=0
  const out=[skip,[a.width*.33,a.height*.45,a.width*.67,a.height*.92]].filter(Boolean)
  for(let by=Math.round(a.height*.6/8)*8;by+8<=a.height;by+=8)for(let bx=0;bx+8<=a.width;bx+=8){
    if(out.some(s=>bx+8>s[0]&&bx<s[2]&&by+8>s[1]&&by<s[3]))continue
    let d=0
    for(let y=by;y<by+8;y++)for(let x=bx;x<bx+8;x++){const i=y*a.width+x;d+=Math.abs(a.L[i]-b.L[i])}
    n++;if(d/64>3)c++
  }
  return +(c/Math.max(1,n)).toFixed(4)
}
const codes={KeyW:['w',87],KeyA:['a',65],KeyS:['s',83],KeyD:['d',68],Enter:['Enter',13]}
async function hold(b,keys,ms){
  for(const c of keys)await b.command('Input.dispatchKeyEvent',{type:'keyDown',code:c,key:codes[c][0],windowsVirtualKeyCode:codes[c][1]})
  await sleep(ms)
  for(const c of keys)await b.command('Input.dispatchKeyEvent',{type:'keyUp',code:c,key:codes[c][0],windowsVirtualKeyCode:codes[c][1]})
}
const toDoor=[[['KeyW'],5000],[['KeyS','KeyA'],1900],[['KeyW'],8500]]
async function toTheDoor(b,width,capture){
  const reset=`[...document.querySelectorAll('nav button')].find(b=>b.textContent.trim()==='reset')`
  for(let tries=1;tries<=4;tries++){
    await sleep(800)
    await b.evaluate(`${reset}.click()`)
    await sleep(700)
    for(const [i,[keys,ms]] of toDoor.entries()){
      // The run east along the entrance road, full throttle: frames on the
      // way in (approaching, braking) until the card shows.
      if(capture&&i===toDoor.length-1)await Promise.all([hold(b,keys,ms),(async()=>{
        const t0=Date.now()
        while(Date.now()-t0<ms&&await b.evaluate(`${key}.dataset.shown`)!=='true'){
          writeFileSync(screenshotDirectory(`explore-exit-production-${width}-in-${String(Date.now()-t0).padStart(5,'0')}ms.png`),await shot(b))
          await sleep(250)
        }
      })()])
      else await hold(b,keys,ms)
    }
    if(await b.waitFor(`${key}.dataset.shown==='true'`,4000).then(()=>true,()=>false))return tries
  }
  assert.fail(`${width}: drove to the entrance road's mouth and was offered the way home`)
}
async function production(width,height){
  assert.ok(headed,'production: the visitor drive runs in real time; pass --headed')
  const b=await worldBrowser({consoleErrors:true,args,width,height,mobile:width<500,headed})
  try{
    await b.command('Page.navigate',{url:base+'/'})
    await b.waitFor(`!!${exploreButton}&&!${exploreButton}.disabled`,180000)
    await sleep(6000)
    await b.waitFor(`!!${exploreButton}&&!${exploreButton}.disabled`,60000)
    const before=await shot(b),rects=await header(b)
    await b.evaluate(`${exploreButton}.click()`)
    await b.waitFor(`document.querySelector('section[data-explore]')?.dataset.explore==='ready'`,180000)
    await b.waitFor(`!!document.querySelector('section[data-explore] button[title=skip]')`,60000)
    await b.evaluate(`document.querySelector('section[data-explore] button[title=skip]').click()`)
    await b.waitFor(`!!document.querySelector('[data-take]')`,60000)
    await b.evaluate(`document.querySelector('[data-take]').click()`)
    await b.waitFor(`!!${key}`,30000)
    const card=await b.evaluate(`(()=>{const k=${key};return {shown:k.dataset.shown,hidden:k.getAttribute('aria-hidden'),visibility:getComputedStyle(k).visibility,tab:${primary}.tabIndex}})()`)
    assert.deepEqual(card,{shown:'false',hidden:'true',visibility:'hidden',tab:-1},`${width}: the card waits hidden away from the door`)
    assert.ok(await b.evaluate(`!${city}`),`${width}: no review APIs in production`)
    const first=await toTheDoor(b,width,true)
    await b.waitFor(`getComputedStyle(${key}).opacity==='1'`,8000).catch(()=>{})
    const shown=await b.evaluate(`(()=>{const k=${key},s=getComputedStyle(k),r=k.querySelector('div').getBoundingClientRect(),p=document.querySelector('[data-pad]')?.getBoundingClientRect();
      return {opacity:s.opacity,visibility:s.visibility,tab:${primary}.tabIndex,centred:Math.abs((r.left+r.right)/2-innerWidth/2)<2,clear:!p||!p.height||r.bottom<=p.top}})()`)
    assert.deepEqual(shown,{opacity:'1',visibility:'visible',tab:0,centred:true,clear:true},`${width}: "head home?" shown at rest, centred, clear of the drive pad`)
    const paused=await shot(b)
    writeFileSync(screenshotDirectory(`explore-exit-production-${width}-offer.png`),paused)
    const k=decodePNG(paused).width/width
    const cardBox=(await b.evaluate(`(()=>{const r=${key}.querySelector('div').getBoundingClientRect();return [r.left,r.top,r.right,r.bottom]})()`)).map(v=>v*k)
    // Paused: the card stays and the car holds still for 5.5 s, with the
    // throttle (and a steer) held against it the whole time.
    const held=hold(b,['KeyW','KeyA'],5500)
    for(let i=0;i<11;i++){await sleep(500);assert.equal(await b.evaluate(`${key}.dataset.shown`),'true',`${width}: the card stays up while paused`)}
    await held
    const still=await shot(b),pausedMove=moved(paused,still,cardBox)
    assert.ok(pausedMove<.1,`${width}: the car holds still while the card shows (${pausedMove} of the frame changed)`)
    // Keep exploring: the card goes, the car is where it was, at rest; it
    // does not come back while the car waits there or presses on against
    // the line, and the city stays coloured round it.
    await b.evaluate(`document.dispatchEvent(new KeyboardEvent('keydown',{code:'Escape',key:'Escape',bubbles:true}))`)
    await b.waitFor(`${key}.dataset.shown==='false'&&getComputedStyle(${key}).visibility==='hidden'`,5000)
    await sleep(600)
    const kept=await shot(b),keptMove=moved(still,kept,cardBox)
    writeFileSync(screenshotDirectory(`explore-exit-production-${width}-keep-exploring.png`),kept)
    assert.ok(keptMove<.1,`${width}: "keep exploring" leaves the car in place (${keptMove} changed)`)
    await hold(b,['KeyW'],2500)
    await sleep(800)
    assert.equal(await b.evaluate(`${key}.dataset.shown`),'false',`${width}: "keep exploring" does not nag again in place, even pressing on`)
    const pressed=await shot(b),pressMove=moved(kept,pressed,cardBox)
    writeFileSync(screenshotDirectory(`explore-exit-production-${width}-pressing-on.png`),pressed)
    assert.ok(pressMove<.1,`${width}: pressing on holds at the line (${pressMove} changed)`)
    const kw=whiteShare(kept,[0,height*.3*k,width*k,height*.98*k],[width*.3*k,height*.5*k,width*.7*k,height*.8*k])
    assert.ok(kw<.12,`${width}: the city stays coloured after "keep exploring" (${kw} white)`)
    // Drivable: reverse away out of the mouth (the car moves; nothing offered).
    await hold(b,['KeyS'],2200)
    await sleep(600)
    const away=await shot(b),awayMove=moved(pressed,away,null)
    assert.ok(awayMove>.3,`${width}: the car drives again after "keep exploring" (${awayMove} changed)`)
    assert.equal(await b.evaluate(`${key}.dataset.shown`),'false',`${width}: reversing away offers nothing`)
    // Then back in at full throttle: offered again.
    await hold(b,['KeyW'],4000)
    const back=await b.waitFor(`${key}.dataset.shown==='true'`,4000).then(()=>0,()=>null)
    // Traffic can block the short run back in: then reset and drive the whole way again.
    const again=back===0?0:await toTheDoor(b,width,false)
    await hold(b,['Enter'],50)
    await b.waitFor(`!document.querySelector('[data-homeward]')||${key}.dataset.shown==='false'`,10000)
    // The way out plays in real time; keep frames for the review strip.
    const t0=Date.now()
    for(let i=0;i<60&&await b.evaluate(`!!document.querySelector('section[data-explore]')`);i++){
      if(i%2===0)writeFileSync(screenshotDirectory(`explore-exit-production-${width}-out-${String(Math.round((Date.now()-t0)/1000)).padStart(2,'0')}s.png`),await shot(b))
      await sleep(1000)
    }
    await b.waitFor(`!document.querySelector('section[data-explore]')`,60000)
    const way=+((Date.now()-t0)/1000).toFixed(1)
    await sleep(400)
    const after=await shot(b)
    writeFileSync(screenshotDirectory(`explore-exit-production-${width}-home.png`),after)
    const a=luma(before),c=luma(after),s=a.width/width,sc=r=>r&&r.map(v=>v*s)
    const head=region(a,c,sc(rects.intro),[sc(rects.time),sc(rects.explore)].filter(Boolean))
    // Andy's position is a development-only read-out: asserted on the
    // development run of the same commit; recorded here when present.
    const track=[]
    for(let i=0;i<12&&await b.evaluate(`!!${home}.dataset.dog`);i++){track.push(await b.evaluate(`+${home}.dataset.dog.split(',')[0]`));await sleep(250)}
    const phase=await b.evaluate(`({phase:${home}.dataset.phase,suspended:${home}.dataset.suspended,canvases:document.querySelectorAll('canvas[data-phase]').length})`)
    const row={production:true,width,tries:[first,again],moved:{paused:pausedMove,kept:keptMove,pressed:pressMove,away:awayMove},keepExploringWhite:kw,way,header:head,andy:track.length?[Math.min(...track),Math.max(...track)]:'dev only',phase}
    results.push(row)
    assert.ok(way>8&&way<60,`${width}: the way out played (${way} s)`)
    assert.ok(head.changed<=4,`${width}: header unchanged by the way home (${head.changed} px)`)
    assert.equal(phase.suspended,'false',`${width}: Home live again`)
    assert.equal(phase.canvases,1,`${width}: one Home canvas`)
    if(track.length)assert.ok(Math.max(...track)-Math.min(...track)<60,`${width}: Andy settled after the way home (${track.join(",")})`)
    assert.deepEqual(b.errors.filter(e=>!/WebGL|GPU stall|KHR_parallel/.test(e)),[])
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
    // The entrance road stays coloured at every distance: heading east along
    // the quay at speed (so nothing is offered), from its far end to the mouth.
    const white=[]
    for(const x of [-110,-80,-50,-20,0,10,16,19]){
      await b.evaluate(`${city}.placeCar({x:${x},z:-27.85,yaw:Math.PI/2,speed:12})`)
      await b.evaluate(`${city}.driveFor(.25,[])`)
      await sleep(250)
      const png=await shot(b),k=decodePNG(png).width/width
      white.push(whiteShare(png,[0,height*.3*k,width*k,height*.98*k],[width*.3*k,height*.5*k,width*.7*k,height*.8*k]))
    }
    assert.ok(Math.max(...white)<.12,`${label}: no white along the entrance road (${white.join(',')})`)
    // A pass through the mouth at speed: never offered.
    await b.evaluate(`${city}.placeCar({x:-6,z:-27.85,yaw:Math.PI/2,speed:16})`)
    await b.evaluate(`${city}.driveFor(1.4,[])`)
    assert.equal(await b.evaluate(`${city}.inspect().away`),'',`${label}: a pass at speed offers nothing`)
    // Full throttle into the mouth: braked to rest short of the bound (no
    // contact), the drive paused and the card offered, visible at rest.
    await b.evaluate(`${city}.placeCar({x:-50,z:-26.5,yaw:Math.PI/2,speed:0})`)
    await b.evaluate(`${city}.driveFor(9,['gas'])`)
    await b.waitFor(`${key}?.dataset.shown==='true'`,10000)
    const stop=await b.evaluate(`${city}.inspect()`)
    assert.ok(stop.away==='door'&&stop.drive.held&&stop.car.speed===0&&stop.drive.contact===0&&stop.car.x<22.65,`${label}: at rest at the line, held (${JSON.stringify(stop.car)})`)
    // Paused for 6 s with every key held: not a millimetre, the card stays.
    await b.evaluate(`${city}.driveFor(6,['gas','left','handbrake'])`)
    const still=await b.evaluate(`${city}.inspect()`)
    assert.deepEqual([still.away,still.car.x,still.car.z,still.car.yaw],['door',stop.car.x,stop.car.z,stop.car.yaw],`${label}: the car holds still while the card shows`)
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
    const kept=await b.evaluate(`${city}.inspect()`)
    assert.deepEqual([kept.drive.held,kept.car.x,kept.car.z,kept.car.yaw,kept.car.speed],[false,stop.car.x,stop.car.z,stop.car.yaw,0],`${label}: "keep exploring" resumes in place, at rest`)
    // Pressing on against the line: no movement, no contact, no re-offer.
    await b.evaluate(`${city}.driveFor(3,['gas'])`)
    const pressed=await b.evaluate(`${city}.inspect()`)
    assert.ok(Math.abs(pressed.car.x-stop.car.x)<.05&&pressed.drive.contact===0&&pressed.away==='',`${label}: pressing on holds at the line, no re-offer`)
    assert.equal(await b.evaluate(`${key}.dataset.shown`),'false',`${label}: "keep exploring" does not nag again in place`)
    assert.ok(await b.evaluate(`!!document.querySelector('section[data-explore]')`),`${label}: Escape stayed in the city`)
    // Drivable: it reverses away.
    await b.evaluate(`${city}.driveFor(1.5,['brake'])`)
    assert.ok((await b.evaluate(`${city}.inspect()`)).car.x<stop.car.x-1,`${label}: drivable after "keep exploring"`)
    // Leave the mouth and come back: offered again.
    await b.evaluate(`${city}.placeCar({x:-10,z:-27.85,yaw:Math.PI/2,speed:0})`);await b.evaluate(`${city}.driveFor(.3,[])`)
    await b.evaluate(`${city}.placeCar({x:6,z:-27.85,yaw:Math.PI/2,speed:4.5})`);await b.evaluate(`${city}.driveFor(4,['gas'])`)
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
    const row={label,white,andy:[Math.min(...track),Math.max(...track)],width,duration:+duration.toFixed(2),header,scene,ground,local}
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
