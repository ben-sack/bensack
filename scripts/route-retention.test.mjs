import assert from 'node:assert/strict'
import test from 'node:test'
import { retentionState } from '../lib/route-retention.mjs'
import { WorldAssets } from '../lib/world/assets.mjs'
import { readFileSync } from 'node:fs'
import { SpriteHitMaps } from '../lib/world/scenery-edit.mjs'
import { ExactExtents } from '../lib/world/typography-terrain.mjs'

const initial = active => ({active,resident:active,deadline:null,generation:0})
test('lazy slots do not admit an unvisited environment', () => {
  assert.deepEqual(retentionState(initial(false),false,500,100),initial(false))
})
test('inactive expiry uses elapsed wall time even when the timer never ran', () => {
  const away=retentionState(initial(true),false,20,100)
  assert.equal(away.deadline,120)
  assert.deepEqual(retentionState(away,true,119,100),initial(true))
  assert.deepEqual(retentionState(away,true,120,100),{...initial(true),generation:1})
})
test('sweeps are idempotent and do not extend inactivity', () => {
  const away=retentionState(initial(true),false,20,100)
  assert.deepEqual(retentionState(away,false,30,100),away)
  const expired=retentionState(away,false,1000,100)
  assert.equal(expired.resident,false)
  assert.deepEqual(retentionState(expired,false,1100,100),expired)
})

test('review and archive isolation can dispose an already inactive slot immediately', () => {
  const away=retentionState(initial(true),false,20,100)
  const isolated=retentionState(away,false,30,100,false)
  assert.equal(isolated.resident,false);assert.equal(isolated.deadline,null)
  assert.deepEqual(retentionState(isolated,false,40,100,false),isolated)
})
test('rapid navigation and repeated deadline races remain bounded', () => {
  let state=initial(true)
  for(let i=0;i<100;i++) {
    state=retentionState(state,false,i*200,100)
    state=retentionState(state,true,i*200+100,100)
    assert.equal(state.resident,true);assert.equal(state.deadline,null)
  }
  assert.equal(state.generation,100)
})

test('resource diagnostics distinguish current references from cumulative decode work', async () => {
  const assets=new WorldAssets({createImage:()=>({naturalWidth:20,naturalHeight:10,decode:async()=>{}})})
  await assets.image('/a');await assets.image('/a');await assets.image('/b')
  assert.deepEqual(assets.resources(),{referencedImages:2,estimatedRGBABytes:1600})
  assert.equal(assets.stats().decoded,2)
  assets.dispose()
  assert.deepEqual(assets.resources(),{referencedImages:0,estimatedRGBABytes:0})
  assert.equal(assets.stats().decoded,2,'decode counters represent work, not residency')
})

test('retained siblings have route-scoped generation keys, not colliding numeric keys', () => {
  const app=readFileSync(new URL('../pages/_app.tsx',import.meta.url),'utf8')
  assert.ok(app.includes('key={`home:${home.generation}`}'))
  assert.ok(app.includes('key={`work:${work.generation}`}'))
})

test('alpha caches retain numeric results without retaining scratch canvas backing stores', () => {
  for(const owner of [new SpriteHitMaps(),new ExactExtents()]) {
    const canvas={width:640,height:640}
    owner.canvas=canvas;owner.cache.set('approved-frame',{left:1})
    owner.releaseBackingStore();owner.releaseBackingStore()
    assert.equal(canvas.width,0);assert.equal(canvas.height,0);assert.equal(owner.canvas,null)
    assert.deepEqual(owner.cache.get('approved-frame'),{left:1})
    owner.dispose();assert.equal(owner.cache.size,0)
  }
})

test('cross-route eviction order: Craft artwork, then Work, then Home', async () => {
  const { HOME_RETENTION_MS, WORK_RETENTION_MS, CRAFT_ARTWORK_RETENTION_MS } = await import('../lib/route-retention.mjs')
  const { CRAFT_RETENTION } = await import('../lib/genart/retention.mjs')
  assert.equal(CRAFT_RETENTION.expiryMs, CRAFT_ARTWORK_RETENTION_MS, 'Craft pool consumes the shared policy')
  assert.ok(CRAFT_ARTWORK_RETENTION_MS > 0 && CRAFT_ARTWORK_RETENTION_MS <= WORK_RETENTION_MS)
  assert.ok(WORK_RETENTION_MS < HOME_RETENTION_MS)
})

test('review/archive isolation also releases retained Craft artwork; Craft is never a hidden page', () => {
  const app = readFileSync(new URL('../pages/_app.tsx', import.meta.url), 'utf8')
  assert.match(app, /if \(!retainInactive\) void import\('\.\.\/lib\/genart\/retention\.mjs'\)\.then\(m => m\.releaseCraftRetention\(\)\)/)
  assert.doesNotMatch(app, /RetainedEnvironment[^>]*name="craft"/)
})
