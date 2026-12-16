import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync,readdirSync} from 'node:fs'
import {inflateSync} from 'node:zlib'
import {nearestView,nearestSteer,driveStep} from '../lib/graphite-3d/lab.mjs'

// Graphite 3D lab (development only): the Blender-rendered pack is served
// exactly as its manifest records, and every wheel-roll frame recomposes to its
// recorded RGBA by exact rectangle replacement over the view crop.
const root=new URL('../',import.meta.url)
const read=p=>readFileSync(new URL(p,root))
const sha=b=>createHash('sha256').update(b).digest('hex')
const DIR='public/graphite-3d/930-turbo/'
const m=JSON.parse(read(DIR+'manifest.json'))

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

test('pack serves only manifest-listed files, byte-for-byte',()=>{
 assert.deepEqual(readdirSync(new URL(DIR,root)).sort(),['manifest.json',...Object.keys(m.integrity)].sort())
 for(const [f,h] of Object.entries(m.integrity))assert.equal(sha(read(DIR+f)),h,f)
 assert.equal(m.kind,'graphite-3d-pack');assert.match(m.approval,/development/)
})

test('views cover the circle in the Garage heading convention, inside the atlas',()=>{
 const atlas=png(read(DIR+m.views.atlas)),list=m.views.list,headings=list.map(v=>v.heading)
 assert.deepEqual(headings,[...new Set(headings)].sort((a,b)=>a-b))
 for(const h of [0,90,180,270])assert.ok(headings.includes(h),'cardinal '+h)
 for(const {heading,rect:[x,y,w,h],anchor:[ax,ay]} of list){
  assert.ok(x>=0&&y>=0&&x+w<=atlas.width&&y+h<=atlas.height,'rect '+heading)
  assert.ok(ax>=0&&ax<w&&ay>=0&&ay<=h,'anchor '+heading)
 }
 assert.equal(nearestView(list,184).heading,180);assert.equal(nearestView(list,356).heading,0)
})

test('every wheel-roll frame recomposes to its recorded RGBA by exact replacement',()=>{
 const atlas=png(read(DIR+m.views.atlas)),roll=png(read(DIR+m.roll.atlas))
 let checked=0
 for(const [heading,p] of Object.entries(m.roll.profiles)){
  const v=m.views.list.find(v=>v.heading===Number(heading)),[,,W,H]=v.rect,base=crop(atlas,v.rect)
  for(const [name,f] of Object.entries(p.frames)){
   const out=base.slice()
   for(const id of f.tiles){const {src,dst:[dx,dy]}=m.roll.tiles[id],t=crop(roll,src),[, ,w,h]=src
    for(let r=0;r<h;r++)out.set(t.subarray(r*w*4,(r+1)*w*4),((dy+r)*W+dx)*4)}
   assert.equal(sha(out),f.rgbaSha256,`${heading} ${name}`);checked++
  }
  assert.equal(Object.keys(p.frames).length,m.roll.phases)
 }
 assert.equal(checked,m.roll.phases*Object.keys(m.roll.profiles).length)
})

test('steer and lamp patches recompose to their recorded RGBA',()=>{
 const atlas=png(read(DIR+m.views.atlas)),states=png(read(DIR+m.states.atlas))
 let steer=0,lamps=0
 for(const v of m.views.list){
  const [,,W]=v.rect,base=crop(atlas,v.rect),key=String(v.heading)
  for(const [angle,e] of Object.entries(m.steer.views[key]??{})){
   assert.ok(m.steer.angles.includes(Number(angle)))
   const {src,dst:[dx,dy]}=m.states.tiles[e.tile],t=crop(states,src),[, ,w,h]=src,out=base.slice()
   for(let r=0;r<h;r++)out.set(t.subarray(r*w*4,(r+1)*w*4),((dy+r)*W+dx)*4)
   assert.equal(sha(out),e.rgbaSha256,`steer ${key} ${angle}`);steer++
  }
  for(const [state,per] of Object.entries(m.lamps.states)){
   const e=per[key];if(!e)continue
   const {src,dst:[dx,dy]}=m.states.tiles[e.tile],t=crop(states,src),[, ,w,h]=src,out=base.slice()
   for(let r=0;r<h;r++)for(let c=0;c<w;c++){const i=(r*w+c)*4,o=((dy+r)*W+dx+c)*4
    if(!t[i+3])continue
    // Source-over equals replacement: every tile pixel is opaque or lands on a clear base pixel.
    assert.ok(t[i+3]===255||base[o+3]===0,`${state} ${key} pixel`)
    out.set(t.subarray(i,i+4),o)}
   assert.equal(sha(out),e.rgbaSha256,`${state} ${key}`);lamps++
  }
 }
 assert.ok(steer>=m.views.list.length*2,'steer patches '+steer);assert.ok(lamps>=m.views.list.length,'lamp patches '+lamps)
 for(const h of [90,180])assert.ok(m.lamps.states.head[String(h)],'headlights visible at '+h)
 for(const h of [0,270])assert.ok(m.lamps.states.brake[String(h)],'brake lights visible at '+h)
})

test('drive geometry: bicycle model in the Garage heading convention',()=>{
 assert.equal(nearestSteer([-30,-15,15,30],6),0);assert.equal(nearestSteer([-30,-15,15,30],-22),-15)
 const straight=driveStep({x:0,z:0,heading:0},10,0,186)
 assert.ok(Math.abs(straight.x-10)<1e-9&&Math.abs(straight.z)<1e-9&&straight.heading===0)
 // Facing screen-right, steering left turns the nose away from the viewer (toward 270).
 const left=driveStep({x:0,z:0,heading:0},10,30,186)
 assert.ok(left.heading>350&&left.z<0)
 let p={x:0,z:0,heading:90};for(let i=0;i<1000;i++)p=driveStep(p,1,15,186)
 assert.ok(Math.abs(Math.hypot(p.x,p.z)-2*186/Math.tan(Math.PI/12)*Math.abs(Math.sin(1000/(186/Math.tan(Math.PI/12))/2)))<1,'constant-steer circle')
})

test('the lab page is development only',()=>{
 const page=read('pages/dev/graphite-3d.tsx').toString()
 assert.match(page,/NODE_ENV === 'production' \? \{ notFound: true \}/)
 assert.match(page,/noindex/)
})
