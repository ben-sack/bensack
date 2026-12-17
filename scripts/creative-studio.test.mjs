import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,mkdtempSync,rmSync,existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {isolatesEnvironments,ISOLATED_ROUTES} from '../lib/route-retention.mjs'
import {sandboxSceneStorage,clearSandbox,sandboxHasChanges,SANDBOX_PREFIX} from '../lib/world/sandbox-storage.mjs'
import {sandboxFeatures,worldFeatures} from '../lib/world/traversal-config.mjs'
import {MOTION_ACTIONS,MOTION_RATES,motionAction} from '../lib/world/motion-catalog.mjs'
import {CRAFT_ENTRANCE_CANDIDATES,craftEntranceCandidate,claimCraftEntrance,resetCraftEntranceClaim,CRAFT_ENTRANCE_KEY,CRAFT_REVIEW_KEY,CRAFT_ENTRANCE_PRODUCTION} from '../lib/world/craft-entrance.mjs'
import {createDrawnReveal,DRAWN_REVEAL} from '../lib/world/craft-reveal.mjs'
import {planWorkEntrance} from '../lib/world/work-entrance.mjs'

// Creative studio & playground: content model, route boundaries, sandbox
// persistence isolation, the motion catalog against the approved manifests and
// the development-only Craft entrance candidates.
const root=new URL('..',import.meta.url)
const read=path=>readFileSync(new URL(path,root),'utf8')
const json=path=>JSON.parse(read(path))

async function loadData(){
 const ts=(await import('typescript')).default
 const dir=mkdtempSync(join(tmpdir(),'creative-data-'))
 for(const name of ['data','utils','exhibits']){
  const out=ts.transpileModule(read(`lib/${name}.ts`),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2020}}).outputText
  writeFileSync(join(dir,name+'.mjs'),out.replace(/from '\.\/(utils|data)'/g,"from './$1.mjs'"))
 }
 try{return {...await import(pathToFileURL(join(dir,'data.mjs')).href),...await import(pathToFileURL(join(dir,'exhibits.mjs')).href)}}finally{rmSync(dir,{recursive:true,force:true})}
}
const data=await loadData()
test('exhibit copy stays out of lib/data (Work and study bundles)',()=>{
 assert.doesNotMatch(read('lib/data.ts'),/export const (exhibits|PLAYGROUND_PATH|craftShelves)|from '\.\/exhibits'/)
 for(const page of ['pages/work.tsx','pages/craft/[slug].tsx','pages/play.tsx'])assert.doesNotMatch(read(page),/lib\/exhibits/,page)
})
const pageFor=href=>{const path=href.split('?')[0];return ['pages'+path+'.tsx','pages'+path+'/index.tsx'].find(p=>existsSync(new URL(p,root)))}
const webpSize=file=>{const d=readFileSync(new URL('public'+file,root));assert.equal(d.toString('ascii',0,4),'RIFF');assert.equal(d.toString('ascii',8,12),'WEBP')
 if(d.toString('ascii',12,16)==='VP8X')return {w:d.readUIntLE(24,3)+1,h:d.readUIntLE(27,3)+1}
 throw Error('unexpected webp chunk '+d.toString('ascii',12,16))}

test('published studies, canonical seeds and visible numbering are unchanged',()=>{
 // Pinned from the approved sketchbook (2026-12-15): exhibits never renumber studies.
 const expected={'strange-attractor-ii':['01',0xaab83b],'flow-field-ii':['02',0xa3c7d2],'charge-field-iii':['03',0xb732e9],
  'strange-attractor-v':['04',0xcc7b43],'curl-flow-i':['05',0x5d6cbc],'charge-field-ii':['06',0x01c9e1],'strange-attractor-ix':['07',0x97e470],
  'flow-field-i':['08',0x1f4e8a],'strange-attractor-viii':['09',0x0b9a2d],'strange-attractor-iii':['10',0xde68e0],'curl-flow-iii':['11',0x848c9d],
  'strange-attractor-vi':['12',0x008aa7],'flow-field-iii':['13',0x5e2b9f],'strange-attractor-i':['14',0x0bb03b],'charge-field-i':['15',0x46b54e],
  'strange-attractor-vii':['16',0x298698],'curl-flow-ii':['17',0x23cbfc],'strange-attractor-iv':['18',0x056987]}
 const numbers=data.craftStudyNumbers()
 assert.deepEqual(Object.keys(numbers).sort(),Object.keys(expected).sort(),'18 studies, none dropped or added')
 for(const [slug,[number,seed]] of Object.entries(expected)){
  assert.equal(numbers[slug],number,slug+' keeps its number')
  assert.equal(data.craftItems.find(i=>data.craftItemsWithIds.find(x=>x.id===slug)?.title===i.title).genArt.seed,seed,slug+' keeps its seed')
 }
})

test('reserved Craft segments never collide with study routes and exist as static routes',()=>{
 const slugs=data.craftItemsWithIds.map(i=>i.id)
 for(const segment of data.RESERVED_CRAFT_SEGMENTS)assert.ok(!slugs.includes(segment),segment+' is not a study slug')
 assert.ok(existsSync(new URL('pages/craft/playground/index.tsx',root)),'/craft/playground is a static route')
 // No placeholder project page is published before its content exists.
 assert.ok(!existsSync(new URL('pages/craft/graphite.tsx',root))&&!existsSync(new URL('pages/craft/graphite/index.tsx',root)))
})

test('exhibits: unique, routable, with authentic static previews and text alternatives',()=>{
 assert.deepEqual(data.exhibitGroups.map(g=>g.exhibits.map(e=>e.id)),[['world','motion','control','garage','between-worlds'],['ascii','generative','arcade']])
 const ids=data.exhibits.map(e=>e.id)
 assert.equal(new Set(ids).size,ids.length)
 assert.deepEqual(ids,['world','motion','control','ascii','generative','garage','between-worlds','arcade'])
 for(const e of data.exhibits){
  assert.ok(pageFor(e.href),e.href+' has a page')
  assert.match(e.preview.src,/^\/craft\/previews\/[a-z-]+\.webp$/)
  const size=webpSize(e.preview.src)
  assert.deepEqual(size,{w:e.preview.width,h:e.preview.height},e.id+' preview dimensions are declared')
  assert.ok(e.preview.alt.length>20&&e.note.length>10,e.id+' has an alternative and an annotation')
 }
})

test('Craft shelves resolve deterministically; unknown ids and empty shelves are omitted',()=>{
 const shelves=data.composeShelves()
 assert.deepEqual(shelves.map(s=>[s.shelf.id,s.exhibits.map(e=>e.id)]),[['world-building',['world']],['motion',['motion','control','garage','between-worlds']],['experiments',['ascii','generative','arcade']]])
 assert.deepEqual(data.composeShelves([{id:'motion',title:'M',exhibits:['missing']},{id:'experiments',title:'E',exhibits:['ascii','nope']}]).map(s=>s.exhibits.map(e=>e.id)),[['ascii']])
 // Shelves are not studies: the generative collection and its numbering are separate.
 assert.equal(data.composeCraft().length,1)
})

test('playground directory starts no runtime; Craft shelf hairlines are not support surfaces',()=>{
 const directory=read('pages/craft/playground/index.tsx')
 for(const engine of ['GenArt','SignalField','AsciiGame','runtime.mjs','motion-studio','WorldSandbox','MotionStudio'])assert.doesNotMatch(directory,new RegExp(engine),'directory imports no '+engine)
 const exhibitsModule=read('components/CraftExhibits.tsx')
 assert.match(exhibitsModule,/loading=\{eager \? 'eager' : 'lazy'\}/)
 const craft=read('pages/craft/index.tsx')
 assert.equal(craft.match(/data-platform="craft"/g).length,1,'only the studies hairline is a support surface')
 assert.match(craft,/<Hairline aria-hidden="true" \/>/)
})

test('engine routes are isolated from hidden production environments; documents are not',()=>{
 for(const route of ['/dev','/archive/ascii','/archive/density','/craft/playground/world','/craft/playground/ascii','/craft/playground/motion','/craft/playground/control','/craft/playground/garage','/craft/playground/between-worlds'])assert.equal(isolatesEnvironments(route),true,route)
 for(const route of ['/','/work','/craft','/craft/[slug]','/craft/playground','/craft/playground/generative','/play'])assert.equal(isolatesEnvironments(route),false,route)
 assert.ok(Object.isFrozen(ISOLATED_ROUTES))
 assert.match(read('pages/_app.tsx'),/const retainInactive = !isolatesEnvironments\(route\)/)
})

function memoryStorage(initial={}){
 const map=new Map(Object.entries(initial))
 return {getItem:k=>map.has(k)?map.get(k):null,setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k),key:i=>[...map.keys()][i]??null,get length(){return map.size},map}
}

test('sandbox scene storage is a bounded namespace that never touches Home keys',()=>{
 const HOME='sack.world-preview.scene.v1',FLAG='sack.world-preview.coastal-default.v1'
 const store=memoryStorage({[HOME]:'home-layout',[FLAG]:'1','sack.sound':'on'})
 const sandbox=sandboxSceneStorage(store)
 assert.equal(sandbox.getItem(HOME),null,'a fresh sandbox never reads the Home layout')
 sandbox.setItem(HOME,'sandbox-layout');sandbox.setItem(FLAG,'1')
 assert.equal(store.getItem(HOME),'home-layout');assert.equal(store.getItem(FLAG),'1')
 assert.equal(store.getItem(SANDBOX_PREFIX+HOME),'sandbox-layout');assert.equal(sandbox.getItem(HOME),'sandbox-layout')
 assert.equal(sandboxHasChanges(store),true)
 assert.equal(clearSandbox(store),2,'reset removes only sandbox keys')
 assert.deepEqual([...store.map.keys()].sort(),[FLAG,HOME,'sack.sound'].sort())
 assert.equal(sandboxHasChanges(store),false)
})

test('runtime routes every scene read/write through the injected store; sandbox admits no review or welcome',()=>{
 const runtime=read('lib/world/runtime.mjs')
 assert.doesNotMatch(runtime,/getStorage\('localStorage'\)\?\.getItem\(SETTINGS_KEY\)|needsCoastalDefault\(getStorage/)
 assert.match(runtime,/const sceneStore = \(\) => options\.sceneStorage \?\? getStorage\('localStorage'\)/)
 assert.equal((runtime.match(/sceneStore\(\)/g)||[]).length,4,'load, save, migration check and migration flag')
 const s=sandboxFeatures()
 assert.equal(s.previewStudio,false);assert.equal(s.homeWelcome,false);assert.equal(s.welcomeAutoplay,false)
 assert.equal(s.dockWelcome,true,'dock mode never needs a perch and never claims without autoplay')
 // Home's approved living policy and traversal are the same.
 const home=worldFeatures(false,'')
 for(const key of ['livingV2','homeTraversal','traversal','supportedTraversal'])assert.equal(s[key],home[key],key)
 const shell=read('components/WorldSandbox.tsx')
 assert.match(shell,/sceneStorage: sandboxSceneStorage\(\)/);assert.match(shell,/\.\.\.sandboxFeatures\(\)/)
 assert.doesNotMatch(shell,/__worldPreview|WorldPreviewControls|previewStudio: true/)
})

test('motion catalog offers only actions backed by the approved manifests',()=>{
 const g=json('public/sprite-world/graphite/manifest.json'),r=json('public/sprite-world/relaxation/manifest.json')
 const e=json('public/sprite-world/expression/manifest.json'),dog=json('public/sprite-world/dog/manifest.json')
 const bow=json('public/sprite-world/bow/manifest.json'),t=json('public/sprite-world/traversal/manifest.json')
 const ben=Object.fromEntries(MOTION_ACTIONS.ben.map(a=>[a.id,a])),andy=Object.fromEntries(MOTION_ACTIONS.andy.map(a=>[a.id,a]))
 for(const clip of ['idle','walk','run','jump','fall','land'])assert.ok(g.animations[clip],'graphite '+clip)
 for(const clip of ['groundSit','groundSitHold','lieDown','sleep','ledgeSitDown','ledgeDangle'])assert.ok(g.animations[clip]&&r.animations[clip],'seated/lying '+clip)
 for(const [id,a] of Object.entries(ben).filter(([,a])=>a.pack==='expression'))assert.ok(e.animations[id],'expression '+id)
 for(const id of ['read','sketch'])assert.ok(t.clips[id]&&ben[id].fixture==='ledge','seated studies need a ledge')
 for(const id of ['idle','wag','walk','trot','sitDown','sit','lieDown','sleep'])assert.ok(dog.animations[id],'dog '+id)
 for(const id of ['bowDown','bowWag','bowUp'])assert.ok(bow.animations[id],'bow '+id)
 assert.equal(andy.bow.pack,'bow');assert.equal(andy.stretch.pack,'bow')
 // Contextual actions without a certified context are not offered.
 for(const id of ['climb','lean','pet','fetch','cross','descend','hang'])assert.equal(motionAction('ben',id),null,id+' is not offered')
 assert.deepEqual([...MOTION_RATES],[1,.5,.25])
 const studio=read('lib/world/motion-studio.mjs')
 assert.doesNotMatch(studio,/\.json['"]\s*:\s*\{|frames:\s*\[/,'no copied animation data')
 assert.doesNotMatch(studio,/__worldPreview|preview-config|WorldPreviewControls/,'no /dev review API dependency')
})

test('Craft entrance: production plays the approved arrival; review candidates stay in development',()=>{
 assert.deepEqual([...CRAFT_ENTRANCE_CANDIDATES],['instant','arrive','drawn'])
 assert.equal(CRAFT_ENTRANCE_PRODUCTION,true)
 for(const c of [...CRAFT_ENTRANCE_CANDIDATES,undefined])assert.equal(craftEntranceCandidate(c,'production'),'arrive')
 for(const c of [...CRAFT_ENTRANCE_CANDIDATES,undefined])assert.equal(craftEntranceCandidate(c,'production',false),'instant','rollback')
 assert.equal(craftEntranceCandidate(undefined,'development'),'arrive','development defaults to the shipped entrance')
 assert.equal(craftEntranceCandidate('drawn','development'),'drawn')
 assert.equal(craftEntranceCandidate('anything','development'),'arrive')
 const world=read('components/DocumentWorld.tsx')
 assert.match(world,/if \(process\.env\.NODE_ENV === 'production'\) return undefined/)
 assert.ok(world.includes(`getItem('${CRAFT_REVIEW_KEY}')`),'review key matches the candidate module')
 assert.doesNotMatch(world,/from '[^']*craft-(entrance|reveal)\.mjs'/,'no static candidate import in the shared shell')
 assert.match(world,/const CraftEntranceControls = process\.env\.NODE_ENV !== 'production'/)
 assert.match(read('lib/world/document-world.mjs'),/if\(process\.env\.NODE_ENV!=='production'&&quiet\)import\('\.\/craft-reveal\.mjs'\)/,'Candidate B stays development-only')
})

test('Craft entrance claim: once per session, with a module guard for blocked storage',()=>{
 resetCraftEntranceClaim(null)
 const store=memoryStorage()
 assert.equal(claimCraftEntrance(store),true);assert.equal(store.getItem(CRAFT_ENTRANCE_KEY),'1')
 assert.equal(claimCraftEntrance(store),false,'a revisit does not replay')
 resetCraftEntranceClaim(store);assert.equal(store.getItem(CRAFT_ENTRANCE_KEY),null)
 const blocked={getItem(){throw Error('blocked')},setItem(){throw Error('blocked')}}
 assert.equal(claimCraftEntrance(blocked),true);assert.equal(claimCraftEntrance(blocked),false)
 resetCraftEntranceClaim(null)
})

test('drawn reveal resolves to the native paint call with no compositing',()=>{
 const reveal=createDrawnReveal({createCanvas:()=>{throw Error('no scratch needed outside the reveal')}})
 const calls=[],ctx={id:'layer'}
 reveal.draw(ctx,{x:0,y:0,w:20,h:40},2,g=>calls.push(g))
 assert.equal(calls.length,0,'nothing is painted before the delay')
 for(let t=0;t<DRAWN_REVEAL.delay+DRAWN_REVEAL.duration+1e-6;t+=1/120)reveal.tick(1/120)
 assert.equal(reveal.revealed,true);assert.equal(reveal.done,false,'a held seat follows')
 reveal.draw(ctx,{x:0,y:0,w:20,h:40},2,g=>calls.push(g))
 assert.deepEqual(calls,[ctx],'final frame: the approved renderer draws directly on the layer')
 for(let t=0;t<DRAWN_REVEAL.hold+1e-6;t+=1/120)reveal.tick(1/120)
 assert.equal(reveal.done,true)
})

test('Candidate A admits only a Craft hairline and keeps Work admission unchanged',()=>{
 const box={x:-15,y:-60,w:30,h:60},view={left:0,top:200,width:1440,height:900},ranges=[[100,400]]
 const hairline={id:'document-0',kind:'craft',x:80,y:120,w:400}
 assert.equal(planWorkEntrance({platform:hairline,preferredX:400,ranges,box,view,surface:'craft'}).ok,true)
 assert.match(planWorkEntrance({platform:hairline,preferredX:400,ranges,box,view}).reason,/not an Experience divider/,'Work surface rules are unchanged')
 assert.match(planWorkEntrance({platform:{...hairline,kind:'work'},preferredX:400,ranges,box,view,surface:'craft'}).reason,/Craft collection hairline/)
 const world=read('lib/world/document-world.mjs')
 // The production paint path is the unchanged native dispatch when no reveal exists.
 assert.match(world,/else if\(reveal&&!reveal\.revealed\)reveal\.draw\(/);assert.match(world,/else paintNative\(ctx\)/)
 assert.match(world,/let craftCandidate=quiet\?craftEntranceCandidate\(craftEntrance\):'instant'/,'Work never takes a Craft entrance')
})
