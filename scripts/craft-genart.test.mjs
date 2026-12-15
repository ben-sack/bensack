import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createFrameScheduler} from '../lib/genart/scheduler.mjs'
import {createRetentionPool,CRAFT_RETENTION} from '../lib/genart/retention.mjs'
import {createViewportTracker} from '../lib/genart/viewport.mjs'

function fakeHost(){
 let next=1,queue=new Map(),listeners=new Set()
 const doc={hidden:false,addEventListener:(t,f)=>listeners.add(f),removeEventListener:(t,f)=>listeners.delete(f)}
 return {doc,queue,listeners,raf:cb=>{const id=next++;queue.set(id,cb);return id},caf:id=>queue.delete(id),
  flush(now){const q=[...queue.values()];queue.clear();for(const cb of q)cb(now)},
  setHidden(v){doc.hidden=v;for(const f of [...listeners])f()}}
}

test('scheduler requests no frames without active jobs and one per frame with many',()=>{
 const h=fakeHost(),s=createFrameScheduler(h)
 assert.equal(h.queue.size,0)
 const ran=[],jobs=[1,2,3].map(i=>({frame:now=>ran.push([i,now])}))
 jobs.forEach(j=>s.start(j));s.start(jobs[0]) // duplicate start is a no-op
 assert.equal(h.queue.size,1,'one shared callback per frame')
 h.flush(16);assert.deepEqual(ran,[[1,16],[2,16],[3,16]])
 assert.equal(h.queue.size,1)
 jobs.forEach(j=>s.stop(j))
 assert.equal(h.queue.size,0,'suspension cancels the pending callback');assert.equal(h.listeners.size,0)
})

test('scheduler suspends while hidden and resumes job clocks without catch-up',()=>{
 const h=fakeHost(),s=createFrameScheduler(h)
 let resumes=0,frames=0
 s.start({frame:()=>frames++,resume:()=>resumes++})
 assert.equal(resumes,1)
 h.setHidden(true);assert.equal(h.queue.size,0,'hidden: nothing scheduled')
 h.flush(100);assert.equal(frames,0)
 h.setHidden(false);assert.equal(resumes,2);assert.equal(h.queue.size,1)
 h.flush(116);assert.equal(frames,1)
})

test('scheduler isolates a failing job and tolerates stops during a frame',()=>{
 const errors=[],h={...fakeHost(),onError:e=>errors.push(e)},s=createFrameScheduler(h)
 const ran=[];const b={frame:()=>ran.push('b')}
 s.start({frame:()=>{throw Error('x')}});s.start({frame:()=>{ran.push('a');s.stop(b)}});s.start(b)
 h.flush(1);assert.equal(errors.length,1);assert.deepEqual(ran,['a'])
 h.flush(2);assert.deepEqual(ran,['a','a'])
})

test('time-based runners restart their delta clock on resume (source contract)',()=>{
 const src=readFileSync(new URL('../components/GenArt.tsx',import.meta.url),'utf8')
 assert.equal((src.match(/resume: \(\) => \{ lastNow = 0 \}/g)||[]).length,2,'truchet and curl reset lastNow')
 assert.ok(!/requestAnimationFrame/.test(src),'runners never schedule their own frames')
 assert.ok(!/new MutationObserver/.test(src),'no per-artwork theme observer')
})

function fakeTimers(){let t=0,timers=[];return {now:()=>t,setTimer:(fn,ms)=>{const x={fn,at:t+ms};timers.push(x);return x},clearTimer:x=>{timers=timers.filter(y=>y!==x)},
 delay(ms){t+=ms},
 advance(ms){t+=ms;for(const x of timers.filter(x=>x.at<=t)){timers=timers.filter(y=>y!==x);x.fn()}},get pending(){return timers.length}}}
const item=(log,name)=>({dispose:()=>log.push(name)})

test('retention evicts by priority then age, within entry and byte budgets',()=>{
 const T=fakeTimers(),log=[],p=createRetentionPool({maxEntries:3,maxBytes:100,expiryMs:1000,...T})
 p.release('a',item(log,'a'),10,2);T.advance(1)
 p.release('b',item(log,'b'),10,0);T.advance(1)
 p.release('c',item(log,'c'),10,1);T.advance(1)
 p.release('d',item(log,'d'),10,2)
 assert.deepEqual(log,['b'],'lowest priority evicted first')
 T.advance(1);p.release('e',item(log,'e'),75,2)
 assert.deepEqual(log,['b','c'],'entry budget: next lowest priority')
 T.advance(1);p.release('f',item(log,'f'),20,2)
 assert.deepEqual(log,['b','c','a','d'],'byte budget: oldest of equal priority until within budget')
 assert.deepEqual(p.stats(),{entries:2,bytes:95,evictions:4})
})

test('retention claim transfers ownership without disposal; drop and clear dispose',()=>{
 const T=fakeTimers(),log=[],p=createRetentionPool({maxEntries:9,maxBytes:1e9,expiryMs:1000,...T})
 const a=item(log,'a');p.release('a',a,5)
 assert.equal(p.claim('a'),a);assert.equal(p.claim('a'),null);assert.deepEqual(log,[])
 p.release('a',a,5);p.release('a',item(log,'a2'),5);assert.deepEqual(log,['a'],'replacement disposes previous value')
 p.release('b',item(log,'b'),5);p.drop('b');p.clear();assert.deepEqual(log,['a','b','a2']);assert.equal(T.pending,0)
})

test('retention expires idle entries with a single timer',()=>{
 const T=fakeTimers(),log=[],p=createRetentionPool({maxEntries:9,maxBytes:1e9,expiryMs:1000,...T})
 p.release('a',item(log,'a'),1);T.advance(600);p.release('b',item(log,'b'),1)
 assert.equal(T.pending,1)
 T.advance(400);assert.deepEqual(log,['a']);assert.equal(T.pending,1)
 T.advance(600);assert.deepEqual(log,['a','b']);assert.equal(T.pending,0)
})

test('craft budget is bounded below keeping every gallery artwork',()=>{
 assert.ok(CRAFT_RETENTION.maxEntries<18)
 assert.ok(CRAFT_RETENTION.maxBytesNarrow<=CRAFT_RETENTION.maxBytesWide)
 assert.ok(CRAFT_RETENTION.expiryMs>0)
})

test('viewport tracker: shared observers, derived tiers and disable/enable',()=>{
 const made=[]
 class IO{constructor(cb,o){this.cb=cb;this.o=o;this.t=new Set();made.push(this)}observe(e){this.t.add(e)}unobserve(e){this.t.delete(e)}disconnect(){this.t.clear()}}
 const tr=createViewportTracker({IO}),[vis,near]=made
 assert.equal(made.length,2);assert.equal(vis.o.rootMargin,'80px')
 const seen=[],el={}
 const stop=tr.observe(el,t=>seen.push({...t}))
 near.cb([{target:el,isIntersecting:true}]);vis.cb([{target:el,isIntersecting:true}])
 near.cb([{target:el,isIntersecting:false}]) // visible keeps it near
 vis.cb([{target:el,isIntersecting:false}])  // raw near state is not masked
 assert.deepEqual(seen,[{visible:false,near:true},{visible:true,near:true},{visible:false,near:false}])
 near.cb([{target:el,isIntersecting:true}]);vis.cb([{target:el,isIntersecting:true}])
 tr.setEnabled(false);assert.equal(vis.t.size+near.t.size,0)
 assert.deepEqual(seen.at(-1),{visible:false,near:false})
 tr.setEnabled(true);assert.equal(vis.t.size,1);assert.equal(near.t.size,1)
 stop();assert.equal(vis.t.size+near.t.size,0)
})

test('craft page exposes the route activity contract and opts into retention',()=>{
 const page=readFileSync(new URL('../pages/craft/index.tsx',import.meta.url),'utf8')
 assert.match(page,/export default function Craft\(\{ active = true \}/)
 assert.match(page,/<CraftGallery active=\{active\}>/)
 const src=readFileSync(new URL('../components/CraftGallery.tsx',import.meta.url),'utf8')
 assert.match(src,/getTracker\(\)\.setEnabled\(active\)/)
 // Same retention key values as the masonry gallery (craft:<slug>).
 assert.match(src,/retainKey=\{`craft:\$\{study\.slug\}`\}/)
 assert.match(src,/resolutionScale=\{0\.62\}/,'gallery resolution policy unchanged')
 assert.match(src,/lazy\n/,'gallery artwork stays lazily initialized')
 assert.doesNotMatch(src,/react-masonry-css/,'editorial layout replaced the masonry')
})


for (const operation of ['claim','has','stats','enforce','release','drop']) {
 test(`retention ${operation} sweeps wall-clock expiry before delayed timers`,()=>{
  const T=fakeTimers(),log=[],p=createRetentionPool({maxEntries:2,maxBytes:100,expiryMs:1000,...T})
  p.release('expired',item(log,'expired'),80,9)
  T.delay(1000)
  if(operation==='claim')assert.equal(p.claim('expired'),null)
  else if(operation==='has')assert.equal(p.has('expired'),false)
  else if(operation==='release')p.release('fresh',item(log,'fresh'),30,0)
  else if(operation==='drop')p.drop('missing')
  else p[operation]()
  assert.deepEqual(log,['expired'])
  assert.equal(p.stats().bytes,operation==='release'?30:0)
  if(operation==='release')assert.ok(p.claim('fresh'))
  T.advance(1000);p.clear();assert.deepEqual(log,['expired']);assert.equal(T.pending,0)
 })
}
test('an expired value cannot renew itself after disposal',()=>{
 const T=fakeTimers(),log=[],p=createRetentionPool({maxEntries:2,maxBytes:100,expiryMs:10,...T}),a=item(log,'a')
 p.release('a',a,1);T.delay(10);p.release('a',a,1)
 assert.equal(p.claim('a'),null);assert.deepEqual(log,['a']);assert.equal(T.pending,0)
})
for(const throwingReporter of [false,true])test(`final failing frame releases scheduler ownership (throwing reporter: ${throwingReporter})`,()=>{
 const h=fakeHost(),error=Error('frame failed'),s=createFrameScheduler({...h,onError:e=>{assert.equal(e,error);if(throwingReporter)throw e}})
 const job={frame:()=>{throw error}};s.start(job)
 if(throwingReporter)assert.throws(()=>h.flush(1),error);else h.flush(1)
 assert.deepEqual(s.stats(),{jobs:0,scheduled:false,listening:false});assert.equal(h.listeners.size,0);assert.equal(h.queue.size,0)
 s.stop(job);h.setHidden(true);h.setHidden(false);assert.equal(h.queue.size,0)
 const next={frame:()=>{}};s.start(next);assert.equal(h.listeners.size,1);s.stop(next);assert.equal(h.listeners.size,0)
})

test('expiry disposes each resource once even if another disposer fails',t=>{
 t.mock.method(console,'error',()=>{})
 const T=fakeTimers(),log=[],p=createRetentionPool({maxEntries:3,maxBytes:100,expiryMs:10,...T})
 p.release('bad',{dispose(){log.push('bad');throw Error('dispose failed')}},10)
 p.release('good',item(log,'good'),20)
 T.delay(10);assert.equal(p.claim('good'),null)
 assert.deepEqual(p.stats(),{entries:0,bytes:0,evictions:2})
 T.advance(100);p.clear();assert.deepEqual(log,['bad','good']);assert.equal(T.pending,0)
})

test('throwing error reporter leaves remaining scheduler jobs scheduled',()=>{
 const h=fakeHost(),s=createFrameScheduler({...h,onError:()=>{throw Error('reporter')}})
 const bad={frame:()=>{throw Error('frame')}},good={frame:()=>{}}
 s.start(bad);s.start(good);assert.throws(()=>h.flush(1),/reporter/)
 assert.deepEqual(s.stats(),{jobs:1,scheduled:true,listening:true})
 assert.equal(s.has(bad),false);s.stop(good);assert.equal(h.listeners.size,0);assert.equal(h.queue.size,0)
})
