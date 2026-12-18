// Graphite sound: the controller. One audio graph per page, created only inside an intentional
// gesture (as the world ambience: no sound before it), silent while the site's sound toggle is off,
// the page hidden, or the car not being played (paused, scrubbed, no frames); disposed with the page.
//
// It has no loop of its own: the page's one scheduler (the journey, or the City's loop) hands it a
// frame of the car's state after each drawn frame (`frame`); a slow watchdog only notices frames
// stopping. Seeks (a jump in the frame's time) reset the model to the new state under a brief duck.

import { createCarModel, createMix, mixFor, journeyCues } from './model.mjs'
import { createCarSynth } from './synth.mjs'
import { loadRecordings } from './recordings.mjs'

const clamp = (n, a, b) => Math.max(a, Math.min(b, n))

/**
 * @param {{ AudioContext?: typeof AudioContext, now?: () => number, setInterval?: Function, clearInterval?: Function, markers?: object | null,
 *   mountCues?: (ctx: AudioContext, synth: ReturnType<typeof createCarSynth>) => { update(active: boolean, reduced: boolean): void, dispose(): void },
 *   recordings?: false | ((ctx: BaseAudioContext, o: { signal: AbortSignal }) => Promise<any>) }} [o]
 *   `markers`: the journey's beats (enter, close) for the door's cues; null outside the journey.
 *   `recordings`: the CC0 layers' loader (default loadRecordings), started only once audio is
 *   authorized; false: the synth alone.
 */
export function createCarSound({ AudioContext: Ctor = globalThis.AudioContext ?? globalThis.webkitAudioContext,
  now = () => performance.now(), setInterval: every = globalThis.setInterval, clearInterval: stopEvery = globalThis.clearInterval, markers = null,
  recordings = loadRecordings, mountCues } = {}) {
  const model = createCarModel(), mix = createMix()
  let abort = null, recState = 'none'
  let ctx = null, synth = null, disposed = false, authorized = false, enabled = true, visible = true, fed = false, failed = false
  let lastT = NaN, lastWall = 0, ignitionAt = NaN, level = 0, watch = 0, cueMarkers = markers
  const fire = (kind, at, strength) => synth.trigger(kind, ctx.currentTime + Math.max(0, at - model.time), strength, reducedNow)
  const cue = (kind, strength) => model.cue(kind, strength)
  let reducedNow = false, cues = null, uiOnly = false

  const allowed = () => authorized && enabled && visible && fed && !!synth
  function reconcile() {
    if (disposed || !ctx) return
    cues?.update(enabled && visible && (fed || uiOnly), reducedNow)
    const want = allowed() ? mix.master : 0
    if (want === level) return
    level = want
    if (want) { try { ctx.resume()?.catch?.(() => {}) } catch {} synth.level(want, ctx.currentTime, .12) }
    else synth.level(0, ctx.currentTime, .05)
  }
  function watchdog() {
    // Frames stopped (the City paused, the tab throttled): fall silent until they come back.
    if (fed && now() - lastWall > 300) { fed = false; reconcile() }
  }
  function releaseGraph() {
    if (watch) stopEvery(watch)
    watch = 0
    abort?.abort(); abort = null
    cues?.dispose(); cues = null
    synth?.dispose(); synth = null
    try { ctx?.close()?.catch?.(() => {}) } catch {}
    ctx = null
  }
  function create() {
    if (ctx || failed || !Ctor) return
    try {
      ctx = new Ctor({ latencyHint: 'interactive' })
      synth = createCarSynth(ctx)
      synth.start()
      cues = mountCues?.(ctx, synth)
      watch = every(watchdog, 250)
      if (recordings) {
        // Lazy: fetched only now (after the gesture), decoded into this context; late results fenced.
        abort = new AbortController(); recState = 'loading'
        const mine = synth
        recordings(ctx, { signal: abort.signal }).then(r => { if (!disposed && synth === mine) recState = mine.attach(r) ? 'ready' : 'failed' })
          .catch(e => { if (!disposed) { recState = 'failed'; console.warn('car sound: recordings unavailable; synth only', e) } })
      }
    } catch (e) {
      failed = true
      releaseGraph()
      console.warn('car sound unavailable', e)
    }
  }

  const api = {
    /** An intentional gesture (a click or key on the stage, the dock's sound toggle): audio may start. */
    interact() {
      if (disposed) return
      authorized = true
      create()
      // Called synchronously inside the trusted gesture, including on Safari.
      try { ctx?.resume()?.catch?.(() => {}) } catch {}
      reconcile()
    },
    /** The site's sound toggle and the page's visibility. */
    update({ enabled: e = enabled, visible: v = visible } = {}) { enabled = !!e; visible = !!v; reconcile() },
    setMarkers(m) { cueMarkers = m },
    /**
     * A frame of the car (createFrame()): `t` its time (ms; continuous while playing), `playing`, and the
     * state. `ignition` NaN: start the engine (crank, catch) when sound first plays at rest.
     * `interactiveHold` keeps only the UI live when the car is stopped for reading.
     */
    frame(f, interactiveHold = false) {
      if (disposed) return
      const wall = now()
      reducedNow = !!f.reduced
      uiOnly = !f.playing && interactiveHold
      if (!f.playing) { fed = false; reconcile(); lastT = NaN; return }
      fed = true
      if (!synth) { lastT = f.t; lastWall = wall; return }
      // The City on its own: the key turns when the sound first plays with the car at rest.
      if (Number.isNaN(f.ignition)) {
        if (Number.isNaN(ignitionAt)) ignitionAt = f.speed < .5 && allowed() ? f.t : -Infinity
        f.ignition = (f.t - ignitionAt) / 1000
      }
      const dt = (f.t - lastT) / 1000
      if (!(dt >= 0) || dt > .25) { model.reset(f); synth.duck(ctx.currentTime, level) }
      else {
        if (cueMarkers) journeyCues(lastT, f.t, cueMarkers, cue)
        model.advance(f, dt)
      }
      lastT = f.t; lastWall = wall
      mixFor(model.state, f, mix)
      synth.apply(mix, ctx.currentTime)
      model.drain(fire)
      reconcile()
    },
    inspect() {
      const s = model.state
      return { ready: !!synth, recordings: recState, authorized, enabled, visible, fed, allowed: allowed(), level, context: ctx?.state ?? null, nodes: synth?.nodeCount ?? 0,
        rpm: Math.round(s.rpm), gear: s.gear, boost: +s.boost.toFixed(2), load: +s.load.toFixed(2), squeal: +s.squeal.toFixed(2), phase: s.phase, mix: { ...mix } }
    },
    dispose() {
      if (disposed) return
      disposed = true
      releaseGraph()
    },
  }
  return api
}

/**
 * Render a recorded run of frames offline (captures): the same model, mix and synth on an
 * OfflineAudioContext. `frames`: createFrame()-shaped records with `t` in ms, in order.
 * @returns {Promise<AudioBuffer>}
 */
export async function renderOffline({ frames, OfflineAudioContext: Ctor = globalThis.OfflineAudioContext, sampleRate = 48000, tail = .6, markers = null, level = 1, solo = null, recordings = loadRecordings }) {
  const t0 = frames[0].t, dur = (frames[frames.length - 1].t - t0) / 1000 + tail
  const ctx = new Ctor({ numberOfChannels: 2, length: Math.ceil(dur * sampleRate), sampleRate })
  const synth = createCarSynth(ctx), model = createCarModel(), mix = createMix()
  synth.start(0)
  if (recordings) synth.attach(await recordings(ctx, {}))
  model.reset(frames[0])
  let prev = frames[0].t, at = 0
  // `solo`: one layer of the mix alone (A/B reviews, e.g. 'squeal'); every other gain and one-shot silent.
  const GAINS = ['engine', 'burble', 'intake', 'whistle', 'whoosh', 'starter', 'roll', 'squeal', 'brake', 'wind', 'recIdle', 'recSkid']
  const SOLO = { squeal: ['squeal', 'recSkid'], engine: ['engine', 'burble', 'intake', 'recIdle'] }[solo] ?? [solo]
  const fire = (kind, when, strength) => solo ? 0 : synth.trigger(kind, at + Math.max(0, when - model.time), strength, !!frames[0].reduced)
  const cue = (kind, strength) => model.cue(kind, strength)
  for (const f of frames) {
    at = (f.t - t0) / 1000
    const dt = (f.t - prev) / 1000
    if (dt > 0) { if (markers) journeyCues(prev, f.t, markers, cue); model.advance(f, dt) }
    prev = f.t
    mixFor(model.state, f, mix)
    if (solo) for (const g of GAINS) if (!SOLO.includes(g)) mix[g] = 0
    if (at === 0) synth.level(mix.master * level, 0, .01)
    synth.apply(mix, at)
    model.drain(fire)
  }
  const out = await ctx.startRendering()
  synth.dispose()
  return out
}

/** 16-bit PCM WAV bytes for planar float channels (−1..1). */
export function encodeWav(channels, sampleRate) {
  const n = channels[0].length, c = channels.length, bytes = 44 + n * c * 2
  const buf = new ArrayBuffer(bytes), v = new DataView(buf)
  const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)) }
  str(0, 'RIFF'); v.setUint32(4, bytes - 8, true); str(8, 'WAVE'); str(12, 'fmt ')
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, c, true); v.setUint32(24, sampleRate, true)
  v.setUint32(28, sampleRate * c * 2, true); v.setUint16(32, c * 2, true); v.setUint16(34, 16, true)
  str(36, 'data'); v.setUint32(40, n * c * 2, true)
  let o = 44
  for (let i = 0; i < n; i++) for (let ch = 0; ch < c; ch++) { const x = clamp(channels[ch][i], -1, 1); v.setInt16(o, Math.round(x < 0 ? x * 32768 : x * 32767), true); o += 2 }
  return new Uint8Array(buf)
}
