import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createWorldAmbience } from '../lib/world/ambience.mjs'

function setup() {
  const instances = [], timers = new Map()
  let id = 1000
  class Howl {
    constructor(options) {
      this.options = options; this.status = 'unloaded'; this.value = 0
      this.plays = 0; this.pauses = 0; this.fades = []; this.unloaded = false
      instances.push(this)
    }
    load() { this.status = 'loading' }
    loaded() { this.status = 'loaded'; this.options.onload() }
    state() { return this.status }
    play(soundId) { this.plays++; return this.id = soundId ?? ++id }
    started() { this.options.onplay(this.id) }
    volume(value, soundId) {
      if (!arguments.length || value === this.id) return this.value
      this.value = value
      // Reproduce Howler's cancellation snap to expose reversal regressions.
      if (this.fadeTarget !== undefined) {
        this.value = this.fadeTarget; this.fadeTarget = undefined
      }
      return this
    }
    fade(from, to, duration) {
      this.fades.push({ from, to, duration }); this.value = from; this.fadeTarget = to
    }
    pause() { this.pauses++ }
    unload() { this.unloaded = true }
  }
  let state = { ready: true, enabled: true, paused: false, visible: true, scene: 'coastal' }
  let resumes = 0
  const audio = createWorldAmbience({ Howl, Howler: { ctx: { resume() { resumes++; return Promise.resolve() } } },
    setTimer(fn) { const key = ++id; timers.set(key, fn); return key }, clearTimer(key) { timers.delete(key) } })
  const update = patch => { state = { ...state, ...patch }; audio.update(state) }
  update({})
  const start = (index = instances.length - 1) => { const h = instances[index]; h.loaded(); h.started(); return h }
  const finishFades = () => {
    for (const h of instances) if (h.fadeTarget !== undefined) { h.value = h.fadeTarget; h.fadeTarget = undefined }
    for (const [key, fn] of [...timers]) { timers.delete(key); fn() }
  }
  return { audio, instances, timers, update, start, finishFades, get resumes() { return resumes } }
}

test('no loads on initial mount, status updates, disabled sound, or an unready world', () => {
  const s = setup()
  s.update({}); s.update({ scene: 'alpine' })
  assert.equal(s.instances.length, 0)
  s.update({ enabled: false }); s.audio.interact()
  assert.equal(s.instances.length, 0)
  s.update({ enabled: true, ready: false })
  assert.equal(s.instances.length, 0)
  s.update({ ready: true })
  assert.equal(s.instances.length, 1)
  assert.equal(s.instances[0].options.preload, false)
})

test('intent starts one looping sound; scene customization and repeated intent keep it running', () => {
  const s = setup(); s.audio.interact(); const coast = s.start()
  assert.equal(coast.options.loop, true)
  assert.equal(coast.options.volume, 0)
  for (let i = 0; i < 50; i++) { s.update({ selected: `object-${i}` }); s.audio.interact() }
  assert.equal(coast.plays, 1)
  assert.equal(coast.fades.length, 1)
  assert.equal(s.instances.length, 1)
  assert.deepEqual(coast.fades[0], { from: 0, to: .2, duration: 2200 })
})

test('crossfade waits for load and actual playback, and a scene commit does not restart it', () => {
  const s = setup(); s.audio.interact(); const coast = s.start(); s.finishFades()
  s.update({ destination: 'alpine' }); const alpine = s.instances[1]
  assert.equal(coast.fades.length, 1)
  alpine.loaded(); assert.equal(coast.fades.length, 1)
  alpine.started()
  assert.deepEqual(coast.fades.at(-1), { from: .2, to: 0, duration: 2200 })
  assert.equal(alpine.fades.at(-1).to, .2)
  s.update({ scene: 'alpine', destination: undefined })
  assert.equal(alpine.fades.length, 1)
  s.finishFades(); assert.equal(coast.value, 0); assert.equal(coast.pauses, 1)
  s.update({ destination: 'coastal' }); coast.started()
  assert.equal(s.instances.length, 2)
  assert.equal(coast.plays, 2)
  assert.equal(alpine.fades.at(-1).to, 0)
})

test('rapid reversals cancel stale fade timers and continue from the current gain', () => {
  const s = setup(); s.audio.interact(); const coast = s.start(); s.finishFades()
  s.update({ destination: 'alpine' }); const alpine = s.start()
  coast.value = .13; alpine.value = .07
  const stale = [...s.timers.values()]
  s.update({ destination: 'coastal' })
  assert.deepEqual(coast.fades.at(-1), { from: .13, to: .2, duration: 2200 })
  for (const fn of stale) fn()
  assert.equal(coast.pauses, 0)
  for (let i = 0; i < 10; i++) s.update({ destination: i % 2 ? 'coastal' : 'alpine' })
  assert.equal(s.instances.length, 2)
  s.finishFades(); assert.equal(coast.value, .2); assert.equal(alpine.value, 0)
})

test('cancelled loads never start a stale destination; failed loads retain the outgoing sound', () => {
  const s = setup(); s.audio.interact(); const coast = s.start(); s.finishFades()
  s.update({ destination: 'alpine' }); const alpine = s.instances[1]
  s.update({ destination: undefined }); alpine.loaded()
  assert.equal(alpine.plays, 0)
  s.update({ destination: 'alpine' }); alpine.options.onloaderror()
  assert.equal(coast.value, .2)
  s.update({}); assert.equal(s.instances.length, 2)
  s.audio.interact(); assert.ok(alpine.unloaded)
  assert.equal(s.instances.length, 3)
  assert.equal(s.instances.filter(h => !h.unloaded).length, 2)
  const replacement = s.instances[2]
  alpine.options.onload(); alpine.options.onplay(); alpine.options.onunlock()
  assert.equal(replacement.plays, 0)
})

for (const gate of ['enabled', 'paused', 'visible']) {
  test(`${gate} interrupts a crossfade, suppresses late play, and resumes only the latest scene`, () => {
    const s = setup(); s.audio.interact(); const coast = s.start(); s.finishFades()
    s.update({ destination: 'alpine' }); const alpine = s.start()
    s.update({ [gate]: gate === 'paused' })
    if (gate !== 'visible') {
      assert.equal(coast.fades.at(-1).duration, 250)
      assert.equal(alpine.fades.at(-1).duration, 250)
    }
    if (gate === 'visible') { assert.equal(coast.value, 0); assert.equal(alpine.value, 0) }
    s.finishFades()
    assert.equal(coast.value, 0); assert.equal(alpine.value, 0)
    alpine.started(); s.finishFades(); assert.equal(alpine.value, 0)
    s.update({ scene: 'coastal', destination: undefined, [gate]: gate !== 'paused' }); coast.started()
    assert.equal(coast.fades.at(-1).to, .2)
    assert.equal(alpine.value, 0)
  })
}

test('hiding during a mute fade pauses immediately', () => {
  const s = setup(); s.audio.interact(); const coast = s.start(); s.finishFades()
  s.update({ enabled: false }); s.update({ visible: false })
  assert.equal(coast.value, 0); assert.equal(coast.pauses, 1); assert.equal(s.timers.size, 0)
})

test('play errors retry on Howler unlock or a new intentional gesture without duplicate plays', () => {
  const s = setup(); s.audio.interact(); const coast = s.instances[0]; coast.loaded()
  coast.options.onplayerror(); s.update({}); assert.equal(coast.plays, 1)
  coast.options.onunlock(); assert.equal(coast.plays, 2)
  coast.options.onplayerror(); s.audio.interact(); assert.equal(coast.plays, 3)
  coast.started(); assert.equal(coast.fades.at(-1).to, .2)
})

test('retired/unknown scene identifiers resolve to silence without asset requests', () => {
  const s = setup(); s.update({ scene: 'meadow' }); s.audio.interact()
  for (const scene of ['missing', '__proto__', 'constructor']) s.update({ scene })
  assert.equal(s.instances.length, 0)
  s.update({ scene: 'coastal' }); const coast = s.start(); s.finishFades()
  s.update({ destination: 'meadow' }); s.finishFades()
  assert.equal(coast.value, 0); assert.equal(s.instances.length, 1)
})

test('unmount releases only owned sounds and invalidates all callbacks, including Strict Mode remount', () => {
  const s = setup(); s.audio.interact(); const coast = s.start()
  s.update({ destination: 'alpine' }); s.start()
  const callbacks = s.instances.flatMap(h => [h.options.onload, h.options.onplay, h.options.onunlock, h.options.onloaderror])
  s.audio.dispose(); assert.equal(s.timers.size, 0)
  assert.ok(s.instances.every(h => h.unloaded))
  for (const fn of callbacks) fn()
  s.audio.update({ ready: true, enabled: true, visible: true, scene: 'coastal' }); s.audio.interact()
  assert.equal(s.instances.length, 2)
  const remount = setup(); assert.equal(remount.instances.length, 0)
})
