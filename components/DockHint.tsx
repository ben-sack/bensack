import { useLayoutEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import styles from './DockHint.module.css'

function Skyline() {
  return <span className={styles.sky} aria-hidden="true">
    <span className={styles.moon} />
    <span className={styles.streak} />
    <svg viewBox="0 0 48 48" fill="none">
      <path fill="#fff9dc" d="M12 7h1v1h-1zM21 10h1v1h-1zM6 17h1v1H6zM25 5h1v1h-1z" />
      <path fill="#985598" d="M0 32V18h6v9h4v-5h6v4h6v-4h4v-4h4v7h5v-4h6v4h7v23H0Z" />
      <path fill="#443481" d="M0 48V25h8v6h5v-6h3V13h1v-3h1v3h2v12h3v7h5v-5h6v6h3V22h8v8h3v18Z" />
      <path fill="#211b53" d="M0 48V28h5v-7h6v14h3v-7h7v6h4V23h1v-2h4v2h2v17h3V28h7v6h6v14Z" />
      <path stroke="#ffb28e" strokeWidth="1.5" d="M8 24v1m0 3v2m9-14v4m0 11v2m11-8v1m0 2v2m0 4v1m10-4v2m3-9v2M15 39h5" />
      <path stroke="#78d5ff" strokeWidth="1.5" d="M8 33v2m10-14v2m2 8v2m10 4v2m8-3v1m-15 5h3" />
    </svg>
  </span>
}

function Postcard() {
  return <span className={styles.card} aria-hidden="true">
    <svg viewBox="0 0 40 32">
      <circle cx="26" cy="11" r="7" fill="#fff5ac" />
      <path fill="#9851a7" d="M0 16h3v-5h5v6h7v-3h3v4h5v-2h4v4h6v-8h4v4h3v12H0Z" />
      <path fill="#363073" d="M0 13h4v8h3v-5h4v-6h1V5h1v5h2v9h3v-3h3v6h7v-3h4v-4h4v5h4v6H0Z" />
      <path fill="#16accc" d="M0 24h40v8H0z" />
      <path stroke="#ffebad" strokeWidth="2" d="M18 25h13m-9 4h5M4 27h6" />
    </svg>
  </span>
}

function Comet() {
  return <span className={styles.comet} aria-hidden="true">
    <svg viewBox="0 0 48 48">
      <path fill="#50c6db" d="M8 37Q-2 24 8 11Q0 24 8 37Z" />
      <path fill="#7564e9" d="M4 20Q7 4 23 3L23 5.5Q10 6 4 20Z" />
      <path fill="#e764a2" d="M17 4A21 21 0 0 1 35 6L33.5 8.7Q27 4.5 17 6Z" />
      <path fill="#ff914f" d="M36 0Q37 7 44 8Q37 9 36 16Q35 9 28 8Q35 7 36 0Z" />
      <path fill="#fff4ac" d="m36 4 1 3 3 1-3 1-1 3-1-3-3-1 3-1z" />
      <circle fill="#8f5ae5" cx="24" cy="10" r="1.5" />
    </svg>
  </span>
}

const hints = {
  'dock-flip': Skyline,
  'dock-postcard': Postcard,
  'dock-comet': Comet,
}
type Cue = keyof typeof hints

export function isDockHint(cue: unknown): cue is Cue {
  return typeof cue === 'string' && Object.prototype.hasOwnProperty.call(hints, cue)
}

// Only the art turns. The Dock owns the stationary hit target, spring, label
// and keyboard focus. Its existing aria-expanded state holds the reveal.
export default function DockHint({ cue }: { cue: Cue }) {
  const [target, setTarget] = useState<HTMLButtonElement | null>(null)
  const Art = hints[cue]
  useLayoutEffect(() => {
    const button = document.querySelector<HTMLButtonElement>('#footer button[aria-label="Work"]')
    const canvas = document.querySelector('canvas[data-world-audio-interaction]')
    if (!button || !canvas) return
    setTarget(button)
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    const events = new AbortController()
    const options = { signal: events.signal }
    let first = true, hovering = false
    let timer: number | undefined

    // One pending timeout, no animation loop. Let the foreground welcome
    // finish before the first hint. A manual reveal counts as the first one.
    const sync = () => {
      window.clearTimeout(timer)
      const held = hovering || button.matches(':focus-visible') || button.getAttribute('aria-expanded') === 'true'
      if (held) first = false
      button.toggleAttribute('data-dock-reveal', reduced.matches || held)
      if (held || reduced.matches || document.hidden ||
        canvas.getAttribute('data-phase') !== 'autonomous' || canvas.getAttribute('data-editing') === 'true') return
      timer = window.setTimeout(() => {
        first = false
        button.setAttribute('data-dock-reveal', '')
        timer = window.setTimeout(sync, 2600)
      }, first ? 3200 : 20000 + Math.random() * 17000)
    }
    const observer = new MutationObserver(sync)
    observer.observe(button, { attributeFilter: ['aria-expanded'] })
    observer.observe(canvas, { attributeFilter: ['data-phase', 'data-editing'] })
    button.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') { hovering = true; sync() } }, options)
    button.addEventListener('pointerleave', () => { hovering = false; sync() }, options)
    button.addEventListener('focus', sync, options)
    button.addEventListener('blur', sync, options)
    document.addEventListener('visibilitychange', sync, options)
    reduced.addEventListener('change', sync, options)
    sync()
    return () => {
      window.clearTimeout(timer)
      observer.disconnect()
      events.abort()
      button.removeAttribute('data-dock-reveal')
    }
  }, [cue])
  return target && createPortal(<Art />, target)
}
