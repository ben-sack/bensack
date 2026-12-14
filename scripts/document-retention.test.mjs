import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { createDocumentWorld } from '../lib/world/document-world.mjs'

test('document loading can suspend, resume and dispose without retaining subscriptions or buffers', async () => {
  const saved=new Map()
  const install=(name,value)=>{if(!saved.has(name))saved.set(name,Object.getOwnPropertyDescriptor(globalThis,name));Object.defineProperty(globalThis,name,{configurable:true,writable:true,value})}
  let listeners=0,observers=0,requests=0,draws=0
  class Target {
    addEventListener(){listeners++}
    removeEventListener(){listeners--}
    getBoundingClientRect(){return {left:0,top:0,width:720,height:900}}
  }
  class Observer {
    connected=false
    observe(){if(!this.connected){observers++;this.connected=true}}
    disconnect(){if(this.connected){observers--;this.connected=false}}
  }
  const deferred=[]
  try {
    install('window',new Target())
    install('document',Object.assign(new Target(),{fonts:new Target(),querySelectorAll:()=>[]}))
    install('matchMedia',()=>Object.assign(new Target(),{matches:false}))
    for(const name of ['ResizeObserver','MutationObserver','IntersectionObserver'])install(name,Observer)
    for(const [name,value] of Object.entries({innerWidth:1440,innerHeight:900,devicePixelRatio:2}))install(name,value)
    install('fetch',()=>{requests++;return new Promise(resolve=>deferred.push(resolve))})
    const canvas={width:300,height:150,dataset:{},getContext:()=>({clearRect(){draws++}})}
    const runtime=createDocumentWorld({canvas,container:new Target(),entrance:'climb',typography:true})
    assert.equal(requests,4);assert.equal(observers,3);assert.ok(listeners>0)
    runtime.suspend()
    assert.equal(listeners,0);assert.equal(observers,0)
    assert.equal(canvas.width,0);assert.equal(canvas.height,0)
    assert.equal(canvas.dataset.running,'false')
    runtime.suspend();assert.equal(listeners,0)
    // The document-anchored actor layer is allocated only for a placed pose; a
    // resumed runtime that has not measured/placed Ben holds no backing store
    // (the former fixed canvas reallocated the whole viewport here).
    runtime.resume();assert.equal(observers,3);assert.equal(canvas.width,0);assert.equal(canvas.height,0)
    runtime.suspend();runtime.dispose();runtime.dispose()
    assert.equal(listeners,0);assert.equal(observers,0);assert.equal(canvas.width,0)
    // A consumer can ignore AbortSignal: the disposed fence still wins.
    for(const resolve of deferred)resolve({ok:true,json:async()=>({})})
    await new Promise(resolve=>setImmediate(resolve))
    runtime.resume();assert.equal(canvas.width,0);assert.equal(draws,0)
    const inactiveCanvas={width:300,height:150,dataset:{},getContext:()=>({clearRect(){draws++}})}
    const inactive=createDocumentWorld({canvas:inactiveCanvas,container:new Target(),active:false})
    assert.equal(inactiveCanvas.width,0);assert.equal(inactiveCanvas.height,0)
    assert.equal(listeners,0);assert.equal(observers,0)
    assert.equal(requests,4,'inactive construction does not start loading')
    inactive.dispose();inactive.resume();assert.equal(inactiveCanvas.width,0)
    let decoded=0
    install('Image',class {
      naturalWidth=8192;naturalHeight=8192
      async decode(){decoded++}
    })
    install('fetch',async url=>({ok:true,json:async()=>JSON.parse(readFileSync(new URL('../public'+url,import.meta.url),'utf8'))}))
    const lateCanvas={width:300,height:150,dataset:{},getContext:()=>({clearRect(){draws++}})}
    const late=createDocumentWorld({canvas:lateCanvas,container:new Target()})
    late.suspend()
    await new Promise(resolve=>setImmediate(resolve))
    assert.equal(lateCanvas.dataset.ready,'true','safe pending resources finish while inactive')
    assert.equal(decoded,2)
    assert.equal(lateCanvas.width,0);assert.equal(lateCanvas.height,0)
    assert.equal(lateCanvas.dataset.running,'false')
    assert.equal(listeners,0);assert.equal(observers,0);assert.equal(draws,0)
    late.dispose()
  } finally {
    for(const [name,descriptor] of saved)if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name]
  }
})
