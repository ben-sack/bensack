import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {existsSync,readFileSync,readdirSync} from 'node:fs'
import {inflateSync} from 'node:zlib'
import {writeChanged,writeOpaque} from '../lib/graphite-3d/compose.mjs'

// Candidate packs derived from an approved pack (development only, not served by any page).
// Plate packs (manifest.plate; promoted from *-candidates/ for Explore on Home, 2026-12-18) live
// beside the approved packs: public/graphite-3d/<id>/ is an approved pack with the licence plate
// spliced in: every pixel outside the manifest's plate regions — in the views and in every wheel and
// lamp composite — must be the approved pack's, and body.png byte-identical.
// public/graphite-city/<id>/ (a plate car) is a City car export that differs from the approved one only by
// the plate objects.
const root=new URL('../',import.meta.url)
const read=p=>readFileSync(new URL(p,root))
const sha=b=>createHash('sha256').update(b).digest('hex')
const list=d=>existsSync(new URL(d,root))?readdirSync(new URL(d,root)).filter(n=>!n.startsWith('.')).sort():[]

function png(buffer){ // 8-bit, non-interlaced RGBA (as in graphite-3d-pack.test.mjs)
 let i=8,ihdr,idat=[]
 while(i<buffer.length){const len=buffer.readUInt32BE(i),type=buffer.toString('ascii',i+4,i+8),data=buffer.subarray(i+8,i+8+len);if(type==='IHDR')ihdr=data;else if(type==='IDAT')idat.push(data);i+=12+len}
 const width=ihdr.readUInt32BE(0),height=ihdr.readUInt32BE(4)
 assert.equal(ihdr[8],8);assert.equal(ihdr[9],6);assert.equal(ihdr[12],0)
 const stride=width*4,raw=inflateSync(Buffer.concat(idat)),out=new Uint8Array(width*height*4),row=new Uint8Array(stride),prev=new Uint8Array(stride)
 for(let y=0;y<height;y++){
  const f=raw[y*(stride+1)],line=raw.subarray(y*(stride+1)+1,(y+1)*(stride+1))
  for(let x=0;x<stride;x++){const a=x>=4?row[x-4]:0,b=prev[x],c=x>=4?prev[x-4]:0,p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c)
   row[x]=(line[x]+(f===0?0:f===1?a:f===2?b:f===3?(a+b)>>1:pa<=pb&&pa<=pc?a:pb<=pc?b:c))&255}
  out.set(row,y*stride);prev.set(row)
 }
 return {width,height,data:out}
}
const crop=(img,[x,y,w,h])=>{const o=new Uint8Array(w*h*4);for(let r=0;r<h;r++)o.set(img.data.subarray(((y+r)*img.width+x)*4,((y+r)*img.width+x+w)*4),r*w*4);return o}
const inRegion=(reg,W)=>reg?(i=>{const px=i>>2,x=px%W,y=(px-x)/W;return x>=reg[0]&&x<reg[0]+reg[2]&&y>=reg[1]&&y<reg[1]+reg[3]}):(()=>false)
function sameOutside(a,b,W,reg,label){
 const inside=inRegion(reg,W);let changed=0
 for(let i=0;i<a.length;i+=4)if(a[i]!==b[i]||a[i+1]!==b[i+1]||a[i+2]!==b[i+2]||a[i+3]!==b[i+3]){assert.ok(inside(i),`${label}: pixel ${(i>>2)%W},${Math.floor((i>>2)/W)} changed outside the plate region`);changed++}
 return changed
}
// Manifest with the fields a splice may change removed.
function frame(m){
 const c=structuredClone(m)
 for(const k of ['vehicleId','displayName','approval','plate','integrity'])delete c[k]
 delete c.wheels.rgbaSha256
 for(const per of Object.values(c.lamps.states))for(const e of Object.values(per))delete e.rgbaSha256
 c.views.list=c.views.list.map(v=>({...v}));return c
}

const plated=dir=>list(dir).filter(id=>existsSync(new URL(dir+id+'/manifest.json',root))&&JSON.parse(read(dir+id+'/manifest.json')).plate)
// City plate cars carry no plate record; every car beside the approved export is one.
const cityPlated=()=>list('public/graphite-city/').filter(id=>id!=='993-turbo'&&existsSync(new URL('public/graphite-city/'+id+'/manifest.json',root)))
test('the SACK plate packs are promoted: three elevations and the City car',()=>{
 assert.deepEqual(plated('public/graphite-3d/'),['993-turbo-sack','993-turbo-sack-el0','993-turbo-sack-el5'])
 assert.deepEqual(cityPlated(),['993-turbo-sack'])
 assert.deepEqual(list('public/graphite-3d-candidates/'),[]);assert.deepEqual(list('public/graphite-city-candidates/'),[])
})
for(const id of plated('public/graphite-3d/')){
 const DIR=`public/graphite-3d/${id}/`,m=JSON.parse(read(DIR+'manifest.json')),P=m.plate
 const ADIR=`public/graphite-3d/${P.derivedFrom}/`,am=JSON.parse(read(ADIR+'manifest.json'))

 test(id+': candidate files match the manifest, derived from the current approved pack',()=>{
  assert.deepEqual(readdirSync(new URL(DIR,root)).sort(),['manifest.json',...Object.keys(m.integrity)].sort())
  for(const [f,h] of Object.entries(m.integrity))assert.equal(sha(read(DIR+f)),h,f)
  assert.equal(m.kind,'graphite-3d-pack');assert.match(m.approval,/^development candidate/);assert.equal(m.vehicleId,id)
  assert.deepEqual(P.derivedFromIntegrity,am.integrity,'the approved pack changed since the splice')
  assert.deepEqual(frame(m),frame(am),'layout, rects, anchors, tiles and conventions are the approved pack\'s')
  assert.equal(m.integrity['body.png'],am.integrity['body.png'],'body.png is byte-identical')
  // the plate is spliced into exactly the plate-visible headings (garage 190..350)
  assert.deepEqual(Object.keys(P.regions).map(Number).sort((a,b)=>a-b),Array.from({length:17},(_,i)=>190+10*i))
 })

 test(id+': every view and every wheel/lamp composite equals the approved pack outside the plate regions',()=>{
  const V=png(read(DIR+m.views.atlas)),AV=png(read(ADIR+am.views.atlas)),Wh=png(read(DIR+m.wheels.atlas)),AWh=png(read(ADIR+am.wheels.atlas))
  const L=png(read(DIR+m.lamps.atlas)),AL=png(read(ADIR+am.lamps.atlas))
  for(const [a,b] of [[V,AV],[Wh,AWh],[L,AL]]){assert.equal(a.width,b.width);assert.equal(a.height,b.height)}
  let composites=0,plated=0
  for(const v of m.views.list){
   const key=String(v.heading),reg=P.regions[key],[,,W]=v.rect,base=crop(V,v.rect),abase=crop(AV,v.rect)
   const n=sameOutside(base,abase,W,reg,`view ${key}`);if(reg)plated+=n>0
   const e=m.wheels.views[key],hashes=m.wheels.rgbaSha256[key]
   const wheel=(id,h,label)=>{if(id<0)return;const o=base.slice(),ao=abase.slice()
    writeChanged(o,base,W,Wh,m.wheels.tiles[id],null);writeChanged(ao,abase,W,AWh,am.wheels.tiles[id],null)
    assert.equal(sha(o),h,label);sameOutside(o,ao,W,reg,label);composites++}
   e.rear.forEach((id,k)=>wheel(id,hashes.rear[k],`rear ${key} ${k}`))
   for(const s of m.wheels.steers)e.front[String(s)].forEach((id,k)=>wheel(id,hashes.front[String(s)][k],`front ${key} ${s} ${k}`))
   for(const [state,per] of Object.entries(m.lamps.states)){const le=per[key];if(!le)continue
    const o=base.slice(),ao=abase.slice();writeOpaque(o,W,L,m.lamps.tiles[le.tile]);writeOpaque(ao,W,AL,am.lamps.tiles[le.tile])
    assert.equal(sha(o),le.rgbaSha256,`${state} ${key}`);sameOutside(o,ao,W,reg,`${state} ${key}`);composites++}
  }
  assert.equal(plated,17,'the plate changed every plate-visible view')
  assert.ok(composites>m.views.list.length*m.wheels.phases,'composites '+composites)
 })

 test(id+': atlas pixels change only inside plate regions (views, wheel tiles, lamp tiles)',()=>{
  const check=(file,afile,owner)=>{ // owner(x,y) -> true where the atlas pixel maps into a plate region
   const a=png(read(DIR+file)),b=png(read(ADIR+afile));let n=0
   for(let i=0;i<a.data.length;i+=4)if(a.data[i]!==b.data[i]||a.data[i+1]!==b.data[i+1]||a.data[i+2]!==b.data[i+2]||a.data[i+3]!==b.data[i+3]){const px=i>>2,x=px%a.width,y=(px-x)/a.width;assert.ok(owner(x,y),`${file}: ${x},${y} outside plate regions`);n++}
   return n
  }
  const tileOwner=(tiles,byTile)=>(x,y)=>{for(const [i,key] of byTile){const {src:[sx,sy,sw,sh],dst:[dx,dy]}=tiles[i];if(x>=sx&&x<sx+sw&&y>=sy&&y<sy+sh){const r=P.regions[key],vx=dx+x-sx,vy=dy+y-sy;if(vx>=r[0]&&vx<r[0]+r[2]&&vy>=r[1]&&vy<r[1]+r[3])return true}}return false}
  const views=check(m.views.atlas,am.views.atlas,(x,y)=>m.views.list.some(v=>{const r=P.regions[String(v.heading)],[vx,vy]=v.rect;return r&&x-vx>=r[0]&&x-vx<r[0]+r[2]&&y-vy>=r[1]&&y-vy<r[1]+r[3]}))
  const wt=[],lt=[]
  for(const key of Object.keys(P.regions)){const e=m.wheels.views[key];for(const i of [...e.rear,...Object.values(e.front).flat()])if(i>=0)wt.push([i,key])
   for(const per of Object.values(m.lamps.states))if(per[key])lt.push([per[key].tile,key])}
  check(m.wheels.atlas,am.wheels.atlas,tileOwner(m.wheels.tiles,wt));check(m.lamps.atlas,am.lamps.atlas,tileOwner(m.lamps.tiles,lt))
  assert.ok(views>17*100,'plate pixels in the views atlas '+views)
 })
}

for(const id of cityPlated()){
 test(id+': City car candidate is the approved export plus the plate',()=>{
  const DIR=`public/graphite-city/${id}/`,m=JSON.parse(read(DIR+'manifest.json')),am=JSON.parse(read('public/graphite-city/993-turbo/manifest.json'))
  assert.deepEqual(readdirSync(new URL(DIR,root)).sort(),['car.glb','manifest.json'])
  const glb=read(DIR+'car.glb');assert.equal(sha(glb),m.sha256)
  const strip=x=>{const c=structuredClone(x);delete c.sha256;delete c.triangles;delete c.source.blendSha256;c.materials=c.materials.filter(k=>k!=='plate');return c}
  assert.deepEqual(strip(m),strip(am));assert.ok(m.materials.includes('plate')&&!am.materials.includes('plate'))
  assert.ok(m.triangles>am.triangles&&m.triangles-am.triangles<6000,'plate triangles '+(m.triangles-am.triangles))
  const json=g=>JSON.parse(g.subarray(20,20+g.readUInt32LE(12)).toString('utf8')),j=json(glb),aj=json(read('public/graphite-city/993-turbo/car.glb'))
  assert.deepEqual(j.nodes.map(n=>n.name).sort(),aj.nodes.map(n=>n.name).sort(),'same node tree (the plate joins the body)')
  assert.ok(j.materials.some(x=>x.name==='plate'));assert.equal(j.images?.length??0,0,'no textures')
 })
}

test('Between Worlds v0.1 stays pinned to the blank packs: no plate pack can reach it',async()=>{
 const v01=await import('../lib/between-worlds/v01.mjs')
 const text=JSON.stringify(v01,(k,v)=>typeof v==='function'?undefined:v)
 for(const id of plated('public/graphite-3d/'))assert.ok(!text.includes('/graphite-3d/'+id+'/'),id+' is not a v0.1 pin')
 assert.ok(!/sack/i.test(text))
})
