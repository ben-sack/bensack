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

export const GROUND_Y = 490
export const WORLD_X = Object.freeze([20, 880])
export const BOUNDS = Object.freeze([24, 876])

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
    lines: Object.freeze([Object.freeze({ id: 'line-01', x: 105, y: 385, w: 360 }), Object.freeze({ id: 'line-02', x: 355, y: 280, w: 365 })]),
    andy: null,
    view: Object.freeze({ top: 280 - 150, bottom: GROUND_Y + 16 }),
  }),
})
export const PRESET_IDS = Object.freeze(Object.keys(CONTROL_PRESETS))

export const KEY_BINDINGS = Object.freeze({
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  ShiftLeft: 'run', ShiftRight: 'run', Space: 'jump', ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
  KeyE: 'interact', KeyR: 'reset', Escape: 'pause',
})
export const EDGE_INTENTS = Object.freeze(['left', 'right', 'jump', 'up', 'down', 'interact', 'reset', 'pause'])

/** Seconds an edge (jump, up, down) stays valid: a jump pressed just before landing still happens. */
export const EDGE_BUFFER = .15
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
  const fresh = k => edges[k] !== undefined && now - edges[k] <= EDGE_BUFFER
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
  if (!(terrain && terrain.step(dt, input))) world.tick(dt, input)
  return input
}

/** Edges older than the buffer are dropped. */
export function expireEdges(edges, now) {
  for (const k of Object.keys(edges)) if (now - edges[k] > EDGE_BUFFER) delete edges[k]
  return edges
}
