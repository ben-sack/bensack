import {worldBrowser} from './world-browser-session.mjs'
import {writeFileSync,mkdirSync} from 'node:fs'
const base=process.argv[2]||'http://127.0.0.1:3041',out='.screenshots/world-preview/dock-welcome',api=`document.querySelector('canvas').__worldPreview`,s=`${api}.inspectEntrance()`
mkdirSync(out,{recursive:true});const b=await worldBrowser({port:9456,width:1250,height:900})
async function crop(name,clip){const r=await b.command('Page.captureScreenshot',{format:'png',clip:{...clip,scale:3}});writeFileSync(`${out}/${name}.png`,Buffer.from(r.data,'base64'))}
try{
 await b.command('Page.addScriptToEvaluateOnNewDocument',{source:`sessionStorage.clear();localStorage.clear()`})
 for(const scene of ['coastal','alpine'])for(const direction of [-1,1]){
  await b.command('Page.navigate',{url:base+'/world-preview?entrance=1&seed=7'});await b.waitFor(`${api}?.inspectEntrance`,30000);await b.evaluate(`${api}.loaded`)
  await b.evaluate(`${api}.skipEntrance();${api}.setScene('${scene}')`)
  await b.waitFor(`document.querySelector('canvas').dataset.scene==='${scene}'&&!document.querySelector('canvas').dataset.destination`)
  await b.evaluate(`${api}.replayEntrance({direction:${direction},fixture:true})`)
  for(const phase of ['grip','peek','greet','depthWalk']){
   await b.waitFor(`${s}.phase==='${phase}'${phase==='greet'?`&&${s}.age>1.5`:phase==='depthWalk'?`&&${s}.age>.75`:''}`)
   const pose=await b.evaluate(s)
   await crop(`${scene}-${direction}-${phase}-detail`,{x:pose.plan.start.x-110,y:pose.plan.start.y-120,width:220,height:170})
  }
  await b.waitFor(`${s}.phase==='groundedPet'&&${s}.frame==='petReach'`)
  const pose=await b.evaluate(s)
  await crop(`${scene}-${direction}-contact-detail`,{x:pose.plan.end.x-85,y:pose.plan.end.y-72,width:170,height:100})
 }
 console.log(JSON.stringify({errors:b.errors,failures:b.failures}))
}finally{await b.close()}
