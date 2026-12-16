// Graphite Control: plain-data environments and the manual-input policy.
//
// Geometry is in the approved physics lab's native units (ground at y=490,
// x within 20…880, actor scale .5), so every surface is one the vendor physics
// and traversal already certify:
//   ground  — two 10-unit boulders, the certified small-step band
//             (STEP_LIMITS; the same rock as the motion studio's low-rock take),
//             and Andy at rest for native petting.
//   ledges  — the v0.12 physics lab's own hairline platforms (line-01/line-02):
//             jump, grab, hang, hand-over-hand traverse, pull up, climb down and
//             release, all native World states. Hairlines are not solid, so the
//             approved ledge sit, reading and sketching apply.
// Spawns are fixed, on clear ground, so switching or resetting never inserts
// an actor into invalid geometry.

import { supportedSceneGeometry } from './supported-traversal.mjs'

export const GROUND_Y = 490
export const WORLD_X = Object.freeze([20, 880])
export const BOUNDS = Object.freeze([24, 876])

const FIRST_LEDGE = Object.freeze({ id: 'line-01', x: 105, y: 385, w: 360 })

export const CONTROL_PRESETS = Object.freeze({
  ground: Object.freeze({
    id: 'ground', label: 'open ground',
    spawn: Object.freeze({ x: 140, facing: 1 }),
    // [kind, x, groundY, height, scale, mirror]: the vendor scene-object art tuple.
    rocks: Object.freeze([Object.freeze(['boulder', 330, GROUND_Y, 10, .9, 0]), Object.freeze(['boulder', 520, GROUND_Y, 10, .9, 1])]),
    lines: Object.freeze([]),
    andy: Object.freeze({ x: 760, facing: -1 }),
    view: Object.freeze({ top: GROUND_Y - 176, bottom: GROUND_Y + 16 }),
  }),
  ledges: Object.freeze({
    id: 'ledges', label: 'ledges',
    spawn: Object.freeze({ x: 60, facing: 1 }),
    rocks: Object.freeze([]),
    lines: Object.freeze([FIRST_LEDGE, Object.freeze({ id: 'line-02', x: 355, y: 280, w: 365 })]),
    andy: null,
    view: Object.freeze({ top: 280 - 150, bottom: GROUND_Y + 16 }),
  }),
  traversal: Object.freeze({
    id: 'traversal', label: 'traversal',
    spawn: Object.freeze({ x: 100, facing: 1 }),
    rocks: Object.freeze([Object.freeze(['boulder', 225, GROUND_Y, 10, .9, 0])]),
    // Home’s Alpine boulder, translated horizontally with its height, opacity
    // and orientation intact. The hairline retains the native first ledge span.
    supports: Object.freeze([Object.freeze(['boulder', 425, GROUND_Y, 24, .87, 0])]),
    lines: Object.freeze([Object.freeze({ ...FIRST_LEDGE, x: 505 })]),
    andy: null,
    view: Object.freeze({ top: 385 - 150, bottom: GROUND_Y + 16 }),
  }),
})
export const PRESET_IDS = Object.freeze(Object.keys(CONTROL_PRESETS))

export function controlRocks(preset, editor, scale) {
  const collider = art => ({ ...editor.rockGeometry([art])[0], id: 'rock-' + art[1],
    kind: art[0], y: GROUND_Y - art[3], bottom: GROUND_Y, solid: true, art })
  return [...preset.rocks.map(collider), ...(preset.supports ?? []).map(art =>
    supportedSceneGeometry(collider(art), scale))]
}

export const KEY_BINDINGS = Object.freeze({
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  ShiftLeft: 'run', ShiftRight: 'run', Space: 'jump', ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
  KeyE: 'interact', KeyR: 'reset', Escape: 'pause',
})
export const EDGE_INTENTS = Object.freeze(['left', 'right', 'jump', 'up', 'down', 'interact', 'reset', 'pause'])

/** Seconds an edge (jump, up, down) stays valid: a jump pressed just before landing still happens. */
export const EDGE_BUFFER = .15
const freshEdge = (edges, key, now) => edges[key] !== undefined && now - edges[key] <= EDGE_BUFFER
/** Settled seated poses a movement intent may end (through their native stand-up). */
export const SEATED = Object.freeze(['groundSitHold', 'ledgeDangle', 'ledgeSit', 'read', 'sketch'])

/** Held left/right resolve to one direction; with both held the latest press wins. */
export function heldDirection(held, latest) {
  if (held.left && held.right) return latest
  return held.right ? 1 : held.left ? -1 : 0
}

/**
 * The manual policy: held intent + buffered edges + the actor's physical state
 * → one input for the native World.tick. It never writes positions or frames.
 * Returns the input and the edges it consumed; an edge that does not apply in
 * the current state waits (up to EDGE_BUFFER) or expires, never fires later
 * into an unrelated state.
 * @param {{state:string, platform:object|null, canGrip:(p:object)=>boolean}} actor
 * @param {{left:boolean,right:boolean,run:boolean,grab:boolean}} held
 * @param {{jump?:number,up?:number,down?:number}} edges sim-time of each pending press
 */
export function manualInput(actor, held, edges, now, latest = 1) {
  const fresh = k => freshEdge(edges, k, now)
  const dir = heldDirection(held, latest)
  const move = { left: dir < 0, right: dir > 0 }
  const consumed = []
  const use = k => { consumed.push(k); return true }
  if (actor.state === 'climbUp' || actor.state === 'climbDown') return { input: { allowAutoGrab: false }, consumed }
  if (actor.state === 'hang') {
    // Hanging: left/right traverse, up pulls up, down releases. A jump press
    // is not a release here (the press that grabbed may still be held).
    const input = { ...move, allowAutoGrab: false }
    if (fresh('up') && use('up')) input.up = true
    else if (fresh('down') && use('down')) input.down = true
    return { input, consumed }
  }
  if (actor.platform) {
    const input = { ...move, run: held.run, allowAutoGrab: false }
    if (fresh('down') && actor.canGrip(actor.platform) && use('down')) input.down = true
    else if (fresh('jump') && use('jump')) input.jump = true
    return { input, consumed }
  }
  // Airborne: steer, and grab a line crossed upward only while jump/up is held.
  return { input: { ...move, run: held.run, grab: held.grab, allowAutoGrab: false }, consumed }
}

/**
 * One manual tick: the policy's input, then the certified step clip if one
 * begins, otherwise the native World. Certified steps are walked, never run:
 * near a step rock's face, or on top of one, running yields to the step clips.
 * Shared by the runtime and the Node tests so both exercise the same path.
 */
export function manualStep({ world, terrain, rocks = [], held, edges, now, latest = 1, dt }) {
  const { input, consumed } = manualInput(world, held, edges, now, latest)
  for (const k of consumed) delete edges[k]
  const dir = heldDirection(held, latest)
  const nearStep = () => world.platform?.solid ? terrain.canStep(world.platform)
    : world.platform?.id === 'ground' && rocks.some(r => { const gap = dir > 0 ? r.x - world.x : world.x - r.x - r.w; return gap >= 0 && gap <= 14 && terrain.canStep(r) })
  if (input.run && terrain && dir && nearStep()) input.run = false
  if (terrain && !input.jump && ['idle', 'walk', 'run'].includes(world.state) && world.platform) {
    const floor = world.platform.id === 'ground'
    const kind = floor ? 'up' : 'down'
    const facing = dir || world.facing
    const candidates = floor ? rocks : [world.platform]
    for (const rock of candidates) {
      const edge = (kind === 'up') === (facing > 0) ? rock.x : rock.x + rock.w
      if (Math.abs(world.x - edge) > 18) continue
      const entry = terrain.entryX(kind, rock, facing)
      if (entry === undefined) continue
      const gap = (entry - world.x) * facing
      if (Math.abs(gap) <= .9 && (freshEdge(edges, kind, now) || !floor && dir) && terrain.begin(kind, rock, facing)) {
        delete edges[kind]
        terrain.step(dt)
        return input
      }
      const nextStep = world.clipSpeed(input.run ? 'run' : 'walk') * dt
      if (floor && dir && gap >= -.9 && gap <= nextStep + .9) {
        // Stop within the certified entry window so a deliberate Up can start
        // the clip. Ordinary walking never starts the supported ascent.
        if (Math.abs(gap) <= .9) input.left = input.right = false
        else input.run = false
        break
      }
    }
  }
  if (!(terrain && terrain.step(dt, input))) world.tick(dt, input)
  return input
}

/** Edges older than the buffer are dropped. */
export function expireEdges(edges, now) {
  for (const k of Object.keys(edges)) if (now - edges[k] > EDGE_BUFFER) delete edges[k]
  return edges
}

// Keep a quiet central window and never scroll past the environment bounds.
export function controlCamera(x, width, previous) {
  const [left, right] = WORLD_X
  if (width >= right - left) return (left + right - width) / 2
  const center = x - width / 2
  const deadZone = Math.min(36, width * .1)
  const target = previous === null ? center : Math.max(center - deadZone, Math.min(center + deadZone, previous))
  return Math.max(left, Math.min(right - width, target))
}
