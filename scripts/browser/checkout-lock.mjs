import {mkdirSync,readFileSync,rmdirSync,unlinkSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'

// Next dev/build/start share generated state. Serialize managed runs in a
// checkout; distinct worktrees remain independent. Never steal a stale lock.
export function checkoutLock(parent) {
  mkdirSync(parent,{recursive:true})
  const directory=join(parent,'managed-browser.lock'),owner=join(directory,'owner.json')
  try{mkdirSync(directory)}
  catch(error){
    if(error.code!=='EEXIST')throw error
    let detail='unknown owner'
    try{detail=readFileSync(owner,'utf8').trim()}catch{}
    throw Error(`Another managed browser run owns this checkout (${detail}). Stop it before retrying; inspect a stale lock manually.`)
  }
  try{writeFileSync(owner,JSON.stringify({pid:process.pid,started:new Date().toISOString()}))}
  catch(error){try{unlinkSync(owner)}catch{}rmdirSync(directory);throw error}
  let released=false
  return ()=>{
    if(released)return
    unlinkSync(owner);rmdirSync(directory);released=true
  }
}
