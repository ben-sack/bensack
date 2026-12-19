import { useLayoutEffect, type RefObject } from 'react'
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
function pressCity(button: HTMLButtonElement) {
  const events = new AbortController()
  const options = { signal: events.signal }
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
  return () => { events.abort(); cancel() }
}

// Decorate the existing text button. Home still owns its name, disabled
// state, focus, audio gesture and click. The inert row signals a real launch.
export default function ExploreChip({ nav, cue, pressFeedback }: {
  nav: RefObject<HTMLDivElement>
  cue: string
  pressFeedback: (button: Element) => () => void
}) {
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
    const release = cue === 'chip-e' ? pressCity(button) : pressFeedback(button)
    const sync = () => button.classList.toggle(styles.paused, document.hidden)
    sync()
    document.addEventListener('visibilitychange', sync)
    return () => {
      document.removeEventListener('visibilitychange', sync)
      release()
      button.classList.remove(key, finish, styles.paused)
      face.remove()
    }
  }, [nav, cue, pressFeedback])

  return null
}
