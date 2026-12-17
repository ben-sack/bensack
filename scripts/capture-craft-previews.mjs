import {mkdirSync,writeFileSync,statSync} from 'node:fs'
import {join} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'
import {worldBrowser} from './world-browser-session.mjs'

// Regenerates the static exhibit previews in public/craft/previews/ from the
// real engines, served by a running site (development or production):
//   node scripts/capture-craft-previews.mjs http://127.0.0.1:3000 [--only=garage,control]
// Output is 960×600 WebP (clip scales account for 2x device pixel ratios).
// Each preview is a screenshot of the exhibit's own canvas with page chrome
// hidden: no artwork is edited, composited or generated. Living scenes are not
// byte-deterministic (autonomous behavior), so captures are reviewed visually
// before they replace the committed files. Not imported by the application.
const base=process.argv[2]||'http://127.0.0.1:3000'
const only=process.argv.find(a=>a.startsWith('--only='))?.slice(7).split(',')
const wanted=name=>!only||only.includes(name)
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
const VK={ArrowRight:39,Space:32}
const key=(type,code)=>b.command('Input.dispatchKeyEvent',{type,code,key:code==='Space'?' ':code,windowsVirtualKeyCode:VK[code]})
try{
 if(wanted('world')){
 // Graphite world: the sandbox's default coastal scene (a fresh tab namespace).
 // The lower band of a wide view: sea, sand and the characters, at 2x density.
 await viewport(1280,800,2)
 await visit('/craft/playground/world',`document.querySelector('[data-world-sandbox]')?.dataset.worldSandbox==='ready'`,{settle:6000})
 await save('world-coastal.webp',{x:288,y:380,width:704,height:440,scale:480/704})
 }

 if(wanted('motion')){
 // Motion studio: Ben seated on the ledge, sketching (the approved cadence).
 await viewport(1200,900,2)
 await visit('/craft/playground/motion',`document.querySelector('[data-motion-studio]')?.dataset.motionStudio==='playing'`,{settle:300,css:''})
 await b.evaluate(`[...document.querySelectorAll('[aria-label="action"] button')].find(x=>x.textContent==='sketch').click()`)
 await sleep(6500)
 const stage=await rect('[data-motion-studio] canvas')
 const ch=stage.height*.8,cw=ch*1.6
 await save('motion.webp',{x:stage.x+(stage.width-cw)/2,y:stage.y+stage.height-ch,width:cw,height:ch,scale:480/cw})
 }

 if(wanted('control')){
 // Graphite Control: Ben hanging from the lower ledge, reached by a held jump.
 await viewport(1200,900,2)
 await visit('/craft/playground/control',`document.querySelector('[data-control]')?.dataset.control==='ready'`,{settle:300,css:''})
 await b.evaluate(`[...document.querySelectorAll('[aria-label="place"] button')].find(x=>x.textContent==='ledges').click()`)
 await b.waitFor(`document.querySelector('[data-control]')?.dataset.controlPreset==='ledges'&&document.querySelector('[data-control]')?.dataset.control==='ready'`,30000)
 await key('keyDown','ArrowRight');await b.waitFor(`+document.querySelector('[data-control] canvas').dataset.controlX>document.querySelector('[data-control] canvas').getBoundingClientRect().width*.36`,15000);await key('keyUp','ArrowRight');await sleep(400)
 await key('keyDown','Space');await b.waitFor(`document.querySelector('[data-control] canvas').dataset.controlState==='hang'`,5000);await key('keyUp','Space')
 await sleep(1500)
 const stage=await rect('[data-control] canvas')
 const ch=stage.height*.78,cw=ch*1.6
 const ben=+(await b.evaluate(`document.querySelector('[data-control] canvas').dataset.controlX`))
 await save('control.webp',{x:stage.x+Math.max(0,Math.min(stage.width-cw,ben-cw*.42)),y:stage.y+stage.height-ch,width:cw,height:ch,scale:480/cw})
 }

 if(wanted('garage')){
 // Graphite Garage: the 993 parked, its door opened through the approved frames.
 await viewport(1200,900,2)
 await visit('/craft/playground/garage',`document.querySelector('[data-garage]')?.dataset.garage==='ready'`,{settle:300,css:''})
 await b.evaluate(`[...document.querySelectorAll('[aria-label="vehicle"] button')].find(x=>x.textContent==='door').click()`)
 await sleep(1500)
 const stage=await rect('[data-garage] canvas')
 const ch=stage.height,cw=ch*1.6
 await save('garage.webp',{x:stage.x+(stage.width-cw)/2,y:stage.y,width:cw,height:ch,scale:480/cw})
 }

 if(wanted('between-worlds')){
 // Between Worlds: the change at speed, the render pencilled in over the drawing.
 // Seeks through the development inspect API, so capture from `npm run dev`.
 await viewport(1200,900,2)
 await visit('/craft/playground/between-worlds',`document.querySelector('canvas')?.__betweenWorlds?.inspect().wheelsReady===true`,{settle:300})
 const api=`document.querySelector('canvas').__betweenWorlds`
 await b.evaluate(`(()=>{const a=${api};a.pause();a.seek(a.inspect().swapAt)})()`);await sleep(600)
 const stage=await rect('[data-between-worlds] canvas')
 const [cx,cy]=await b.evaluate(`${api}.inspect().carScreen`)
 const cw=640,ch=cw/1.6
 await save('between-worlds.webp',{x:stage.x+Math.max(0,Math.min(stage.width-cw,cx-cw/2)),y:stage.y+Math.max(0,Math.min(stage.height-ch,cy-ch*.62)),width:cw,height:ch,scale:480/cw})
 }

 if(wanted('ascii')){
 // ASCII worlds: the original nature scene with its default clouds.
 await viewport(960,600)
 await visit('/craft/playground/ascii',`document.querySelector('[data-ascii-exhibit]')?.dataset.asciiExhibit==='running'`,{settle:5000})
 await save('ascii.webp')
 }

 if(wanted('generative')){
 // Generative: a published study at its canonical seed, from its full-bleed
 // study view (the lab's square canvas is smaller than the preview).
 await viewport(960,600)
 await visit('/craft/curl-flow-i?seed=5d6cbc',`!!document.querySelector('canvas[data-genart-canvas]')`,{settle:9000,css:'[data-region]{visibility:hidden!important}#footer,[data-world-dock]{visibility:hidden!important}'})
 await save('generative.webp')
 }

 if(wanted('arcade')){
 // Buddy Run: the arcade launcher.
 await viewport(960,600)
 await visit('/play',`!!document.querySelector('canvas')`,{settle:2500})
 await save('buddy-run.webp')
 }
}finally{await b.close()}
