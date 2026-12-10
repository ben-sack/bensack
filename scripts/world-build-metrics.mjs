import {readFileSync,readdirSync,statSync,writeFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {gzipSync} from 'node:zlib'
const root=process.argv[2],label=process.argv[3]
if(!root||!label)throw Error('Usage: node scripts/world-build-metrics.mjs /path/to/build before|after')
const build=JSON.parse(readFileSync(join(root,'build-manifest.json')))
const bytes=files=>files.reduce((s,f)=>{const b=readFileSync(join(root,f));return {raw:s.raw+b.length,gzip:s.gzip+gzipSync(b).length,files:s.files+1}},{raw:0,gzip:0,files:0})
const routes={}
for(const route of ['/','/work','/craft'])routes[route]=bytes([...new Set([...build.pages['/_app'],...build.pages[route]])].filter(f=>f.endsWith('.js')))
function walk(dir){return readdirSync(dir).flatMap(name=>{const p=join(dir,name);return statSync(p).isDirectory()?walk(p):[p]})}
const chunks=walk(join(root,'static/chunks')).filter(p=>p.endsWith('.js')).map(p=>p.slice(root.length+1))
const result={label,routes,allBuildChunks:bytes(chunks),note:'Uncompressed and gzip bytes of emitted browser JS. Route entries exclude deferred chunks; cold-load transferred JS is recorded separately by CDP.'}
const output=join(process.cwd(),'.screenshots/world-preview/performance');mkdirSync(output,{recursive:true});writeFileSync(join(output,label+'-build.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2))
