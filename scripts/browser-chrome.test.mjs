import {test} from 'node:test'
import assert from 'node:assert/strict'
import {chmodSync,existsSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {chromeExecutable,launchChrome} from './browser/chrome.mjs'

function fixture(body=''){
  const dir=mkdtempSync(join(tmpdir(),'chrome-test-')),file=join(dir,'chromium')
  writeFileSync(file,'#!/usr/bin/env node\n'+body);chmodSync(file,0o755)
  return {dir,file,close:()=>rmSync(dir,{recursive:true,force:true})}
}
test('Chrome discovery supports explicit paths and Linux PATH without machine assumptions',()=>{
  const f=fixture()
  try{
    assert.equal(chromeExecutable({env:{CHROME_PATH:f.file},platform:'linux'}),f.file)
    assert.equal(chromeExecutable({env:{PATH:f.dir},platform:'linux'}),f.file)
    assert.throws(()=>chromeExecutable({env:{CHROME_PATH:f.dir},platform:'linux'}),/not executable/)
    assert.throws(()=>chromeExecutable({env:{CHROME_PATH:join(f.dir,'missing'),PATH:f.dir},platform:'linux'}),/not executable/)
    assert.throws(()=>chromeExecutable({env:{PATH:f.dir+'-missing'},platform:'linux'}),/CHROME_PATH/)
  }finally{f.close()}
})
test('Chrome sessions allocate distinct endpoints and remove profiles on idempotent close',async()=>{
  const f=fixture(`
const fs=require('node:fs'),http=require('node:http'),path=require('node:path');
const profile=process.argv.find(a=>a.startsWith('--user-data-dir=')).split('=').slice(1).join('=');
const server=http.createServer((req,res)=>res.end('fake Chrome'));
server.listen(0,'127.0.0.1',()=>fs.writeFileSync(path.join(profile,'DevToolsActivePort'),server.address().port+'\\n/devtools/browser/test\\n'));
`)
  let a,b
  try{
    const env={...process.env,CHROME_PATH:f.file}
    a=await launchChrome({env});b=await launchChrome({env})
    assert.notEqual(a.port,b.port);assert.notEqual(a.profile,b.profile)
    assert.ok(a.connection.webSocketDebuggerUrl.startsWith(`ws://127.0.0.1:${a.port}/`))
    assert.equal(await(await fetch(`http://127.0.0.1:${a.port}`)).text(),'fake Chrome')
    await a.close();await a.close();assert.equal(existsSync(a.profile),false)
    assert.equal(await(await fetch(`http://127.0.0.1:${b.port}`)).text(),'fake Chrome')
  }finally{await a?.close();await b?.close();f.close()}
})
test('Chrome startup failures and timeouts report stderr and release temporary profiles',async()=>{
  for(const [body,timeoutMs,expected] of [[`console.error('launch fixture failed');process.exit(7)`,3000,/launch fixture failed/],[`setInterval(()=>{},1000)`,150,/within 150ms/]]){
    const f=fixture(body)
    try{
      await assert.rejects(launchChrome({env:{...process.env,CHROME_PATH:f.file},timeoutMs}),error=>{
        assert.match(error.message,expected);assert.equal(existsSync(error.profile),false);return true
      })
    }finally{f.close()}
  }
})

test('close releases stderr even when a surviving descendant inherited the pipe',async()=>{
 const f=fixture(`
const fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process');
const profile=process.argv.find(a=>a.startsWith('--user-data-dir=')).split('=').slice(1).join('=');
const child=spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:['ignore','ignore',2]});
fs.writeFileSync(path.join(__dirname,'descendant.pid'),String(child.pid));
fs.writeFileSync(path.join(profile,'DevToolsActivePort'),'12345\\n/devtools/browser/test\\n');
setInterval(()=>{},1000);
`)
 let browser,pid
 try{
  browser=await launchChrome({env:{...process.env,CHROME_PATH:f.file}})
  pid=Number(readFileSync(join(f.dir,'descendant.pid'),'utf8'))
  await browser.close()
  assert.equal(browser.chrome.stderr.destroyed,true,'owned pipe cannot hold Node alive')
  assert.doesNotThrow(()=>process.kill(pid,0),'fixture descendant still holds its end of the pipe')
  await browser.close()
 }finally{
  await browser?.close()
  if(!pid&&existsSync(join(f.dir,'descendant.pid')))pid=Number(readFileSync(join(f.dir,'descendant.pid'),'utf8'))
  if(pid)try{process.kill(pid,'SIGTERM')}catch{}
  f.close()
 }
})
