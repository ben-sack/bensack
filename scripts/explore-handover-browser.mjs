import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {worldBrowser} from './world-browser-session.mjs'
import {screenshotDirectory} from './browser/chrome.mjs'
import {decodePNG} from './browser/png.mjs'

// Development: the Explore hand-over must be seamless. At the swap the stage
// records Home's last canvas and the coast's first (window.__exploreSwap, dev
// only); they must match: mean luma within 1 level overall and in the ground
// band where Ben and Andy stand, high PSNR there (one Andy, no doubled
// sprites), and no cross-fade layer in light. Coastal and alpine, two widths.
const base=process.argv[2]||'http://127.0.0.1:3000'
const args=['--mute-audio','--enable-unsafe-swiftshader','--use-angle=swiftshader']
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const home=`document.querySelector('canvas[data-world-audio-interaction]')`,api=`${home}.__worldPreview`
const exploreButton=`[...document.querySelectorAll('button')].find(b=>b.textContent==='explore')`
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
const results=[]
for(const [width,height] of [[1440,900],[390,844]])for(const scene of ['coastal','alpine']){
  const b=await worldBrowser({consoleErrors:true,args,width,height,mobile:width<500})
  try{
    await b.command('Page.navigate',{url:base+'/'})
    await b.waitFor(`!!(${api})&&!!${exploreButton}&&!${exploreButton}.disabled`,120000)
    await b.evaluate(`${api}.skipEntrance?.()`)
    if(scene==='alpine'){await b.evaluate(`${api}.setScene('alpine')`);await b.waitFor(`${home}.dataset.scene==='alpine'&&!${home}.dataset.transitionProgress`,30000)}
    await sleep(2500)
    await b.evaluate(`window.__exploreHold=true`)
    await b.evaluate(`${exploreButton}.click()`)
    await b.waitFor(`!!window.__exploreSwap`,180000)
    const swap=await b.evaluate(`window.__exploreSwap`)
    const veil=await b.evaluate(`document.querySelector('[data-veil]')?.width??0`)
    const whole=compare(swap,[0,1]),ground=compare(swap,[.62,.98])
    writeFileSync(screenshotDirectory(`explore-handover-${scene}-${width}-home.png`),Buffer.from(swap.home.split(',')[1],'base64'))
    writeFileSync(screenshotDirectory(`explore-handover-${scene}-${width}-coast.png`),Buffer.from(swap.coast.split(',')[1],'base64'))
    results.push({scene,width,whole,ground,veil})
    assert.equal(veil,0,`${scene} ${width}: no cross-fade layer in light`)
    assert.ok(whole.delta<1,`${scene} ${width}: mean luma within 1 level (${whole.delta})`)
    assert.ok(ground.delta<1,`${scene} ${width}: ground band luma within 1 level (${ground.delta})`)
    // A doubled or shifted Ben/Andy drops the ground band far below this.
    assert.ok(ground.psnr>=40,`${scene} ${width}: ground band continuous, one Ben and one Andy (${ground.psnr} dB)`)
    await b.evaluate('window.__exploreGo?.()')
    assert.deepEqual(b.errors.filter(e=>!/WebGL|GPU stall|KHR_parallel/.test(e)),[])
  }finally{await b.close()}
}
writeFileSync(screenshotDirectory('explore-handover.json'),JSON.stringify(results,null,2))
console.log(JSON.stringify(results))
