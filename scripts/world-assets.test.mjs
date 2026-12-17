import {test} from 'node:test'
import assert from 'node:assert/strict'
import {WorldAssets,atlasRenderer,imageMapRenderer} from '../lib/world/assets.mjs'
import {seatableRelaxation} from '../lib/world/modules.mjs'
import {createCoreModules} from '../lib/world/core.mjs'
import {sceneryAssetNames} from '../lib/world/composition.mjs'
import {createPhysicsWorld} from '../lib/world/physics-adapter.mjs'
import {readFileSync,existsSync} from 'node:fs'
import {createHash} from 'node:crypto'

function fixture(){
  const made=[],gates=[]
  const assets=new WorldAssets({createImage(){const image={src:'',removeAttribute(){this.removed=true},decode(){return new Promise((resolve,reject)=>gates.push({resolve,reject}))}};made.push(image);return image}})
  return {assets,made,gates}
}
test('atlas loading admits only the requested theme and deduplicates image ownership',async()=>{
  const f=fixture(),a=atlasRenderer(class {},{},['light','dark'],f.assets),b=atlasRenderer(class {},{},['light','dark'],f.assets)
  assert.equal(f.made.length,1);assert.equal(f.made[0].src,'light')
  f.gates[0].resolve();await Promise.all([a.ready,b.ready]);assert.equal(a.images[0],b.images[0]);assert.equal(a.images[1],null)
  const loading=a.ensureTheme(true);assert.equal(f.made.length,2);f.gates[1].resolve();await loading
  assert.equal(a.images[1].src,'dark');f.assets.dispose();assert.deepEqual(a.images,[]);assert.deepEqual(b.images,[]);assert.equal(f.assets.images.size,0);assert.ok(f.made.every(i=>!i.removed))
})
test('only admitted scene assets decode, including a future wide-screen prop',async()=>{
  const f=fixture(),r=imageMapRenderer(class {},{assets:{a:{light:'a',dark:'A'},b:{light:'b',dark:'B'}}},{a:'a',A:'A',b:'b',B:'B'},f.assets)
  const loading=r.ensure(['a','a','not-a-native-asset'],'light');assert.equal(f.made.length,1);f.gates[0].resolve();await loading
  assert.deepEqual(Object.keys(r.images),['a-light'])
  assert.ok(sceneryAssetNames({ridge:[],trees:[],ground:[]},'alpine').ground.some(a=>a[0]==='rocks'))
})
test('failed images and manifests can retry without retaining poisoned promises',async()=>{
  const f=fixture(),failed=f.assets.image('optional');f.gates[0].reject(Error('offline'));await assert.rejects(failed,/offline/)
  const retry=f.assets.image('optional');assert.equal(f.made.length,2);f.gates[1].resolve();await retry
  let calls=0;const assets=new WorldAssets({fetchJSON:async()=>{if(!calls++)throw Error('offline');return {ok:true}}})
  await assert.rejects(assets.manifest('pack'));assert.deepEqual(await assets.manifest('pack'),{ok:true})
})
test('disposal during decode cannot repopulate a retired renderer',async()=>{
  const f=fixture(),r=atlasRenderer(class {},{},['light','dark'],f.assets)
  f.assets.dispose();f.gates[0].resolve();await assert.rejects(r.ready,{name:'AbortError'})
  assert.deepEqual(r.images,[]);assert.equal(f.assets.images.size,0)
  assert.throws(()=>f.assets.image('next'),{name:'AbortError'})
})
test('disposal between image resolution and renderer publication is also fenced',async()=>{
  const assets=new WorldAssets();assets.image=async()=>{queueMicrotask(()=>assets.dispose());return {}}
  const r=atlasRenderer(class {},{},['light','dark'],assets)
  await assert.rejects(r.ready,{name:'AbortError'});assert.deepEqual(r.images,[])
})
test('seatable activity views never expose a temporarily mutated live collider',()=>{
  const p={id:'rock',solid:true,seatable:true},world={platform:p,facing:1};let previous
  const activity=seatableRelaxation({request(name,w){assert.equal(world.platform,p);assert.equal(world.platform.solid,true);assert.equal(w.platform.solid,false);if(previous)assert.equal(w,previous);previous=w;w.facing=-1;return true},tick(dt,w){assert.equal(w,previous);assert.equal(world.platform,p)}})
  activity.request('ledge',world);activity.request('wake',world);activity.tick(.01,world)
  assert.equal(world.facing,-1);assert.equal(world.platform,p)
})
test('document character core contains no Home environment or editor modules',()=>{
  const core=createCoreModules();assert.ok(core.SpritePhysics&&core.GraphiteRenderer&&core.SpriteRelaxation)
  for(const name of ['SpriteLiving','SpriteNature','SpriteSceneEditor','SpriteCompanion','SpriteNavigation'])assert.equal(core[name],undefined)
})
test('configured physics preserves native Home bounds and cloned document trials',()=>{
  const M=createCoreModules(),m=JSON.parse(readFileSync(new URL('../public/sprite-world/manifest.json',import.meta.url)))
  const home=createPhysicsWorld(M.SpritePhysics,m,{horizontalBounds:()=>[100,700]});home.x=699;home.moveX(10,490);assert.equal(home.x,700)
  const doc=createPhysicsWorld(M.SpritePhysics,m,{document:true});doc.x=-60;doc.moveX(-2,200);assert.equal(doc.x,-62)
  const trial=Object.assign(new doc.constructor(m),doc);trial.moveX(8,200);assert.equal(trial.x,-54);assert.equal(doc.x,-62)
})
test('all baseline sprite pixels and animation manifests remain byte-identical',()=>{
  const inventory=JSON.parse(readFileSync(new URL('../docs/world-preview/ARTWORK-INTEGRITY.json',import.meta.url)))
  for(const file of inventory.files){
    const path=new URL('../public/sprite-world/'+file.path,import.meta.url)
    // Existing untracked backup copies are audited when present, not required
    // in a fresh checkout. Every canonical baseline file remains mandatory.
    // Retired art (archived outside the repo) must stay absent; its hashes remain on record.
    if(file.retired){assert.ok(!existsSync(path),'retired asset reappeared: '+file.path);continue}
    if(file.required===false&&!existsSync(path))continue
    const data=readFileSync(path);assert.equal(data.length,file.bytes,file.path);assert.equal(createHash('sha256').update(data).digest('hex'),file.sha256,file.path)
  }
})

test('document manifests are memoized per page, cloned per caller, and failures are not kept',async()=>{
  const {memoizedFetchJSON}=await import('../lib/world/assets.mjs')
  let calls=0,fail=true
  const fetchJSON=async url=>{calls++;if(url.endsWith('bad.json')&&fail)throw Error('offline');return {url,frames:{a:[1,2]}}}
  const a=memoizedFetchJSON(fetchJSON),b=memoizedFetchJSON(fetchJSON)
  const first=await a('/memo-test/m.json'),second=await b('/memo-test/m.json')
  assert.equal(calls,1,'a remounted runtime reuses the parsed manifest without a round trip')
  assert.deepEqual(first,second);assert.notEqual(first,second,'each runtime receives its own copy')
  first.frames.a.push(3);assert.deepEqual((await a('/memo-test/m.json')).frames.a,[1,2],'caller mutation never leaks')
  await assert.rejects(a('/memo-test/bad.json'));fail=false
  assert.deepEqual((await a('/memo-test/bad.json')).url,'/memo-test/bad.json','a failed fetch is retried, not cached')
  const aborted=new AbortController();aborted.abort()
  await a('/memo-test/late.json',aborted.signal);await a('/memo-test/late.json')
  assert.equal(calls,5,'a disposed owner\'s late result is not memoized')
})
