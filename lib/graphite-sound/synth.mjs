// Graphite sound: the 993's procedural synth (Web Audio). Built once per audio context, driven by
// mixFor() targets and the model's one-shots; works on a live AudioContext and on an
// OfflineAudioContext alike (captures render the same graph). No recordings, no downloads.
//
//   engine   one oscillator per layer on the engine's cycle (rpm/120 Hz) with a flat-six's harmonic
//            spectrum (the firing order, 6 per cycle, strongest; the uneven orders between give the
//            burble), saturated harder with load and low-passed brighter with revs and load; an exhaust
//            burble (noise pulsed at the firing rate) for idle and the overrun; induction noise
//   turbo    a whistle rising with boost and a whoosh; the blow-off as a swept noise burst
//   starter  a whine pulsed by the compression strokes (the approved crank's 6.7 Hz shake)
//   chassis  tyre roll, squeal (a narrow noise band and two beating tones), brakes, wind
//   one-shots blow-off, shift, handbrake ratchet and release, contact thumps, the door's latch and shut
//   space    stereo pan from the car's place in the frame; distance from its size; the style's low-pass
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
/** The flat-six's cycle spectrum: the firing order (6) and its multiples, the odd orders between. */
function sixWave(ctx, bright) {
  const H = 60, re = new Float32Array(H + 1), im = new Float32Array(H + 1)
  for (let h = 1; h <= H; h++) {
    const order = h / 6, onFire = h % 6 === 0
    const a = onFire ? 1 / order ** (bright ? .7 : 1.1) : (h % 3 === 0 ? .32 : .14) / (1 + Math.abs(h - 6 * Math.round(h / 6))) / Math.max(1, order) ** .6
    const ph = (h * 2.399) % (Math.PI * 2) // fixed, irregular phases: a pulse, not a buzz
    re[h] = a * Math.cos(ph); im[h] = a * Math.sin(ph)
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

  // ── output: master → compressor → destination; the car bus → pan → distance → style low-pass ──
  const master = gain(0)
  const comp = add(new DynamicsCompressorNode(ctx, { threshold: -14, knee: 10, ratio: 4, attack: .004, release: .2 }))
  master.connect(comp).connect(destination)
  const style = filter('lowpass', 18000, .5)
  const distance = gain(1)
  const pan = add(new StereoPannerNode(ctx, { pan: 0 }))
  const bus = gain(1)
  bus.connect(pan).connect(distance).connect(style).connect(master)

  // ── engine ──
  const engineOut = gain(0), limit = gain(1)
  engineOut.connect(limit).connect(bus)
  const cycleA = osc('sine', 7, sixWave(ctx, false)), cycleB = osc('sine', 7, sixWave(ctx, true))
  const pre = gain(1), shaper = add(new WaveShaperNode(ctx, { curve: shaperCurve(), oversample: '2x' }))
  const tone = filter('lowpass', 600, .9), body = filter('peaking', 180, 1.2); body.gain.value = 5
  const mixA = gain(.75), mixB = gain(.35)
  cycleA.connect(mixA).connect(pre); cycleB.connect(mixB).connect(pre)
  pre.connect(shaper).connect(tone).connect(body).connect(engineOut)
  // the rev limiter: a square chop on the engine (depth 0 = none)
  const limLfo = osc('square', 18), limDepth = gain(0)
  limLfo.connect(limDepth).connect(limit.gain)
  // exhaust burble: noise band pulsed at the firing rate
  const burbleNoise = noise(1, 0), burbleBand = filter('bandpass', 140, 1.1), burblePulse = gain(0), burbleOut = gain(0)
  const fireLfo = osc('sawtooth', 21), fireDepth = gain(.5)
  fireLfo.connect(fireDepth).connect(burblePulse.gain)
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
  const squealNoise = noise(.89, .29), squealBand = filter('bandpass', 1100, 16), squealOut = gain(0)
  const squealToneA = osc('triangle', 1000), squealToneB = osc('triangle', 1013), squealTones = gain(.035)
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
    set(cycleA.frequency, m.cycleHz, at, .012); set(cycleB.frequency, m.cycleHz * 1.0015, at, .012) // a hair sharp: never one oscillator
    set(engineOut.gain, m.engine, at, .04); set(tone.frequency, m.engineCut, at, .03); set(pre.gain, m.drive, at, .03)
    set(limit.gain, 1 - m.limiter * .5, at, .01); set(limDepth.gain, m.limiter * .5, at, .01)
    set(fireLfo.frequency, m.burbleHz / 1.5, at, .012); set(burbleBand.frequency, m.burbleHz, at, .03); set(burbleOut.gain, m.burble, at, .05)
    set(intakeOut.gain, m.intake, at, .03); set(intakeBand.frequency, m.intakeHz, at, .03)
    set(whistle.frequency, m.whistleHz, at, .08); set(whistle2.frequency, m.whistleHz * 1.51, at, .08); set(whistleOut.gain, m.whistle, at, .06)
    set(whooshOut.gain, m.whoosh, at, .06)
    set(starterOut.gain, m.starter, at, .02); set(starter.frequency, m.starterHz, at, .05)
    set(rollOut.gain, m.roll, at, .05); set(rollLow.frequency, m.rollCut, at, .05)
    set(squealOut.gain, m.squeal, at, .03); set(squealBand.frequency, m.squealHz, at, .05)
    set(squealToneA.frequency, m.squealHz * .93, at, .05); set(squealToneB.frequency, m.squealHz * .945, at, .05)
    set(brakeOut.gain, m.brake, at, .05)
    set(windOut.gain, m.wind, at, .08); set(windBand.frequency, m.windHz, at, .08)
    set(pan.pan, m.pan, at, .06); set(distance.gain, m.distance, at, .08); set(style.frequency, m.cutoff, at, .25)
  }
  function env(p, at, peak, attack, decay) {
    p.cancelScheduledValues(at); p.setValueAtTime(p.value > 1e-4 && at <= ctx.currentTime ? p.value : 0, at)
    p.linearRampToValueAtTime(peak, at + attack); p.setTargetAtTime(0, at + attack, decay / 3)
  }
  /** A one-shot at time `at` (s, context time). */
  function trigger(kind, at, strength = 1, reduced = false) {
    const s = clamp(strength, 0, 1) * (reduced ? .5 : 1)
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
  /** The master level (0 = silent), reached with time constant `tc` from `at`. */
  function level(v, at, tc = .08) { master.gain.cancelScheduledValues(at); master.gain.setTargetAtTime(v, at, tc) }
  /** A brief duck and return (a seek: the jump in state is not heard as a click). */
  function duck(at, v) { master.gain.cancelScheduledValues(at); master.gain.setTargetAtTime(0, at, .008); master.gain.setTargetAtTime(v, at + .04, .06) }

  return {
    start, apply, trigger, level, duck,
    get nodeCount() { return nodes.length },
    dispose() {
      for (const s of sources) { try { s.stop() } catch {} }
      for (const n of nodes) { try { n.disconnect() } catch {} }
      nodes.length = 0; sources.length = 0
    },
  }
}
