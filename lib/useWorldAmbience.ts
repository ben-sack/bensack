import { useEffect, useRef } from 'react'
import { useSoundEnabled } from './useSound'
import { registerWorldAudio } from './worldAudioState'
import { createWorldAmbience, WORLD_AUDIO_INTENT } from './world/ambience.mjs'
import { SCENE_TRANSITION_DURATION } from './world/environment-transition.mjs'

type AmbienceStatus = { ready?: boolean; paused?: boolean; scene?: string; destination?: string }

export function useWorldAmbience({ ready, paused, scene, destination }: AmbienceStatus) {
  const [enabled] = useSoundEnabled()
  const controller = useRef<ReturnType<typeof createWorldAmbience>>()
  const latest = useRef({ ready, paused, scene, destination, enabled })
  latest.current = { ready, paused, scene, destination, enabled }

  useEffect(() => {
    const worldAudio = registerWorldAudio()
    let audio: ReturnType<typeof createWorldAmbience> | undefined
    let disposed = false, authorized = false
    const sync = () => audio?.update({ ...latest.current, visible: !document.hidden })
    const intent = () => { authorized = true; worldAudio.authorize(); sync(); audio?.interact() }
    const worldGesture = (event: Event) => {
      if (!event.isTrusted || !(event.target instanceof Element)) return
      if (event instanceof KeyboardEvent && (event.repeat || !['Enter', ' ', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key))) return
      if (!event.target.closest('[data-world-audio-interaction]')) return
      intent()
    }
    sync()
    // Click covers touch, mouse and keyboard activation without starting on a
    // touch scroll, navigation link, pointer movement or unrelated key press.
    document.addEventListener('click', worldGesture)
    document.addEventListener('keydown', worldGesture)
    window.addEventListener(WORLD_AUDIO_INTENT, intent)
    document.addEventListener('visibilitychange', sync)
    // Reuse use-sound's asynchronous Howler chunk. No recordings are requested
    // until an intentional gesture, and audio never holds up world readiness.
    import('howler').then(({ Howl, Howler }) => {
      if (disposed) return
      audio = createWorldAmbience({ Howl, Howler, crossfadeMs: SCENE_TRANSITION_DURATION * 1000 })
      controller.current = audio
      sync()
      if (authorized) audio.interact()
    }).catch(() => {})
    return () => {
      disposed = true
      worldAudio.dispose()
      document.removeEventListener('click', worldGesture)
      document.removeEventListener('keydown', worldGesture)
      window.removeEventListener(WORLD_AUDIO_INTENT, intent)
      document.removeEventListener('visibilitychange', sync)
      controller.current = undefined
      audio?.dispose()
    }
  }, [])

  useEffect(() => {
    controller.current?.update({ ready, paused, scene, destination, enabled, visible: !document.hidden })
  }, [ready, paused, scene, destination, enabled])
}
