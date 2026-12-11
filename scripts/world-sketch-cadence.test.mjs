import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {SketchCadence,SKETCH_POSES} from '../lib/world/sketch-cadence.mjs'
import {seededRandom} from '../lib/world/living-planner.mjs'
import {createQuietActivities} from '../lib/world/quiet-activities.mjs'

const manifest=JSON.parse(readFileSync(new URL('../public/sprite-world/traversal/manifest.json',import.meta.url)))
// Coherent neighbours, from the measured approved poses: strokes only alternate
// with the resting pencil; the outward look is always bracketed by the head lift.
const NEIGHBOURS={sketch1:['sketch1','sketch2','sketch5'],sketch2:['sketch1'],sketch5:['sketch1','sketch4'],sketch4:['sketch5']}

function session(seed,{dt=1/30,seconds=1800}={}){
 const c=new SketchCadence({random:seededRandom(seed)}),events=[{t:0,...c.current}]
 let last=c.current,maxQueue=0
 for(let t=0;t<seconds;t+=dt){c.tick(dt);maxQueue=Math.max(maxQueue,c.queue.length);if(c.current!==last){events.push({t:c.elapsed,...c.current});last=c.current}}
 return {events,state:c.snapshot(),maxQueue}
}
const looks=events=>events.filter(e=>e.frame==='sketch4').map(e=>e.t)

test('long sketching sessions are seeded, varied and keep drawing between rare outward looks',()=>{
 const a=session(7),b=session(7),c=session(8)
 assert.deepEqual(a,b);assert.notDeepEqual(a.events,c.events)
 assert.ok(a.state.history.length<=16&&a.maxQueue<=16,'bounded controller state')
 for(let i=0;i<a.events.length;i++){
  const e=a.events[i];assert.ok(SKETCH_POSES.includes(e.frame),e.frame);assert.ok(e.duration>0)
  if(i)assert.ok(NEIGHBOURS[a.events[i-1].frame].includes(e.frame),`${a.events[i-1].frame} → ${e.frame}`)
 }
 const time={}
 for(let i=0;i<a.events.length-1;i++)time[a.events[i].frame]=(time[a.events[i].frame]||0)+a.events[i+1].t-a.events[i].t
 assert.ok(time.sketch2/1800>.2,'meaningful drawing motion is preserved')
 assert.ok((time.sketch4+time.sketch5)/1800<.12,'absorbed: head lifted only briefly')
 const strokes=a.events.filter(e=>e.frame==='sketch2').map(e=>e.duration)
 assert.ok(new Set(strokes.map(d=>d.toFixed(3))).size>100,'stroke tempo is irregular')
 assert.ok(a.events.some(e=>e.phase==='studying page'&&e.duration>10),'occasional long quiet pause')
 assert.ok(a.events.some(e=>e.phase==='considering'),'occasional considered pause')
})

test('outward looks no longer recur every ~4.7 seconds across representative seeds',()=>{
 const oldClip=7/1.5,gaps=[]
 for(const seed of [1,2,3,4,5,6,7,8,9,10]){
  const s=session(seed),t=looks(s.events)
  // The original looping clip looked outward 1800/4.67 ≈ 385 times.
  assert.ok(t.length>=4&&t.length<40,`seed ${seed}: ${t.length} looks`)
  assert.ok(t[0]>40,'no look before sustained drawing')
  for(let i=1;i<t.length;i++)gaps.push(t[i]-t[i-1])
  const observing=s.events.filter(e=>e.frame==='sketch4').map(e=>e.duration)
  assert.ok(Math.max(...observing)-Math.min(...observing)>1,'observation length varies')
 }
 gaps.sort((a,b)=>a-b)
 assert.ok(gaps[0]>8*oldClip,'minimum interval is far beyond the old cycle')
 assert.ok(gaps.at(-1)-gaps[0]>60,'intervals are irregular, not a fixed period')
 // Short sessions may contain no outward look at all.
 assert.ok([1,2,3,4,5,6,7,8,9,10].some(seed=>looks(session(seed,{seconds:60}).events).length===0))
})

test('rendering and inspection consume neither sketch time nor randomness',()=>{
 let draws=0;const random=seededRandom(9),counted=()=>{draws++;return random()}
 const c=new SketchCadence({random:counted});c.tick(3);const before=c.snapshot(),used=draws
 for(let i=0;i<10000;i++){void c.frame;c.snapshot()}
 assert.deepEqual(c.snapshot(),before);assert.equal(draws,used)
})

test('sketch cadence uses simulation time independently of step size',()=>{
 const a=session(3,{dt:1/30}),b=session(3,{dt:1/120}),c=session(3,{dt:1/7})
 assert.deepEqual(a.events,b.events);assert.deepEqual(a.events,c.events)
 assert.ok(Math.abs(a.state.time-b.state.time)<.04)
})

// Integration through the real quiet-activity boundary and renderer override.
function harness({seed=1,seated=()=>true,hold=false}={}){
 let release;const gate=hold?new Promise(r=>{release=r}):null
 const assets={manifest:async()=>{if(gate)await gate;return manifest},own:r=>r,image:async()=>({}),live(){},release(){}}
 const played=[],drawn=[]
 const activity={m:{animations:{}},name:null,time:0,queue:[],play(names){played.push(...names);this.name=names[0];this.queue=names.slice(1);this.time=0}}
 class Renderer{
  selection(w,a){return a.name?{name:a.name,id:'clip:'+a.name}:null}
  draw(ctx,w,a){const s=this.selection(w,a);if(s)drawn.push(s.id);return !!s}
 }
 const world={platform:{seatable:true}}
 const q=createQuietActivities({assets,Renderer,activity,world,seated,random:seededRandom(seed)})
 const frame=()=>{drawn.length=0;q.draw({},false);return drawn[0]}
 return {q,activity,played,frame,release}
}

test('the actual renderer selection draws the sketch cadence, purely, only while sketch owns playback',async()=>{
 const run=async seed=>{
  const h=harness({seed});assert.equal(await h.q.start('sketch'),true)
  const frames=[]
  for(let i=0;i<120*30;i++){
   h.q.tick(1/30);const f=h.frame()
   assert.equal(f,h.q.sketchSnapshot().frame);assert.equal(h.q.inspect().frame,f)
   if(f!==frames.at(-1))frames.push(f)
  }
  return {h,frames}
 }
 const {h,frames}=await run(4),again=await run(4)
 assert.deepEqual(frames,again.frames,'seeded through the quiet boundary')
 assert.ok(frames.every(f=>SKETCH_POSES.includes(f)));assert.ok(frames.includes('sketch2'))
 assert.equal(h.q.snapshot(),null,'reading inspectors are unaffected by sketching')
 const before=h.q.sketchSnapshot()
 for(let i=0;i<1000;i++){h.frame();h.q.inspect();h.q.sketchSnapshot()}
 assert.deepEqual(h.q.sketchSnapshot(),before,'draw and inspect do not advance the cadence')
})

test('put-away and interruption release the sketch controller; the exit contract is unchanged',async()=>{
 const h=harness();assert.equal(await h.q.start('sketch'),true);h.q.tick(20)
 assert.equal(h.q.putAway({stand:true}),true)
 assert.deepEqual(h.played.slice(-2),['sketchPutAway','ledgeStandUp'])
 assert.equal(h.frame(),'clip:sketchPutAway','put-away uses its approved clip, not the cadence')
 assert.equal(h.q.sketchSnapshot(),null);assert.equal(h.q.inspect(),null)
 assert.deepEqual(h.activity.m.animations.sketchPutAway.frames,['sketch5','seat0','seat0','seat0'])
 // External ownership (for example a wake request) discards a running controller.
 const k=harness();await k.q.start('sketch');k.q.tick(5)
 k.activity.play(['wake']);k.q.tick(1/60);k.activity.play(['sketch'])
 assert.equal(k.frame(),'clip:sketch','a stale controller never resumes for a later activity')
 k.q.tick(10);assert.equal(k.q.sketchSnapshot(),null)
 const c=harness();await c.q.start('sketch');c.q.cancel()
 assert.equal(c.q.inspect(),null)
})

test('read ↔ sketch switches in place, and a same-kind change keeps its running cadence',async()=>{
 const h=harness({seed:2})
 assert.equal(await h.q.start('read'),true);h.q.tick(12)
 assert.match(h.frame(),/^read[1-5]$/);assert.ok(h.q.snapshot().time>11);assert.equal(h.q.sketchSnapshot(),null)
 assert.equal(await h.q.start('sketch'),true)
 assert.equal(h.q.snapshot(),null);assert.equal(h.q.sketchSnapshot().time,0)
 assert.equal(h.frame(),'sketch1');h.q.tick(30);assert.ok(SKETCH_POSES.includes(h.frame()))
 const running=h.q.sketchSnapshot().time,count=h.played.length
 assert.equal(await h.q.start('sketch'),true)
 assert.equal(h.q.sketchSnapshot().time,running,'no restart for an in-place sketch continuation');assert.equal(h.played.length,count)
 assert.equal(await h.q.start('read'),true);assert.equal(h.q.snapshot().time,0);assert.equal(h.q.sketchSnapshot(),null)
 assert.match(h.frame(),/^read[1-5]$/)
 assert.equal(await h.q.start('look'),true);assert.equal(h.q.inspect(),null);assert.equal(h.frame(),'clip:look')
})

test('stale asynchronous admission cannot start sketching or override the newer study',async()=>{
 const h=harness({hold:true})
 const stale=h.q.start('read'),fresh=h.q.start('sketch');h.release()
 assert.equal(await stale,false);assert.equal(await fresh,true)
 assert.deepEqual(h.played,['sketch']);assert.equal(h.q.snapshot(),null);assert.equal(h.frame(),'sketch1')
 const c=harness({hold:true}),late=c.q.start('sketch');c.q.cancel();c.release()
 assert.equal(await late,false);assert.deepEqual(c.played,[]);assert.equal(c.q.inspect(),null)
 let seated=true;const s=harness({hold:true,seated:()=>seated}),standing=s.q.start('sketch');seated=false;s.release()
 assert.equal(await standing,false,'completed seating is still required after decode');assert.deepEqual(s.played,[])
})
