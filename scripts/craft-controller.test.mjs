import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import ts from 'typescript'
import {createRetentionPool} from '../lib/genart/retention.mjs'

// Run the real controller with deterministic clocks and minimal DOM/runner hosts.
// No production inspector or timer override is needed in the shipped app.
function fixture(){
 let now=0
 const pool=createRetentionPool({maxEntries:12,maxBytes:1000,expiryMs:10,now:()=>now,setTimer:()=>1,clearTimer:()=>{}})
 const made=[],running=new Set(),wrap={dataset:{},offsetWidth:100,offsetHeight:100,getBoundingClientRect:()=>({top:0,bottom:100,height:100})}
 const host={appendChild(c){c.parentNode=this}}
 const configKey=p=>`${p.seed}|${p.still?'still1':'motion'}`
 const createHandle=(p,key)=>{
   const h={key,seed:p.seed,canonical:true,still:!!p.still,bytes:1,disposed:false,job:{},onEvicted:null,canvas:{style:{},dataset:{},parentNode:null,remove(){this.parentNode=null}},dispose(){
   assert.equal(this.disposed,false,'resource disposed exactly once');this.disposed=true;running.delete(this.job);this.canvas.remove();this.onEvicted?.(this)
  }};made.push(h);return h
 }
 const source=readFileSync(new URL('../components/GenArt.tsx',import.meta.url),'utf8')
 const controller=source.slice(source.indexOf('function createArtworkController('),source.indexOf('const useClientLayoutEffect'))
 const js=ts.transpile(controller,{target:ts.ScriptTarget.ES2022})
 const create=runInNewContext(js+';createArtworkController',{pool,configKey,createHandle,scheduler:{start:j=>running.add(j),stop:j=>running.delete(j)},observeResize:()=>()=>{},window:{innerHeight:900,scrollY:0},clearTimeout,setTimeout,queueMicrotask,RESIZE_SETTLE_MS:1})
 const props={seed:1,canonicalSeed:1,still:false,active:true,paused:false,prepare:false,lazy:true,retainKey:'test',resolutionScale:1}
 return {pool,made,running,wrap,props,controller:create(wrap,host,props),delay:()=>{now+=10}}
}

test('parked controller rebuilds an expired handle before using its job',()=>{
 const f=fixture()
 f.controller.update({...f.props,paused:true});assert.equal(f.pool.stats().entries,1)
 f.delay();f.controller.update({...f.props})
 assert.equal(f.made.length,2);assert.equal(f.made[0].disposed,true)
 assert.equal(f.running.has(f.made[0].job),false);assert.equal(f.running.has(f.made[1].job),true)
 assert.equal(f.wrap.dataset.genart,'active');f.controller.destroy();f.pool.clear()
})
for(const action of ['destroy','park'])test(`expired controller ${action} cannot retain a disposed handle`,()=>{
 const f=fixture();f.controller.update({...f.props,paused:true});f.delay()
 if(action==='destroy')f.controller.destroy()
 else f.controller.update({...f.props,paused:true,active:false})
 assert.equal(f.made[0].disposed,true);assert.equal(f.pool.stats().entries,0);assert.equal(f.running.size,0)
 f.controller.destroy();f.pool.clear()
})

test('live motion reduction preserves ink but cannot cache a nondeterministic frozen frame as a cold still',()=>{
 const f=fixture(),h=f.made[0]
 f.controller.update({...f.props,still:true})
 assert.equal(f.made.length,1,'the canvas is not replaced')
 assert.equal(h.developed,true);assert.equal(h.canvas.dataset.still,'ready')
 assert.equal(f.running.size,0,'live reduction stops immediately')
 assert.equal(h.canonical,false,'current ink is not a seeded cold-still fixture')
 f.controller.destroy();assert.equal(f.pool.stats().entries,0);assert.equal(h.disposed,true)
})
