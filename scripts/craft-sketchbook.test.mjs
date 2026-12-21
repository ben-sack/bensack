import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {createFrameScheduler,sharedFrameRequests} from '../lib/genart/scheduler.mjs'
import {scheduler as fixedStep} from '../lib/world/scheduler.mjs'

// The Craft sketchbook: collection/curation model, seed helpers, and the frame
// bridge that lets the document actor share the gallery's single loop.

function fakeHost(){
 let next=1,queue=new Map(),listeners=new Set(),requests=0
 const doc={hidden:false,addEventListener:(t,f)=>listeners.add(f),removeEventListener:(t,f)=>listeners.delete(f)}
 return {doc,queue,listeners,get requests(){return requests},raf:cb=>{requests++;const id=next++;queue.set(id,cb);return id},caf:id=>queue.delete(id),
  flush(now){const q=[...queue.values()];queue.clear();for(const cb of q)cb(now)},
  setHidden(v){doc.hidden=v;for(const f of [...listeners])f()}}
}

test('document actor loop shares the gallery frame: one browser request per frame',()=>{
 const h=fakeHost(),s=createFrameScheduler(h),bridge=sharedFrameRequests(s)
 const art={frame(){}};s.start(art)
 let updates=0,draws=0
 const actor=fixedStep({request:bridge.request,cancel:bridge.cancel,update:()=>updates++,draw:()=>draws++})
 actor.start()
 assert.equal(h.queue.size,1,'artwork and actor share one pending callback')
 for(let i=1;i<=5;i++){h.flush(i*16.67);assert.equal(h.queue.size,1,'still one callback after frame '+i)}
 assert.equal(h.requests,6,'one request per frame in total');assert.equal(draws,5);assert.ok(updates>0)
 actor.stop();assert.equal(bridge.pending(),0,'stopping the actor cancels its pending job')
 h.flush(100);assert.equal(draws,5,'a stopped actor never draws again')
 s.stop(art);assert.equal(h.queue.size,0,'no jobs, no frames');assert.equal(h.listeners.size,0)
})

test('actor alone keeps a steady loop without listener churn and stops cleanly',()=>{
 const h=fakeHost(),s=createFrameScheduler(h),bridge=sharedFrameRequests(s)
 let added=0;const add=h.doc.addEventListener;h.doc.addEventListener=(...a)=>{added++;return add(...a)}
 let draws=0
 const actor=fixedStep({request:bridge.request,cancel:bridge.cancel,update(){},draw:()=>draws++})
 actor.start()
 for(let i=1;i<=4;i++)h.flush(i*16.67)
 assert.equal(draws,4);assert.equal(added,1,'visibility listener registered once')
 h.setHidden(true);assert.equal(h.queue.size,0,'hidden documents request nothing')
 actor.dispose();h.setHidden(false);assert.equal(h.queue.size,0,'disposed actor leaves nothing scheduled')
 assert.equal(bridge.pending(),0)
})

test('a throwing actor frame does not leave its one-shot job registered',()=>{
 const h=fakeHost(),s=createFrameScheduler({...h,raf:h.raf,caf:h.caf,doc:h.doc,onError:()=>{}}),bridge=sharedFrameRequests(s)
 bridge.request(()=>{throw Error('boom')})
 h.flush(16);assert.equal(s.stats().jobs,0);assert.equal(h.queue.size,0)
})

// lib/data.ts is the content source. Transpile it (and its one import) with the
// project's TypeScript into a temporary directory, so the real collections,
// curation and canonical seeds are tested rather than a copy.
async function loadData(){
 const ts=(await import('typescript')).default
 const dir=mkdtempSync(join(tmpdir(),'craft-data-'))
 for(const name of ['data','utils']){
  const src=readFileSync(new URL(`../lib/${name}.ts`,import.meta.url),'utf8')
  const out=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2020}}).outputText
  writeFileSync(join(dir,name+'.mjs'),out.replace(/from '\.\/utils'/g,"from './utils.mjs'"))
 }
 try{return await import(pathToFileURL(join(dir,'data.mjs')).href)}finally{rmSync(dir,{recursive:true,force:true})}
}
const data=await loadData()

test('landing features the strange attractor alone, without renumbering or changing seeds',()=>{
 const c=data.composeCraftSelection(), selected=[...c.rows.flatMap(r=>r.studies),...c.sheet]
 assert.deepEqual(selected.map(s=>s.slug),[...data.craftSelection])
 assert.deepEqual(selected.map(s=>s.slug),['strange-attractor-ii'])
 assert.deepEqual(selected.map(s=>s.number),['01'])
 assert.equal(c.sheet.length,0)
 for(const s of selected)assert.equal(s.number,data.craftStudyNumbers()[s.slug])
 assert.equal(c.count,18)
})

test('every published study appears exactly once, numbered in reading order',()=>{
 const composed=data.composeCraft()
 const studies=composed.flatMap(c=>[...c.rows.flatMap(r=>r.studies),...c.sheet])
 const slugs=studies.map(s=>s.slug)
 const expected=data.craftItems.filter(i=>i.genArt).length
 assert.equal(slugs.length,expected,'no study dropped by curation');assert.equal(new Set(slugs).size,slugs.length,'no study repeated')
 assert.deepEqual(studies.map(s=>s.number),studies.map((_,i)=>String(i+1).padStart(2,'0')))
 assert.equal(composed[0].rows[0].row.kind,'feature')
 assert.equal(composed[0].count,18)
 // Canonical seeds and titles are untouched by presentation.
 for(const s of studies)assert.equal(s.item,data.craftItems.find(i=>i.title===s.item.title))
})

test('curation ignores unknown or repeated slugs and omits empty collections',()=>{
 const items=data.craftItems.slice(0,3)
 const composed=data.composeCraft(items,[
  {id:'generative',title:'G',includes:i=>!!i.genArt,rows:[{kind:'pair',studies:['flow-field-i','missing']},{kind:'feature',studies:['flow-field-ii']},{kind:'feature',studies:['flow-field-ii']}],sheet:['missing']},
  {id:'motion',title:'M',includes:()=>false,rows:[]},
 ])
 assert.equal(composed.length,1,'a collection without studies is not rendered')
 assert.deepEqual(composed[0].rows.map(r=>r.studies.map(s=>s.slug)),[['flow-field-ii']])
 assert.deepEqual(composed[0].sheet.map(s=>s.slug),['flow-field-i','strange-attractor-iv'])
})

test('seed helpers round-trip and reject malformed query values',()=>{
 assert.equal(data.seedHex(0x056987),'056987');assert.equal(data.parseSeed('056987'),0x056987)
 assert.equal(data.parseSeed('ABCDEF'),0xabcdef)
 for(const bad of [undefined,'','12zz','-1','0x12',['aa'],'123456789'])assert.equal(data.parseSeed(bad),null,String(bad))
})

test('Craft actor uses only approved ledge poses on measured hairlines',()=>{
 const world=readFileSync(new URL('../lib/world/document-world.mjs',import.meta.url),'utf8')
 const geometry=readFileSync(new URL('../lib/world/document-geometry.mjs',import.meta.url),'utf8')
 assert.doesNotMatch(world,/groundSitHold/,'no ground seat floating on a document line')
 assert.match(geometry,/\[data-platform="craft"\]/);assert.match(geometry,/\[data-craft-study\] \[data-frame\]/,'artwork frames are exclusion zones')
 assert.doesNotMatch(geometry,/gallery-left|gallery-right/,'no invisible margin seats')
 const page=readFileSync(new URL('../pages/craft/index.tsx',import.meta.url),'utf8')
 assert.match(page,/data-platform="craft"/);assert.match(page,/variant="craft" active=\{active\}/)
})
