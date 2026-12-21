import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {worldBrowser} from './world-browser-session.mjs'
import {screenshotDirectory} from './browser/chrome.mjs'
import {decodePNG} from './browser/png.mjs'

// The Explore hand-over must be seamless: no frame of Home (copy, Dock,
// scene) may change between the press and the swap except the intended
// motion, and the swap itself continues Home's last frame.
//
//   node scripts/explore-handover-browser.mjs <base> [--headed]
//
// Every run, from the press to the swap, frame by frame:
// - Home's intro (clock, copy, scene) stays fully shown: computed opacity 1
//   and visible on every animation frame;
// - no stylesheet is activated and document.fonts never reloads (either one
//   makes Chrome re-match fonts and re-raster the whole page, which macOS can
//   show as a one-frame shift of the page's paper that no CDP capture sees);
// - every compositor frame (screencast) keeps the header region identical to
//   the frame before the press, apart from the ticking clock and the explore
//   button hiding, and no consecutive pair differs by a whole-frame luma step.
// Development builds also compare the swap's two frames (window.__exploreSwap,
// dev only): mean luma within 1 level overall and in the ground band, high
// PSNR there (one Andy, no doubled sprites), and no cross-fade layer in light.
// --headed runs a real Chrome window on the real GPU (the default is headless
// SwiftShader); use it for frame timing as visitors see it.
const headed=process.argv.includes('--headed')
const base=process.argv.slice(2).find(a=>!a.startsWith('--'))||'http://127.0.0.1:3000'
const args=headed?['--mute-audio']:['--mute-audio','--enable-unsafe-swiftshader','--use-angle=swiftshader']
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const home=`document.querySelector('canvas[data-world-audio-interaction]')`,api=`${home}.__worldPreview`
const exploreButton=`[...document.querySelectorAll('button')].find(b=>b.textContent==='explore')`
const intro=`(document.querySelector('[class*="_intro"]')||document.querySelector('time')?.closest('div'))`
// Composite over the page's paper so a transparent sky compares as painted.
function luma(png,band){
  const {width,height,data}=decodePNG(Buffer.from(png.split(',')[1],'base64'))
  const y0=Math.floor(height*band[0]),y1=Math.floor(height*band[1]),out=new Float64Array(width*(y1-y0))
  let sum=0
  for(let y=y0;y<y1;y++)for(let x=0;x<width;x++){
    const i=(y*width+x)*4,a=data[i+3]/255,c=k=>data[i+k]*a+252*(1-a)
    const l=.2126*c(0)+.7152*c(1)+.0722*c(2);out[(y-y0)*width+x]=l;sum+=l
  }
  return {width,height,values:out,mean:sum/out.length}
}
function compare(swap,band){
  const a=luma(swap.home,band),b=luma(swap.coast,band)
  assert.equal(a.width,b.width,'same backing size');assert.equal(a.height,b.height,'same backing size')
  let se=0;for(let i=0;i<a.values.length;i++)se+=(a.values[i]-b.values[i])**2
  const mse=se/a.values.length
  return {delta:+Math.abs(a.mean-b.mean).toFixed(3),psnr:+(mse?10*Math.log10(255*255/mse):99).toFixed(1)}
}
// Screencast frames: luma per pixel, plus the header region with the clock
// and the explore button masked out (CSS rects scaled to the frame).
function frameLuma(data){
  const png=decodePNG(Buffer.from(data,'base64')),L=new Float32Array(png.width*png.height)
  for(let p=0,i=0;p<L.length;p++,i+=4)L[p]=.2126*png.data[i]+.7152*png.data[i+1]+.0722*png.data[i+2]
  return {width:png.width,height:png.height,L}
}
function headerDiff(a,b,rects,scale){
  const [box,...masks]=rects.map(r=>r&&r.map(v=>Math.round(v*scale)))
  let changed=0,n=0,max=0
  for(let y=Math.max(0,box[1]);y<Math.min(a.height,box[3]);y++)for(let x=Math.max(0,box[0]);x<Math.min(a.width,box[2]);x++){
    if(masks.some(m=>m&&x>=m[0]-2&&x<m[2]+2&&y>=m[1]-2&&y<m[3]+2))continue
    const d=Math.abs(a.L[y*a.width+x]-b.L[y*a.width+x]);n++;if(d>2)changed++;if(d>max)max=d
  }
  return {changed,n,max:Math.round(max)}
}
function step(a,b){
  let changed=0,sum=0
  for(let p=0;p<a.L.length;p++){const d=b.L[p]-a.L[p];if(d)changed++;sum+=d}
  return {changed:changed/a.L.length,mean:sum/a.L.length}
}
const results=[]
for(const [width,height] of [[1440,900],[390,844]])for(const scene of ['coastal','alpine']){
  const b=await worldBrowser({consoleErrors:true,args,width,height,mobile:width<500,headed})
  try{
    await b.command('Page.navigate',{url:base+'/'})
    await b.waitFor(`!!${exploreButton}&&!${exploreButton}.disabled`,120000)
    const dev=await b.evaluate(`!!${api}`)
    if(dev)await b.evaluate(`${api}.skipEntrance?.()`)
    if(scene==='alpine'){
      if(dev)await b.evaluate(`${api}.setScene('alpine')`)
      // With world play on (the release) the header has no scene picker: choose
      // alpine through Home's saved scene and reload, leaving the header untouched.
      else if(await b.evaluate(`!!document.querySelector('[aria-label="alpine scene"]')`))await b.evaluate(`document.querySelector('[aria-label="alpine scene"]').click()`)
      else{
        await b.evaluate(`(()=>{const k='sack.world-preview.scene.v1',d=JSON.parse(localStorage.getItem(k));d.settings.scene='alpine';localStorage.setItem(k,JSON.stringify(d));return true})()`)
        await b.command('Page.reload',{});await sleep(1500)
        await b.waitFor(`!!${exploreButton}&&!${exploreButton}.disabled`,120000)
      }
      await b.waitFor(`${home}.dataset.scene==='alpine'&&!${home}.dataset.transitionProgress`,30000)
    }
    // Production plays the welcome first; let Home settle either way.
    await sleep(dev?2500:4000)
    await b.waitFor(`!!${exploreButton}&&!${exploreButton}.disabled`,60000)
    const rects=await b.evaluate(`(()=>{const r=e=>{if(!e)return null;const b=e.getBoundingClientRect();return [b.left,b.top,b.right,b.bottom]};return [r(${intro}),r(document.querySelector('time')),r(${exploreButton})]})()`)
    // Per animation frame, until the stage is shown: the intro's computed
    // state, stylesheet count and font reloads.
    await b.evaluate(`(()=>{const el=${intro},g=window.__handoverGuard={intro:[],sheets:document.styleSheets.length,sheetChanges:[],fontLoads:0,frames:0,readyAt:0};
      document.fonts.addEventListener('loading',()=>{if(!g.readyAt)g.fontLoads++})
      const tick=()=>{g.frames++;const cs=getComputedStyle(el);if(cs.opacity!=='1'||cs.visibility!=='visible')g.intro.push([g.frames,cs.opacity,cs.visibility])
        if(document.styleSheets.length!==g.sheets)g.sheetChanges.push([g.frames,document.styleSheets.length])
        if(document.querySelector('[data-explore]')?.dataset.explore==='ready'){g.readyAt=Date.now();return}
        requestAnimationFrame(tick)};requestAnimationFrame(tick)})()`)
    const frames=[]
    const stop=b.onEvent(m=>{if(m.method==='Page.screencastFrame'){frames.push({t:m.params.metadata.timestamp*1000,data:m.params.data,css:m.params.metadata.deviceWidth});b.command('Page.screencastFrameAck',{sessionId:m.params.sessionId}).catch(()=>{})}})
    await b.command('Page.startScreencast',{format:'png',everyNthFrame:1})
    await sleep(400)
    if(dev)await b.evaluate(`window.__exploreHold=true`)
    const pressAt=await b.evaluate(`(${exploreButton}.click(),Date.now())`)
    await b.waitFor(`!!window.__handoverGuard.readyAt`,180000)
    await sleep(100)
    await b.command('Page.stopScreencast');stop()
    const guard=await b.evaluate('window.__handoverGuard')
    assert.deepEqual(guard.intro,[],`${scene} ${width}: Home's intro stays shown until the swap`)
    assert.deepEqual(guard.sheetChanges,[],`${scene} ${width}: no stylesheet activated before the swap`)
    assert.equal(guard.fontLoads,0,`${scene} ${width}: fonts never reload before the swap`)
    // Compositor frames from just before the press to the swap (exclusive).
    const window_=frames.filter(f=>f.t<guard.readyAt)
    const reference=window_.filter(f=>f.t<pressAt).at(-1)
    assert.ok(reference,`${scene} ${width}: a frame before the press`)
    const after=window_.filter(f=>f.t>=pressAt)
    assert.ok(after.length>=3,`${scene} ${width}: frames between the press and the swap (${after.length})`)
    const ref=frameLuma(reference.data),scale=ref.width/width
    let prev=ref,worstHeader={changed:0},worstStep={mean:0,changed:0}
    for(const f of after){
      const cur=frameLuma(f.data)
      const h=headerDiff(ref,cur,rects,scale),s=step(prev,cur)
      if(h.changed>worstHeader.changed)worstHeader={...h,at:Math.round(f.t-pressAt)}
      if(Math.abs(s.mean)>Math.abs(worstStep.mean))worstStep={mean:+s.mean.toFixed(3),changed:+s.changed.toFixed(3),at:Math.round(f.t-pressAt)}
      assert.ok(h.changed<=4,`${scene} ${width}: header unchanged at +${Math.round(f.t-pressAt)} ms (${h.changed} px differ, max ${h.max})`)
      assert.ok(!(s.changed>.5&&Math.abs(s.mean)>.25),`${scene} ${width}: no whole-frame luma step at +${Math.round(f.t-pressAt)} ms (${s.mean.toFixed(3)} over ${(s.changed*100).toFixed(0)}%)`)
      prev=cur
    }
    const row={scene,width,headed,frames:after.length,swapMs:guard.readyAt-pressAt,header:worstHeader,step:worstStep,rafFrames:guard.frames}
    if(dev){
      await b.waitFor(`!!window.__exploreSwap`,30000)
      const swap=await b.evaluate(`window.__exploreSwap`)
      const veil=await b.evaluate(`document.querySelector('[data-veil]')?.width??0`)
      const whole=compare(swap,[0,1]),ground=compare(swap,[.62,.98])
      writeFileSync(screenshotDirectory(`explore-handover-${scene}-${width}-home.png`),Buffer.from(swap.home.split(',')[1],'base64'))
      writeFileSync(screenshotDirectory(`explore-handover-${scene}-${width}-coast.png`),Buffer.from(swap.coast.split(',')[1],'base64'))
      Object.assign(row,{whole,ground,veil})
      assert.equal(veil,0,`${scene} ${width}: no cross-fade layer in light`)
      assert.ok(whole.delta<1,`${scene} ${width}: mean luma within 1 level (${whole.delta})`)
      assert.ok(ground.delta<1,`${scene} ${width}: ground band luma within 1 level (${ground.delta})`)
      // A doubled or shifted Ben/Andy drops the ground band far below this.
      assert.ok(ground.psnr>=40,`${scene} ${width}: ground band continuous, one Ben and one Andy (${ground.psnr} dB)`)
      await b.evaluate('window.__exploreGo?.()')
    }
    results.push(row)
    assert.deepEqual(b.errors.filter(e=>!/WebGL|GPU stall|KHR_parallel/.test(e)),[])
  }finally{await b.close()}
}
writeFileSync(screenshotDirectory('explore-handover.json'),JSON.stringify(results,null,2))
console.log(JSON.stringify(results))
