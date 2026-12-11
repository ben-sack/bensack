// The legacy navigator chooses the first matching collider in saved-array order.
// Home can contain several props: approach the nearest one in travel order.
export function nextGroundObstacle(world, target, ignore=()=>false) {
  if (world.platform?.id !== 'ground') return null
  const dir = Math.sign(target - world.x)
  // The supplied step-down foot anchor finishes 5.5px beyond an edge. Allow
  // one pixel around the engine's 6px body radius so an immediate turn can re-enter.
  const candidates = world.obstacles.filter(o => !ignore(o)&&(dir > 0
    ? world.x <= o.x - 5 && target >= o.x + o.w + 8
    : dir < 0 && world.x >= o.x + o.w + 5 && target <= o.x - 8))
  const edge=o=>dir>0?o.x:o.x+o.w
  return candidates.sort((a,b) => dir * (edge(a) - edge(b)))[0] ?? null
}

export function groundNavigation(nav, canStep = () => false, entryX = () => undefined, {ignore=()=>false}={}) {
  const moveTo = nav.moveTo.bind(nav), world = nav.world
  nav.moveTo = target => {
    const obstacle = nextGroundObstacle(world, target,ignore)
    if (!obstacle) {
      if(world.platform?.id==='ground'&&world.obstacles.some(ignore)){
        const dir=Math.abs(target-world.x)<1.3?0:Math.sign(target-world.x)
        nav.action='walk past scenery';return {left:dir<0,right:dir>0,run:false}
      }
      return moveTo(target)
    }
    const dir = Math.sign(target - world.x), stepping = canStep(obstacle)
    const launch = (stepping?entryX(obstacle,dir):undefined)??(dir > 0 ? obstacle.x - (stepping ? 8 : 22) : obstacle.x + obstacle.w + (stepping ? 8 : 22))
    const input = {left:dir < 0,right:dir > 0,run:false}
    if ((launch - world.x) * dir <= 1.3) {
      if (stepping) { nav.action = 'step onto ' + obstacle.id; return input }
      nav.obstacle = {id:obstacle.id,dir}
      nav.action = 'leap over ' + obstacle.id; nav.log(nav.action)
      return {...input,run:true,jump:true,allowAutoGrab:false}
    }
    nav.action = 'approach ' + obstacle.id
    return input
  }
  return nav
}
