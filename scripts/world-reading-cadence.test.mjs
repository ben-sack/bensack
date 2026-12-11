import {test} from 'node:test'
import assert from 'node:assert/strict'
import {ReadingCadence} from '../lib/world/reading-cadence.mjs'
import {seededRandom} from '../lib/world/living-planner.mjs'

function session(seed,dt=1/30){
 const reader=new ReadingCadence({random:seededRandom(seed)}),events=[]
 let last=-1
 for(let t=0;t<1800;t+=dt){reader.tick(dt);if(reader.elapsed!==last){events.push({t:reader.elapsed,...reader.current});last=reader.elapsed}}
 return {events,state:reader.snapshot()}
}
test('long reading sessions vary dwell, page turns and glances with bounded seeded state',()=>{
 const a=session(7),b=session(7),c=session(8)
 assert.deepEqual(a,b);assert.notDeepEqual(a.events,c.events)
 assert.ok(a.state.turns>10);assert.ok(a.state.glances>0&&a.state.glances<35,'glances do not repeat every four seconds')
 const holds=a.events.filter(e=>e.phase==='reading')
 assert.ok(holds.some(e=>e.duration>25));assert.ok(new Set(holds.map(e=>e.duration)).size>15)
 assert.ok(a.state.history.length<=16)
 for(let i=0;i<a.events.length;i++){
  const e=a.events[i];assert.ok(['read1','read2','read3','read4','read5'].includes(e.frame))
  if(e.frame==='read4'){assert.equal(a.events[i-1].frame,'read5');assert.equal(a.events[i+1].frame,'read5')}
  if(e.frame==='read3'){assert.equal(a.events[i-1].frame,'read2');assert.equal(a.events[i+1].frame,'read2')}
 }
})
test('render reads cannot advance the reading clock or consume randomness',()=>{
 const reader=new ReadingCadence({random:seededRandom(9)}),before=reader.snapshot()
 for(let i=0;i<10000;i++){void reader.frame;reader.snapshot()}
 assert.deepEqual(reader.snapshot(),before)
})
test('reading cadence uses simulation time independently of physics step size',()=>{
 const a=session(3,1/30),b=session(3,1/120)
 assert.deepEqual(a.events,b.events)
 assert.ok(Math.abs(a.state.time-b.state.time)<.04)
})
