// Mono one-shots, made once on authorization. No downloads, timers or per-frame synthesis.
const RATE = 24000
const LEVEL = .043
const DUCK_DB = 3
const tau = 2 * Math.PI

function strike(t, decay) {
  return t < 0 ? 0 : (1 - Math.exp(-t / .0016)) * Math.exp(-t / decay)
}

export function cardBuffer(ctx, paper, open, reduced) {
  const duration = reduced ? (open ? .1 : .09) : (open ? .335 : .165)
  // CoastStory's overshoot at 64%, return tick at 28%. Lead the compressor
  // look-ahead and the little attack. Reduced motion has only a short fade.
  const hit = reduced ? .012 : duration * (open ? .64 : .28) - .009
  const buffer = ctx.createBuffer(1, Math.round(RATE * duration), RATE)
  const data = buffer.getChannelData(0)
  let seed = open ? 1384 : 9287, low = 0, high = 0, grain = 0
  for (let i = 0; i < data.length; i++) {
    const t = i / RATE, x = t - hit, u = t / duration
    const progress = open ? u : 1 - u
    seed = Math.imul(seed, 1664525) + 1013904223 | 0
    const noise = seed / 2147483648
    // Subtract two smoothed copies to sweep a band of air across the flip.
    high += (.25 + .43 * progress) * (noise - high)
    low += (.06 + .14 * progress) * (high - low)
    const air = high - low
    const sweep = reduced ? 0 : Math.sin(Math.PI * u) ** 2
    const tap = strike(x, open ? .041 : .024)
    let sample
    if (paper) {
      // Dry, granular folds and a pair of short, uneven resonances at the corner snap.
      if (i % 67 === 0) grain = noise * noise
      const folds = sweep * (.56 + 1.25 * grain) + 1.55 * strike(x, .012)
      const body = tau * x * (open ? 526 : 382)
      sample = air * folds + tap * (.74 * Math.sin(body) + .29 * Math.sin(2.34 * body))
    } else {
      // A soft D5 pickup resolving to A5, with a little glass above the note.
      const note = tau * x * (open ? 880 : 587.33)
      const pop = note + 1.7 * (Math.exp(-Math.max(0, x) / .004) - 1)
      const pickup = open && !reduced ? .34 * strike(t - .008, .034) * Math.sin(tau * 587.33 * t) : 0
      sample = .56 * air * sweep + pickup + tap * (Math.sin(pop) + .23 * Math.sin(2.01 * note))
    }
    const fade = Math.min(1, (data.length - 1 - i) / (RATE * .012))
    data[i] = sample * fade * LEVEL * (open ? 1 : .63) * (reduced ? .7 : 1)
  }
  return buffer
}

// The offline review schedules these same buffers and gain targets on the tour clock.
export function createCardPlayer(ctx, { master, carGain }, variant) {
  const buffers = [false, true].map(reduced =>
    [false, true].map(open => cardBuffer(ctx, variant === 'paper', open, reduced)))
  const voices = new Set()
  let current
  function release(voice) {
    voice.src.onended = null
    voice.src.disconnect()
    voice.gain.disconnect()
    voices.delete(voice)
    if (current === voice) current = null
  }
  function cut(at) {
    if (current && current.end > at) {
      current.gain.gain.setTargetAtTime(0, at, .0008)
      current.src.stop(at + .005)
    }
    current = null
    carGain.cancelScheduledValues(at)
  }
  return {
    play(open, reduced, at = ctx.currentTime) {
      cut(at)
      const buffer = buffers[+reduced][+open]
      const src = new AudioBufferSourceNode(ctx, { buffer })
      const gain = new GainNode(ctx)
      const voice = { src, gain, end: at + buffer.duration }
      src.connect(gain).connect(master)
      src.onended = () => release(voice)
      voices.add(voice)
      current = voice
      src.start(at)
      // The whole car including its wind, independent of seeks and distance.
      carGain.setTargetAtTime(10 ** (-DUCK_DB / 20), at, .008)
      carGain.setTargetAtTime(1, at + buffer.duration * .72, .1)
    },
    mute() {
      cut(ctx.currentTime)
      carGain.setTargetAtTime(1, ctx.currentTime, .012)
    },
    dispose() {
      for (const voice of voices) {
        voice.src.stop()
        release(voice)
      }
    },
  }
}

export function mountCardCues(ctx, synth, target = window) {
  const variant = new URLSearchParams(target.location.search).get('cardSound') ?? 'chime'
  if (variant === 'off') return { update() {}, dispose() {} }
  const player = createCardPlayer(ctx, synth, variant)
  let active = false, reduced = false, pending = 0
  function card({ detail }) {
    if (!active || typeof detail?.open !== 'boolean') return
    // A direct swap emits close then open synchronously. Give the new card the voice.
    const id = ++pending
    queueMicrotask(() => { if (id === pending) player.play(detail.open, reduced) })
  }
  target.addEventListener('anime-city:card', card)
  return {
    update(enabled, quiet) {
      if (active && !enabled) { pending++; player.mute() }
      active = enabled
      reduced = quiet
    },
    dispose() {
      target.removeEventListener('anime-city:card', card)
      pending++
      player.dispose()
    },
  }
}
