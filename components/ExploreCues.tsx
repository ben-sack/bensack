import Link from 'next/link'
import { useRouter } from 'next/router'
import { useLayoutEffect, useRef, type RefObject } from 'react'
import DockHint, { isDockHint } from './DockHint'
import styles from './ExploreCues.module.css'

type Options = { ready: boolean; onExplore: () => void }

// Touch browsers may defer :active until release. Reflect the actual hold
// without claiming the pointer, so a scroll or cancelled tap still wins.
function pressFeedback(element: Element) {
  const events = new AbortController()
  for (const type of ['pointerdown', 'pointerup', 'pointercancel', 'pointerleave', 'lostpointercapture']) {
    element.addEventListener(type, () => element.toggleAttribute('data-held', type === 'pointerdown'),
      { signal: events.signal })
  }
  return () => {
    events.abort()
    element.removeAttribute('data-held')
  }
}

// Loaded by development Home only. Keep the actual Explore button, including
// its disabled state, audio gesture, focus order and hand-over, in WorldHome.
export default function ExploreCues({ nav, exploring, ...options }: Options & {
  nav: RefObject<HTMLDivElement>
  exploring: boolean
}) {
  const { cue } = useRouter().query
  useLayoutEffect(() => {
    const button = nav.current?.querySelector('button[data-car-audio-interaction]')
    const style = cue === 'label-rainbow' ? styles.rainbow : cue === 'label-3d' ? styles.chip : null
    if (!button || !style) return
    const sync = () => button.classList.toggle(styles.paused, exploring || document.hidden)
    const release = pressFeedback(button)
    button.classList.add(style)
    sync()
    document.addEventListener('visibilitychange', sync)
    return () => {
      release()
      document.removeEventListener('visibilitychange', sync)
      button.classList.remove(style, styles.paused)
    }
  }, [nav, cue, exploring])

  if (exploring) return null
  if (isDockHint(cue)) return <>
    <WorkChoice {...options} />
    {options.ready && <DockHint cue={cue} />}
  </>
  return cue === 'dock' ? <WorkChoice {...options} /> : null
}

function WorkChoice({ ready, onExplore }: Options) {
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const trigger = document.querySelector<HTMLButtonElement>('#footer button[aria-label="Work"]')
    const menu = dialog.current
    if (!trigger || !menu || !menu.showModal) return
    const track = trigger.closest('[data-dock-track]')
    const release = Array.from(menu.querySelectorAll('a, button'), pressFeedback)
    const place = () => {
      const { left, width, top } = trigger.getBoundingClientRect()
      const centre = left + width / 2
      const x = Math.max(10, Math.min(centre - menu.offsetWidth / 2, window.innerWidth - menu.offsetWidth - 10))
      menu.style.left = x + 'px'
      menu.style.top = Math.max(8, top - menu.offsetHeight - 12) + 'px'
      menu.style.setProperty('--pin', centre - x + 'px')
    }
    // Use the top layer to clear the phone Dock's scroll clip. Track its
    // spring settling with layout notifications, only while open.
    const observer = new ResizeObserver(place)
    const stopTracking = () => {
      observer.disconnect()
      window.removeEventListener('resize', place)
      track?.removeEventListener('scroll', place)
    }
    const close = () => {
      stopTracking()
      trigger.setAttribute('aria-expanded', 'false')
      trigger.focus({ preventScroll: true })
    }
    const show = (event: MouseEvent) => {
      // Intercept just this icon before React delegates its normal /work
      // click. Leave the shared Dock and every other route alone.
      event.stopPropagation()
      trigger.focus({ preventScroll: true })
      menu.showModal()
      trigger.setAttribute('aria-expanded', 'true')
      place()
      observer.observe(trigger)
      window.addEventListener('resize', place)
      track?.addEventListener('scroll', place)
    }
    const skipBounce = (event: MouseEvent) => event.stopPropagation()
    trigger.setAttribute('aria-haspopup', 'dialog')
    trigger.setAttribute('aria-controls', menu.id)
    trigger.setAttribute('aria-expanded', 'false')
    trigger.addEventListener('mousedown', skipBounce)
    trigger.addEventListener('click', show)
    menu.addEventListener('close', close)
    return () => {
      release.forEach(dispose => dispose())
      menu.removeEventListener('close', close)
      if (menu.open) menu.close()
      stopTracking()
      trigger.removeEventListener('mousedown', skipBounce)
      trigger.removeEventListener('click', show)
      for (const attr of ['aria-controls', 'aria-expanded', 'aria-haspopup']) trigger.removeAttribute(attr)
    }
  }, [])

  return <dialog ref={dialog} id="work-choices" className={styles.choices} aria-label="View my work"
    onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close() }}
    onKeyDown={event => {
      if (!['ArrowUp', 'ArrowDown'].includes(event.key)) return
      event.preventDefault()
      const choices = event.currentTarget.querySelectorAll<HTMLElement>('a, button:enabled')
      const next = choices.length === 2 && document.activeElement === choices[0] ? 1 : 0
      choices[next].focus()
    }}>
    <div>
      <Link href="/work" scroll={false} onClick={() => dialog.current?.close()}>
        <svg aria-hidden="true" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
          <path d="M5 2.5h8l4.5 4.6v12.4H5z" fill="currentColor" fillOpacity=".07" />
          <path d="M13 2.5V7h4.5M8 11h6.5M8 14.5h5" />
        </svg>
        work history
      </Link>
      <button type="button" disabled={!ready} data-car-audio-interaction=""
        onClick={() => { dialog.current?.close(); onExplore() }}>
        <span aria-hidden="true" className={styles.city} />
        explore the city
      </button>
    </div>
  </dialog>
}
