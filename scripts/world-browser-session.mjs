import {writeFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'
import {launchChrome,screenshotDirectory} from './browser/chrome.mjs'

// Disposable Chromium session for focused world regressions. No browser profiles,
// dependencies or persistent test controls are added to the application.
// Teardown watchdog. Rarely, after a session has fully closed (Chrome exited,
// results written), an unidentified handle keeps Node alive until the runner's
// deadline, turning a completed check into a timeout. Only after the *last*
// session closes, an unref'd timer reports the live handles and exits with the
// exit code the script already determined. It never fires when the process exits
// normally, and any new session cancels it. Assertions are unaffected.
const teardownPath=join(process.env.WORLD_ARTIFACT_DIR||screenshotDirectory(),'teardown.json')
const teardown={watchdogActivated:false,sessions:[]}
const handles=()=>process._getActiveHandles?.().map(h=>({type:h?.constructor?.name,fd:h?.fd??h?._handle?.fd,
 localAddress:h?.localAddress,localPort:h?.localPort,remoteAddress:h?.remoteAddress,remotePort:h?.remotePort,
 destroyed:h?.destroyed,readable:h?.readable,writable:h?.writable}))
function saveTeardown(){mkdirSync(join(teardownPath,'..'),{recursive:true});writeFileSync(teardownPath,JSON.stringify(teardown,null,2)+'\n')}
let teardownWatchdog=null
function armTeardownWatchdog(){
 clearTimeout(teardownWatchdog)
 teardownWatchdog=setTimeout(()=>{
  teardown.watchdogActivated=true;teardown.liveHandles=handles();saveTeardown()
  console.error('world-browser-session: process still alive 10s after the last browser closed; exiting with its existing code. Live handles:',JSON.stringify(teardown.liveHandles))
  process.exit(process.exitCode??0)
 },10000)
 teardownWatchdog.unref()
}

export async function worldBrowser({width=1440,height=900,dpr=1,mobile=false,consoleErrors=false,args=[],headed=false}={}) {
 clearTimeout(teardownWatchdog);teardownWatchdog=null
 const launched=await launchChrome({args,headed}),errors=[],failures=[],requests=[]
 let socket,sessionId,seq=0,requestClose,closed=false
 const pending=new Map(),handlers=new Set()
 const close=async()=>{
  if(closed)return;closed=true
  // Let Chromium flush its profile before terminating the launcher. Linux
  // subprocesses can still write after the launcher's exit event.
  if(socket?.readyState===WebSocket.OPEN&&requestClose)await Promise.race([requestClose().catch(()=>{}),sleep(1000)])
  for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error('Browser session closed'))}
  pending.clear();socket?.close();await launched.close()
  teardown.sessions.push({closedAt:new Date().toISOString(),cdpPort:launched.port,socketState:socket?.readyState,chromeStderrFd:launched.chrome.stderr?._handle?.fd,handles:handles()});saveTeardown()
  armTeardownWatchdog()
 }
 try{
  const {connection}=launched
   socket=new WebSocket(connection.webSocketDebuggerUrl);await new Promise((r,j)=>{socket.onopen=r;socket.onerror=j})
   socket.onclose=()=>{
    for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error('Chrome CDP connection closed'))}
    pending.clear()
   }
  socket.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);if(p){pending.delete(m.id);clearTimeout(p.timer);m.error?p.reject(Error(JSON.stringify(m.error))):p.resolve(m.result)}}
   else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails)
   else if(consoleErrors&&m.method==='Runtime.consoleAPICalled'&&m.params.type==='error')errors.push(m.params.args.map(a=>a.value||a.description).join(' '))
   else if(m.method==='Network.responseReceived'&&m.params.response.status>=400)failures.push({url:m.params.response.url,status:m.params.response.status})
   else if(m.method==='Network.requestWillBeSent')requests.push(m.params.request.url)
   if(m.method)for(const handler of handlers)handler(m)
  }
   const command=(method,params={},attach=true)=>new Promise((resolve,reject)=>{
    if(socket.readyState!==WebSocket.OPEN){reject(Error('Chrome CDP connection is not open: '+method));return}
    const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error('CDP timeout: '+method))},30000)
    pending.set(id,{resolve,reject,timer})
    try{socket.send(JSON.stringify({id,method,params,...(attach&&sessionId?{sessionId}:{})}))}
    catch(error){clearTimeout(timer);pending.delete(id);reject(error)}
   })
  requestClose=()=>command('Browser.close',{},false)
  const {targetId}=await command('Target.createTarget',{url:'about:blank'},false);({sessionId}=await command('Target.attachToTarget',{targetId,flatten:true},false))
  await command('Page.enable');await command('Runtime.enable');await command('Network.enable');await command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:dpr,mobile})
  const evaluate=async expression=>{const r=await command('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value}
  const waitFor=async(expression,timeout=15000)=>{const start=Date.now();while(Date.now()-start<timeout){if(await evaluate(expression))return;await sleep(40)}await screenshot(screenshotDirectory(`failure-${process.pid}.png`)).catch(()=>{});throw Error('Timed out: '+expression+'\n'+JSON.stringify(await evaluate(`({canvas:{...document.querySelector('canvas[data-phase]')?.dataset},notice:document.body.innerText.slice(-500)})`)))}
  await command('Page.addScriptToEvaluateOnNewDocument',{source:'window.__worldBrowserDocument=crypto.randomUUID()'})
  const reload=async()=>{const previous=await evaluate('window.__worldBrowserDocument');await command('Page.reload');await waitFor(`window.__worldBrowserDocument&&window.__worldBrowserDocument!==${JSON.stringify(previous)}`)}
  const screenshot=async path=>{mkdirSync(join(path,'..'),{recursive:true});const {data}=await command('Page.captureScreenshot',{format:'png'});writeFileSync(path,Buffer.from(data,'base64'))}
  return {command,evaluate,waitFor,screenshot,reload,close,errors,failures,requests,onEvent(handler){handlers.add(handler);return()=>handlers.delete(handler)}}
 }catch(error){await close();throw error}
}
