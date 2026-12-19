import { useLayoutEffect, type RefObject } from 'react'
import { useChromeHidden } from '../lib/uiChrome'
import styles from './ExploreChip.module.css'

const finishes = new Map([
  ['chip-a', styles.pearl],
  ['chip-b', styles.graphite],
  ['chip-c', styles.arcade],
  ['chip-d', styles.horizon],
  ['chip-e', styles.graphite],
])

// Assemble the whole miniature before the first touch. The real button's
// text remains its accessible name, even after the sky covers the lettering.
function prepareCity(face: HTMLElement, label: string) {
  const layer = (parent: HTMLElement, style: string) => {
    const span = document.createElement('span')
    span.className = style
    parent.append(span)
    return span
  }
  layer(face, styles.word).dataset.label = label
  const sky = layer(face, styles.sky)
  for (const style of [styles.night, styles.moon, styles.west, styles.east,
    styles.spire, styles.harbour, styles.roofs, styles.lamps, styles.windows,
    styles.north, styles.twinkle, styles.venus]) layer(sky, style)
}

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

// Decorate the existing text button. Home still owns its name, disabled
// state, focus, audio gesture and click. The inert row signals a real launch.
export default function ExploreChip({ nav, cue, pressFeedback }: {
  nav: RefObject<HTMLDivElement>
  cue: string
  pressFeedback: (button: Element) => () => void
}) {
  const hidden = useChromeHidden()
  useLayoutEffect(() => {
    const button = nav.current?.querySelector<HTMLButtonElement>('button[data-car-audio-interaction]')
    const finish = finishes.get(cue)
    if (!button || !finish) return

    const face = document.createElement('span')
    face.className = styles.face
    face.setAttribute('aria-hidden', 'true')
    const key = cue === 'chip-e' ? styles.cityKey : styles.chip
    if (cue === 'chip-e') prepareCity(face, button.textContent || '')
    button.append(face)
    button.classList.add(key, finish)
    const release = cue === 'chip-e' ? bindCity(button) : pressFeedback(button)
    return () => {
      release()
      button.classList.remove(key, finish)
      face.remove()
    }
  }, [nav, cue, pressFeedback])

  // Once the coast hides Home's chrome, stop the stars too. Pausing must
  // not remount the miniature or reset its build during the header fade.
  useLayoutEffect(() => {
    const button = nav.current?.querySelector('button[data-car-audio-interaction]')
    if (!button || !finishes.has(cue)) return
    const sync = () => button.classList.toggle(styles.paused, document.hidden || hidden)
    sync()
    document.addEventListener('visibilitychange', sync)
    return () => {
      document.removeEventListener('visibilitychange', sync)
      button.classList.remove(styles.paused)
    }
  }, [nav, cue, hidden])

  return null
}
