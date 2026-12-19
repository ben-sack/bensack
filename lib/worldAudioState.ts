import { useSyncExternalStore } from 'react'
import { playbackSession } from './audio-session.mjs'

// The saved sound preference and the world's per-visit playback permission are
// separate. The dock shows off until this visit has an intentional audio gesture.
const outsideWorld = { mounted: false, authorized: false }
let snapshot = outsideWorld
let owner: symbol | undefined
const listeners = new Set<() => void>()
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
function publish(next: typeof snapshot) {
  if (snapshot.mounted === next.mounted && snapshot.authorized === next.authorized) return
  snapshot = next
  listeners.forEach(listener => listener())
}

export function registerWorldAudio() {
  const token = Symbol('world audio')
  playbackSession.dispose()
  owner = token
  publish({ mounted: true, authorized: false })
  return {
    authorize() {
      if (owner !== token) return
      playbackSession.authorize()
      publish({ mounted: true, authorized: true })
    },
    dispose() {
      if (owner !== token) return
      playbackSession.dispose()
      owner = undefined
      publish(outsideWorld)
    },
  }
}

export function useWorldAudioState() {
  return useSyncExternalStore(subscribe, () => snapshot, () => outsideWorld)
}
