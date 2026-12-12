export const INTRO_KEY = 'sack.world-preview.intro.v1'
let visited = false

// Also works when storage is blocked. Consume only after assets/fonts are ready,
// so a cancelled React mount cannot steal the entrance from the next instance.
export function claimEntrance(storage) {
  try {
    if (visited || storage?.getItem(INTRO_KEY)) { visited = true; return false }
    storage?.setItem(INTRO_KEY, '1')
  } catch { /* the module guard still covers client-side route revisits */ }
  visited = true
  return true
}

// Read-only claim state for development diagnostics.
export function entranceClaimed(storage) {
  try { return visited || !!storage?.getItem(INTRO_KEY) } catch { return visited }
}
// Development review only: the runtime exposes this solely outside production.
export function resetEntranceClaim(storage) {
  visited = false
  try { storage?.removeItem(INTRO_KEY) } catch { /* blocked storage keeps the module guard cleared */ }
}

export function safePerch(rect, view, glyphOffset = 0, blockers = []) {
  if (!rect || view.width < 640 || view.height < 520) return null
  const screenX = rect.right - 7
  const screenY = rect.top + glyphOffset - 1
  const point = view.world(screenX, screenY)
  if (screenY < 54 || screenY > view.height * .45 || point.x < view.minX + 45 || point.x > view.maxX - 45) return null
  // Sitting above a wrapped lower line must not cover the preceding line.
  if (blockers.some(r => r.top < rect.top - 4 && r.bottom > screenY - 48 && r.right > screenX - 18 && r.left < screenX + 18)) return null
  return point
}

// A typography surface is only an intro anchor. It never enters world.platforms.
export function createEntrance(world, activity, perch, { onPhase = () => {} } = {}) {
  let phase = 'waitingForAssets', age = 0
  const setPhase = value => { phase = value; age = 0; onPhase(value) }
  const beginDrop = () => {
    if (phase !== 'perched') return
    activity.reset()
    // dangle sprites use a hip/ledge anchor; fall sprites use a feet anchor.
    // The approved 288px atlas has ~36px from the hip to dangling soles.
    world.y += 36 * world.scale
    world.platform = null
    world.vy = 30
    world.vx = 26
    world.grabCooldown = .35
    world.fallOrigin = 'release'
    world.setState('fall')
    setPhase('dropping')
  }
  return {
    get phase() { return phase },
    start(allowed) {
      if (allowed && perch) {
        world.x = perch.x; world.y = perch.y; world.facing = 1
        world.platform = { id: 'intro-text', x: perch.x - 15, y: perch.y, w: 30 }
        world.setState('idle')
        activity.play(['ledgeDangle'])
        setPhase('perched')
      } else setPhase('autonomous')
    },
    reflow(next) {
      if (phase !== 'perched') return
      if (!next) { beginDrop(); return }
      world.x = next.x; world.y = next.y; world.platform.y = next.y
    },
    interrupt() { beginDrop() },
    skip() {
      if (phase === 'autonomous') return
      activity.reset()
      const ground = world.platforms.find(p => p.id === 'ground')
      for (const rock of world.obstacles) if (world.x > rock.x - 15 && world.x < rock.x + rock.w + 15) world.x = rock.x - 25
      world.platform = ground; world.y = ground.y; world.vx = 0; world.vy = 0
      world.setState('idle'); setPhase('autonomous')
    },
    tick(dt) {
      age += dt
      if (phase === 'perched') {
        activity.tick(dt, world)
        if (age >= 4.8) beginDrop()
        return true
      }
      if (phase === 'dropping') {
        world.tick(dt, { allowAutoGrab: false })
        if (world.platform) setPhase('landed')
        return true
      }
      if (phase === 'landed') {
        world.tick(dt, {})
        if (world.state === 'idle') setPhase('autonomous')
        return true
      }
      return false
    },
  }
}
