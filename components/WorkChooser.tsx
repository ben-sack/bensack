import Link from 'next/link'
import dynamic from 'next/dynamic'
import { useRouter } from 'next/router'
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import Moonrise from './Moonrise'
import styles from './WorkChooser.module.css'

export type Options = {
  home: RefObject<HTMLCanvasElement>
  ready: boolean
  onIntent?: () => void
  onExplore: (event: { currentTarget: HTMLElement }) => void
}

const useClientLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

// Touch browsers may defer :active until release. Reflect the actual hold
// without claiming the pointer, so a scroll or cancelled tap still wins.
export function pressFeedback(element: Element) {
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

// Home owns both entrances to Explore. Inactive and retained Homes release
// the shared Work button so the other routes keep direct navigation.
function WorkChooser({ home, ready, onIntent, onExplore }: Options) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [button, setButton] = useState<HTMLButtonElement | null>(null)
  useClientLayoutEffect(() => {
    const trigger = document.querySelector<HTMLButtonElement>('#footer button[aria-label="Work"]')
    const menu = dialog.current
    if (!trigger || !menu || !menu.showModal) return
    setButton(trigger)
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
      if (menu.open) return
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

  return <>
    {ready && button && home.current && <Moonrise button={button} canvas={home.current} />}
    <dialog ref={dialog} id="work-choices" className={styles.choices} aria-label="View my work"
      onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close() }}
      onKeyDown={event => {
        // Leave Escape to the native modal, outside Home's activity shortcuts.
        if (event.key === 'Escape') { event.stopPropagation(); return }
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
          onPointerEnter={onIntent} onTouchStart={onIntent} onFocus={onIntent}
          onClick={event => { dialog.current?.close(); onExplore(event) }}>
          <span aria-hidden="true" className={styles.city} />
          explore the city
        </button>
      </div>
    </dialog>
  </>
}

const Paths = process.env.NODE_ENV === 'development'
  ? dynamic(() => import('./WorkPaths'), { ssr: false }) : null

function Review(props: Options) {
  const { cue } = useRouter().query
  return Paths && (cue === 'chooser-a' || cue === 'chooser-b' || cue === 'chooser-c')
    ? <Paths {...props} variant={cue} />
    : <WorkChooser {...props} />
}

export default process.env.NODE_ENV === 'development' ? Review : WorkChooser
