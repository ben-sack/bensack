import {test} from 'node:test'
import assert from 'node:assert/strict'
import {scheduler} from '../lib/world/scheduler.mjs'
import {worldFeatures} from '../lib/world/traversal-config.mjs'

test('slow playback changes the accumulator while preserving native fixed steps and pause boundaries',()=>{
 for(const rate of [.25,.5,1]){
  let frame,elapsed=0,steps=0,draws=0
  const s=scheduler({request:f=>{frame=f;return 1},cancel:()=>{},timeScale:()=>rate,update:dt=>{assert.equal(dt,1/120);elapsed+=dt;steps++},draw:()=>draws++})
  s.start();frame(0)
  for(let t=10;t<=1000;t+=10)frame(t)
  assert.ok(Math.abs(elapsed-rate)<1/120+1e-9)
  assert.ok(Math.abs(steps-rate*120)<=1)
  assert.equal(draws,101)
  s.stop();const paused=elapsed;s.start();frame(100000)
  assert.equal(elapsed,paused,'resume does not catch up time spent paused')
  frame(100010);assert.ok(elapsed-paused<=1/120+1e-9);s.dispose()
 }
})
test('the flag-free development preview has all review capabilities with approved Home welcome and production review gating',()=>{
 const old=process.env.NODE_ENV
 try{
  process.env.NODE_ENV='development'
  const plain=worldFeatures(true,'')
  assert.ok(plain.previewStudio&&plain.dockWelcome&&plain.traversal&&plain.supportedTraversal&&plain.livingV2)
  assert.equal(plain.welcomeAutoplay,false)
  assert.equal(plain.previewAutonomy,false)
  const legacy=worldFeatures(true,'?entrance=1&autonomy=1&seed=7')
  assert.ok(legacy.welcomeAutoplay&&legacy.previewAutonomy);assert.equal(legacy.livingSeed,7)
  for(const env of ['development','production']){
   process.env.NODE_ENV=env
   const home=worldFeatures(false,'?entrance=1&autonomy=1&seed=7')
   assert.equal(home.previewStudio,false);assert.equal(home.dockWelcome,true);assert.equal(home.welcomeAutoplay,true);assert.equal(home.livingSeed,undefined);assert.ok(home.livingV2)
  }
  const prod=worldFeatures(true,'?entrance=1')
  assert.equal(prod.previewStudio,false);assert.equal(prod.dockWelcome,false)
 }finally{if(old===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=old}
})
