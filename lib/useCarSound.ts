import { useEffect, useRef } from 'react'
import { useSoundEnabled } from './useSound'
import { registerWorldAudio } from './worldAudioState'
import { WORLD_AUDIO_INTENT } from './world/ambience.mjs'
import { createCarSound } from './graphite-sound/car-sound.mjs'

export type CarSound = ReturnType<typeof createCarSound>
type Options = Pick<NonNullable<Parameters<typeof createCarSound>[0]>, 'mountCues'> & { startOnClick?: string }

/**
 * The 993's sound for a page (Graphite journey, Graphite City; development only). As the world
 * ambience: nothing plays before an intentional gesture inside `[data-car-audio-interaction]` (a click,
 * or a key that drives or activates) or the dock's sound toggle; the site's sound preference and the
 * page's visibility are respected; one controller (one audio graph) for the page, disposed on unmount.
 */
export function useCarSound({ mountCues, startOnClick }: Options = {}) {
  const [enabled] = useSoundEnabled()
  const sound = useRef<CarSound | null>(null)
  const latest = useRef(enabled)
  latest.current = enabled

  useEffect(() => {
    const worldAudio = registerWorldAudio()
    const s = createCarSound({ mountCues })
    sound.current = s
    if (process.env.NODE_ENV !== 'production') (window as unknown as { __carSound?: CarSound }).__carSound = s
    const sync = () => s.update({ enabled: latest.current, visible: !document.hidden })
    let locked = !!startOnClick
    const intent = () => {
      if (locked) return
      worldAudio.authorize(); s.interact(); sync()
    }
    const gesture = (event: Event) => {
      if (!event.isTrusted || !(event.target instanceof Element)) return
      if (locked) {
        if (event.type !== 'click' || !startOnClick || !event.target.closest(startOnClick)) return
        locked = false
      }
      if (event instanceof KeyboardEvent && (event.repeat || ['Tab', 'Shift', 'Control', 'Alt', 'Meta', 'Escape'].includes(event.key))) return
      if (!event.target.closest('[data-car-audio-interaction]')) return
      intent()
    }
    sync()
    document.addEventListener('click', gesture)
    document.addEventListener('keydown', gesture)
    window.addEventListener(WORLD_AUDIO_INTENT, intent)
    document.addEventListener('visibilitychange', sync)
    return () => {
      document.removeEventListener('click', gesture)
      document.removeEventListener('keydown', gesture)
      window.removeEventListener(WORLD_AUDIO_INTENT, intent)
      document.removeEventListener('visibilitychange', sync)
      worldAudio.dispose()
      s.dispose()
      const w = window as unknown as { __carSound?: CarSound }
      if (w.__carSound === s) delete w.__carSound
      sound.current = null
    }
  }, [mountCues, startOnClick])

  useEffect(() => { sound.current?.update({ enabled, visible: !document.hidden }) }, [enabled])
  return sound
}
