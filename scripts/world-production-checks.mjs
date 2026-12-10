import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'

const base=process.argv[2]||'http://127.0.0.1:3000'
for(const [file,args] of [
  ['world-home-browser.mjs',[]],
  ['work-world-browser.mjs',['--production']],
]){
  const result=spawnSync(process.execPath,[fileURLToPath(new URL(file,import.meta.url)),base,...args],{stdio:'inherit',env:process.env})
  if(result.error)throw result.error
  if(result.status!==0)process.exit(result.status??1)
}
