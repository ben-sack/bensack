import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync,readdirSync} from 'node:fs'
import {inflateSync} from 'node:zlib'
import {writeChanged} from '../lib/graphite-3d/compose.mjs'

// Coast subsets (public/graphite-coast/<scene>/<pack>/, built by
// scripts/build-coast-packs.mjs): every view crop, body crop, wheel tile and
// lamp tile decodes to exactly the RGBA of the approved full pack it was
// sliced from, and the subset holds every heading and steer the beach draws.
const root=new URL('../',import.meta.url)
const read=p=>readFileSync(new URL(p,root))
const sha=b=>createHash('sha256').update(b).digest('hex')

// Independent decoder for 8-bit, non-interlaced RGBA PNGs (as in graphite-3d-pack.test.mjs).
function png(buffer){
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
const same=(a,b,msg)=>assert.ok(Buffer.from(a).equals(Buffer.from(b)),msg)

// What lib/anime-city/coast-car.mjs draws: per elevation, the coast heading
// range; the alpine run maps pack headings with (540-h)%360.
const RANGES={'993-turbo-sack-el0':[170,180],'993-turbo-sack-el5':[140,180],'993-turbo-sack':[130,220]}
const SCENES={coastal:false,alpine:true}
const packHeading=(h,right)=>right?(540-h)%360:h

test('coast subsets: one per scene and elevation, plus the billboard side, nothing else served',()=>{
 assert.deepEqual(readdirSync(new URL('public/graphite-coast/',root)).sort(),['billboard',...Object.keys(SCENES)].sort())
 assert.deepEqual(readdirSync(new URL('public/graphite-coast/billboard/',root)),['993-turbo-sack-el0-side.png'])
 for(const scene of Object.keys(SCENES))assert.deepEqual(readdirSync(new URL(`public/graphite-coast/${scene}/`,root)).sort(),Object.keys(RANGES).sort())
})

for(const [scene,right] of Object.entries(SCENES))for(const [id,[first,last]] of Object.entries(RANGES)){
const DIR=`public/graphite-coast/${scene}/${id}/`,FULL=`public/graphite-3d/${id}/`
const m=JSON.parse(read(DIR+'manifest.json')),f=JSON.parse(read(FULL+'manifest.json'))
const name=`${scene}/${id}`

test(name+': serves only manifest-listed files, sliced from the current approved pack',()=>{
 assert.deepEqual(readdirSync(new URL(DIR,root)).sort(),['manifest.json',...Object.keys(m.integrity)].sort())
 for(const [file,h] of Object.entries(m.integrity))assert.equal(sha(read(DIR+file)),h,file)
 assert.equal(m.subset.of,id);assert.deepEqual(m.subset.ofIntegrity,f.integrity)
 for(const [file,h] of Object.entries(f.integrity))assert.equal(sha(read(FULL+file)),h,'full '+file)
 assert.match(m.approval,/^development candidate: pixel-identical/)
 for(const key of ['displayScale','camera','headingConvention','coordinateSpace'])assert.deepEqual(m[key],f[key],key)
 for(const key of ['longHalf','latHalf','nativePxPerUnit','encoding'])assert.deepEqual(m.body[key],f.body[key],key)
 for(const key of ['phases','periodDeg','rollingRadiusPx','steerConvention','patchMode'])assert.deepEqual(m.wheels[key],f.wheels[key],key)
})

test(name+': holds exactly the headings and steers the beach turn draws',()=>{
 const want=f.views.list.filter(v=>{const a=packHeading(v.heading,right);return a>=first&&a<=last}).map(v=>v.heading)
 assert.ok(want.length>=2)
 assert.deepEqual(m.views.list.map(v=>v.heading),want)
 assert.deepEqual(m.wheels.steers,f.wheels.steers.filter(a=>Math.abs(a)<=15))
 assert.deepEqual(Object.keys(m.wheels.views).map(Number).sort((a,b)=>a-b),[...want].sort((a,b)=>a-b))
})

test(name+': every view, body, wheel and lamp crop decodes to the full pack\'s RGBA',()=>{
 const sv=png(read(DIR+m.views.atlas)),sb=png(read(DIR+m.body.atlas)),sw=png(read(DIR+m.wheels.atlas)),sl=png(read(DIR+m.lamps.atlas))
 const fv=png(read(FULL+f.views.atlas)),fb=png(read(FULL+f.body.atlas)),fw=png(read(FULL+f.wheels.atlas)),fl=png(read(FULL+f.lamps.atlas))
 let tiles=0
 const tile=(sid,fid,what)=>{
  if(fid<0){assert.equal(sid,fid,what);return}
  const s=m.wheels.tiles[sid],t=f.wheels.tiles[fid]
  assert.deepEqual(s.dst,t.dst,what);assert.deepEqual(s.src.slice(2),t.src.slice(2),what)
  same(crop(sw,s.src),crop(fw,t.src),what);tiles++
 }
 for(const v of m.views.list){
  const key=String(v.heading),o=f.views.list.find(x=>x.heading===v.heading)
  assert.deepEqual(v.anchor,o.anchor);assert.deepEqual(v.ground,o.ground);assert.deepEqual(v.rect.slice(2),o.rect.slice(2))
  const base=crop(sv,v.rect),[,,W]=v.rect
  same(base,crop(fv,o.rect),'view '+key);same(crop(sb,v.rect),crop(fb,o.rect),'body '+key)
  const e=m.wheels.views[key],full=f.wheels.views[key],hashes=m.wheels.rgbaSha256[key]
  // The recorded composite hashes are the full pack's, and the subset tiles recompose to them.
  assert.deepEqual(hashes.rear,f.wheels.rgbaSha256[key].rear)
  const check=(sid,k,h,what)=>{if(sid<0)return;const out=base.slice();writeChanged(out,base,W,sw,m.wheels.tiles[sid],null);assert.equal(sha(out),h,what)}
  e.rear.forEach((sid,k)=>{tile(sid,full.rear[k],`rear ${key} ${k}`);check(sid,k,hashes.rear[k],`rear ${key} ${k}`)})
  for(const s of m.wheels.steers){
   assert.deepEqual(hashes.front[s],f.wheels.rgbaSha256[key].front[s])
   e.front[s].forEach((sid,k)=>{tile(sid,full.front[s][k],`front ${key} ${s} ${k}`);check(sid,k,hashes.front[s][k],`front ${key} ${s} ${k}`)})
  }
  for(const [state,per] of Object.entries(f.lamps.states)){
   if(!per[key]){assert.equal(m.lamps.states[state][key],undefined);continue}
   const se=m.lamps.states[state][key],s=m.lamps.tiles[se.tile],t=f.lamps.tiles[per[key].tile]
   assert.equal(se.rgbaSha256,per[key].rgbaSha256);assert.deepEqual(s.dst,t.dst)
   same(crop(sl,s.src),crop(fl,t.src),`lamp ${state} ${key}`)
  }
 }
 assert.equal(tiles,m.views.list.reduce((n,v)=>{const e=m.wheels.views[v.heading];return n+[...e.rear,...Object.values(e.front).flat()].filter(i=>i>=0).length},0))
 assert.ok(tiles>=m.views.list.length*6)
})
}

test('Explore\'s SACK plate reads the coast subsets per scene; the city keeps the full packs',async()=>{
 const {sackPlate,plateCandidate}=await import('../lib/anime-city/plate.mjs')
 const original=process.env.NODE_ENV
 try{
  process.env.NODE_ENV='development'
  for(const plate of [sackPlate(),plateCandidate(new URLSearchParams())]){
   assert.equal(plate.drawings,'/graphite-3d/993-turbo-sack')
   assert.deepEqual(Object.keys(plate.coast).sort(),Object.keys(SCENES).sort())
   assert.equal(plate.side,'/graphite-coast/billboard/993-turbo-sack-el0-side.png')
   for(const [scene,base] of Object.entries(plate.coast))for(const id of Object.keys(RANGES))
    assert.equal(base+id.slice('993-turbo-sack'.length)+'/',`/graphite-coast/${scene}/${id}/`)
  }
 }finally{process.env.NODE_ENV=original}
})

// The billboard (lib/anime-city/panels.mjs) draws el0's 180° crop at a fixed
// rect, scaled. Same geometry as the full sheet so GPU sampling matches too.
test('billboard side: the full el0 sheet\'s 180° crop, same geometry, nothing else',async()=>{
 const {panelSides}=await import('../lib/anime-city/panels.mjs')
 const full=JSON.parse(read('public/graphite-3d/993-turbo-sack-el0/manifest.json'))
 const rect=full.views.list.find(v=>v.heading===180).rect
 assert.deepEqual(rect,[382,426,380,141],'panels.mjs draws this rect')
 assert.match(read('lib/anime-city/panels.mjs').toString(),/drawImage\(images\.side,382,426,380,141,/)
 const sheet=png(read('public/graphite-3d/993-turbo-sack-el0/views.png')),side=png(read('public/graphite-coast/billboard/993-turbo-sack-el0-side.png'))
 assert.equal(side.width,sheet.width);assert.equal(side.height,sheet.height)
 same(crop(side,rect),crop(sheet,rect),'180° crop')
 const [x,y,w,h]=rect
 for(let r=0;r<side.height;r++)for(let c=0;c<side.width;c++){
  if(c>=x&&c<x+w&&r>=y&&r<y+h){c=x+w-1;continue}
  const i=(r*side.width+c)*4
  if(side.data[i]|side.data[i+1]|side.data[i+2]|side.data[i+3])assert.fail(`pixel ${c},${r} outside the crop`)
 }
 assert.deepEqual(panelSides('/graphite-3d/993-turbo-sack','/graphite-coast/billboard/993-turbo-sack-el0-side.png'),
  ['/graphite-coast/billboard/993-turbo-sack-el0-side.png','/graphite-3d/993-turbo-sack-el0/views.png'],'full sheet as fallback')
 assert.deepEqual(panelSides('/graphite-3d/993-turbo'),['/graphite-3d/993-turbo-el0/views.png'])
})
