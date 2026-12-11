import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {CoastRenderer,drawCoastalBirds} from '../lib/world/coastal.mjs'
import {createModules} from '../lib/world/modules.mjs'

const manifest=JSON.parse(readFileSync(new URL('../public/sprite-world/coastal/manifest.json',import.meta.url)))
// Independent landmark measurements from the unchanged source images.
const eyes=[[259.2212,75.7886],[249.1156,68.7991],[225.8750,54.3792],[216.6188,60.6723]]
function renderer() {
  const draws=[],r=Object.create(CoastRenderer.prototype)
  r.manifest=structuredClone(manifest)
  r.image=(ctx,name,theme,x,y,w,h,alpha,flip)=>draws.push({name,theme,x,y,w,h,alpha,flip})
  return {r,draws}
}

test('all gull poses keep the actual head landmark on the same flight path, mirrored in both themes',()=>{
  for(const flip of [false,true])for(const theme of ['light','dark']){
    const {r,draws}=renderer(),positions=[]
    for(let i=0;i<4;i++){
      r.gull({},theme,{x:300,y:100,flip},(i+.1)*manifest.clips.gull.periodSeconds/4)
      const draw=draws.at(-1),frame=Number(draw.name.slice(-1)),eye=eyes[frame]
      assert.equal(frame,i)
      positions.push({x:draw.x+draw.w*(flip?1-eye[0]/396:eye[0]/396),y:draw.y+draw.h*eye[1]/132})
    }
    assert.equal(draws.length,4,'one original sprite per pose; no double-wing crossfades')
    for(const p of positions){assert.ok(Math.abs(p.x-positions[0].x)<.02);assert.ok(Math.abs(p.y-positions[0].y)<.02)}
  }
})

test('gulls use the manifest period and repeat exactly without altering wave/foam interpolation',()=>{
  const {r,draws}=renderer(),pose={x:300,y:100,flip:false}
  r.manifest.clips.gull.periodSeconds=1.6
  r.gull({},'light',pose,0);r.gull({},'light',pose,1.6)
  assert.deepEqual(draws[0],draws[1])
  r.gull({},'light',pose,.41);assert.equal(draws.at(-1).name,'gull-1')
  draws.length=0;r.cycle({},'wave','light',0,0,100,20,.5,6.4,.5)
  assert.equal(draws.length,2,'water layers retain their existing blended animation')
})

test('coastal wing phase is independent of position, speed, facing and viewport placement',()=>{
  const M=createModules(),model=new M.SpriteAmbient.AmbientWorld(),calls=[]
  model.scenes.coastal=structuredClone(model.scenes.meadow)
  model.time=12
  const r={gull(ctx,theme,pose,time){calls.push({pose,time})}}
  const original=structuredClone(model.scenes.coastal)
  assert.equal(drawCoastalBirds(r,{},model,'coastal','light'),true)
  assert.deepEqual(model.scenes.coastal,original,'rendering has no simulation writes')
  const initial=calls.map(c=>c.time)
  model.scenes.coastal.birds.forEach(b=>{b.x+=1500;b.direction*=-1;b.speed*=2})
  calls.length=0;drawCoastalBirds(r,{},model,'coastal','light')
  assert.deepEqual(calls.map(c=>c.time),initial,'resize/wrap/mirroring cannot change the flap clock')
  model.time+=.125;calls.length=0;drawCoastalBirds(r,{},model,'coastal','light')
  assert.deepEqual(calls.map(c=>c.time),initial.map(t=>t+.125))
  calls.length=0;assert.equal(drawCoastalBirds(r,{},model,'alpine','light'),false)
  assert.equal(calls.length,0,'alpine remains with its original renderer and cadence')
})
