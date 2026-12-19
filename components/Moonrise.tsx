import { useLayoutEffect } from 'react'
import { createPortal } from 'react-dom'
import dynamic from 'next/dynamic'
import styles from './Moonrise.module.css'

const ReviewCoin = process.env.NODE_ENV === 'development'
  ? dynamic(() => import('./MoonriseCoin'), { ssr: false }) : null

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

// Only the art turns. The Dock owns the stationary hit target, spring, label
// and keyboard focus. Its existing aria-expanded state holds the reveal.
export default function Moonrise({ button, canvas }: { button: HTMLButtonElement; canvas: HTMLCanvasElement }) {
  useLayoutEffect(() => {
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
  }, [button, canvas])
  const cue = ReviewCoin && new URLSearchParams(window.location.search).get('cue')
  const review = ReviewCoin && (cue === 'moonrise-2' || cue === 'chooser-a' || cue === 'chooser-b' || cue === 'chooser-c')
  return createPortal(review ? <ReviewCoin button={button} /> : <Skyline />, button)
}
