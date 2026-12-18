import assert from 'node:assert/strict'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'
import {worldBrowser} from './world-browser-session.mjs'

// Between Worlds v0.1 frozen frames (production). The exhibit is a historical reference: shared
// runtime work (the journey, Explore, new packs) must never change what it paints. Production has
// no review API, so the page's clock is frozen instead: requestAnimationFrame callbacks still run
// every real frame, but receive a synthetic timestamp that only this check advances, 100 ms at a
// time (the runtime's dt cap). Between steps the runtime ticks with dt = 0, so the sequence time
// lands exactly on each frame below. The wheel atlases (decoded in workers) are awaited before the
// clock moves, so the runtime never holds at the change. Each frame is reduced to a 12 CSS px
// block-mean luma grid (the compact fixture) plus a full-frame SHA-256 (exact match; reported only).
// Each viewport runs twice and the runs must paint identical frames (nondeterminism fails loudly,
// apart from drift against the recording).
//
// One recording per platform (`${process.platform}-${process.arch}`). Chrome's CPU rasterizer
// composites partial alpha slightly differently on arm64 and x86-64: the hand-over at the swap
// beat (drawing cut out by the hatch mask, render masked in, summed with 'lighter') lands up to
// 15 levels per cell apart between macOS arm64 and the Linux x86-64 CI (measured 2026-12-18: same
// instant, car aligned at 0,0 px, deterministic on each platform; every other beat within 1). The
// linux-x64 entry is CI's own `observed.json` (uploaded with the browser artifacts on every run).
// A platform without a recording must match one of the recorded ones.
//   node scripts/between-worlds-frames-browser.mjs <base> [--update] [--runs=N]
// --update re-records this platform only: for an approved visual change, or after a Chrome update
// that moves only the swap beat on one platform (look at the failing PNGs first).

const base=process.argv[2]||'http://127.0.0.1:3000'
const update=process.argv.includes('--update')
const runs=Number(process.argv.find(a=>a.startsWith('--runs='))?.slice(7)||2)
const FIXTURE=new URL('./fixtures/between-worlds-v01-frames.json',import.meta.url)
const out=join(process.env.WORLD_ARTIFACT_DIR||'.screenshots/world-preview','between-worlds-frames');mkdirSync(out,{recursive:true})

// Sequence times (ms; markers are viewport independent): the drawing at rest, the launch on the
// straight, the 2D→3D change at the swap marker, mid-drift, and the final rest (end, clamped).
// The sequence ends at 27125 ms; the last step clamps there and stops the clock.
const FRAMES=[['rest',0],['launch',14200],['swap',17300],['drift',21000],['end',27200]]
const VIEWPORTS=[{name:'1280x800',width:1280,height:800},{name:'390x844',width:390,height:844,mobile:true}]
const CELL=12,STEP=100
// Tolerance on the luma grid (0-255 per cell). Measured: repeated runs (3x dev, 1x production,
// macOS arm64; 2x2 CI Linux x86-64) are bit-identical on each platform, so same-platform noise is 0.
// The smallest real change measured, the whole frame 1 px to the side, moves some cell by 9-13; the
// clock one step (100 ms) late, by 13-76. maxCell 6 sits below both, with room for raster details
// (the non-swap beats differ by at most 1 even across platforms); meanCell 1.0 catches broad
// low-amplitude changes (a paper or tone shift) that no single cell shows.
const TOLERANCE={maxCell:6,meanCell:1}

const CLOCK=`(()=>{const raf=window.requestAnimationFrame.bind(window);let now=1000,held=false
window.requestAnimationFrame=cb=>raf(()=>cb(now))
window.__frozenClock={step(ms){now+=ms;return new Promise(r=>raf(()=>raf(r)))},held:()=>held}
const W=window.Worker;let live=0,made=0
if(W)window.Worker=class extends W{constructor(...a){super(...a);live++;made++}terminate(){if(!this.__done){this.__done=1;live--}super.terminate()}}
window.__workers=()=>({live,made})
new MutationObserver(()=>{if([...document.querySelectorAll('[data-stage-note]')].some(e=>/preparing/.test(e.textContent)))held=true}).observe(document,{subtree:true,childList:true,characterData:true})})()`
const BW=`document.querySelector('[data-between-worlds]')`,CANVAS=`${BW}?.querySelector('canvas')`
const GRID=`(async()=>{const c=${CANVAS},d=c.getContext('2d').getImageData(0,0,c.width,c.height).data,W=c.width,H=c.height,
 k=${CELL}*W/c.getBoundingClientRect().width,cols=Math.floor(W/k),rows=Math.floor(H/k),g=new Uint8Array(cols*rows)
 for(let r=0;r<rows;r++)for(let q=0;q<cols;q++){const x0=Math.round(q*k),x1=Math.round((q+1)*k),y0=Math.round(r*k),y1=Math.round((r+1)*k);let s=0
  for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){const i=(y*W+x)*4;s+=299*d[i]+587*d[i+1]+114*d[i+2]}
  g[r*cols+q]=Math.round(s/1000/((x1-x0)*(y1-y0)))}
 const sha=[...new Uint8Array(await crypto.subtle.digest('SHA-256',d))].map(b=>b.toString(16).padStart(2,'0')).join('')
 return {cols,rows,width:W,height:H,sha,luma:btoa(String.fromCharCode(...g))}})()`

async function capture(vp){
 const b=await worldBrowser({width:vp.width,height:vp.height,mobile:!!vp.mobile,dpr:1,consoleErrors:true,args:['--mute-audio']})
 try{
  await b.command('Page.addScriptToEvaluateOnNewDocument',{source:CLOCK})
  await b.command('Page.navigate',{url:base+'/craft/playground/between-worlds'})
  await b.waitFor(`${BW}?.dataset.betweenWorlds==='ready'`,60000)
  // Both packs' wheel atlases (one worker each) read back before the clock moves.
  await b.waitFor(`window.__workers().made>=2&&window.__workers().live===0`,60000);await sleep(300)
  let t=0;const frames=[]
  for(const [name,at] of FRAMES){
   for(;t<at;t+=STEP)await b.evaluate(`window.__frozenClock.step(${STEP})`)
   const f={name,ms:at,...await b.evaluate(GRID)};frames.push(f)
   // Kept for diagnosis: written for --update/BW_FRAMES_PNG=1, and for any frame that fails (CI uploads them).
   f.png=await b.evaluate(`${CANVAS}.toDataURL('image/png')`)
   if(update||process.env.BW_FRAMES_PNG==='1')writeFileSync(join(out,`${vp.name}-${name}.png`),Buffer.from(f.png.split(',')[1],'base64'))
  }
  assert.equal(await b.evaluate('window.__frozenClock.held()'),false,'the runtime never held for the wheel atlases')
  assert.equal(await b.evaluate(`${BW}.dataset.playing`),'false','the sequence ended')
  assert.deepEqual(b.errors,[],'no page errors');assert.deepEqual(b.failures,[],'no failed requests')
  return frames
 }finally{await b.close()}
}

function compare(a,b){
 assert.equal(a.cols,b.cols);assert.equal(a.rows,b.rows)
 const x=Buffer.from(a.luma,'base64'),y=Buffer.from(b.luma,'base64');let max=0,sum=0
 for(let i=0;i<x.length;i++){const d=Math.abs(x[i]-y[i]);sum+=d;if(d>max)max=d}
 return {maxCell:max,meanCell:+(sum/x.length).toFixed(4),exact:a.sha===b.sha}
}

const result={base,viewports:{}}
const observed={}
for(const vp of VIEWPORTS){
 observed[vp.name]=[]
 for(let r=0;r<runs;r++)observed[vp.name].push(await capture(vp))
}
// One recording per platform (Chrome's CPU rasterizer differs slightly between them; see above).
const PLATFORM=`${process.platform}-${process.arch}`
const entry=vp=>observed[vp.name][0].map(({name,ms,cols,rows,width,height,sha,luma})=>({name,ms,cols,rows,width,height,sha,luma}))
const recording=()=>({cell:CELL,dpr:1,step:STEP,viewports:Object.fromEntries(VIEWPORTS.map(vp=>[vp.name,entry(vp)]))})
// Always left with the artifacts: this platform's grids, in fixture form (how the CI recording is made).
writeFileSync(join(out,'observed.json'),JSON.stringify({platform:PLATFORM,...recording()},null,1)+'\n')
// The runs of one viewport must agree with each other exactly (separates nondeterminism from drift).
const unstable=[]
for(const vp of VIEWPORTS){const [first,...rest]=observed[vp.name];for(const other of rest)first.forEach((f,i)=>{if(f.sha!==other[i].sha)unstable.push(`${vp.name} ${f.name} ${JSON.stringify(compare(f,other[i]))}`)})}
result.unstable=unstable
if(unstable.length)console.log('unstable:',unstable)
assert.deepEqual(unstable,[],'repeated runs must paint identical frames')
const fixture=JSON.parse(readFileSync(FIXTURE,'utf8'))
if(update){
 // Records only this platform's entry, from runs that agreed above; the others are kept.
 fixture.platforms[PLATFORM]=recording()
 writeFileSync(FIXTURE,JSON.stringify(fixture,null,1)+'\n');console.log('wrote',PLATFORM,'to',FIXTURE.pathname)
}else{
 const bad=[]
 // This platform's recording; a platform without one must match one of the recorded platforms.
 const candidates=fixture.platforms[PLATFORM]?[[PLATFORM,fixture.platforms[PLATFORM]]]:Object.entries(fixture.platforms)
 result.platform=PLATFORM
 const scored=candidates.map(([name,rec])=>{const rows={},fails=[]
  for(const vp of VIEWPORTS){
   const ref=rec.viewports[vp.name];rows[vp.name]=[]
   for(const run of observed[vp.name])run.forEach((f,i)=>{
    assert.equal(f.name,ref[i].name);assert.deepEqual([f.width,f.height],[ref[i].width,ref[i].height],`${vp.name} ${f.name} canvas size`)
    const m=compare(f,ref[i]);rows[vp.name].push({frame:f.name,sha:f.sha.slice(0,12),...m})
    if(m.maxCell>TOLERANCE.maxCell||m.meanCell>TOLERANCE.meanCell)fails.push([vp,f,m])
   })
  }
  return {name,rows,fails}})
 const best=scored.find(c=>!c.fails.length)??scored[0]
 result.against=best.name;result.viewports=best.rows
 for(const [vp,f,m] of best.fails){bad.push(`${vp.name} ${f.name} ${JSON.stringify(m)}`);writeFileSync(join(out,`fail-${vp.name}-${f.name}-${f.sha.slice(0,8)}.png`),Buffer.from(f.png.split(',')[1],'base64'))}
 writeFileSync(join(out,'report.json'),JSON.stringify(result,null,1))
 console.log(`${PLATFORM} against the ${best.name} recording`)
 for(const [vp,rows] of Object.entries(result.viewports))console.log(vp,rows.map(r=>`${r.frame}:${r.exact?'exact':`max ${r.maxCell} mean ${r.meanCell}`}`).join(' '))
 assert.deepEqual(bad,[],'frozen frames changed beyond tolerance (failing frames and observed.json are in '+out+')')
 console.log('ok - between worlds v0.1: frozen frames at 1280x800 and 390x844 within tolerance')
}
