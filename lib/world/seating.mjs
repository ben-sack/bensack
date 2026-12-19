// Scene Studio's approach -> physics hop -> settle -> dangle -> wake -> leave.
const GRAVITY = 1050, DEFAULT_JUMP = 410

// The boulder's illustrated crown is slightly right of its bounding-box center.
export const rockSeatX = rock => rock.seatX ?? rock.x + rock.w * .56
export const rockHopSpeed = height => Math.sqrt(2 * GRAVITY * (height + 8))

export function createSeating(world, nav, activity, dog, living, traversal) {
  let plan = null, crossing = null, cooldown = 8
  function cancel(wake = false) {
    if (!plan) return
    const previous = plan; plan = null; cooldown = 18
    if (nav.goal === previous.goal) { nav.goal = null; nav.route = []; nav.transition = null; nav.obstacle = null }
    if (activity.active && activity.name.startsWith('ledge')) {
      if (wake) activity.request('wake', world, dog)
      else activity.reset()
    }
  }
  function select(rock, auto = false, {managed=false}={}) {
    if (!rock?.seatable || world.platform?.id !== 'ground' || world.platform.y - rock.y > 55 || rock.y >= world.platform.y) return false
    cancel(); if(!managed)living.cancel({ wake: true })
    const dir = world.x < rock.x + rock.w / 2 ? 1 : -1
    const approach = dir > 0 ? rock.x - 25 : rock.x + rock.w + 25
    const ground = world.platforms[0]
    if (approach < ground.x + 23 || approach > ground.x + ground.w - 23 || world.obstacles.some(o => o.id !== rock.id && approach > o.x - 15 && approach < o.x + o.w + 15)) return false
    nav.setMode(auto ? 'roam' : 'target'); nav.setGoal('ground', approach)
    plan = {
      id: rock.id, x: rockSeatX(rock), dir, phase: 'approach', goal: nav.goal, age: 0, auto, managed,
      support:{x:rock.x,y:rock.y,w:rock.w},
      launchX: traversal?.entryX('up',rock,dir)??(dir > 0 ? rock.x - 10 : rock.x + rock.w + 10),
      hopSpeed: rockHopSpeed(ground.y - rock.y),
      landingSpeed: Math.sqrt(2 * GRAVITY * 8),
    }
    return true
  }
  return {
    cancel, select,
    get active(){return !!plan},
    get posture(){return plan?.phase??null},
    get target(){return plan?.id??null},
    // Starting the sit-down clip does not mean the actor is seated yet.
    get seated(){return !!plan?.seated&&plan.phase==='sit'&&world.platform?.id===plan.id},
    release({wake=true}={}){if(plan?.phase==='sit'){if(wake)activity.request('wake',world,dog);plan.phase='leave';plan.age=0}},
    step(dt, input = {}) {
      if (traversal?.step(dt,input)) return
      const launching = input.jump && world.platform?.id === 'ground'
      const seatingHop = launching && plan?.phase === 'jump' ? plan : null
      // Navigator's ordinary obstacle leap also uses the full 410px/s impulse.
      // A natural boulder needs the same small hop as seating: land on its top,
      // recover, then let the existing navigator walk across and step off.
      const obstacle = launching && !seatingHop && world.obstacles.find(o => o.id === nav.obstacle?.id && o.seatable)
      const crossingHop = obstacle ? {
        id: obstacle.id,
        hopSpeed: rockHopSpeed(world.platform.y - obstacle.y),
        landingSpeed: Math.sqrt(2 * GRAVITY * 8),
      } : null
      const hop = crossing || (plan?.phase === 'jump' ? plan : null)
      const rock = hop && world.platforms.find(p => p.id === hop.id)
      if (rock && !world.platform && world.vy >= 0 && world.y <= rock.y && world.y + (world.vy + GRAVITY * dt) * dt >= rock.y && world.x >= rock.x && world.x <= rock.x + rock.w) {
        // Let the original landing recovery play instead of treating touchdown
        // as a running jump-through. Horizontal momentum still comes from physics.
        input = { allowAutoGrab: false }
      }
      world.tick(dt, input)
      // The original engine still launches, integrates gravity, collides and
      // lands. Only natural-rock hops receive a height-specific initial impulse.
      const launch = seatingHop || crossingHop
      if (launch && world.state === 'jump' && !world.platform) {
        world.vy = -launch.hopSpeed
        if (crossingHop) crossing = crossingHop
      }
      if (world.platform) crossing = null
    },
    renderWorld() {
      const hop = crossing || (plan?.phase === 'jump' ? plan : null)
      if (!hop || !['jump', 'fall'].includes(world.state)) return world
      // The approved ascent poses expect a 410px/s launch. Normalize their
      // progress to this smaller hop without changing the simulated velocity.
      const actor = Object.create(world)
      actor.vy = world.vy * DEFAULT_JUMP / (world.state === 'jump' ? hop.hopSpeed : hop.landingSpeed)
      return actor
    },
    tick(dt, priority) {
      cooldown = Math.max(0, cooldown - dt)
      if (priority) { cancel(true); return null }
      if (!living.unified && !plan && nav.mode === 'roam' && !living.plan && !activity.active && world.platform?.id === 'ground' && world.state === 'idle' && cooldown === 0) {
        const pool = world.platforms.filter(p => p.seatable)
        if (pool.length) select(pool[Math.floor(Math.random() * pool.length)], true)
        cooldown = 12
      }
      const p = plan
      if (!p) return null
      p.age += dt
      const rock = world.platforms.find(o => o.id === p.id)
      if (!rock || (p.phase!=='sit' && p.age > 38)) { cancel(true); return null }
      if(p.managed&&['x','y','w'].some(k=>rock[k]!==p.support[k])){cancel(true);return null}
      if (p.phase === 'approach') {
        if (activity.active) return {}
        if (nav.goal) return nav.tick(dt)
        if (world.state !== 'idle') return {}
        if (world.platform?.id !== 'ground') { cancel(); return null }
        p.phase = 'prepare'; p.age = 0
      }
      if (p.phase === 'prepare') {
        // Walking to the entry may already have acquired traversal ownership.
        // Adopt that ascent instead of treating a second begin() as a failure
        // and cancelling the supported clip with a fallback jump.
        if (traversal?.active) {
          if (traversal.owns(rock,'up')) {p.phase='step';p.age=0}
          return {}
        }
        // Admission can be blocked by a distant incidental prop when the seat
        // is first selected. Resolve its exact entry again after approaching.
        p.launchX=traversal?.entryX('up',rock,p.dir)??p.launchX
        const delta = p.launchX - world.x
        if (Math.abs(delta) > .8) return { left: delta < 0, right: delta > 0 }
        if (traversal?.begin('up',rock,p.dir)) {p.phase='step';p.age=0;return {}}
        p.phase = 'jump'; p.age = 0
        return { jump: true, left: p.dir < 0, right: p.dir > 0, allowAutoGrab: false }
      }
      if (p.phase === 'step') {
        if (traversal.active) return {}
        if (world.platform?.id !== p.id) {cancel();return null}
        p.phase='settle'
      }
      if (p.phase === 'jump') {
        if (world.platform?.id === p.id) {
          if (world.state === 'land') return {}
          p.phase = 'settle'
        } else {
          if (world.platform) { cancel(); return null }
          const delta = p.x - world.x
          return { left: delta < -2.5, right: delta > 2.5, run: true, allowAutoGrab: false }
        }
      }
      if (p.phase === 'settle') {
        // A broad collision rectangle isn't a visual seat. Walk to the actual
        // crown before playing the hip-anchored pose; never snap x on landing.
        const delta = p.x - world.x
        if (Math.abs(delta) > .8) return { left: delta < 0, right: delta > 0 }
        if (world.state !== 'idle') return {}
        if (activity.request('ledge', world, dog)) { p.phase = 'sit'; p.age = 0; return {} }
        cancel(); return null
      }
      if (p.phase === 'sit') {
        if(activity.name==='ledgeDangle'&&activity.time>=1)p.seated=true
        if(p.managed)return {}
        if (p.age < (p.auto ? 12 : 25)) return {}
        activity.request('wake', world, dog); p.phase = 'leave'; return {}
      }
      if (p.phase === 'leave') {
        if (activity.active) return {}
        if (world.platform?.id === p.id) return { left: p.dir < 0, right: p.dir > 0 }
        cancel(); if (!p.auto) nav.setMode('roam')
        return {}
      }
      return null
    },
  }
}
