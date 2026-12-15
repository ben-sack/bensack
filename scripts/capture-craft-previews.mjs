import {mkdirSync,writeFileSync,statSync} from 'node:fs'
import {join} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'
import {worldBrowser} from './world-browser-session.mjs'

// Regenerates the static exhibit previews in public/craft/previews/ from the
// real engines, served by a running site (development or production):
//   node scripts/capture-craft-previews.mjs http://127.0.0.1:3000
// Output is 960×600 WebP (clip scales account for 2x device pixel ratios).
// Each preview is a screenshot of the exhibit's own canvas with page chrome
// hidden: no artwork is edited, composited or generated. Living scenes are not
// byte-deterministic (autonomous behavior), so captures are reviewed visually
// before they replace the committed files. Not imported by the application.
const base=process.argv[2]||'http://127.0.0.1:3000'
const out=join(process.cwd(),'public/craft/previews');mkdirSync(out,{recursive:true})
const HIDE=`#footer,[data-world-dock],nav,[class*="intro"],[data-ascii-exhibit],.play-return{visibility:hidden!important}`

const b=await worldBrowser({width:960,height:600})
async function viewport(width,height,dpr=1){await b.command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:dpr,mobile:false});await sleep(300)}
async function visit(path,ready,{settle=2500,css=HIDE}={}){
 await b.command('Page.navigate',{url:base+path})
 await b.waitFor(ready,40000)
 await b.evaluate(`(()=>{const s=document.createElement('style');s.textContent=${JSON.stringify(css)};document.head.appendChild(s)})()`)
 await sleep(settle)
}
async function save(name,clip){
 const shot=await b.command('Page.captureScreenshot',{format:'webp',quality:82,...(clip?{clip:{...clip,scale:clip.scale??1}}:{}),captureBeyondViewport:false})
 const file=join(out,name);writeFileSync(file,Buffer.from(shot.data,'base64'))
 console.log('wrote',file,Math.round(statSync(file).size/1024)+' KiB')
}
const rect=sel=>b.evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height}})()`)
try{
 // Graphite world: the sandbox's default coastal scene (a fresh tab namespace).
 // The lower band of a wide view: sea, sand and the characters, at 2x density.
 await viewport(1280,800,2)
 await visit('/craft/playground/world',`document.querySelector('[data-world-sandbox]')?.dataset.worldSandbox==='ready'`,{settle:6000})
 await save('world-coastal.webp',{x:288,y:380,width:704,height:440,scale:480/704})

 // Motion studio: Ben seated on the ledge, sketching (the approved cadence).
 await viewport(1200,900,2)
 await visit('/craft/playground/motion',`document.querySelector('[data-motion-studio]')?.dataset.motionStudio==='playing'`,{settle:300,css:''})
 await b.evaluate(`[...document.querySelectorAll('[aria-label="action"] button')].find(x=>x.textContent==='sketch').click()`)
 await sleep(6500)
 const stage=await rect('[data-motion-studio] canvas')
 const ch=stage.height*.8,cw=ch*1.6
 await save('motion.webp',{x:stage.x+(stage.width-cw)/2,y:stage.y+stage.height-ch,width:cw,height:ch,scale:480/cw})

 // ASCII worlds: the original nature scene with its default clouds.
 await viewport(960,600)
 await visit('/craft/playground/ascii',`document.querySelector('[data-ascii-exhibit]')?.dataset.asciiExhibit==='running'`,{settle:5000})
 await save('ascii.webp')

 // Generative: a published study at its canonical seed, from its full-bleed
 // study view (the lab's square canvas is smaller than the preview).
 await viewport(960,600)
 await visit('/craft/curl-flow-i?seed=5d6cbc',`!!document.querySelector('canvas[data-genart-canvas]')`,{settle:9000,css:'[data-region]{visibility:hidden!important}#footer,[data-world-dock]{visibility:hidden!important}'})
 await save('generative.webp')

 // Buddy Run: the arcade launcher.
 await viewport(960,600)
 await visit('/play',`!!document.querySelector('canvas')`,{settle:2500})
 await save('buddy-run.webp')
}finally{await b.close()}
