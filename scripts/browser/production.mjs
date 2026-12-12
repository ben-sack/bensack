import {spawn} from 'node:child_process'
import {mkdirSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {join,resolve} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'
import {chromeExecutable} from './chrome.mjs'

const root=fileURLToPath(new URL('../../',import.meta.url))
const skipBuild=process.argv.includes('--skip-build')
const artifacts=resolve(process.env.WORLD_ARTIFACT_DIR||join(root,'.screenshots/world-preview/runs',new Date().toISOString().replace(/[:.]/g,'-')))
const env={...process.env,WORLD_ARTIFACT_DIR:artifacts,NEXT_TELEMETRY_DISABLED:'1'}
const report={node:process.version,platform:process.platform,started:new Date().toISOString(),checks:[],artifacts}
const children=new Set();let interrupted=false
mkdirSync(artifacts,{recursive:true})

async function stop(child){
  if(child.exitCode!==null||child.signalCode!==null)return
  const exited=new Promise(resolve=>child.once('exit',resolve))
  const signal=name=>{try{process.kill(-child.pid,name)}catch{child.kill(name)}}
  signal('SIGTERM');await Promise.race([exited,sleep(2000)])
  if(child.exitCode===null&&child.signalCode===null){signal('SIGKILL');await exited}
}
async function cleanup(){await Promise.allSettled([...children].map(stop))}
for(const [signal,code] of [['SIGINT',130],['SIGTERM',143]])process.once(signal,()=>{interrupted=true;void cleanup().finally(()=>process.exit(code))})

function launch(file,argv,name){
  const child=spawn(process.execPath,[file,...argv],{cwd:root,env,detached:true,stdio:['ignore','pipe','pipe']})
  children.add(child)
  let log=''
  const capture=data=>{log+=data;process.stdout.write(data)}
  child.stdout.on('data',capture);child.stderr.on('data',capture)
  const done=new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',(code,signal)=>resolve({code,signal}))})
  done.catch(()=>{})
  return {child,done,log:()=>log,save:()=>writeFileSync(join(artifacts,name+'.log'),log)}
}
async function check(file,argv,name,timeoutMs=180000){
  const start=Date.now(),p=launch(file,argv,name)
  let timer
  try{
    const result=await Promise.race([p.done,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(`${name} exceeded ${timeoutMs}ms`)),timeoutMs)})])
    if(result.code!==0)throw Error(`${name} exited ${result.code??result.signal}`)
    report.checks.push({name,status:'passed',ms:Date.now()-start})
  }catch(error){report.checks.push({name,status:'failed',ms:Date.now()-start,error:error.message});throw error}
  finally{clearTimeout(timer);await stop(p.child);p.save();children.delete(p.child)}
}

let server
try{
  report.chrome=chromeExecutable()
  if(!skipBuild)await check(join(root,'node_modules/next/dist/bin/next'),['build'],'build',600000)
  server=launch(join(root,'node_modules/next/dist/bin/next'),['start','--hostname','127.0.0.1','--port','0'],'server')
  const start=Date.now();let base,ready=false
  while(Date.now()-start<30000){
    if(server.child.exitCode!==null||server.child.signalCode!==null)throw Error('Production server exited before readiness; see server.log')
    const match=server.log().match(/http:\/\/127\.0\.0\.1:(\d+)/)
    if(match&&Number(match[1])>0){base=match[0];try{const r=await fetch(base,{signal:AbortSignal.timeout(1000)});if(r.ok){ready=true;break}}catch{}}
    await sleep(100)
  }
  if(!ready)throw Error('Production server did not become ready within 30 seconds')
  report.base=base
  for(const [file,extra] of [['world-home-browser.mjs',[]],['work-world-browser.mjs',['--production']],['world-home-traversal-browser.mjs',[]],['world-home-retention-browser.mjs',['retained','--assert']]]){
    if(interrupted)break
    await check(join(root,'scripts',file),[base,...extra],file.replace('.mjs',''))
  }
  report.status='passed'
}catch(error){report.status='failed';report.error=error.message;console.error(error);process.exitCode=1}
finally{
  await cleanup();server?.save()
  report.finished=new Date().toISOString();writeFileSync(join(artifacts,'report.json'),JSON.stringify(report,null,2)+'\n')
  console.log(`Browser report: ${join(artifacts,'report.json')}`)
}
