import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync,readdirSync} from 'node:fs'
import {inflateSync} from 'node:zlib'
import {driveStep,bicycleTurn} from '../lib/graphite-3d/lab.mjs'
import {nearestView,nearestSteer,VEHICLES} from '../lib/graphite-3d/pack.mjs'
import {writeChanged,writeOpaque,displacement,suspend} from '../lib/graphite-3d/compose.mjs'

// Graphite 3D lab (development only): each Blender-rendered pack is served
// exactly as its manifest records, and every wheel-roll frame recomposes to its
// recorded RGBA, and the suspension warp moves only the sprung body.
const root=new URL('../',import.meta.url)
const read=p=>readFileSync(new URL(p,root))
const sha=b=>createHash('sha256').update(b).digest('hex')
const PACKS=readdirSync(new URL('public/graphite-3d/',root)).filter(d=>!d.startsWith('.')).sort()

// Minimal decoder for 8-bit, non-interlaced RGBA PNGs (as in garage.test.mjs).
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

// Packs the public Between Worlds exhibit serves carry Ben's approval; the rest are development candidates.
const PUBLIC_PACKS=new Set(['993-turbo','993-turbo-el0'])
// Every pack in public/graphite-3d/ is checked; the lab's vehicle list names exactly these.
for(const id of PACKS){
const DIR=`public/graphite-3d/${id}/`,m=JSON.parse(read(DIR+'manifest.json'))

test(id+': pack serves only manifest-listed files, byte-for-byte',()=>{
 assert.deepEqual(readdirSync(new URL(DIR,root)).sort(),['manifest.json',...Object.keys(m.integrity)].sort())
 for(const [f,h] of Object.entries(m.integrity))assert.equal(sha(read(DIR+f)),h,f)
 assert.equal(m.kind,'graphite-3d-pack');assert.match(m.approval,PUBLIC_PACKS.has(id)?/^Approved by Ben \(2026-12-16\) for the public Between Worlds exhibit \(\/craft\/playground\/between-worlds\)/:/^development candidate/)
})

test(id+': views cover the circle in the Garage heading convention, inside the atlas',()=>{
 const atlas=png(read(DIR+m.views.atlas)),list=m.views.list,headings=list.map(v=>v.heading)
 assert.deepEqual(headings,[...new Set(headings)].sort((a,b)=>a-b))
 for(const h of [0,90,180,270])assert.ok(headings.includes(h),'cardinal '+h)
 for(const {heading,rect:[x,y,w,h],anchor:[ax,ay]} of list){
  assert.ok(x>=0&&y>=0&&x+w<=atlas.width&&y+h<=atlas.height,'rect '+heading)
  assert.ok(ax>=0&&ax<w&&ay>=0&&ay<=h,'anchor '+heading)
 }
 assert.equal(nearestView(list,184).heading,180);assert.equal(nearestView(list,356).heading,0)
})

test(id+': wheel tiles roll and steer at every heading, recomposing to their recorded RGBA',()=>{
 const atlas=png(read(DIR+m.views.atlas)),wheels=png(read(DIR+m.wheels.atlas)),Wh=m.wheels
 assert.equal(Wh.periodDeg,72);assert.ok(Wh.phases>=6&&Wh.steers.includes(0))
 assert.equal(Object.keys(Wh.views).length,m.views.list.length,'every heading has wheels')
 let checked=0
 const compose=(base,W,id)=>{const out=base.slice();writeChanged(out,base,W,wheels,Wh.tiles[id],null);return out}
 for(const v of m.views.list){
  const key=String(v.heading),e=Wh.views[key],hashes=Wh.rgbaSha256[key],[,,W]=v.rect,base=crop(atlas,v.rect)
  assert.equal(e.rear.length,Wh.phases)
  e.rear.forEach((id,k)=>{if(id<0)return;assert.equal(sha(compose(base,W,id)),hashes.rear[k],`rear ${key} ${k}`);checked++})
  for(const s of Wh.steers){
   assert.equal(e.front[String(s)].length,Wh.phases)
   e.front[String(s)].forEach((id,k)=>{if(id<0)return;assert.equal(sha(compose(base,W,id)),hashes.front[String(s)][k],`front ${key} ${s} ${k}`);checked++})
  }
 }
 for(const h of [0,90,180,270])assert.ok(Wh.views[String(h)].front['30'].some(id=>id>=0),'steer visible at '+h)
 assert.ok(checked>m.views.list.length*Wh.phases*Wh.steers.length,'tiles '+checked)
})

test(id+': lamp tiles recompose to their recorded RGBA',()=>{
 const atlas=png(read(DIR+m.views.atlas)),lamps=png(read(DIR+m.lamps.atlas))
 let checked=0
 for(const v of m.views.list){
  const [,,W]=v.rect,base=crop(atlas,v.rect),key=String(v.heading)
  for(const [state,per] of Object.entries(m.lamps.states)){
   const e=per[key];if(!e)continue
   const {src,dst:[dx,dy]}=m.lamps.tiles[e.tile],[sx,sy,w,h]=src,out=base.slice()
   for(let r=0;r<h;r++)for(let c=0;c<w;c++){const i=((sy+r)*lamps.width+sx+c)*4,o=((dy+r)*W+dx+c)*4
    // Source-over equals replacement: every tile pixel is opaque or lands on a clear base pixel.
    if(lamps.data[i+3])assert.ok(lamps.data[i+3]===255||base[o+3]===0,`${state} ${key} pixel`)}
   writeOpaque(out,W,lamps,m.lamps.tiles[e.tile])
   assert.equal(sha(out),e.rgbaSha256,`${state} ${key}`);checked++
  }
 }
 assert.ok(checked>=m.views.list.length,'lamp tiles '+checked)
 for(const h of [90,180])assert.ok(m.lamps.states.head[String(h)],'headlights visible at '+h)
 for(const h of [0,270])assert.ok(m.lamps.states.brake[String(h)],'brake lights visible at '+h)
})

test(id+': suspension: the body map moves the sprung body and leaves the wheels planted',()=>{
 const views=png(read(DIR+m.views.atlas)),body=png(read(DIR+m.body.atlas)),b=m.body
 assert.equal(body.width,views.width);assert.equal(body.height,views.height)
 const opts={longHalf:b.longHalf,latHalf:b.latHalf,ppu:b.nativePxPerUnit}
 const side=m.views.list.find(v=>v.heading===180),[,,W,H]=side.rect,map=crop(body,side.rect),hub=m.wheels.views['180']
 assert.equal(displacement(map,W,H,{},opts),null,'rest moves nothing')
 const heave=displacement(map,W,H,{heave:1},opts)
 let sprung=0,still=0
 for(let i=0;i<W*H;i++){if(map[i*4]===255){sprung++;assert.ok(heave[i]>.44&&heave[i]<=1.0001)}else if(!map[i*4]){still++;assert.equal(heave[i],0)}}
 assert.ok(sprung>W*H*.25&&still>0)
 // Facing screen-left at 180: the nose is on the left. Accelerating (pitch +) lifts the nose and drops the tail.
 const pitch=displacement(map,W,H,{pitch:1.5},opts),row=Math.round(side.anchor[1]*.55)
 const at=x=>pitch[row*W+x],xs=[...Array(W).keys()].filter(x=>map[(row*W+x)*4]===255)
 assert.ok(at(xs[0])<-.5&&at(xs[xs.length-1])>.5,'nose up, tail down')
 // Unsprung marks (pixels a wheel tile wrote) are never moved.
 const unsprung=new Uint8Array(W*H).fill(1);assert.equal(displacement(map,W,H,{heave:1},opts,unsprung),null)
 // The warp is a whole-pixel shift for integer displacement, and identity at zero.
 const base=crop(views,side.rect),dst=new Uint8ClampedArray(base.length)
 suspend(base,dst,new Float32Array(W*H),W,H);assert.equal(sha(dst),sha(base))
 const one=new Float32Array(W*H).fill(1);suspend(base,dst,one,W,H)
 for(let y=1;y<H;y+=17)for(let x=0;x<W;x+=13)for(let c=0;c<4;c++)assert.equal(dst[(y*W+x)*4+c],base[((y-1)*W+x)*4+c])
 assert.ok(hub)
})
}

test('the lab offers exactly the packs that are served',()=>{
 assert.deepEqual(VEHICLES.map(v=>v.id).sort(),PACKS)
 for(const v of VEHICLES){assert.equal(v.pack,`/graphite-3d/${v.id}/`);assert.equal(JSON.parse(read(`public/graphite-3d/${v.id}/manifest.json`)).vehicleId,v.id)}
})

test('drive geometry: bicycle model in the Garage heading convention',()=>{
 assert.equal(nearestSteer([-30,-15,15,30],6),0);assert.equal(nearestSteer([-30,-15,15,30],-22),-15)
 const straight=driveStep({x:0,z:0,heading:0},10,0,186)
 assert.ok(Math.abs(straight.x-10)<1e-9&&Math.abs(straight.z)<1e-9&&straight.heading===0)
 // Facing screen-right, steering left turns the nose away from the viewer (toward 270).
 const left=driveStep({x:0,z:0,heading:0},10,30,186)
 assert.ok(left.heading>350&&left.z<0)
 // The lab steers with bicycleTurn; driveStep is the same arc, so this pins the drive path.
 assert.ok(Math.abs(left.heading-360-bicycleTurn(10,30,186)*180/Math.PI)<1e-9)
 let p={x:0,z:0,heading:90};for(let i=0;i<1000;i++)p=driveStep(p,1,15,186)
 assert.ok(Math.abs(Math.hypot(p.x,p.z)-2*186/Math.tan(Math.PI/12)*Math.abs(Math.sin(1000/(186/Math.tan(Math.PI/12))/2)))<1,'constant-steer circle')
})

test('the lab page is development only',()=>{
 const page=read('pages/dev/graphite-3d.tsx').toString()
 assert.match(page,/NODE_ENV === 'production' \? \{ notFound: true \}/)
 assert.match(page,/noindex/)
})
