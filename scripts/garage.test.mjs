import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync,readdirSync,existsSync} from 'node:fs'
import {inflateSync} from 'node:zlib'
import {DYNAMICS,FIXED_STEP,initialDrive,toggleIgnition,isParked} from '../lib/garage/vehicle-dynamics.mjs'
import {mechanicsFor,initialMechanics,advanceMechanics,componentFrame,allClosed,setComponent} from '../lib/garage/vehicle-mechanics.mjs'
import {resolveOrientation,availableHeadings,rotationAvailable} from '../lib/garage/vehicle-orientation.mjs'
import {composeFrames,composeTailgate,deform993} from '../lib/garage/vehicle-compose.mjs'

// Graphite Garage: approved Garage v1.0 assets are served byte-for-byte, every
// composed frame reproduces its approved RGBA exactly, and the vehicle models
// reproduce traces recorded from the package's own code.
const root=new URL('../',import.meta.url)
const read=p=>readFileSync(new URL(p,root))
const sha=b=>createHash('sha256').update(b).digest('hex')
const VEHICLES=['993-turbo','tacoma-2020']
const manifest=id=>JSON.parse(read(`public/garage/${id}/manifest.json`))

// Approved package bytes (graphite-garage-v1.0.zip, verified identical to the
// extracted garage-v10/ folder on 2026-12-15). Never refreshed to pass a test.
const APPROVED_MANIFESTS={
 '993-turbo/manifest.json':'80a4ce353f65a51c48991459d5fdcee0630e82dbe523e827e8e80e0bd3d5ee86',
 'tacoma-2020/manifest.json':'8630531728e9f1dc771eae447d45147c2eb7290acd4e2b461ee338aab2a328c7',
 'garage-manifest.json':'2b5b8833e15bfc02b96b2ced0c7a90d18e889d99f06b2fd6a9bab575b7dd77d7',
}

// Minimal PNG decoder for the package's 8-bit, non-interlaced RGBA/gray files.
function png(buffer){
 let i=8,ihdr,idat=[]
 while(i<buffer.length){const len=buffer.readUInt32BE(i),type=buffer.toString('ascii',i+4,i+8),data=buffer.subarray(i+8,i+8+len);if(type==='IHDR')ihdr=data;else if(type==='IDAT')idat.push(data);i+=12+len}
 const width=ihdr.readUInt32BE(0),height=ihdr.readUInt32BE(4),depth=ihdr[8],color=ihdr[9],interlace=ihdr[12]
 assert.equal(depth,8);assert.equal(interlace,0);assert.ok(color===6||color===0)
 const bpp=color===6?4:1,stride=width*bpp,raw=inflateSync(Buffer.concat(idat)),out=new Uint8ClampedArray(width*height*4)
 const row=new Uint8Array(stride),prev=new Uint8Array(stride)
 for(let y=0;y<height;y++){
  const f=raw[y*(stride+1)],line=raw.subarray(y*(stride+1)+1,(y+1)*(stride+1))
  for(let x=0;x<stride;x++){const a=x>=bpp?row[x-bpp]:0,b=prev[x],c=x>=bpp?prev[x-bpp]:0
   const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c)
   row[x]=(line[x]+(f===0?0:f===1?a:f===2?b:f===3?(a+b)>>1:pa<=pb&&pa<=pc?a:pb<=pc?b:c))&255}
  for(let x=0;x<width;x++){const o=(y*width+x)*4;if(bpp===4)out.set(row.subarray(x*4,x*4+4),o);else{out[o]=out[o+1]=out[o+2]=row[x];out[o+3]=255}}
  prev.set(row)
 }
 return {width,height,data:out}
}
const image=(id,file)=>png(read(`public/garage/${id}/${file}`))

test('garage serves the approved v1.0 production assets byte-for-byte, and nothing else',()=>{
 for(const [path,hash] of Object.entries(APPROVED_MANIFESTS))assert.equal(sha(read('public/garage/'+path)),hash,path)
 for(const id of VEHICLES){
  const m=manifest(id),served=readdirSync(new URL(`public/garage/${id}/`,root)).sort()
  for(const [file,hash] of Object.entries(m.integrity)){
   // dynamics.js is reference code, ported into lib/garage/vehicle-dynamics.mjs; it is not served.
   if(file==='dynamics.js'){assert.ok(!served.includes(file));continue}
   assert.equal(sha(read(`public/garage/${id}/${file}`)),hash,`${id}/${file}`)
  }
  assert.deepEqual(served,[...Object.keys(m.integrity).filter(f=>f!=='dynamics.js'),'manifest.json'].sort(),id+' serves only manifest-listed files')
  assert.equal(m.capabilities.characterEntry,false)
 }
 assert.equal(sha(read('public/garage/993-turbo/parked.png')),manifest('993-turbo').baselineSha256)
 assert.equal(sha(read('public/garage/tacoma-2020/parked.png')),manifest('tacoma-2020').parkedSha256)
 // Labs and archived source atlases are never production resources.
 for(const f of ['lab.html','porsche-lab.html','tacoma-lab.html','source','review-actors'])assert.ok(!existsSync(new URL('public/garage/'+f,root)),f)
})

test('exact RGBA replacement reproduces every approved frame and tailgate pose',()=>{
 for(const id of VEHICLES){
  const m=manifest(id),[W,H]=m.frameSize,base=image(id,m.base),atlas=image(id,m.patchAtlas)
  assert.deepEqual([base.width,base.height],[W,H])
  const out=new Uint8ClampedArray(W*H*4)
  let checked=0
  for(const [name,frame] of Object.entries(m.frames)){
   composeFrames(out,W,base.data,m,atlas,[name])
   assert.equal(sha(out),frame.rgbaSha256,`${id} ${name}`);checked++
  }
  assert.equal(checked,id==='993-turbo'?35:34)
  // Wider output buffers (the Tacoma's tailgate width) leave the body bytes identical.
  if(id==='tacoma-2020'){
   const wide=new Uint8ClampedArray(600*H*4);composeFrames(wide,600,base.data,m,atlas,['door09'])
   const crop=new Uint8ClampedArray(W*H*4);for(let y=0;y<H;y++)crop.set(wide.subarray(y*600*4,(y*600+W)*4),y*W*4)
   assert.equal(sha(crop),m.frames.door09.rgbaSha256)
   const gates=image(id,m.tailgate.atlas),layer=new Uint8ClampedArray(600*H*4)
   for(const [pose,f] of Object.entries(m.tailgate.frames)){composeTailgate(layer,m,gates,pose);assert.equal(sha(layer),f.rgbaSha256,pose)}
  }
 }
})

test('door and wheel patch regions are disjoint, so they compose independently',()=>{
 for(const id of VEHICLES){
  const m=manifest(id),rect=p=>{const [x,y]=m.patches[p].dst,[,,w,h]=m.patches[p].src;return [x,y,x+w,y+h]}
  const ids=k=>Object.entries(m.frames).filter(([n])=>n.startsWith(k)).flatMap(([,f])=>f.patches)
  for(const a of ids('door'))for(const b of ids('wheel')){const r=rect(a),s=rect(b);assert.ok(!(Math.max(r[0],s[0])<Math.min(r[2],s[2])&&Math.max(r[1],s[1])<Math.min(r[3],s[3])),`${id} ${a}/${b}`)}
 }
})

test('suspension at rest leaves the approved pixels untouched',()=>{
 const m=manifest('993-turbo'),[W,H]=m.frameSize,base=image('993-turbo',m.base),mask=image('993-turbo',m.suspension.mask)
 const weights=Uint8Array.from({length:W*H},(_,i)=>mask.data[i*4]),out=new Uint8ClampedArray(W*H*4)
 assert.equal(sha(deform993(base.data,out,weights,W,H,0,0)),sha(base.data))
})

test('vehicle dynamics reproduce traces recorded from the approved package code',()=>{
 const golden=JSON.parse(read('scripts/fixtures/garage-dynamics-golden.json'))
 const script=t=>({throttle:t>=2&&t<6?1:0,brake:t>=8&&t<11?1:0})
 for(const [id,key] of [['993-turbo','porsche'],['tacoma-2020','tacoma']]){
  const s=toggleIgnition(initialDrive()),rows=[]
  for(let i=1;i<=12*120;i++){DYNAMICS[id].advance(s,FIXED_STEP,script(i/120));if(i%60===0)rows.push([i/120,s.phase,s.speed,s.distance,s.pitch,s.heave,DYNAMICS[id].wheelPhase(s.distance)])}
  assert.equal(rows.length,golden[key].length)
  rows.forEach((row,i)=>{
   const ref=golden[key][i]
   assert.equal(row[1],ref[1].toLowerCase(),`${id} phase at ${row[0]}s`)
   for(const c of [2,3,4,5])assert.ok(Math.abs(row[c]-ref[c])<=2e-6,`${id} column ${c} at ${row[0]}s: ${row[c]} vs ${ref[c]}`)
   assert.equal(row[6],ref[6],`${id} wheel phase at ${row[0]}s`)
  })
 }
})

test('wheel phases advance continuously with distance at every speed',()=>{
 for(const id of VEHICLES){
  const s=toggleIgnition(initialDrive());let last=0,max=0
  for(let i=0;i<30*120;i++){DYNAMICS[id].advance(s,FIXED_STEP,{throttle:1,brake:0});const p=DYNAMICS[id].wheelPhase(s.distance),d=(p-last+24)%24;max=Math.max(max,d);last=p}
  assert.ok(s.speed>60,id+' reaches cruising speed (drag bounds it well below maxSpeed)');assert.ok(max<=1,id+' never skips a wheel frame')
 }
})

test('throttle needs a running engine; braking stops; ignition toggles through stopping',()=>{
 for(const id of VEHICLES){
  const s=initialDrive()
  for(let i=0;i<240;i++)DYNAMICS[id].advance(s,FIXED_STEP,{throttle:1,brake:0})
  assert.equal(s.speed,0,id+' does not move with the engine off')
  toggleIgnition(s);for(let i=0;i<5*120;i++)DYNAMICS[id].advance(s,FIXED_STEP,{throttle:1,brake:0})
  assert.equal(s.phase,'running');assert.ok(s.speed>50)
  for(let i=0;i<4*120;i++)DYNAMICS[id].advance(s,FIXED_STEP,{throttle:1,brake:1})
  assert.equal(s.speed,0,id+' brake overrides throttle');assert.ok(isParked(s))
  toggleIgnition(s);assert.equal(s.phase,'stopping')
  for(let i=0;i<120;i++)DYNAMICS[id].advance(s,FIXED_STEP,{throttle:0,brake:0})
  assert.equal(s.phase,'off')
 }
})

test('mechanics: only supported parts, parked-only opening, coherent reversal through neighbouring frames',()=>{
 const porsche=mechanicsFor(manifest('993-turbo')),tacoma=mechanicsFor(manifest('tacoma-2020'))
 assert.deepEqual(Object.keys(porsche),['door']);assert.deepEqual(Object.keys(tacoma),['door','tailgate'])
 assert.deepEqual(porsche.door.frames,['parked',...Array.from({length:9},(_,i)=>'door_0'+(i+1))])
 for(const [m,parts] of [[manifest('993-turbo'),porsche],[manifest('tacoma-2020'),tacoma]])
  for(const part of Object.values(parts))for(const f of part.frames)assert.ok(part===parts.tailgate?m.tailgate.frames[f]:m.frames[f],f+' exists')
 const s=initialMechanics(tacoma)
 assert.equal(setComponent(s,tacoma,'door',true,false),false,'cannot open while moving');assert.ok(allClosed(s))
 assert.equal(setComponent(s,tacoma,'door',true,true),true)
 const seen=[componentFrame(s,tacoma,'door')]
 const record=()=>{const f=componentFrame(s,tacoma,'door');if(f!==seen.at(-1))seen.push(f)}
 for(let i=0;i<40;i++){advanceMechanics(s,tacoma,FIXED_STEP);record()}
 setComponent(s,tacoma,'door',false,true) // reverse part-way
 while(advanceMechanics(s,tacoma,FIXED_STEP))record();record()
 const index=seen.map(f=>tacoma.door.frames.indexOf(f))
 for(let i=1;i<index.length;i++)assert.equal(Math.abs(index[i]-index[i-1]),1,'no frame jumps: '+seen.join(','))
 assert.ok(Math.max(...index)>0&&Math.max(...index)<9,'reversed before fully open');assert.equal(seen.at(-1),'door00');assert.ok(allClosed(s))
 assert.equal(setComponent(s,porsche,'tailgate',true,true),false,'the 993 has no tailgate')
})

test('orientation: canonical side profiles only; unsupported headings are explicit; future views are admitted',()=>{
 for(const id of VEHICLES){
  const m=manifest(id)
  assert.deepEqual(availableHeadings(m),[0,180]);assert.equal(rotationAvailable(m),false)
  assert.deepEqual([resolveOrientation(m,180).mirror,resolveOrientation(m,180).travel],[false,-1],'canonical faces left')
  assert.deepEqual([resolveOrientation(m,0).mirror,resolveOrientation(m,0).travel],[true,1],'mirrored about the ground anchor')
  for(const h of [45,90,135,270,359])assert.equal(resolveOrientation(m,h).supported,false,id+' '+h)
 }
 const future={...manifest('993-turbo'),views:[{heading:90,base:'front.png',mechanics:['lighting']},{heading:-45,base:'q.png'}]}
 assert.deepEqual(availableHeadings(future),[0,90,180,315]);assert.equal(rotationAvailable(future),true)
 assert.deepEqual([resolveOrientation(future,90).source,resolveOrientation(future,90).travel,resolveOrientation(future,90).mechanics],['directional',0,['lighting']])
 assert.equal(resolveOrientation(future,200).supported,false)
})
