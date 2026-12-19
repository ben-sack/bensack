import { useLayoutEffect, type RefObject } from 'react'
import styles from './ExploreChip.module.css'

const finishes = new Map([
  ['chip-a', styles.pearl],
  ['chip-b', styles.graphite],
  ['chip-c', styles.arcade],
  ['chip-d', styles.horizon],
])

// Decorate the existing text button. Home still owns its name, disabled
// state, focus, audio gesture and click. The inert row signals a real launch.
export default function ExploreChip({ nav, cue, pressFeedback }: {
  nav: RefObject<HTMLDivElement>
  cue: string
  pressFeedback: (button: Element) => () => void
}) {
  useLayoutEffect(() => {
    const button = nav.current?.querySelector('button[data-car-audio-interaction]')
    const finish = finishes.get(cue)
    if (!button || !finish) return

    const face = document.createElement('span')
    face.className = styles.face
    face.setAttribute('aria-hidden', 'true')
    button.append(face)
    button.classList.add(styles.chip, finish)
    const release = pressFeedback(button)
    const sync = () => button.classList.toggle(styles.paused, document.hidden)
    sync()
    document.addEventListener('visibilitychange', sync)
    return () => {
      document.removeEventListener('visibilitychange', sync)
      release()
      button.classList.remove(styles.chip, finish, styles.paused)
      face.remove()
    }
  }, [nav, cue, pressFeedback])

  return null
}
