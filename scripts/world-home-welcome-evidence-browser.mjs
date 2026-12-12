import {mkdirSync,writeFileSync,rmSync,existsSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {execFileSync} from 'node:child_process'
import {setTimeout as sleep} from 'node:timers/promises'
import {worldBrowser} from './world-browser-session.mjs'

// Visual evidence for the first-visit welcome and retained Home, recorded from the
// real runtime and approved artwork through CDP screencast frames. Requires ffmpeg
// on PATH; outputs are ignored review artifacts.
// Usage: node scripts/world-home-welcome-evidence-browser.mjs <dev base> [take ...] [--compare=<baseline dev base>]
const base=process.argv[2]||'http://127.0.0.1:3000'
const compare=process.argv.find(a=>a.startsWith('--compare='))?.slice(10)
const wanted=process.argv.slice(3).filter(a=>!a.startsWith('--'))
const out=resolve(join(process.env.WORLD_ARTIFACT_DIR||'.screenshots/world-preview','home-welcome','recordings'));mkdirSync(out,{recursive:true})
const canvas=`document.querySelector('canvas[data-world-audio-interaction]')`,api=`${canvas}?.__worldPreview`
const report={}

async function session({width,height,dpr=1,mobile=false},name,run){
 const b=await worldBrowser({width,height,dpr,mobile}),frames=[],dir=join(out,name+'-frames')
 rmSync(dir,{recursive:true,force:true});mkdirSync(dir,{recursive:true})
 let recording=false
 b.onEvent(m=>{if(m.method!=='Page.screencastFrame')return
  b.command('Page.screencastFrameAck',{sessionId:m.params.sessionId}).catch(()=>{})
  if(!recording)return
  const file=join(dir,String(frames.length).padStart(5,'0')+'.jpg');writeFileSync(file,Buffer.from(m.params.data,'base64'));frames.push({file,t:m.params.metadata.timestamp})})
 const record={async start(){recording=true;await b.command('Page.startScreencast',{format:'jpeg',quality:82,everyNthFrame:1})},
  async stop(){await sleep(300);recording=false;await b.command('Page.stopScreencast')}}
 try{const result=await run(b,record);report[name]={...result,frames:frames.length}}
 finally{await b.close()}
 if(frames.length<2){report[name].video=null;return}
 // Real-time encode from capture timestamps (variable frame durations).
 const list=frames.map((f,i)=>`file '${f.file}'\nduration ${Math.max(.001,((frames[i+1]?.t??f.t+1/30)-f.t)).toFixed(4)}`).join('\n')+`\nfile '${frames.at(-1).file}'\n`
 writeFileSync(join(dir,'list.txt'),list)
 const video=join(out,name+'.mp4')
 execFileSync('ffmpeg',['-y','-loglevel','error','-f','concat','-safe','0','-i',join(dir,'list.txt'),'-vf','scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p','-r','30','-movflags','+faststart',video])
 rmSync(dir,{recursive:true,force:true})
 report[name].video=video;report[name].seconds=+(frames.at(-1).t-frames[0].t).toFixed(2)
}
async function freshHome(b,{scene}={}){
 await b.command('Page.navigate',{url:base+'/'});await b.waitFor(`${api}?.inspectHome`,60000);await b.evaluate(`${api}.loaded`)
 if(scene&&(await b.evaluate(`${canvas}.dataset.scene`))!==scene){await b.evaluate(`${api}.setScene('${scene}')`);await b.waitFor(`${canvas}.dataset.scene==='${scene}'&&!${canvas}.dataset.destination`,20000)}
 await b.evaluate(`sessionStorage.clear()`);await b.reload();await b.waitFor(`${api}?.inspectHome`,60000)
}
const phases=b=>b.evaluate(`${api}.inspectHome().welcome`)
async function firstVisit(b,record,scene){
 await b.evaluate(`localStorage.clear();sessionStorage.clear()`).catch(()=>{})
 await freshHome(b,{scene});await b.evaluate(`sessionStorage.clear()`)
 await record.start();await b.reload();await b.waitFor(`${api}?.inspectHome`,60000)
 await b.waitFor(`${canvas}.dataset.phase==='autonomous'`,90000);await sleep(1500);await record.stop()
 const w=await phases(b);return {phases:w.phases,history:w.history,reason:w.reason,arrival:w.arrival,handoffs:w.handoffs}
}
async function devTake(b,record,id,{rate=1,environmentHold}={}){
 await b.command('Page.navigate',{url:base+'/dev'});await b.waitFor(`${api}?.runPreview&&${api}.inspectPreview().ready`,60000)
 await b.evaluate(`document.querySelector('[data-world-preview-controls] button[aria-controls="world-preview-panel"]')?.getAttribute('aria-expanded')==='true'&&document.querySelector('[data-world-preview-controls] button[aria-controls="world-preview-panel"]').click()`)
 await b.evaluate(`${api}.setPreviewRate(${rate})`);await sleep(400)
 await record.start()
 const ok=await b.evaluate(`${api}.runPreview('${id}',${JSON.stringify({environmentHold})})`)
 await b.waitFor(`${api}.inspectPreview().complete===true`,180000);await sleep(1200);await record.stop()
 return {ok,entrance:await b.evaluate(`${api}.inspectEntrance()`).then(s=>({phases:s.phases??s.history.map(h=>h.phase),history:s.history,reason:s.reason})).catch(()=>null)}
}
const takes={
 'welcome-desktop-coastal':()=>session({width:1440,height:900},'welcome-desktop-coastal',(b,r)=>firstVisit(b,r,'coastal')),
 'welcome-desktop-alpine':()=>session({width:1440,height:900},'welcome-desktop-alpine',(b,r)=>firstVisit(b,r,'alpine')),
 'welcome-mobile-coastal':()=>session({width:390,height:844,dpr:2,mobile:true},'welcome-mobile-coastal',(b,r)=>firstVisit(b,r,'coastal')),
 'welcome-mobile-alpine':()=>session({width:390,height:844,dpr:2,mobile:true},'welcome-mobile-alpine',(b,r)=>firstVisit(b,r,'alpine')),
 'welcome-slow-quarter':()=>session({width:1440,height:900},'welcome-slow-quarter',(b,r)=>devTake(b,r,'homeWelcome',{rate:.25})),
 'andy-arrival':()=>session({width:1440,height:900},'andy-arrival',(b,r)=>devTake(b,r,'andyArrival',{environmentHold:.4})),
 'dock-entrance':()=>session({width:1440,height:900},'dock-entrance',(b,r)=>devTake(b,r,'welcome')),
 'home-work-home':()=>session({width:1440,height:900},'home-work-home',async(b,r)=>{
  await freshHome(b);await b.evaluate(`${api}.skipEntrance()`);await sleep(2500)
  await r.start();await sleep(800)
  const dock=label=>b.evaluate(`document.querySelector('#footer button[aria-label="${label}"]').click()`)
  const before=await b.evaluate(`${api}.inspectHome()`)
  await dock('Work');await b.waitFor(`document.querySelector('[data-document-world="work"]')?.dataset.ready==='true'`,30000);await sleep(2500)
  const away=await b.evaluate(`${api}.inspectHome()`)
  await dock('Home');await b.waitFor(`location.pathname==='/'`);await sleep(2500)
  const after=await b.evaluate(`${api}.inspectHome()`);await r.stop()
  return {before:{ben:before.ben,andy:before.andy},away:away.lifecycle,after:{ben:after.ben,andy:after.andy,lifecycle:after.lifecycle,assets:after.assets,reveal:after.reveal}}
 }),
}
for(const [name,run] of Object.entries(takes))if(!wanted.length||wanted.includes(name)){process.stdout.write(name+'… ');await run();console.log(report[name].video?'ok':'no frames')}
// Dock-entrance regression: the same /dev take on an untouched baseline dev server.
if(compare&&(!wanted.length||wanted.includes('dock-entrance'))){
 const saved=base;const mod={base:compare}
 await session({width:1440,height:900},'dock-entrance-baseline',async(b,r)=>{
  await b.command('Page.navigate',{url:mod.base+'/dev'});await b.waitFor(`${api}?.runPreview&&${api}.inspectPreview().ready`,60000)
  await b.evaluate(`document.querySelector('[data-world-preview-controls] button[aria-controls="world-preview-panel"]')?.getAttribute('aria-expanded')==='true'&&document.querySelector('[data-world-preview-controls] button[aria-controls="world-preview-panel"]').click()`)
  await sleep(400);await r.start();const ok=await b.evaluate(`${api}.runPreview('welcome',{})`)
  await b.waitFor(`${api}.inspectPreview().complete===true`,90000);await sleep(1200);await r.stop()
  return {ok,base:saved&&mod.base,entrance:await b.evaluate(`${api}.inspectEntrance()`).then(s=>({phases:s.history.map(h=>h.phase),history:s.history,reason:s.reason}))}
 })
 const durations=h=>Object.fromEntries(h.slice(0,-1).map((e,i)=>[e.phase,+(h[i+1].t-e.t).toFixed(4)]))
 report.dockComparison={branch:durations(report['dock-entrance'].entrance.history),baseline:durations(report['dock-entrance-baseline'].entrance.history)}
}
writeFileSync(join(out,'evidence.json'),JSON.stringify(report,null,1))
console.log(JSON.stringify(Object.fromEntries(Object.entries(report).map(([k,v])=>[k,v.video?{video:v.video.replace(process.cwd()+'/',''),seconds:v.seconds,frames:v.frames,reason:v.reason??v.entrance?.reason}:v])),null,1))
