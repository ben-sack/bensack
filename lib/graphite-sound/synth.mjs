// Graphite sound: the 993's procedural synth (Web Audio). Built once per audio context, driven by
// mixFor() targets and the model's one-shots; works on a live AudioContext and on an
// OfflineAudioContext alike (captures render the same graph).
//
//   engine   a single crank (rpm/120 Hz) drives both banks and pulses the exhaust noise. Fixed
//            resonances colour the harmonics as the revs climb. Induction and exhaust open under load.
//   turbo    a whistle rising with boost and a whoosh; the blow-off as a swept noise burst
//   starter  a whine pulsed by the compression strokes (the approved crank's 6.7 Hz shake)
//   chassis  tyre roll, squeal (a narrow noise band and two beating tones), brakes, wind
//   one-shots blow-off, shift, handbrake ratchet and release, contact thumps, the door's latch and shut
//   space    stereo pan from the car's place in the frame; distance from its size; the style's low-pass
//   recorded (round 2, hybrid; `attach`) CC0 layers under and beside the synth once loaded: a 1972 911's
//            idle loop pitched with the revs (the synth carries the revs above it, and the turbo), a
//            skid loop for real slides, and one-shots (starter, door latch and shut, handbrake on and
//            off) that replace their synthesized versions. Until they load, the synth plays alone.
//
// Parameters move by setTargetAtTime (short time constants: no zipper noise, no clicks).

const clamp = (n, a, b) => Math.max(a, Math.min(b, n))

/** A deterministic noise buffer (2 s), shared by every noise layer at different rates. */
function noiseBuffer(ctx) {
  const n = Math.round(ctx.sampleRate * 2), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0)
  let x = 0x2f6b9a1d
  for (let i = 0; i < n; i++) { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; d[i] = ((x >>> 0) / 4294967296) * 2 - 1 }
  return buf
}
/** Six evenly spaced firings in 720° (1–6–2–4–3–5). The two exhaust banks
 * alternate. A difference in level brings out order 1.5 under order 3,
 * without detuning their common crank. Small variations colour each pulse. */
function sixWave(ctx) {
  const bank = .58, offset = .045 // quieter bank's level and phase lag in firing intervals
  const pulses = [1, bank * .94, .92, bank * 1.08, 1.06, bank]
  const H = 60, re = new Float32Array(H + 1), im = new Float32Array(H + 1)
  for (let h = 1; h <= H; h++) {
    // Sum shifted sine series. One falling spectrum per exhaust pulse.
    const rolloff = 1 / Math.max(1, h / 6) ** 1.1
    for (let i = 0; i < pulses.length; i++) {
      const phase = 2 * Math.PI * h * (i + (i % 2) * offset) / pulses.length
      re[h] -= pulses[i] * rolloff * Math.sin(phase)
      im[h] += pulses[i] * rolloff * Math.cos(phase)
    }
  }
  return ctx.createPeriodicWave(re, im)
}
function shaperCurve(n = 1024) {
  const c = new Float32Array(n)
  for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = Math.tanh(x * 1.6) / Math.tanh(1.6) }
  return c
}

/**
 * @param {BaseAudioContext} ctx
 * @param {AudioNode} [destination] defaults to ctx.destination
 */
export function createCarSynth(ctx, destination = ctx.destination) {
  const nodes = [], sources = []
  const add = n => (nodes.push(n), n)
  const gain = (v = 0) => add(new GainNode(ctx, { gain: v }))
  const filter = (type, frequency, Q = .7) => add(new BiquadFilterNode(ctx, { type, frequency, Q }))
  const osc = (type, frequency, wave) => { const o = add(new OscillatorNode(ctx, wave ? { periodicWave: wave, frequency } : { type, frequency })); sources.push(o); return o }
  const noiseBuf = noiseBuffer(ctx)
  const noise = (rate, offset) => { const s = add(new AudioBufferSourceNode(ctx, { buffer: noiseBuf, loop: true, playbackRate: rate })); s.__offset = offset; sources.push(s); return s }

  // UI can join the same master compressor without inheriting car perspective or seek fades.
  const carLevel = gain(0)
  const master = add(new DynamicsCompressorNode(ctx, { threshold: -14, knee: 10, ratio: 4, attack: .004, release: .2 }))
  carLevel.connect(master).connect(destination)
  const style = filter('lowpass', 18000, .5)
  const distance = gain(1)
  const pan = add(new StereoPannerNode(ctx, { pan: 0 }))
  const bus = gain(1)
  bus.connect(pan).connect(distance).connect(style).connect(carLevel)

  // ── engine ──
  const engineOut = gain(0), limit = gain(1)
  engineOut.connect(limit).connect(bus)
  const cycle = osc('sine', 7, sixWave(ctx))
  const pre = gain(1), shaper = add(new WaveShaperNode(ctx, { curve: shaperCurve(), oversample: '2x' }))
  // Small combustion variations in pitch and drive shared by all orders.
  const ripple = filter('bandpass', 32, .8)
  noise(.93, .24).connect(ripple)
  ripple.connect(gain(190)).connect(cycle.detune)
  ripple.connect(gain(3)).connect(pre.gain)
  const dc = filter('highpass', 26, 0), tone = filter('lowpass', 600, .9)
  const body = filter('peaking', 175, 1.1); body.gain.value = 3
  const pipe = filter('peaking', 640, 1.35); pipe.gain.value = 3.5
  cycle.connect(pre).connect(shaper).connect(dc).connect(tone).connect(body).connect(pipe).connect(engineOut)
  // the rev limiter: a square chop on the engine (depth 0 = none)
  const limLfo = osc('square', 18), limDepth = gain(0)
  limLfo.connect(limDepth).connect(limit.gain)
  // exhaust burble: noise band pulsed at the firing rate
  const burbleNoise = noise(1, 0), burbleBand = filter('bandpass', 140, 1.1), burblePulse = gain(0), burbleOut = gain(0)
  const fireDepth = gain(.5)
  cycle.connect(fireDepth).connect(burblePulse.gain)
  burbleNoise.connect(burbleBand).connect(burblePulse).connect(burbleOut).connect(bus)
  burblePulse.gain.value = .5
  // induction
  const intakeNoise = noise(.73, .41), intakeBand = filter('bandpass', 1500, 1.4), intakeOut = gain(0)
  intakeNoise.connect(intakeBand).connect(intakeOut).connect(bus)
  // turbo whistle and whoosh
  const whistle = osc('sine', 3000), whistleOut = gain(0)
  const whistle2 = osc('sine', 4500), whistle2Out = gain(.35)
  whistle.connect(whistleOut).connect(bus); whistle2.connect(whistle2Out).connect(whistleOut)
  const whooshNoise = noise(1.31, .77), whooshBand = filter('bandpass', 4200, 3), whooshOut = gain(0)
  whooshNoise.connect(whooshBand).connect(whooshOut).connect(bus)
  // starter: a whine pulsed by the compression strokes
  const starter = osc('sawtooth', 160), starterBand = filter('bandpass', 900, 1.5), starterPulse = gain(.55), starterOut = gain(0)
  const chug = osc('sine', 42 / (2 * Math.PI)), chugDepth = gain(.45)
  chug.connect(chugDepth).connect(starterPulse.gain)
  starter.connect(starterBand).connect(starterPulse).connect(starterOut).connect(bus)

  // ── chassis ──
  const rollNoise = noise(.61, .13), rollLow = filter('lowpass', 300, .6), rollOut = gain(0)
  rollNoise.connect(rollLow).connect(rollOut).connect(bus)
  // softer than round 1: a wider band, sine tones well under the noise (round 2)
  const squealNoise = noise(.89, .29), squealBand = filter('bandpass', 1000, 8), squealOut = gain(0)
  const squealToneA = osc('sine', 1000), squealToneB = osc('sine', 1013), squealTones = gain(.012)
  const vibrato = osc('sine', 6.3), vibDepth = gain(22)
  vibrato.connect(vibDepth); vibDepth.connect(squealToneA.frequency); vibDepth.connect(squealToneB.frequency)
  squealNoise.connect(squealBand).connect(squealOut)
  squealToneA.connect(squealTones); squealToneB.connect(squealTones); squealTones.connect(squealOut)
  squealOut.connect(bus)
  const brakeNoise = noise(.53, .61), brakeBand = filter('bandpass', 320, .9), brakeOut = gain(0)
  brakeNoise.connect(brakeBand).connect(brakeOut).connect(bus)
  const windNoise = noise(1.07, .91), windBand = filter('bandpass', 600, .55), windOut = gain(0)
  windNoise.connect(windBand).connect(windOut).connect(bus)

  // ── one-shots: fixed voices, retriggered by automation (nothing is created per event) ──
  const blowNoise = noise(1.17, .5), blowBand = filter('bandpass', 2500, 2.2), blowOut = gain(0)
  blowNoise.connect(blowBand).connect(blowOut).connect(bus)
  const clickNoise = noise(1.5, .21), clickHigh = filter('highpass', 2600, .7), clickOut = gain(0)
  clickNoise.connect(clickHigh).connect(clickOut).connect(bus)
  const thump = osc('sine', 58), thumpOut = gain(0)
  const thumpNoise = noise(.4, .33), thumpLow = filter('lowpass', 420, .7), thumpNoiseOut = gain(0)
  thump.connect(thumpOut).connect(bus); thumpNoise.connect(thumpLow).connect(thumpNoiseOut).connect(bus)

  // ── recorded layers (attach): created once when the recordings arrive ──
  let rec = null
  const shots = new Map()
  function attach({ manifest, buffers }) {
    if (rec || !started) return false
    const loop = (name, lowpass) => {
      const f = manifest.files[name], b = buffers[name]
      if (!f || !b) return null
      const src = add(new AudioBufferSourceNode(ctx, { buffer: b, loop: true, loopStart: f.loopStart, loopEnd: f.loopEnd }))
      const lp = filter('lowpass', lowpass, .6), g = gain(0)
      // The four-second idle has a repeating swell around 315–470 Hz.
      // Follow the sample's pitch, leaving the low engine note intact.
      const dip = name === 'idle' ? filter('peaking', 350, 1.8) : null
      if (dip) { dip.gain.value = -8; src.connect(dip).connect(lp) }
      else src.connect(lp)
      lp.connect(g).connect(bus)
      sources.push(src); src.start(ctx.currentTime, f.loopStart)
      return { src, lp, g, dip }
    }
    rec = { idle: loop('idle', 2000), skid: loop('skid', 9000), buffers }
    return true
  }
  // A recorded one-shot: a short-lived source per event (events are rare: never per frame), released on end.
  function shot(name, at, level) {
    const b = rec?.buffers[name]
    if (!b || !level) return false
    const src = new AudioBufferSourceNode(ctx, { buffer: b }), g = new GainNode(ctx, { gain: level })
    src.connect(g).connect(bus); shots.set(src, g)
    src.onended = () => { shots.delete(src); try { src.disconnect(); g.disconnect() } catch {} }
    src.start(Math.max(at, ctx.currentTime))
    return true
  }

  const k = .03 // default smoothing time constant (s)
  const set = (p, v, at, tc = k) => p.setTargetAtTime(v, at, tc)
  let started = false
  function start(at = ctx.currentTime) {
    if (started) return
    started = true
    for (const s of sources) s.start(at, s.__offset ?? 0)
  }
  /** Move every continuous layer toward the mix (createMix/mixFor) from time `at`. */
  function apply(m, at) {
    set(cycle.frequency, m.cycleHz, at, .012)
    set(engineOut.gain, rec?.idle ? m.engine * m.engineWithRec : m.engine, at, .04); set(tone.frequency, m.engineCut, at, .03); set(pre.gain, m.drive, at, .03)
    set(limit.gain, 1 - m.limiter * .5, at, .01); set(limDepth.gain, m.limiter * .5, at, .01)
    set(burbleBand.frequency, m.burbleHz, at, .03); set(burbleOut.gain, m.burble, at, .05)
    set(intakeOut.gain, m.intake, at, .03); set(intakeBand.frequency, m.intakeHz, at, .03)
    set(whistle.frequency, m.whistleHz, at, .08); set(whistle2.frequency, m.whistleHz * 1.51, at, .08); set(whistleOut.gain, m.whistle, at, .06)
    set(whooshOut.gain, m.whoosh, at, .06)
    set(starterOut.gain, rec ? m.starter * .3 : m.starter, at, .02); set(starter.frequency, m.starterHz, at, .05)
    set(rollOut.gain, m.roll, at, .05); set(rollLow.frequency, m.rollCut, at, .05)
    set(squealOut.gain, rec?.skid ? m.squeal * .3 : m.squeal, at, .04); set(squealBand.frequency, m.squealHz, at, .05)
    set(squealToneA.frequency, m.squealHz * .93, at, .05); set(squealToneB.frequency, m.squealHz * .945, at, .05)
    set(brakeOut.gain, m.brake, at, .05)
    set(windOut.gain, m.wind, at, .08); set(windBand.frequency, m.windHz, at, .08)
    if (rec?.idle) {
      set(rec.idle.g.gain, m.recIdle, at, .05); set(rec.idle.src.playbackRate, m.recRate, at, .015)
      set(rec.idle.dip.frequency, 350 * m.recRate, at, .015); set(rec.idle.lp.frequency, m.recCut, at, .03)
    }
    if (rec?.skid) { set(rec.skid.g.gain, m.recSkid, at, .04); set(rec.skid.src.playbackRate, m.recSkidRate, at, .1) }
    set(pan.pan, m.pan, at, .06); set(distance.gain, m.distance, at, .08); set(style.frequency, m.cutoff, at, .25)
  }
  function env(p, at, peak, attack, decay) {
    p.cancelScheduledValues(at); p.setValueAtTime(p.value > 1e-4 && at <= ctx.currentTime ? p.value : 0, at)
    p.linearRampToValueAtTime(peak, at + attack); p.setTargetAtTime(0, at + attack, decay / 3)
  }
  /** A one-shot at time `at` (s, context time). */
  function trigger(kind, at, strength = 1, reduced = false) {
    const s = clamp(strength, 0, 1) * (reduced ? .5 : 1)
    if (rec) {
      // Recorded where we have them; the synthesized version only if the recording is missing.
      if (kind === 'crank') { shot('crank', at, .45 * s); return }
      if (kind === 'door' && shot('shut', at, .5 * s)) return
      if (kind === 'latch' && shot('latch', at, .4 * s)) return
      if (kind === 'ratchet' && shot('brakeOn', at, .35 * s)) return
      if (kind === 'release' && shot('brakeOff', at, .3 * s)) return
    }
    if (kind === 'crank') return // the synth's starter carries the crank
    if (kind === 'blowoff') {
      env(blowOut.gain, at, .09 * s, .012, .38)
      blowBand.frequency.cancelScheduledValues(at); blowBand.frequency.setValueAtTime(3000, at); blowBand.frequency.exponentialRampToValueAtTime(900, at + .35)
    } else if (kind === 'ratchet') {
      // the lever's pawl over four teeth
      clickOut.gain.cancelScheduledValues(at)
      for (let i = 0; i < 4; i++) { const t = at + i * .032; clickOut.gain.setValueAtTime(.05 * s, t); clickOut.gain.setTargetAtTime(0, t + .002, .004) }
    } else if (kind === 'release' || kind === 'latch') env(clickOut.gain, at, (kind === 'latch' ? .07 : .04) * s, .002, .03)
    else if (kind === 'shift') env(clickOut.gain, at, .012 * s, .003, .02)
    else if (kind === 'thump' || kind === 'door') {
      const d = kind === 'door'
      env(thumpOut.gain, at, (d ? .22 : .3) * s, .004, d ? .22 : .18)
      thump.frequency.cancelScheduledValues(at); thump.frequency.setValueAtTime(d ? 75 : 62, at); thump.frequency.exponentialRampToValueAtTime(d ? 48 : 40, at + .2)
      env(thumpNoiseOut.gain, at, (d ? .16 : .12) * s, .003, d ? .12 : .1)
      if (d) env(clickOut.gain, at + .004, .035 * s, .002, .025) // the latch catching
    } else if (kind === 'catch') env(thumpOut.gain, at, .08 * s, .01, .25)
  }
  /** The car level (0 = silent), reached with time constant `tc` from `at`. */
  function level(v, at, tc = .08) { carLevel.gain.cancelScheduledValues(at); carLevel.gain.setTargetAtTime(v, at, tc) }
  /** A brief duck and return (a seek: the jump in state is not heard as a click). */
  function duck(at, v) { carLevel.gain.cancelScheduledValues(at); carLevel.gain.setTargetAtTime(0, at, .008); carLevel.gain.setTargetAtTime(v, at + .04, .06) }

  return {
    start, apply, trigger, level, duck, attach,
    master, carGain: bus.gain,
    get recorded() { return !!rec },
    get nodeCount() { return nodes.length },
    dispose() {
      for (const [s, g] of shots) { try { s.onended = null; s.stop(); s.disconnect(); g.disconnect() } catch {} }
      shots.clear(); rec = null
      for (const s of sources) { try { s.stop() } catch {} }
      for (const n of nodes) { try { n.disconnect() } catch {} }
      nodes.length = 0; sources.length = 0
    },
  }
}
