import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import {
  ENGINE, IGNITION, DOOR, STEP, gearRpm, shiftPoints, pickGear, ignitionPhase, squealFor, createFrame, createCarModel,
  createMix, mixFor, fidelityOf, styleCutoff, journeyCues, RECORDED_IDLE_RPM,
} from '../lib/graphite-sound/model.mjs'
import { createCarSound, encodeWav } from '../lib/graphite-sound/car-sound.mjs'
import { cardBuffer, mountCardCues } from '../lib/anime-city/card-sound.mjs'

const frame = o => Object.assign(createFrame(), { ignition: Infinity, playing: true }, o)
const run = (model, f, seconds, each) => { for (let i = 0; i < Math.round(seconds * 60); i++) { if (each) each(f, i / 60); model.advance(f, 1 / 60) } }

test('gearing: the 993 idles, cruises low and reaches the journey top speed under the limiter', () => {
  assert.ok(Math.abs(gearRpm(50 / 3.6, 3) - 2350) < 150, 'third at 50 km/h ≈ 2,350 rpm')
  for (let g = 1; g < ENGINE.ratios.length; g++) assert.ok(gearRpm(30, g) > gearRpm(30, g + 1))
  assert.ok(gearRpm(169 / 3.6, pickGear(169 / 3.6, 1)) < ENGINE.limiter)
  const lazy = shiftPoints(.2), hard = shiftPoints(1)
  assert.ok(lazy.up < 3000 && hard.up > 6000 && lazy.down < hard.down && hard.down < hard.up / 1.5)
  assert.equal(pickGear(0, 1), 1)
  assert.ok(pickGear(17, .25) >= 3, 'a calm cruise at 60 km/h is in a high gear')
})

test('ignition: crank, catch with a flare, settle to idle', () => {
  assert.deepEqual([-1, 0, .3, .7, 1.4, 2].map(ignitionPhase), ['off', 'crank', 'crank', 'settle', 'settle', 'running'])
  const m = createCarModel(), f = frame({ ignition: -.5 })
  m.reset(f)
  const kinds = [], rpm = []
  run(m, f, 3, (f, t) => { f.ignition = t - .5; rpm.push([f.ignition, m.state.rpm]); m.drain(k => kinds.push(k)) })
  assert.ok(kinds.includes('catch'))
  const at = s => rpm.find(([a]) => a >= s)[1]
  assert.ok(at(-.1) < 50, 'silent before the key')
  assert.ok(Math.abs(at(.5) - IGNITION.crankRpm) < 40, 'cranking revs')
  assert.ok(at(IGNITION.crank + .13) > 1500, 'the catch flares')
  assert.ok(Math.abs(at(2.4) - ENGINE.idle) < 20, 'settled at idle')
})

test('engine: a flat-out run shifts up through the box, revs stay under the limiter, blow-offs on the upshifts', () => {
  const m = createCarModel(), f = frame({ throttle: 1, speed: 0, vx: 0 })
  m.reset(f)
  const gears = [], events = []
  let v = 0
  run(m, f, 9, (f) => { v = Math.min(47, v + 5.5 / 60); f.speed = f.vx = v; f.ax = 5.5; gears.push(m.state.gear); m.drain(k => events.push(k)); assert.ok(m.state.rpm <= ENGINE.limiter + 60) })
  for (let i = 1; i < gears.length; i++) assert.ok(gears[i] >= gears[i - 1], 'never downshifts flat out')
  assert.ok(gears.at(-1) >= 4)
  assert.ok(events.filter(k => k === 'shift').length >= 3)
  assert.ok(events.includes('blowoff'), 'boost vents on an upshift')
  assert.ok(m.state.boost > .6, 'boost builds under load at revs')
})

test('launch flare is confined to takeoff, with no false shift as third passes 26 m/s', () => {
  const m = createCarModel(), f = frame({ throttle: 1, ax: 5, speed: 4, vx: 4 })
  m.reset(f); run(m, f, .5)
  assert.ok(m.state.rpm > ENGINE.idle + ENGINE.clutchRpm + 300, 'wheelspin on takeoff')
  f.speed = f.vx = 24
  m.reset(f)
  let prev = m.state.rpm
  run(m, f, 1, (f, t) => {
    assert.equal(m.state.gear, 3)
    assert.ok(m.state.rpm >= prev, 'revs keep rising under load')
    prev = m.state.rpm
    f.speed = f.vx = 24 + t * f.ax
  })
})

test('turbo: lag on the way up, a blow-off on lift-off, then it bleeds away', () => {
  const m = createCarModel(), f = frame({ throttle: 1, speed: 25, vx: 25 })
  m.reset(f); m.state.boost = 0
  run(m, f, .2)
  assert.ok(m.state.boost < .45, 'lag: not full boost after 0.2 s')
  run(m, f, 2.5)
  m.drain(() => {})
  const peak = m.state.boost
  f.throttle = 0
  const ev = []
  run(m, f, .6, () => m.drain((k, at, s) => ev.push([k, s])))
  assert.ok(ev.some(([k, s]) => k === 'blowoff' && s > .5))
  assert.ok(m.state.boost < peak * .1, 'boost bleeds within 0.6 s')
  assert.ok(m.state.overrun > 0, 'the overrun burbles')
})

test('tyres: the squeal only in real slides (handbrake, a drift, a hard launch), with short tails; nothing at rest', () => {
  assert.equal(squealFor({ speed: 0, handbrake: 1 }), 0)
  assert.equal(squealFor({ speed: 2, vx: 2, handbrake: 1 }), 0, 'a crawl on the handbrake: silent')
  assert.equal(squealFor({ speed: 20, vx: 20, vy: 0 }), 0, 'straight and gripping: silent')
  assert.equal(squealFor({ speed: 20, vx: 20, vy: 0, slip: 1 }), 0, 'cornering at the limit is not a slide')
  const deg = d => ({ speed: 15, vx: 15 * Math.cos(d * Math.PI / 180), vy: 15 * Math.sin(d * Math.PI / 180) })
  assert.equal(squealFor(deg(8)), 0, 'a brisk corner (8°) is quiet')
  assert.ok(squealFor(deg(15)) < .4, 'a small slide only hints')
  assert.ok(squealFor(deg(30)) > .95, 'a drift squeals')
  const hb = squealFor({ speed: 15, vx: 15, handbrake: 1 })
  assert.ok(hb > .6 && hb < .8, 'the handbrake slide')
  const launch = squealFor({ speed: 18, vx: 18, ax: 6, throttle: 1 })
  assert.ok(launch > .15 && launch < .3, 'a launch chirps, it does not scream')
  // Level: the handbrake slide's squeal gain is well under round 1's (0.11·0.9^1.2 ≈ 0.097): ≥ 12 dB down.
  const m = createCarModel(), f = frame({ speed: 15, vx: 15 })
  m.reset(f)
  const ev = []
  f.handbrake = 1
  run(m, f, .4, () => m.drain(k => ev.push(k)))
  assert.ok(ev.includes('ratchet') && m.state.squeal > .6)
  const gain = mixFor(m.state, f).squeal
  assert.ok(gain > 0 && 20 * Math.log10(.097 / gain) >= 12, `squeal ${gain.toFixed(4)} not ≥ 12 dB under round 1`)
  f.handbrake = 0
  run(m, f, .15, () => m.drain(k => ev.push(k)))
  assert.ok(ev.includes('release'))
  assert.ok(m.state.squeal < .06, 'a short tail: gone within 0.15 s')
  f.contact = 4
  run(m, f, .05, () => m.drain(k => ev.push(k)))
  assert.ok(ev.includes('thump'))
})

test('handbrake slide: the clutch is in, the revs drop toward idle; they return in gear after', () => {
  const m = createCarModel(), f = frame({ speed: 20, vx: 20, throttle: .3 })
  m.reset(f); run(m, f, 1)
  const inGear = m.state.rpm
  f.handbrake = 1; f.throttle = 0
  run(m, f, .6)
  assert.ok(m.state.rpm < inGear && m.state.clutch === 1)
  f.handbrake = 0; f.throttle = .6
  run(m, f, 1)
  assert.ok(Math.abs(m.state.rpm - gearRpm(20, m.state.gear)) < 200)
})

test('rev limiter when the box runs out', () => {
  const m = createCarModel(), f = frame({ throttle: 1, speed: 92, vx: 92 }) // past sixth's 6,700 rpm (~84 m/s)
  m.reset(f); run(m, f, 1)
  assert.equal(m.state.limiter, 1)
  assert.ok(m.state.rpm <= ENGINE.limiter + 60)
  assert.ok(mixFor(m.state, f).limiter > 0)
})

test('the mix: louder and brighter with load and revs, whistle with boost, wind with speed, style low-pass', () => {
  const s = { phase: 'running', rpm: 3000, load: .2, overrun: 0, boost: 0, limiter: 0, squeal: 0, roll: .5, wind: .1, brake: 0 }
  const f = frame({ speed: 20 })
  const lo = { ...mixFor(s, f) }, hi = mixFor({ ...s, rpm: 5500, load: 1, boost: .9 }, f)
  assert.ok(hi.engine > lo.engine && hi.engineCut > lo.engineCut && hi.drive > lo.drive && hi.intake > lo.intake)
  assert.ok(hi.whistle > lo.whistle && hi.whistleHz > lo.whistleHz)
  assert.ok(Math.abs(hi.cycleHz - 5500 / 120) < 1e-9, 'the cycle: two revolutions')
  const windy = mixFor({ ...s, wind: 1 }, f)
  assert.ok(windy.wind > lo.wind)
  assert.equal(mixFor({ ...s, phase: 'off' }, f).engine, 0)
  assert.ok(styleCutoff(fidelityOf('graphite', 'graphite', 0)) < 4000 && styleCutoff(fidelityOf('graphite', 'real', 1)) > 15000)
  assert.ok(fidelityOf('clay', 'watercolour', .5) > fidelityOf('clay', 'clay', 0))
  for (const near of [0, .3, 3]) { const d = mixFor(s, frame({ near })).distance; assert.ok(d >= .45 && d <= 1) }
  assert.equal(mixFor(s, frame({ pan: 4 })).pan, .7)
  assert.ok(mixFor(s, frame({ reduced: true })).master < 1, 'reduced motion is calmer, not silent')
  const out = createMix()
  assert.equal(mixFor(s, f, out), out, 'writes into the given mix (no allocation)')
})

test('deterministic: the same frames make the same sound state; a reset settles to the state', () => {
  const go = () => {
    const m = createCarModel(), f = frame({ throttle: 0, speed: 0 })
    m.reset(f)
    let v = 0
    run(m, f, 6, (f, t) => { f.throttle = t < 3 ? 1 : 0; f.brake = t > 4 ? .6 : 0; v = Math.max(0, v + (t < 3 ? 5 : t > 4 ? -7 : -.3) / 60); f.speed = f.vx = v })
    return { ...m.state }
  }
  assert.deepEqual(go(), go())
  const m = createCarModel()
  m.reset(frame({ speed: 30, vx: 30, throttle: .3 }))
  assert.ok(m.state.gear >= 4 && m.state.rpm > ENGINE.idle)
  assert.equal(STEP, 1 / 120)
})

test('journey cues: the door latch and shut from the approved departure manifest', () => {
  const M = JSON.parse(readFileSync(new URL('../public/graphite-between-worlds/departure-v0.6/manifest.json', import.meta.url)))
  const f = M.interactionFrames, start = name => { let c = 0; for (const x of f) { if (x.name === name) return c; c += x.durationMs } }
  const enter = start('key_lower'), close = start('close_reach')
  assert.equal(enter - start('pull'), DOOR.latchBeforeEnter)
  let c = 0, lastPull = 0
  for (const x of f) { c += x.durationMs; if (x.name === 'close_pull') lastPull = c }
  assert.equal(lastPull - close, DOOR.shutAfterClose)
  const fired = []
  journeyCues(0, 1e6, { enter: 5000, close: 8000 }, k => fired.push(k))
  assert.deepEqual(fired, ['latch', 'door'])
  const again = []
  journeyCues(9000, 9016, { enter: 5000, close: 8000 }, k => again.push(k))
  assert.equal(again.length, 0)
})

// ── the controller, on a fake Web Audio ─────────────────────────────────────
function fakeAudio() {
  const made = { contexts: [], nodes: [], waves: [], started: 0, stopped: 0, disconnected: 0 }
  class Param { constructor(v = 0) { this.value = v } setTargetAtTime(v) { this.value = v; return this } setValueAtTime(v) { this.value = v; return this } linearRampToValueAtTime(v) { this.value = v; return this } exponentialRampToValueAtTime(v) { this.value = v; return this } cancelScheduledValues() { return this } }
  class Node {
    constructor(ctx, o = {}) { made.nodes.push(this); this.buffer = o.buffer; for (const k of ['gain', 'frequency', 'detune', 'Q', 'pan', 'playbackRate', 'threshold', 'knee', 'ratio', 'attack', 'release']) this[k] = new Param(o[k] ?? 0) }
    connect(n) { return n } disconnect() { made.disconnected++ } start() { made.started++ } stop() { made.stopped++ }
  }
  class Ctx {
    constructor() { made.contexts.push(this); this.state = 'suspended'; this.currentTime = 0; this.sampleRate = 8000; this.destination = {} }
    createBuffer(c, n, rate) { const d = new Float32Array(n); return { duration: n / rate, sampleRate: rate, getChannelData: () => d } }
    createPeriodicWave(re, im) { const wave = { re, im }; made.waves.push(wave); return wave }
    resume() { this.state = 'running'; return Promise.resolve() } close() { this.state = 'closed'; return Promise.resolve() }
  }
  for (const name of ['GainNode', 'BiquadFilterNode', 'OscillatorNode', 'AudioBufferSourceNode', 'DynamicsCompressorNode', 'StereoPannerNode', 'WaveShaperNode']) globalThis[name] = Node
  return { made, Ctx }
}

test('one flat-six cycle has a dominant firing order and quieter alternating banks', () => {
  const { made, Ctx } = fakeAudio()
  const sound = createCarSound({ AudioContext: Ctx, setInterval: () => 0, recordings: false })
  sound.interact()
  sound.dispose()
  assert.equal(made.waves.length, 1, 'a shared crank for both banks')
  const { re, im } = made.waves[0]
  const amplitude = h => Math.hypot(re[h], im[h])
  const firing = amplitude(6) // third crank order, six firings in two revolutions
  assert.equal(amplitude(0), 0)
  assert.ok(firing > 0)
  for (let h = 1; h < re.length; h++) if (h !== 6) assert.ok(amplitude(h) < firing, `harmonic ${h}`)
  assert.ok(amplitude(3) / firing > .15 && amplitude(3) / firing < .5, '1.5 order has weight under the firing note')
  assert.ok(amplitude(9) / firing > .08, 'the 4.5 order colours the upper register')
})

test('no audio before an intentional gesture; muted while off, hidden or not playing; dispose releases everything', () => {
  const { made, Ctx } = fakeAudio()
  let clock = 0, timers = 0
  const sound = createCarSound({ AudioContext: Ctx, now: () => clock, setInterval: () => ++timers, clearInterval: () => timers--, recordings: false })
  const f = frame({ speed: 10, vx: 10, throttle: .3 })
  for (let i = 0; i < 30; i++) { clock += 16; f.t = clock; sound.frame(f) }
  assert.equal(made.contexts.length, 0, 'no context before authorization')
  assert.equal(sound.inspect().allowed, false)
  sound.interact()
  assert.equal(made.contexts.length, 1)
  for (let i = 0; i < 5; i++) { clock += 16; f.t = clock; sound.frame(f) }
  assert.ok(sound.inspect().allowed && sound.inspect().level > 0 && made.contexts[0].state === 'running')
  sound.interact()
  assert.equal(made.contexts.length, 1, 'one graph per page')
  sound.update({ enabled: false })
  assert.equal(sound.inspect().level, 0, 'the site toggle mutes')
  sound.update({ enabled: true, visible: false })
  assert.equal(sound.inspect().level, 0, 'hidden mutes')
  sound.update({ visible: true })
  f.playing = false; clock += 16; f.t = clock; sound.frame(f)
  assert.equal(sound.inspect().level, 0, 'paused or scrubbing mutes')
  f.playing = true; clock += 16; f.t = clock; sound.frame(f)
  assert.ok(sound.inspect().level > 0)
  const nodes = made.nodes.length
  assert.ok(nodes > 40)
  sound.dispose()
  assert.equal(made.contexts[0].state, 'closed')
  assert.equal(made.disconnected, nodes, 'every node disconnected')
  assert.equal(made.stopped, made.started, 'every source stopped')
  assert.equal(timers, 0, 'the watchdog is cleared')
  sound.interact(); clock += 16; f.t = clock; sound.frame(f)
  assert.equal(made.contexts.length, 1, 'nothing after dispose')
})

test('Anime City card accents meet the overshoot and exit, with shorter reduced fades', () => {
  const { Ctx } = fakeAudio(), ctx = new Ctx()
  for (const paper of [false, true]) {
    let openLevel
    for (const open of [true, false]) {
      const buf = cardBuffer(ctx, paper, open, false), d = buf.getChannelData(0)
      assert.equal(buf.duration, open ? .335 : .165)
      assert.ok(d[0] === 0 && d.at(-1) === 0)
      let peak = 0, at = 0
      const step = buf.sampleRate / 100
      for (let i = 0; i < d.length; i += step) {
        const power = d.subarray(i, i + step).reduce((sum, x) => sum + x*x, 0)
        if (power > peak) { peak = power; at = i / buf.sampleRate + .005 }
      }
      assert.ok(Math.abs(at - buf.duration * (open ? .64 : .28)) < .02)
      if (open) openLevel = peak
      else assert.ok(peak < openLevel * .55, 'exit at least 2.6 dB softer')
      assert.equal(cardBuffer(ctx, paper, open, true).duration, open ? .1 : .09)
    }
  }
})

test('Anime City card events share the gesture, pause, mute, visibility and disposal gates', async () => {
  const { made, Ctx } = fakeAudio(), target = new EventTarget()
  target.location = { search: '?cardSound=paper' }
  const duck = []
  const sound = createCarSound({ AudioContext: Ctx, setInterval: () => 0, recordings: false,
    mountCues(ctx, synth) {
      synth.carGain.setTargetAtTime = (...args) => duck.push(args)
      return mountCardCues(ctx, synth, target)
    } })
  const card = (open, art = 'streaming') => target.dispatchEvent(new CustomEvent('anime-city:card', { detail: { open, art } }))
  const f = frame({ speed: 0 })
  sound.frame(f)
  card(true)
  await Promise.resolve()
  assert.equal(made.contexts.length, 0)
  sound.interact()
  sound.interact()
  assert.equal(made.contexts.length, 1)
  const initial = made.started
  card(false)
  card(true, 'databricks')
  await Promise.resolve()
  assert.equal(made.started, initial + 1, 'one voice for a direct swap')
  assert.equal(made.nodes.at(-2).buffer.duration, .335)
  const [[depth, start, attack], [unity, release, decay]] = duck
  assert.ok(depth >= .63 && depth <= .8 && start === 0 && attack < .02)
  assert.ok(unity === 1 && release > .2 && decay * 4 >= .3 && decay * 4 <= .5)
  const firstGain = made.nodes.at(-1)
  card(false)
  await Promise.resolve()
  assert.equal(firstGain.gain.value, 0, 'rapid close fades out the open')
  assert.equal(made.nodes.at(-2).buffer.duration, .165)
  const secondGain = made.nodes.at(-1)
  sound.update({ enabled: false })
  assert.equal(secondGain.gain.value, 0)
  card(true)
  await Promise.resolve()
  sound.update({ enabled: true, visible: false })
  card(true)
  await Promise.resolve()
  sound.update({ visible: true })
  f.playing = false
  sound.frame(f)
  card(true)
  await Promise.resolve()
  assert.equal(made.started, initial + 2, 'no hidden, muted or paused cues')
  f.reduced = true
  sound.frame(f, true)
  card(true)
  await Promise.resolve()
  assert.equal(sound.inspect().level, 0, 'reading holds keep the engine silent')
  assert.equal(made.nodes.at(-2).buffer.duration, .1)
  made.nodes.at(-2).onended()
  card(false)
  sound.dispose()
  card(true)
  await Promise.resolve()
  assert.equal(made.started, initial + 3, 'no late cues')
  assert.equal(made.disconnected, made.nodes.length)
  assert.equal(made.contexts[0].state, 'closed')
})

test('the City alone: the engine starts when sound first plays at rest', () => {
  const { Ctx } = fakeAudio()
  let clock = 0
  const sound = createCarSound({ AudioContext: Ctx, now: () => clock, setInterval: () => 1, clearInterval: () => {}, recordings: false })
  sound.interact()
  const f = frame({ speed: 0 })
  const phases = []
  for (let i = 0; i < 150; i++) { clock += 16; f.t = clock; f.ignition = NaN; sound.frame(f); phases.push(sound.inspect().phase) }
  assert.equal(phases[0], 'crank')
  assert.ok(phases.includes('settle') && phases.at(-1) === 'running')
  sound.dispose()
})

test('WAV encoding', () => {
  const l = new Float32Array([0, 1, -1, .5]), r = new Float32Array([0, -.5, 2, 0])
  const b = encodeWav([l, r], 44100), v = new DataView(b.buffer)
  assert.equal(String.fromCharCode(...b.slice(0, 4)), 'RIFF')
  assert.equal(String.fromCharCode(...b.slice(8, 12)), 'WAVE')
  assert.equal(v.getUint16(22, true), 2); assert.equal(v.getUint32(24, true), 44100); assert.equal(v.getUint32(40, true), 16)
  assert.equal(b.length, 44 + 16)
  assert.equal(v.getInt16(44 + 4, true), 32767); assert.equal(v.getInt16(44 + 6, true), -16384); assert.equal(v.getInt16(44 + 10, true), 32767, 'clipped')
})

test('hybrid: the recorded idle carries idle and low revs, pitched with them, and gives way to the synth as they rise', () => {
  const base = { phase: 'running', overrun: 0, boost: 0, limiter: 0, squeal: 0, roll: 0, wind: 0, brake: 0 }
  const f = frame({ speed: 0 })
  const idle = { ...mixFor({ ...base, rpm: 850, load: 0 }, f) }, high = mixFor({ ...base, rpm: 5500, load: 1 }, f)
  assert.ok(Math.abs(idle.recRate - 850 / RECORDED_IDLE_RPM) < 1e-9)
  assert.ok(high.recRate > 2 && high.recRate <= 2.6, 'pitched with the revs, within a natural range')
  assert.ok(idle.recIdle > .45 && high.recIdle < idle.recIdle * .6, 'the recording leads at idle, recedes at high revs')
  assert.ok(idle.engineWithRec < .4 && high.engineWithRec > .95, 'the synth sits under the idle, carries the revs')
  assert.ok(high.recCut > idle.recCut)
  assert.equal(mixFor({ ...base, phase: 'off', rpm: 0, load: 0 }, f).recIdle, 0)
  assert.equal(mixFor({ ...base, phase: 'crank', rpm: 260, load: 0 }, f).recIdle, 0, 'the starter is its own recording')
  assert.equal(idle.recSkid, 0)
  const skid = mixFor({ ...base, rpm: 2000, load: 0, squeal: .75 }, frame({ speed: 15 })).recSkid
  assert.ok(skid > .02 && skid < .04, "the recorded skid: present in a handbrake slide, well under the engine")
})

test('hybrid: the recorded engine fades smoothly to silence before its pitch freezes', () => {
  const m = createCarModel(), f = frame({ throttle: 1 })
  m.reset(f)
  let prev = mixFor(m.state, f)
  for (let rpm = ENGINE.idle + 10; rpm <= 7000; rpm += 10) {
    const mix = mixFor({ ...m.state, rpm }, f)
    assert.ok(mix.recIdle <= prev.recIdle && prev.recIdle - mix.recIdle < .025)
    assert.ok(mix.engineWithRec >= prev.engineWithRec && mix.engineWithRec - prev.engineWithRec < .01)
    if (rpm >= RECORDED_IDLE_RPM * 2.6) assert.equal(mix.recIdle, 0)
    if (mix.recIdle > 0) assert.ok(Math.abs(mix.recRate * RECORDED_IDLE_RPM - rpm) < 1e-6)
    prev = mix
  }
  const loaded = mixFor({ ...m.state, rpm: 6000 }, f)
  const coast = mixFor({ ...m.state, rpm: 6000, load: 0 }, f)
  assert.ok(loaded.burble > coast.burble && loaded.intake > coast.intake, 'exhaust and intake open on throttle')
})

test('hybrid: recordings load only after authorization, attach once, are fenced after dispose and released by it', async () => {
  const { made, Ctx } = fakeAudio()
  let clock = 0, calls = 0, resolve
  const buf = { duration: 1 }
  const manifest = { files: { idle: { loopStart: .1, loopEnd: 4.1, rpm: 950 }, skid: { loopStart: .1, loopEnd: 1.1 }, shut: {}, latch: {}, crank: {}, brakeOn: {}, brakeOff: {} } }
  const loader = () => { calls++; return new Promise(r => { resolve = r }) }
  const sound = createCarSound({ AudioContext: Ctx, now: () => clock, setInterval: () => 1, clearInterval: () => {}, recordings: loader })
  const f = frame({ speed: 0 })
  for (let i = 0; i < 5; i++) { clock += 16; f.t = clock; sound.frame(f) }
  assert.equal(calls, 0, 'nothing fetched before the gesture')
  sound.interact(); sound.interact()
  assert.equal(calls, 1)
  assert.equal(sound.inspect().recordings, 'loading')
  resolve({ manifest, buffers: Object.fromEntries(Object.keys(manifest.files).map(k => [k, buf])) })
  await new Promise(r => setTimeout(r, 0))
  assert.equal(sound.inspect().recordings, 'ready')
  f.ignition = NaN
  for (let i = 0; i < 10; i++) { clock += 16; f.t = clock; f.ignition = NaN; sound.frame(f) } // the City's start: the recorded crank
  const started = made.started
  sound.dispose()
  assert.equal(made.stopped, started, 'every source stopped, recorded loops and one-shots included')
  assert.equal(made.disconnected, made.nodes.length, 'all gains disconnected, including an interrupted recorded crank')
  // A load that lands after dispose attaches nothing.
  const late = createCarSound({ AudioContext: Ctx, now: () => clock, setInterval: () => 1, clearInterval: () => {}, recordings: loader })
  late.interact(); late.dispose()
  const nodes = made.nodes.length
  resolve({ manifest, buffers: {} })
  await new Promise(r => setTimeout(r, 0))
  assert.equal(made.nodes.length, nodes)
  assert.equal(late.inspect().recordings, 'loading')
})

test('recorded layers: small, all listed in the manifest, every source CC0 in the provenance note', () => {
  const dir = new URL('../public/sounds/graphite-993/', import.meta.url)
  const files = readdirSync(dir), manifest = JSON.parse(readFileSync(new URL('manifest.json', dir)))
  const total = files.reduce((a, f) => a + statSync(new URL(f, dir)).size, 0)
  assert.ok(total < 160 * 1024, `${total} bytes`)
  assert.deepEqual(files.filter(f => f.endsWith('.mp3')).sort(), Object.values(manifest.files).map(f => f.src).sort())
  for (const f of Object.values(manifest.files)) if (f.loopEnd) assert.ok(f.loopEnd - f.loopStart >= .8)
  const doc = readFileSync(new URL('../docs/handoffs/graphite-sound.md', import.meta.url), 'utf8')
  const prov = doc.slice(doc.indexOf('## Provenance'))
  for (const f of Object.values(manifest.files)) {
    const row = prov.split('\n').find(l => l.includes(`/sounds/${f.source}/`))
    assert.ok(row, `source ${f.source} listed`)
    assert.match(row, /CC0 1\.0/)
    assert.doesNotMatch(row, /CC[- ]BY|NC/)
  }
})
