import {spawn} from 'node:child_process'
import {accessSync,constants,mkdtempSync,readFileSync,rmSync,statSync} from 'node:fs'
import {delimiter,join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {setTimeout as sleep} from 'node:timers/promises'

export function chromeExecutable({env=process.env,platform=process.platform}={}){
  const override=env.CHROME_PATH||env.GRAPHITE_CHROME
  const candidates=override?[override]:[
    ...(platform==='darwin'?['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/Applications/Chromium.app/Contents/MacOS/Chromium']:[]),
    ...(env.PATH||'').split(delimiter).flatMap(dir=>['google-chrome','google-chrome-stable','chromium','chromium-browser'].map(name=>join(dir,name))),
  ]
  for(const file of candidates)try{accessSync(file,constants.X_OK);if(statSync(file).isFile())return resolve(file)}catch{}
  throw Error(override?`CHROME_PATH is not executable: ${override}`:'Chrome/Chromium not found. Install it or set CHROME_PATH to its executable (see docs/DEVELOPMENT.md).')
}

export function screenshotDirectory(...parts){
  return join(process.env.WORLD_ARTIFACT_DIR||join(process.cwd(),'.screenshots/world-preview'),...parts)
}

// Chrome chooses its own debug port; no probing, reserved constants or race
// between releasing a test port and starting another browser.
// headed: a real window on the real GPU (frame-timing checks); default headless.
export async function launchChrome({args=[],env=process.env,timeoutMs=15000,headed=false}={}){
  const executable=chromeExecutable({env}),profile=mkdtempSync(join(tmpdir(),'sack-chrome-'))
  let failure,stderr='',closed=false
  const chrome=spawn(executable,[...(headed?[]:['--headless=new','--disable-gpu']),'--no-first-run','--no-default-browser-check','--hide-scrollbars',
    '--remote-debugging-address=127.0.0.1','--remote-debugging-port=0',`--user-data-dir=${profile}`,
    ...(env.CHROME_NO_SANDBOX==='1'?['--no-sandbox']:[]),...args,'about:blank'],{env,stdio:['ignore','ignore','pipe']})
  chrome.on('error',error=>{failure=error})
  chrome.stderr.on('data',data=>{stderr=(stderr+data).slice(-8000)})
  const exited=new Promise(resolve=>{chrome.once('exit',resolve);chrome.once('error',resolve)})
  async function close(){
    if(closed)return;closed=true
    for(const [signal,handler] of signals)process.removeListener(signal,handler)
    process.removeListener('exit',onExit)
    await Promise.race([exited,sleep(500)])
    if(chrome.exitCode===null&&chrome.signalCode===null){chrome.kill('SIGTERM');await Promise.race([exited,sleep(2000)])}
    if(chrome.exitCode===null&&chrome.signalCode===null){chrome.kill('SIGKILL');await Promise.race([exited,sleep(1000)])}
    // A Chromium descendant can inherit stderr beyond the launcher's exit.
    // Node exposes this pipe as a Socket; waiting for child 'exit' alone does
    // not close it. We own this diagnostic stream and no longer consume it.
    chrome.stderr.destroy()
    rmSync(profile,{recursive:true,force:true,maxRetries:10,retryDelay:100})
  }
  const onExit=()=>{chrome.kill('SIGTERM');try{rmSync(profile,{recursive:true,force:true})}catch{}}
  const signals=[['SIGINT',()=>{void close().finally(()=>process.exit(130))}],['SIGTERM',()=>{void close().finally(()=>process.exit(143))}]]
  signals.forEach(([signal,handler])=>process.once(signal,handler));process.once('exit',onExit)
  try{
    const start=Date.now()
    while(Date.now()-start<timeoutMs){
      if(failure||chrome.exitCode!==null||chrome.signalCode!==null)throw failure||Error(`Chrome exited during startup (${chrome.exitCode??chrome.signalCode})`)
      let data
      try{data=readFileSync(join(profile,'DevToolsActivePort'),'utf8').trim().split('\n')}catch{}
      if(data?.length>=2&&/^\d+$/.test(data[0]))return {profile,chrome,port:Number(data[0]),connection:{webSocketDebuggerUrl:`ws://127.0.0.1:${data[0]}${data[1]}`},close}
      await sleep(40)
    }
    throw Error(`Chrome debugging endpoint did not become ready within ${timeoutMs}ms`)
  }catch(error){await close();throw Object.assign(Error(`${error.message}\n${stderr}`,{cause:error}),{profile})}
}
