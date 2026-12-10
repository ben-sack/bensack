// Independent of the renderer and React. Only these two scenes own recordings.
const TRACKS = {
  coastal: { src: '/sounds/ambience/coastal.mp3', volume: .20 },
  alpine: { src: '/sounds/ambience/alpine.mp3', volume: .20 },
}
export const WORLD_AUDIO_INTENT = 'world-audio-intent'

export function createWorldAmbience({ Howl, Howler, crossfadeMs = 2200,
  setTimer = setTimeout, clearTimer = clearTimeout }) {
  const tracks = new Map()
  let state = {}, authorized = false, disposed = false
  const allowed = () => authorized && state.ready && state.enabled && !state.paused && state.visible
  const destination = () => {
    const scene = state.destination || state.scene
    return Object.hasOwn(TRACKS, scene) ? scene : null
  }
  const current = entry => !disposed && tracks.get(entry.scene) === entry
  function cancelFade(entry) {
    clearTimer(entry.timer)
    entry.timer = undefined
    // Setting the current gain also cancels Howler's in-progress fade.
    if (entry.id !== undefined) {
      const volume = entry.howl.volume(entry.id)
      // Howler snaps to the old target when cancelling; restore the gain
      // captured before cancellation so reversing a fade stays continuous.
      entry.howl.volume(volume, entry.id)
      entry.howl.volume(volume, entry.id)
    }
    entry.gain = undefined
    entry.duration = undefined
  }
  function pause(entry) {
    cancelFade(entry)
    if (entry.id !== undefined) {
      entry.howl.volume(0, entry.id)
      entry.howl.pause(entry.id)
    }
    entry.playing = entry.pending = false
  }
  function gain(entry, target, duration) {
    if (!target && !duration) { pause(entry); return }
    if (entry.gain === target && entry.duration === duration) return
    cancelFade(entry)
    entry.gain = target
    entry.duration = duration
    if (!entry.playing || !duration) {
      if (!target) pause(entry)
      return
    }
    entry.howl.fade(entry.howl.volume(entry.id), target, duration, entry.id)
    if (!target) entry.timer = setTimer(() => {
      if (current(entry) && entry.gain === 0) pause(entry)
    }, duration)
  }
  function reconcile() {
    if (disposed) return
    const scene = allowed() ? destination() : null
    if (!scene) {
      for (const entry of tracks.values()) gain(entry, 0, state.visible ? 250 : 0)
      return
    }
    let incoming = tracks.get(scene)
    if (!incoming) {
      // At most one Howl per environment, including rapid reversals.
      incoming = { scene, playing: false, pending: false, blocked: false, failed: false }
      tracks.set(scene, incoming)
      const entry = incoming
      try {
        entry.howl = new Howl({ src: [TRACKS[scene].src], loop: true, volume: 0,
          preload: false, pool: 1,
          onload: () => { if (current(entry)) reconcile() },
          onplay: () => {
            if (!current(entry)) return
            entry.pending = false; entry.playing = true
            reconcile()
          },
          onloaderror: () => {
            if (!current(entry)) return
            entry.failed = true
            pause(entry)
          },
          onplayerror: () => {
            if (!current(entry)) return
            entry.blocked = true
            pause(entry)
          },
          onunlock: () => {
            if (!current(entry)) return
            entry.blocked = false
            reconcile()
          },
        })
        entry.howl.load()
      } catch {
        // Audio must never affect initialization or navigation.
        entry.howl?.unload()
        tracks.delete(scene)
        return
      }
    }
    if (incoming.failed || incoming.blocked || incoming.howl.state() !== 'loaded') return
    if (!incoming.playing) {
      if (!incoming.pending) {
        incoming.pending = true
        try {
          incoming.id = incoming.howl.play(incoming.id)
          if (incoming.id == null) { incoming.pending = false; incoming.blocked = true }
        } catch { incoming.pending = false; incoming.blocked = true }
      }
      // Keep the outgoing bed until the incoming sound has actually started.
      return
    }
    gain(incoming, TRACKS[scene].volume, crossfadeMs)
    for (const entry of tracks.values()) if (entry !== incoming) gain(entry, 0, crossfadeMs)
  }
  return {
    update(next) { state = next; reconcile() },
    interact() {
      if (disposed) return
      authorized = true
      // Retry failed loads only on a fresh intentional interaction.
      for (const entry of tracks.values()) {
        entry.blocked = false
        if (entry.failed) { entry.howl.unload(); tracks.delete(entry.scene) }
      }
      reconcile()
      // Called synchronously inside a trusted gesture, including on Safari.
      try { Howler.ctx?.resume()?.catch(() => {}) } catch {}
    },
    dispose() {
      disposed = true
      for (const entry of tracks.values()) {
        clearTimer(entry.timer)
        entry.howl.unload()
      }
      tracks.clear()
    },
  }
}
