import {spawn} from 'node:child_process'
import {mkdtempSync,rmSync,writeFileSync,mkdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'

// Disposable Chromium session for focused world regressions. No browser profiles,
// dependencies or persistent test controls are added to the application.
export async function worldBrowser({port=9384,width=1440,height=900,dpr=1}={}) {
 const profile=mkdtempSync(join(tmpdir(),'sack-review-')),errors=[],failures=[],requests=[]
 const chrome=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--hide-scrollbars',`--remote-debugging-port=${port}`,`--user-data-dir=${profile}`,'about:blank'],{stdio:'ignore'})
 let socket,sessionId,seq=0
 const pending=new Map(),handlers=new Set()
 const close=async()=>{socket?.close();chrome.kill('SIGTERM');await sleep(200);try{rmSync(profile,{recursive:true,force:true})}catch{}}
 try{
  let connection
  for(let i=0;i<80;i++){try{connection=await(await fetch(`http://127.0.0.1:${port}/json/version`)).json();break}catch{await sleep(100)}}
  if(!connection)throw Error('Chromium debug endpoint unavailable')
  socket=new WebSocket(connection.webSocketDebuggerUrl);await new Promise((r,j)=>{socket.onopen=r;socket.onerror=j})
  socket.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);if(p){pending.delete(m.id);clearTimeout(p.timer);m.error?p.reject(Error(JSON.stringify(m.error))):p.resolve(m.result)}}
   else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails)
   else if(m.method==='Network.responseReceived'&&m.params.response.status>=400)failures.push({url:m.params.response.url,status:m.params.response.status})
   else if(m.method==='Network.requestWillBeSent')requests.push(m.params.request.url)
   if(m.method)for(const handler of handlers)handler(m)
  }
  const command=(method,params={},attach=true)=>new Promise((resolve,reject)=>{const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error('CDP timeout: '+method))},30000);pending.set(id,{resolve,reject,timer});socket.send(JSON.stringify({id,method,params,...(attach&&sessionId?{sessionId}:{})}))})
  const {targetId}=await command('Target.createTarget',{url:'about:blank'},false);({sessionId}=await command('Target.attachToTarget',{targetId,flatten:true},false))
  await command('Page.enable');await command('Runtime.enable');await command('Network.enable');await command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:dpr,mobile:false})
  const evaluate=async expression=>{const r=await command('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value}
  const waitFor=async(expression,timeout=15000)=>{const start=Date.now();while(Date.now()-start<timeout){if(await evaluate(expression))return;await sleep(40)}throw Error('Timed out: '+expression+'\n'+JSON.stringify(await evaluate(`({canvas:document.querySelector('canvas[data-phase]')?.dataset,notice:document.body.innerText.slice(-500)})`)))}
  await command('Page.addScriptToEvaluateOnNewDocument',{source:'window.__worldBrowserDocument=crypto.randomUUID()'})
  const reload=async()=>{const previous=await evaluate('window.__worldBrowserDocument');await command('Page.reload');await waitFor(`window.__worldBrowserDocument&&window.__worldBrowserDocument!==${JSON.stringify(previous)}`)}
  const screenshot=async path=>{mkdirSync(join(path,'..'),{recursive:true});const {data}=await command('Page.captureScreenshot',{format:'png'});writeFileSync(path,Buffer.from(data,'base64'))}
  return {command,evaluate,waitFor,screenshot,reload,close,errors,failures,requests,onEvent(handler){handlers.add(handler);return()=>handlers.delete(handler)}}
 }catch(error){await close();throw error}
}
