import { useEffect, useRef } from 'react'
import panel from './CoastStory.module.css'
import styles from './HomewardPrompt.module.css'

// City edges candidate: offered when the car settles in the entrance road
// ('door') or has rolled out onto the paper at another edge ('edge'). A card
// in the city's HUD language with the coast drawn in pencil: "head home" or
// "keep exploring". Visible at rest; it never takes focus from the wheel, so
// driving on simply leaves it behind. Enter heads home, Escape stays (both
// handled ahead of the stage's own Escape, which would leave at once).
export function HomewardPrompt({ shown, where, home, stay }: {
  shown: boolean; where: 'door' | 'edge' | ''; home: () => void; stay: () => void
}) {
  // Keep the last place's words through the fade-out.
  const place = useRef(where)
  if (where) place.current = where
  const edge = place.current === 'edge'
  const keys = useRef({ home, stay })
  keys.current = { home, stay }
  useEffect(() => {
    if (!shown) return
    const key = (event: KeyboardEvent) => {
      if (event.repeat || event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey) return
      if (event.code === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); keys.current.stay(); return }
      if (event.code !== 'Enter') return
      // A focused button handles its own Enter (either choice).
      if (event.target instanceof HTMLButtonElement || event.target instanceof HTMLAnchorElement) return
      event.preventDefault()
      keys.current.home()
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [shown])
  return <section className={panel.palette + ' ' + styles.prompt} data-art="departure" data-shown={shown} data-homeward=""
    role="dialog" aria-modal="false" aria-labelledby="homeward-title" aria-hidden={!shown} inert={shown ? undefined : ('' as unknown as boolean)}>
    <div className={styles.card}>
      <svg className={styles.coast} viewBox="0 0 320 44" aria-hidden="true" preserveAspectRatio="none">
        {/* The beach in pencil: the waterline, a wave, the road home. */}
        <path pathLength={1} d="M2 30c22-3 40 2 62-1s38-6 60-2 44 4 66 0 40-5 62-1 30 3 66 0" />
        <path pathLength={1} d="M30 20c10-4 18-4 26 0m120-6c9-3 17-3 24 1m60 4c8-3 15-3 21 0" />
        <path pathLength={1} d="M4 40h312" />
      </svg>
      <p className={styles.kicker}>{edge ? 'The drawing runs out' : 'The coast road'}</p>
      <h2 id="homeward-title">Head home?</h2>
      <p>{edge ? 'Past here it is only paper. The road home starts at the beach.' : 'This road runs back along the beach to where you started.'}</p>
      <div className={styles.actions}>
        <button type="button" data-primary="" onClick={home} tabIndex={shown ? 0 : -1}>
          <svg width="16" height="16" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
            <path d="M1 9.5 10 2l9 7.5-1.6 1.9L16 10.2V18h-4.5v-5.5h-3V18H4v-7.8l-1.4 1.2z" />
          </svg>
          head home <kbd>enter</kbd>
        </button>
        <button type="button" onClick={stay} tabIndex={shown ? 0 : -1}>keep exploring <kbd>esc</kbd></button>
      </div>
    </div>
  </section>
}
