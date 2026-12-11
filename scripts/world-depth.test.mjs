import {test} from 'node:test'
import assert from 'node:assert/strict'
import {fixture} from './living-simulation.mjs'
import {LivingPlanner} from '../lib/world/living-planner.mjs'
import {depthPhysics} from '../lib/world/depth-route.mjs'

const dt=1/120
test('ordinary ground routes pass in front of driftwood and behind rocks without climbing or changing canonical geometry',()=>{
 for(const dir of [-1,1]){
  const f=fixture(1,'coastal',LivingPlanner),{w,nav,seat,routes}=f
  w.x=dir>0?250:830;const goal=dir>0?830:250
  nav.setMode('target');nav.setGoal('ground',goal);routes.plan(goal)
  const obstacles=w.obstacles,platforms=w.platforms,original=structuredClone(obstacles),occluded=new Set()
  for(let i=0;i<3000&&nav.goal;i++){
   routes.tick();const x=w.x,t=w.time;seat.step(dt,nav.tick(dt))
   assert.equal(w.y,490);assert.equal(w.platform.id,'ground');assert.ok(!['jump','fall'].includes(w.state))
   assert.ok(Math.abs(w.x-x)<=w.clipSpeed('walk')*dt+1e-8,'existing gait speed, no root snap')
   assert.ok(Math.abs(w.time-t-dt)<1e-8,'one physics tick')
   assert.equal(w.obstacles,obstacles);assert.equal(w.platforms,platforms)
   for(const p of routes.occluders())occluded.add(p.id)
  }
  assert.equal(nav.goal,null);assert.deepEqual(w.obstacles,original)
  assert.deepEqual([...occluded],['natural-rock-1']);assert.equal(routes.snapshot().passes,2)
  assert.deepEqual(routes.snapshot().front,['natural-rock-0'])
  assert.deepEqual(routes.snapshot().behind,['natural-rock-1'])
 }
})
test('an intentional seat is excluded from the behind route while incidental props remain passable',()=>{
 const f=fixture(2,'coastal',LivingPlanner),{w,nav,seat,routes}=f
 w.x=250;const target=w.obstacles[1],goal=830
 nav.setMode('target');nav.setGoal('ground',goal);routes.plan(goal,{seatId:target.id})
 assert.equal(routes.ignore(target),false);assert.equal(routes.ignore(w.obstacles[0]),true)
 let touched=false
 for(let i=0;i<3000&&nav.goal;i++){routes.tick();seat.step(dt,nav.tick(dt));touched||=w.platform?.id===target.id}
 assert.ok(touched,'target remains a real collider for the existing traversal/seating executor')
 assert.equal(nav.goal,null)
})
test('manual interruption clears future bypasses and lets the actor exit its current depth lane without a snap',()=>{
 const f=fixture(1,'coastal',LivingPlanner),{w,nav,seat,routes}=f
 w.x=250;nav.setMode('target');nav.setGoal('ground',830);routes.plan(830)
 const log=w.obstacles[0],rock=w.obstacles[1]
 for(let i=0;i<1000&&w.x<log.x+log.w/2;i++){routes.tick();seat.step(dt,nav.tick(dt))}
 routes.cancel();nav.setGoal('ground',250)
 assert.equal(routes.ignore(log),true);assert.equal(routes.ignore(rock),false)
 for(let i=0;i<1000&&nav.goal;i++){
  const x=w.x;routes.tick();seat.step(dt,nav.tick(dt));assert.ok(Math.abs(w.x-x)<=w.clipSpeed('walk')*dt+1e-8)
 }
 assert.equal(nav.goal,null);assert.equal(routes.snapshot().mode,'ground');assert.equal(w.y,490)
})
test('removed or ineligible props cannot retain depth ownership',()=>{
 const f=fixture(1,'coastal',LivingPlanner),{w,routes}=f
 routes.plan(830);assert.ok(routes.snapshot().obstacles.length)
 w.obstacles=[];w.platforms=[w.platforms[0]];routes.tick()
 assert.deepEqual(routes.snapshot().obstacles,[])
})
test('a route leaving an occupied support preserves its real descent collider',()=>{
 const f=fixture(1,'coastal',LivingPlanner),{w,routes}=f
 const support=w.platforms.find(p=>p.id==='natural-rock-0')
 w.platform=support;w.x=support.x+support.w/2;w.y=support.y
 routes.plan(830)
 assert.equal(routes.ignore(support),false,'ground-level passage must not bypass the surface being left')
})
test('physics collision views restore canonical arrays even when a step throws',()=>{
 const prop={id:'prop'},ground={id:'ground'},obstacles=[prop],platforms=[ground,prop]
 const world={obstacles,platforms,tick(){assert.deepEqual(this.obstacles,[]);assert.deepEqual(this.platforms,[ground]);throw Error('test interruption')}}
 depthPhysics(world,()=>true);assert.throws(()=>world.tick(dt,{}),/test interruption/)
 assert.equal(world.obstacles,obstacles);assert.equal(world.platforms,platforms)
})
