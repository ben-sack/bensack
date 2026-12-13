import {spawn} from 'node:child_process'
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {join,resolve} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'
import {chromeExecutable} from './chrome.mjs'
import {selectedChecks} from './suites.mjs'
import {checkoutLock} from './checkout-lock.mjs'

const root=fileURLToPath(new URL('../../',import.meta.url))
const skipBuild=process.argv.includes('--skip-build')
const selection=selectedChecks(process.argv.slice(2))
let releaseCheckout=()=>{}
const artifacts=resolve(process.env.WORLD_ARTIFACT_DIR||join(root,'.screenshots/world-preview/runs',new Date().toISOString().replace(/[:.]/g,'-')))
const env={...process.env,WORLD_ARTIFACT_DIR:artifacts,NEXT_TELEMETRY_DISABLED:'1'}
const report={node:process.version,platform:process.platform,mode:selection.development?'development':'production',suite:selection.suite,started:new Date().toISOString(),checks:[],artifacts}
const children=new Set();let interrupted=false
mkdirSync(artifacts,{recursive:true})
const saveReport=()=>writeFileSync(join(artifacts,'report.json'),JSON.stringify(report,null,2)+'\n')

async function stop(child){
  if(!child.pid||child.exitCode!==null||child.signalCode!==null)return
  const exited=new Promise(resolve=>child.once('exit',resolve))
  const signal=name=>{try{process.kill(-child.pid,name)}catch{child.kill(name)}}
  signal('SIGTERM');await Promise.race([exited,sleep(2000)])
  if(child.exitCode===null&&child.signalCode===null){signal('SIGKILL');await exited}
}
async function cleanup(){await Promise.allSettled([...children].map(stop))}
for(const [signal,code] of [['SIGINT',130],['SIGTERM',143]])process.once(signal,()=>{interrupted=true;void cleanup().finally(()=>{
  report.status='interrupted';report.finished=new Date().toISOString();saveReport();releaseCheckout();process.exit(code)
})})

function launch(file,argv,name,childArtifacts=artifacts){
  const child=spawn(process.execPath,[file,...argv],{cwd:root,env:{...env,WORLD_ARTIFACT_DIR:childArtifacts},detached:true,stdio:['ignore','pipe','pipe']})
  children.add(child)
  let log=''
  const capture=data=>{log+=data;process.stdout.write(data)}
  child.stdout.on('data',capture);child.stderr.on('data',capture)
  const done=new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',(code,signal)=>resolve({code,signal}))})
  done.catch(()=>{})
  return {child,done,log:()=>log,save:()=>writeFileSync(join(artifacts,name+'.log'),log)}
}
async function check(file,argv,name,timeoutMs=180000){
  const childArtifacts=join(artifacts,name)
  mkdirSync(childArtifacts,{recursive:true})
  const start=Date.now(),p=launch(file,argv,name,childArtifacts)
  let timer
  try{
    const result=await Promise.race([p.done,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(`${name} exceeded ${timeoutMs}ms`)),timeoutMs)})])
    if(result.code!==0)throw Error(`${name} exited ${result.code??result.signal}`)
    report.checks.push({name,status:'passed',ms:Date.now()-start})
  }catch(error){report.checks.push({name,status:'failed',ms:Date.now()-start,error:error.message});throw error}
  finally{
    clearTimeout(timer);await stop(p.child);p.save();children.delete(p.child)
    const entry=report.checks.at(-1)
    try{entry.teardown=JSON.parse(readFileSync(join(childArtifacts,'teardown.json'),'utf8'))}
    catch{entry.teardown={watchdogActivated:null,diagnostics:'not produced'}}
    saveReport()
  }
}

let server
try{
  releaseCheckout=checkoutLock(join(root,'.screenshots/world-preview'))
  report.status='running';saveReport()
  report.chrome=chromeExecutable()
  if(!selection.development&&!skipBuild)await check(join(root,'node_modules/next/dist/bin/next'),['build'],'build',600000)
  server=launch(join(root,'node_modules/next/dist/bin/next'),[selection.development?'dev':'start','--hostname','127.0.0.1','--port','0'],'server')
  const start=Date.now();let base,ready=false
  while(Date.now()-start<30000){
    if(server.child.exitCode!==null||server.child.signalCode!==null)throw Error('Managed server exited before readiness; see server.log')
    const match=server.log().match(/http:\/\/127\.0\.0\.1:(\d+)/)
    if(match&&Number(match[1])>0){base=match[0];try{const r=await fetch(base,{signal:AbortSignal.timeout(1000)});if(r.ok){ready=true;break}}catch{}}
    await sleep(100)
  }
  if(!ready)throw Error('Managed server did not become ready within 30 seconds')
  report.base=base
  for(const [file,extra,timeoutMs] of selection.checks){
    if(interrupted)break
    // One failure must not conceal the other release checks. No automatic retries:
    // the original failure and every subsequent outcome remain in report.json.
    try{await check(join(root,'scripts',file),[base,...extra],file.replace('.mjs',''),timeoutMs)}
    catch(error){console.error(error)}
  }
  report.status=report.checks.some(c=>c.status==='failed')?'failed':'passed'
  if(report.status==='failed')process.exitCode=1
}catch(error){report.status='failed';report.error=error.message;console.error(error);process.exitCode=1}
finally{
  await cleanup();server?.save()
  releaseCheckout()
  report.finished=new Date().toISOString();saveReport()
  console.log(`Browser report: ${join(artifacts,'report.json')}`)
}
