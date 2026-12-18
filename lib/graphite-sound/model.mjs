// Graphite sound: the 993's audible state (pure; no DOM, Web Audio, clock or randomness).
//
// The driving models (the approved departure, the lab's launch and drift, Graphite City's vehicle
// model) have no engine speed or gears: the car's sound derives them here from what the models do
// have (speed, the driver's input, acceleration, slide), so the sound follows the car's actual state.
//
//   engine     a 993 Turbo's six-speed box and final drive turn road speed into RPM; a calm automatic
//              shift schedule (early at part throttle, late flat out) with hysteresis and a hold after
//              each shift; the clutch slips from rest and is in through a handbrake slide; rev limiter.
//   turbo      boost builds with load and RPM behind a lag (twin turbos, ~0.45 s), falls fast on lift;
//              a blow-off when the throttle closes (or an upshift cuts it) with boost up.
//   ignition   off → starter cranking (0.65 s, the approved departure's crank, its compression chugs
//              at the body shake's 6.7 Hz) → catch and flare → settle to idle (0.9 s) → running.
//   tyres      rolling with speed; a squeal from the same slide the City's tyre marks are laid for
//              (slip angle past ~6°, the handbrake, a hard launch's spin-up); brakes; contact thumps.
//   air        wind with the square of speed.
//   mix        everything above → gains, pitches and filter frequencies for the synth (mixFor), with
//              a per-style treatment (graphite a little muffled, real full range).
//
// Everything advances at a fixed 120 Hz step (advance loops it), so the same frames give the same
// sound. State and outputs live in preallocated objects: nothing is allocated per frame.

export const STEP = 1 / 120
const TAU = Math.PI * 2
const clamp = (n, a, b) => Math.max(a, Math.min(b, n))
const lerp = (a, b, t) => a + (b - a) * t
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
const ease = (cur, target, tau, dt) => cur + (target - cur) * (1 - Math.exp(-dt / Math.max(1e-6, tau)))

/** The 993 Turbo's drivetrain (six-speed G64/51, 3.44 final drive) and the engine's character. */
export const ENGINE = Object.freeze({
  idle: 850, limiter: 6700, ratios: Object.freeze([3.82, 2.15, 1.56, 1.21, .97, .75]), reverse: 3.55, final: 3.44,
  tyre: .31,             // m, the City spec's tyre radius
  shift: .2,             // s: an upshift (throttle cut, the revs fall to the next gear)
  hold: .6,              // s after a shift before another
  clutchRpm: 1700,       // revs the clutch slips at from rest under full throttle (above idle)
  lag: .45, bleed: .12,  // turbo spool and bleed time constants (s)
})

/** The approved departure's ignition (garage vehicle-dynamics 993: crank 0.65 s, settle 0.9 s). */
export const IGNITION = Object.freeze({ crank: .65, settle: .9, crankHz: 42 / TAU, crankRpm: 260, flare: 1900 })

/** RPM in gear `g` (1-based; 0 = neutral, -1 = reverse) at road speed `v` (m/s). */
export function gearRpm(v, g) {
  if (!g) return 0
  const ratio = g < 0 ? ENGINE.reverse : ENGINE.ratios[g - 1]
  return Math.abs(v) / (TAU * ENGINE.tyre) * 60 * ratio * ENGINE.final
}
/** The shift points at a throttle: upshift above `up`, downshift below `down` (RPM). */
export function shiftPoints(throttle) {
  const k = clamp(throttle, 0, 1)
  return { up: lerp(2500, 6300, k ** 1.5), down: lerp(1250, 3000, k) }
}
/** The gear a calm driver would be in at road speed `v` and throttle (from rest: first). */
export function pickGear(v, throttle) {
  const { up } = shiftPoints(throttle)
  for (let g = 1; g < ENGINE.ratios.length; g++) if (gearRpm(v, g) < up * .82) return g
  return ENGINE.ratios.length
}
/** Ignition phase at `age` s since the key turned (negative: off). */
export function ignitionPhase(age) {
  if (!(age >= 0)) return 'off'
  if (age < IGNITION.crank) return 'crank'
  if (age < IGNITION.crank + IGNITION.settle) return 'settle'
  return 'running'
}
/**
 * The tyre squeal, 0..1: only in real slides (round 2, Ben: "too squeely"). A slip angle past ~10°
 * (full at ~26°: a drift, not a brisk corner), the handbrake slide at speed, a hard launch's spin-up.
 * Ordinary cornering at the limit (the model's force ratio) no longer squeals.
 */
export const SQUEAL = Object.freeze({ betaFrom: .18, betaFull: .45, handbrake: .75, spin: .25, level: .035 })
export function squealFor({ speed = 0, vx = 0, vy = 0, ax = 0, throttle = 0, handbrake = 0 }) {
  if (speed < 3) return 0
  const beta = Math.abs(Math.atan2(vy, Math.abs(vx)))
  const spin = throttle > .9 && vx < 26 && ax > 4.5 ? SQUEAL.spin : 0
  const k = Math.max(handbrake ? SQUEAL.handbrake : 0, smooth(SQUEAL.betaFrom, SQUEAL.betaFull, beta), spin)
  return k * smooth(3, 8, speed)
}

/** A frame of the car's state, as the journey or the City reports it (all fields optional). */
export function createFrame() {
  return { t: 0, playing: false, ignition: Infinity, speed: 0, vx: 0, vy: 0, ax: 0, slip: 0, contact: 0,
    throttle: 0, brake: 0, handbrake: 0, reversing: false, pan: 0, near: .5, fidelity: 0, reduced: false }
}

// Events (one-shots): a fixed ring of reused records.
export const EVENTS = Object.freeze(['blowoff', 'shift', 'ratchet', 'release', 'thump', 'door', 'latch', 'crank', 'catch'])
const RING = 16

export function createCarModel() {
  const s = {
    rpm: 0, gear: 1, shiftLeft: 0, holdLeft: 0, fromGear: 1, boost: 0, load: 0, overrun: 0, limiter: 0, clutch: 0,
    phase: 'off', age: -1, squeal: 0, roll: 0, wind: 0, brake: 0, handbrake: 0, lastThrottle: 0, lastContact: 0, prevPhase: 'off',
  }
  const events = Array.from({ length: RING }, () => ({ kind: '', at: 0, strength: 0 }))
  let head = 0, count = 0, time = 0, acc = 0

  function emit(kind, at, strength = 1) {
    const e = events[(head + count) % RING]
    e.kind = kind; e.at = at; e.strength = strength
    if (count < RING) count++; else head = (head + 1) % RING
  }

  /** One fixed step with the frame's inputs held. */
  function step(f, dt) {
    time += dt
    s.age = f.ignition
    const phase = ignitionPhase(f.ignition)
    if (phase === 'settle' && s.prevPhase === 'crank') emit('catch', time)
    if (phase === 'crank' && s.prevPhase === 'off') emit('crank', time)
    s.prevPhase = s.phase = phase
    const v = Math.abs(f.vx || f.speed), drive = f.reversing ? f.brake : f.throttle
    // The engine. Off: silent; cranking: the starter's revs; settling: catch, a flare, then idle.
    if (phase === 'off') { s.rpm = ease(s.rpm, 0, .15, dt); s.load = 0; s.boost = ease(s.boost, 0, ENGINE.bleed, dt); s.gear = 1 }
    else if (phase === 'crank') { s.rpm = ease(s.rpm, IGNITION.crankRpm, .08, dt); s.load = 0 }
    else if (phase === 'settle') {
      const u = f.ignition - IGNITION.crank
      s.rpm = ENGINE.idle + (IGNITION.flare - ENGINE.idle) * (u / .12 < 1 ? u / .12 : Math.exp(-(u - .12) / .25))
      s.load = u < .2 ? .5 : 0
    } else {
      // Gear: reverse while reversing; a held decision otherwise; shifts take `shift` s.
      s.holdLeft = Math.max(0, s.holdLeft - dt)
      if (f.reversing) { s.gear = -1; s.shiftLeft = 0 }
      else {
        if (s.gear < 1) s.gear = 1
        const { up, down } = shiftPoints(drive)
        const r = gearRpm(v, s.gear)
        if (!s.shiftLeft && !s.holdLeft && !f.handbrake) {
          if (r > up && s.gear < ENGINE.ratios.length) { s.fromGear = s.gear++; s.shiftLeft = ENGINE.shift; s.holdLeft = ENGINE.hold; emit('shift', time, 1); if (s.boost > .3 && drive > .5) emit('blowoff', time, s.boost * .7) }
          else if (s.gear > 1 && r < down && gearRpm(v, s.gear - 1) < up * .9) { s.fromGear = s.gear--; s.shiftLeft = ENGINE.shift * .8; s.holdLeft = ENGINE.hold; emit('shift', time, .6) }
        }
      }
      if (s.shiftLeft) s.shiftLeft = Math.max(0, s.shiftLeft - dt)
      // The clutch: slipping from rest (first or reverse), in through a handbrake slide.
      const slide = f.handbrake && v > 1.5
      const wheel = gearRpm(v, s.gear)
      const slipRpm = ENGINE.idle + ENGINE.clutchRpm * drive * (s.gear === 1 || s.gear === -1 ? 1 : 0)
      s.clutch = slide ? 1 : clamp((slipRpm - wheel) / 600, 0, 1)
      let target = slide ? ENGINE.idle + 900 * drive : Math.max(wheel, slipRpm * (s.gear === 1 || s.gear === -1 ? 1 : 0), ENGINE.idle)
      // Wheelspin on takeoff. Blend back into first before the upshift. Dropping
      // a fixed offset at 26 m/s used to sound like another shift in third.
      if (s.gear === 1 && !slide && drive > .9 && f.ax > 4.5) target += 450 * (1 - smooth(7, 14, v))
      s.limiter = target > ENGINE.limiter ? 1 : 0
      target = Math.min(target, ENGINE.limiter + 60)
      const shifting = s.shiftLeft > 0
      s.rpm = Math.min(ENGINE.limiter + 60, ease(s.rpm, target, shifting ? ENGINE.shift / 3 : target > s.rpm ? .07 : .14, dt))
      // Load: the driver's foot, cut through an upshift and at the limiter.
      const cut = shifting && s.gear > s.fromGear ? 0 : 1
      s.load = ease(s.load, drive * cut * (s.limiter ? .3 : 1), .04, dt)
      s.overrun = !drive && s.rpm > 1500 && !s.clutch ? smooth(1500, 3500, s.rpm) : 0
      // Turbo: spools behind the lag with load and RPM, bleeds fast; blows off when the throttle shuts.
      const want = s.load * smooth(2200, 4300, s.rpm)
      s.boost = ease(s.boost, want, want > s.boost ? ENGINE.lag : ENGINE.bleed, dt)
      if (s.lastThrottle > .6 && drive < .2 && s.boost > .35) emit('blowoff', time, s.boost)
    }
    s.lastThrottle = phase === 'running' ? drive : 0
    // Tyres, brakes, air.
    const squeal = squealFor(f) * (f.reduced ? .5 : 1)
    s.squeal = ease(s.squeal, squeal, squeal > s.squeal ? .05 : .045, dt) // a soft onset, a short tail
    s.roll = smooth(.2, 45, f.speed) ** .7
    s.wind = clamp(f.speed / 50, 0, 1.4) ** 2
    s.brake = ease(s.brake, (f.reversing ? f.throttle : f.brake) * smooth(.5, 6, f.speed), .05, dt)
    if (f.handbrake && !s.handbrake) emit('ratchet', time, 1)
    if (!f.handbrake && s.handbrake) emit('release', time, .7)
    s.handbrake = f.handbrake ? 1 : 0
    if (f.contact > 1 && s.lastContact <= 1) emit('thump', time, clamp(f.contact / 6, .2, 1))
    s.lastContact = f.contact
  }

  return {
    state: s,
    get time() { return time },
    /** Advance by `dt` s in fixed steps with the frame's inputs held (at most 0.25 s). */
    advance(f, dt) {
      acc += clamp(dt, 0, .25)
      while (acc >= STEP) { step(f, STEP); acc -= STEP }
      return s
    },
    /**
     * Jump to the frame (a seek or the first frame): the gear a calm driver would be in, the revs and
     * boost settled for it, no events, no fades from where it was.
     */
    reset(f) {
      const phase = ignitionPhase(f.ignition), v = Math.abs(f.vx || f.speed), drive = f.reversing ? f.brake : f.throttle
      s.phase = s.prevPhase = phase; s.age = f.ignition
      s.gear = f.reversing ? -1 : pickGear(v, drive); s.shiftLeft = 0; s.holdLeft = 0; s.fromGear = s.gear
      s.clutch = 0; s.limiter = 0; s.overrun = 0
      s.rpm = phase === 'off' ? 0 : phase === 'crank' ? IGNITION.crankRpm : clamp(gearRpm(v, s.gear), ENGINE.idle, ENGINE.limiter + 60)
      s.load = phase === 'running' ? drive : 0
      s.boost = s.load * smooth(2200, 4300, s.rpm)
      s.squeal = squealFor(f); s.roll = smooth(.2, 45, f.speed) ** .7; s.wind = clamp(f.speed / 50, 0, 1.4) ** 2
      s.brake = 0; s.handbrake = f.handbrake ? 1 : 0; s.lastThrottle = s.load; s.lastContact = f.contact
      count = 0; acc = 0
      if (phase === 'crank' && f.ignition < .05) emit('crank', time) // the key just turned (the City's start)
      return s
    },
    /** Pending one-shots, oldest first; `fn(kind, at, strength)`; then cleared. `at` is model time (s). */
    /** A one-shot from outside the model (the journey's door), now. */
    cue(kind, strength = 1) { emit(kind, time, strength) },
    drain(fn) { for (let i = 0; i < count; i++) { const e = events[(head + i) % RING]; fn(e.kind, e.at, e.strength) } head = 0; count = 0 },
  }
}

// ── Style ───────────────────────────────────────────────────────────────────
/** How "real" each style sounds (0 drawn … 1 full range). Graphite is the drawing's. */
export const FIDELITY = Object.freeze({ graphite: 0, blueprint: .3, clay: .5, watercolour: .7, real: 1, anime: 1 })
export const fidelityOf = (from, to, amount) => lerp(FIDELITY[from] ?? 0, FIDELITY[to] ?? FIDELITY[from] ?? 0, clamp(amount || 0, 0, 1))
/** The style's master low-pass (Hz): 3.2 kHz for graphite (muffled, a drawing) to 18 kHz for real. */
export const styleCutoff = f => 3200 * (18000 / 3200) ** clamp(f, 0, 1)

/** The idle recording's engine speed (public/sounds/graphite-993/manifest.json, estimated from its spectrum). */
export const RECORDED_IDLE_RPM = 950
const MAX_IDLE_RATE = 2.6

// ── Mix ─────────────────────────────────────────────────────────────────────
/** Synth targets for a model state and frame: gains (linear), frequencies (Hz), pan. */
export function createMix() {
  return {
    cycleHz: 0, engine: 0, engineCut: 0, drive: 1, burble: 0, burbleHz: 0, intake: 0, intakeHz: 0,
    whistle: 0, whistleHz: 0, whoosh: 0, limiter: 0, starter: 0, starterHz: 0,
    roll: 0, rollCut: 0, squeal: 0, squealHz: 0, brake: 0, wind: 0, windHz: 0,
    pan: 0, distance: 1, cutoff: 18000, master: 1,
    engineWithRec: 1, recIdle: 0, recRate: 1, recCut: 2000, recSkid: 0, recSkidRate: 1,
  }
}
/**
 * The engine: a flat-six fires three times a revolution; its tone is built on the cycle (two revolutions,
 * rpm/120 Hz) so the uneven pulses between firings give the burble. Louder and brighter with load;
 * the burble grows on the overrun and at idle; the turbo whistle rises with boost.
 */
export function mixFor(s, f, out = createMix()) {
  const running = s.phase === 'running' || s.phase === 'settle'
  const rpm = s.rpm, r = clamp(rpm / 7000, 0, 1)
  out.cycleHz = Math.max(.5, rpm / 120)
  out.engine = running ? (.15 + .16 * r + .43 * s.load) : s.phase === 'crank' ? .16 : 0
  out.engineCut = 260 + rpm * .28 + s.load * 1400
  out.drive = 1 + s.load * .45 + r * .12
  const idleness = 1 - smooth(900, 2400, rpm)
  const pull = s.load * smooth(1600, 5600, rpm)
  out.burble = running ? .05 + .12 * s.overrun + .07 * idleness * (1 - s.load) + .6 * pull : 0
  out.burbleHz = clamp(rpm / 20 * 1.5, 60, 900)
  out.intake = running ? s.load * (.015 + .06 * r) + .25 * pull : 0
  out.intakeHz = 800 + rpm * .2
  out.whistle = running ? .025 * s.boost ** 1.8 : 0 // round 2: −5 dB (its tone read as squeal)
  out.whistleHz = 2200 + 2600 * s.boost // ~4.8 kHz at full boost (its partial ~7 kHz): a whistle, not a whine
  out.whoosh = running ? .05 * s.boost * s.load : 0
  out.limiter = s.limiter ? .8 : 0
  out.starter = s.phase === 'crank' ? .12 : 0
  out.starterHz = 150 + 70 * clamp((f.ignition ?? 0) / IGNITION.crank, 0, 1)
  out.roll = .1 * s.roll
  out.rollCut = 180 + f.speed * 28
  out.squeal = SQUEAL.level * s.squeal ** 1.5
  out.squealHz = 720 + clamp(f.speed, 0, 40) * 6
  out.brake = .05 * s.brake
  out.wind = .16 * s.wind + (f.air ?? 0)
  out.windHz = 380 + f.speed * 22
  // Recorded layers (hybrid, when loaded). The 1972 911's idle loop carries idle and low revs, pitched
  // with them (recorded at ~950 rpm) and darker off load; it gives way to the synth as the revs rise,
  // and the synth (which carries the revs and the turbo) stays under it at low revs. The skid loop
  // takes the squeal (the synth's squeal drops to 30% under it).
  // Finish the fade before playbackRate hits its ceiling. Otherwise a fixed
  // ~329 Hz note from the recording competes with the rising firing frequency.
  out.engineWithRec = .35 + .65 * smooth(1300, 3150, rpm)
  out.recIdle = running ? (.8 + .35 * s.load) * (1 - smooth(1450, RECORDED_IDLE_RPM * MAX_IDLE_RATE, rpm)) : 0
  out.recRate = clamp(rpm / RECORDED_IDLE_RPM, .7, MAX_IDLE_RATE)
  out.recCut = 1100 + rpm * .6 + s.load * 3500
  out.recSkid = .05 * s.squeal ** 1.5 // round 2: at or under round 1's squeal, only in the slides
  out.recSkidRate = clamp(.85 + f.speed / 60, .8, 1.3)
  out.pan = clamp(f.pan, -.7, .7)
  // Camera-aware: nearer (the car larger in the frame) is louder; far is quieter but never gone.
  out.distance = clamp(.45 + .9 * (f.near ?? .5), .45, 1)
  out.cutoff = styleCutoff(f.fidelity)
  out.master = f.reduced ? .7 : 1
  return out
}

// ── Journey cues (the approved Between Worlds departure) ─────────────────────
// The door: its latch as Ben pulls the handle, the shut at the end of the close pull. Offsets (ms)
// from the lab's markers, from the departure v0.6 manifest's interaction frames (tested against it).
export const DOOR = Object.freeze({ latchBeforeEnter: 1850, shutAfterClose: 605 })
/** The journey's one-shot cues between journey times `prev` and `t` (ms), given the lab's markers. */
export function journeyCues(prev, t, markers, fn) {
  const latch = markers.enter - DOOR.latchBeforeEnter, shut = markers.close + DOOR.shutAfterClose
  if (prev < latch && t >= latch) fn('latch', .8)
  if (prev < shut && t >= shut) fn('door', 1)
}
