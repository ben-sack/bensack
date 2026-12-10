// Saved-array order is drawing order, not the order of obstacles along a route.
export function nextGroundObstacle(world, target) {
  if (world.platform?.id !== 'ground') return null
  const dir = Math.sign(target - world.x)
  const candidates = world.obstacles.filter(o => dir > 0
    ? world.x <= o.x - 6 && target >= o.x + o.w + 8
    : dir < 0 && world.x >= o.x + o.w + 6 && target <= o.x - 8)
  const edge = o => dir > 0 ? o.x : o.x + o.w
  return candidates.sort((a,b) => dir * (edge(a) - edge(b)))[0] ?? null
}

// Preserve the approved navigator's approach distance and hop intent. Only the
// choice of collider changes; the existing seating adapter still limits hops.
export function groundNavigation(nav) {
  const moveTo = nav.moveTo.bind(nav), world = nav.world
  nav.moveTo = target => {
    const obstacle = nextGroundObstacle(world, target)
    if (!obstacle) return moveTo(target)
    const dir = Math.sign(target - world.x)
    const launch = dir > 0 ? obstacle.x - 22 : obstacle.x + obstacle.w + 22
    const input = {left:dir < 0,right:dir > 0,run:false}
    if ((launch - world.x) * dir <= 1.3) {
      nav.obstacle = {id:obstacle.id,dir}
      nav.action = 'leap over ' + obstacle.id; nav.log(nav.action)
      return {...input,run:true,jump:true,allowAutoGrab:false}
    }
    nav.action = 'approach ' + obstacle.id
    return input
  }
  return nav
}
