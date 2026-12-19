import { useEffect, useRef, type ComponentPropsWithoutRef } from 'react'
import { useChromeHidden } from '../lib/uiChrome'
import styles from './ExploreChip.module.css'

// Give the compositor the timeline on contact, before Explore can occupy
// the main thread. Keep it running across pointerup → click, including the
// implicit capture loss on touch. Only a real click makes the row inert.
function bindCity(button: HTMLButtonElement) {
  const events = new AbortController()
  const options = { signal: events.signal }
  const desktop = window.matchMedia('(hover: hover) and (pointer: fine)')
  let hovering = false
  let retreat: number | undefined
  const preview = () => {
    window.clearTimeout(retreat)
    if (!desktop.matches || button.disabled || button.parentElement?.inert) {
      button.removeAttribute('data-preview')
    } else if (hovering || button.matches(':focus-visible')) {
      button.dataset.preview = 'open'
    } else if (button.hasAttribute('data-preview')) {
      // Keep the buildings on their timeline until the sky slides out.
      // Re-entry reverses just the slide, even midway through construction.
      button.dataset.preview = 'closing'
      retreat = window.setTimeout(() => button.removeAttribute('data-preview'), 190)
    }
  }
  button.addEventListener('pointerenter', event => {
    if (event.pointerType === 'touch' || event.buttons || !desktop.matches) return
    hovering = true
    preview()
  }, options)
  button.addEventListener('pointerleave', event => {
    if (event.pointerType === 'touch') return
    hovering = false
    preview()
  }, options)
  button.addEventListener('focus', preview, options)
  button.addEventListener('blur', preview, options)
  desktop.addEventListener('change', () => { hovering = false; preview() }, options)

  let release: number | undefined
  const cancel = () => {
    window.clearTimeout(release)
    release = undefined
    button.removeAttribute('data-held')
  }
  button.addEventListener('pointerdown', event => {
    if (event.isPrimary && event.button === 0 && !button.disabled) {
      window.clearTimeout(release)
      release = undefined
      button.setAttribute('data-held', '')
    }
  }, options)
  button.addEventListener('pointerup', event => {
    // Also reset if the browser suppresses the click after pointerup.
    if (event.isPrimary && button.hasAttribute('data-held')) release = window.setTimeout(cancel, 350)
  }, options)
  const leave = () => { if (release === undefined) cancel() }
  button.addEventListener('pointerleave', leave, options)
  button.addEventListener('lostpointercapture', leave, options)
  button.addEventListener('pointercancel', cancel, options)
  window.addEventListener('blur', cancel, options)
  return () => {
    events.abort()
    cancel()
    window.clearTimeout(retreat)
    button.removeAttribute('data-preview')
  }
}

// The label and every part of the skyline are present on Home before
// contact. The real text remains the button's name throughout the build.
export default function ExploreChip({ active, ...props }: ComponentPropsWithoutRef<'button'> & { active: boolean }) {
  const ref = useRef<HTMLButtonElement>(null)
  const hidden = useChromeHidden()

  useEffect(() => {
    const button = ref.current
    if (active && button && !props.disabled) return bindCity(button)
  }, [active, props.disabled])

  // Retained Home, hidden tabs and the coast all pause the miniature.
  // Keep the timeline mounted through the fade of Home's intro.
  useEffect(() => {
    const button = ref.current
    if (!button) return
    const sync = () => button.classList.toggle(styles.paused, document.hidden || hidden || !active)
    sync()
    document.addEventListener('visibilitychange', sync)
    return () => document.removeEventListener('visibilitychange', sync)
  }, [active, hidden])

  return <button {...props} ref={ref} className={styles.cityKey}>
    <span className={styles.face}>
      <span className={styles.word}>explore</span>
      <span className={styles.sky} aria-hidden="true">
        <span className={styles.night} />
        <span className={styles.moon} />
        <span className={styles.west} />
        <span className={styles.east} />
        <span className={styles.spire} />
        <span className={styles.harbour} />
        <span className={styles.roofs} />
        <span className={styles.lamps} />
        <span className={styles.windows} />
        <span className={styles.north} />
        <span className={styles.twinkle} />
        <span className={styles.venus} />
      </span>
    </span>
  </button>
}
