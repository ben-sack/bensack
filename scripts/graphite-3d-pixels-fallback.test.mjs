import test from 'node:test'
import assert from 'node:assert/strict'
import {pixelsOffThread} from '../lib/graphite-3d/pack.mjs'

// pixelsOffThread (Between Worlds wheel warm-up): a worker failure that is not an abort
// falls back to the main-thread decode + readback, so the atlas is never left unset;
// an abort still rejects. Browser globals are stubbed just enough for both paths.
function stub(worker){
 const saved={},set=(k,v)=>{saved[k]=Object.getOwnPropertyDescriptor(globalThis,k);Object.defineProperty(globalThis,k,{value:v,configurable:true,writable:true})}
 const log={decoded:[]}
 set('location',{href:'http://127.0.0.1/'})
 set('OffscreenCanvas',class{})
 set('createImageBitmap',()=>{})
 set('Worker',worker)
 set('Image',class{set src(u){this.url=u}async decode(){log.decoded.push(this.url);this.naturalWidth=2;this.naturalHeight=1}})
 set('document',{createElement:()=>({getContext:()=>({drawImage(){},getImageData:(x,y,w,h)=>({data:new Uint8ClampedArray(w*h*4).fill(7),width:w,height:h})})})})
 return {log,restore(){for(const[k,d]of Object.entries(saved))d?Object.defineProperty(globalThis,k,d):delete globalThis[k]}}
}
class ErrorWorker{constructor(){this.terminated=false}postMessage(){queueMicrotask(()=>this.onmessage({data:{error:'InvalidStateError: decode failed'}}))}terminate(){this.terminated=true}}
class ThrowingWorker{constructor(){throw new Error('SecurityError: workers blocked')}}
class SilentWorker{postMessage(){}terminate(){}}
class OkWorker{postMessage(u){queueMicrotask(()=>this.onmessage({data:{data:new Uint8ClampedArray(4).fill(9),width:1,height:1,u}}))}terminate(){}}

for(const [name,W] of [['an error reported by the worker',ErrorWorker],['a worker that cannot be created',ThrowingWorker]])
 test(`falls back to the main thread on ${name}`,async()=>{
  const s=stub(W);try{
   const px=await pixelsOffThread('/graphite-3d/993-turbo/wheels.png',new AbortController().signal)
   assert.deepEqual(s.log.decoded,['/graphite-3d/993-turbo/wheels.png'],'decoded on the main thread')
   assert.equal(px.width,2);assert.equal(px.height,1);assert.equal(px.data.length,8);assert.equal(px.data[0],7)
  }finally{s.restore()}
 })

test('uses the worker result when it succeeds; no main-thread decode',async()=>{
 const s=stub(OkWorker);try{
  const px=await pixelsOffThread('/graphite-3d/993-turbo/wheels.png',new AbortController().signal)
  assert.equal(px.data[0],9);assert.deepEqual(s.log.decoded,[])
 }finally{s.restore()}
})

test('an abort rejects with AbortError and does not fall back',async()=>{
 const s=stub(SilentWorker);try{
  const c=new AbortController(),p=pixelsOffThread('/x.png',c.signal);c.abort()
  await assert.rejects(p,{name:'AbortError'});assert.deepEqual(s.log.decoded,[])
 }finally{s.restore()}
})
