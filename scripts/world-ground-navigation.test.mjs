import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createModules} from '../lib/world/modules.mjs'
import {createSeating} from '../lib/world/seating.mjs'
import {groundNavigation,nextGroundObstacle} from '../lib/world/ground-navigation.mjs'

const manifest=name=>JSON.parse(readFileSync(new URL('../public/sprite-world/'+name,import.meta.url)))
const dt=1/120
function fixture(adapt=true,dir=-1,reverse=false) {
  const M=createModules(),world=new M.SpritePhysics.World(manifest('manifest.json'))
  const rocks=[{id:'left-log',x:350,y:472,w:54,bottom:490,seatable:true,solid:true},
    {id:'right-rock',x:735,y:470,w:36,bottom:490,seatable:true,solid:true}]
  world.obstacles=reverse?[...rocks].reverse():rocks
  world.platforms=[M.SpritePhysics.PLATFORMS[0],...rocks];world.x=dir>0?280:835;world.autoGrab=false
  const nav=new M.SpriteNavigation.Navigator(world)
  if(adapt)groundNavigation(nav)
  nav.chooseGoal=()=>{}
  const seat=createSeating(world,nav,new M.SpriteRelaxation.Relaxation(manifest('relaxation/manifest.json')),null,{cancel(){}})
  nav.setGoal('ground',dir>0?835:280)
  return {world,nav,seat}
}

test('reproduce walking into the nearer rock while the legacy navigator approaches the farther log',()=>{
  const {world,nav,seat}=fixture(false)
  for(let i=0;i<1200;i++)seat.step(dt,nav.tick(dt))
  assert.equal(world.x,777);assert.equal(world.state,'walk');assert.equal(nav.action,'approach left-log')
  assert.ok(nav.goal)
})

test('cross multiple props in travel order in both directions, regardless of saved drawing order',()=>{
  for(const dir of [-1,1])for(const reverse of [false,true]){
    const {world,nav,seat}=fixture(true,dir,reverse),original=world.obstacles,goal=nav.goal.x
    const visited=[];let stationary=0,lastX=world.x,minY=490
    for(let i=0;i<2400&&nav.goal;i++){
      seat.step(dt,nav.tick(dt));minY=Math.min(minY,world.y)
      if(world.platform?.solid&&!visited.includes(world.platform.id))visited.push(world.platform.id)
      stationary=world.state==='walk'&&Math.abs(lastX-world.x)<1e-8?stationary+dt:0;lastX=world.x
      assert.ok(stationary<.5,'no walking in place against a nearer collider')
    }
    assert.equal(nav.goal,null);assert.ok(Math.abs(world.x-goal)<1.3)
    assert.deepEqual(visited,dir>0?['left-log','right-rock']:['right-rock','left-log'])
    assert.ok(490-minY<29,'existing height-limited hops remain intact')
    assert.equal(world.obstacles,original,'saved array identity and order remain intact')
  }
})

test('RTL selection compares encountered right edges of unequal-width objects',()=>{
  const {world}=fixture();world.x=600
  world.obstacles=[{id:'small',x:450,w:20},{id:'wide',x:350,w:180}]
  assert.equal(nextGroundObstacle(world,250).id,'wide')
  world.platform=world.platforms[1]
  assert.equal(nextGroundObstacle(world,250),null,'ordinary platform traversal is delegated unchanged')
})

test('single-obstacle launch intent and destinations without obstacles match the original navigator',()=>{
  for(const x of [240,280,330]){
    const original=fixture(false,1),fixed=fixture(true,1)
    original.world.x=fixed.world.x=x
    assert.deepEqual(fixed.nav.moveTo(480),original.nav.moveTo(480))
    assert.deepEqual(fixed.nav.moveTo(100),original.nav.moveTo(100))
  }
})
