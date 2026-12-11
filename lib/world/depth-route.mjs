// A route's depth choice belongs to the intention planner. This adapter only
// describes collision/paint membership; it never moves an actor or ticks physics.
export function createDepthRoute(world,{bounds=p=>p.visualBounds??p}={}){
  let selected=new Set(),clearing=false,goal=null
  let trips=0,passes=0;const encountered=new Set()
  const eligible=p=>p.seatable&&['boulder','driftwood'].includes(p.kind)&&p.bottom===world.platforms.find(p=>p.id==='ground')?.y&&p.bottom-p.y>0&&p.bottom-p.y<=55
  const occupied=p=>{const b=bounds(p);return world.x>b.x-24&&world.x<b.x+b.w+24}
  function refresh(){
    const available=new Set(world.obstacles.filter(p=>eligible(p)&&(!clearing||occupied(p))).map(p=>p.id))
    selected=new Set([...selected].filter(id=>available.has(id)))
  }
  return {
    plan(target,{seatId=null}={}){
      const retained=world.obstacles.filter(p=>selected.has(p.id)&&occupied(p)).map(p=>p.id)
      selected=new Set([...retained,...world.obstacles.filter(p=>eligible(p)&&p.id!==seatId&&p.x<Math.max(world.x,target)+24&&p.x+p.w>Math.min(world.x,target)-24).map(p=>p.id)])
      selected.delete(seatId)
      if(world.platform?.solid)selected.delete(world.platform.id)
      clearing=false;goal=target;trips++
    },
    cancel(){clearing=true;goal=null;refresh()},
    ignore(p){return selected.has(p.id)},
    tick(){
      refresh()
      for(const p of world.obstacles)if(selected.has(p.id)&&world.x>=p.x&&world.x<=p.x+p.w){
        if(!encountered.has(p.id)){passes++;encountered.add(p.id)}
      }else encountered.delete(p.id)
    },
    // Driftwood always stays behind the human: a ground route passes in front
    // of the log. Rocks can occlude a route on their far side.
    occluders(){refresh();return world.obstacles.filter(p=>p.kind!=='driftwood'&&selected.has(p.id)&&occupied(p))},
    snapshot(){
      refresh();const front=world.obstacles.filter(p=>p.kind==='driftwood'&&selected.has(p.id)).map(p=>p.id)
      const behind=[...selected].filter(id=>!front.includes(id))
      return {mode:selected.size?(clearing?'clearing passage':behind.length?'ground passage with depth':'in front of driftwood'):'ground',goal,obstacles:[...selected],front,behind,trips,passes}
    },
  }
}

// Restore canonical arrays before any perception, companion or render work.
// The original world.tick remains the sole physics integration for each step.
export function depthPhysics(world,ignore){
  const tick=world.tick.bind(world)
  world.tick=(dt,input)=>{
    const obstacles=world.obstacles,platforms=world.platforms
    const omitted=new Set(obstacles.filter(ignore).map(p=>p.id))
    if(!omitted.size)return tick(dt,input)
    world.obstacles=obstacles.filter(p=>!omitted.has(p.id))
    world.platforms=platforms.filter(p=>!omitted.has(p.id))
    try{return tick(dt,input)}finally{world.obstacles=obstacles;world.platforms=platforms}
  }
  return world
}
