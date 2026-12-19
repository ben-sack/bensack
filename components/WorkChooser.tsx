import Link from 'next/link'
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import Moonrise from './Moonrise'
import WorkExperience from './WorkExperience'
import WorkSkyline from './WorkSkyline'
import styles from './WorkChooser.module.css'

type Options = {
  home: RefObject<HTMLCanvasElement>
  ready: boolean
  onIntent?: () => void
  onExplore: (event: { currentTarget: HTMLElement }) => void
}

const useClientLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

// Touch browsers may defer :active until release. Reflect the actual hold
// without claiming the pointer, so a scroll or cancelled tap still wins.
function pressFeedback(element: Element, signal: AbortSignal) {
  for (const type of ['pointerdown', 'pointerup', 'pointercancel', 'pointerleave', 'lostpointercapture']) {
    element.addEventListener(type, () => element.toggleAttribute('data-held', type === 'pointerdown'), { signal })
  }
}

function Arrow() {
  return <svg className={styles.arrow} aria-hidden="true" viewBox="0 0 24 24" fill="none">
    <path d="M5 12h14m-6-6 6 6-6 6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
}

function keys(event: KeyboardEvent<HTMLDialogElement>) {
  event.stopPropagation()
  const { key, currentTarget } = event
  const tab = key === 'Tab'
  if (!tab && !['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft'].includes(key)) return
  event.preventDefault()
  const selector = tab ? 'a, button:enabled' : `.${styles.path}:not(:disabled)`
  const controls = Array.from(currentTarget.querySelectorAll<HTMLElement>(selector))
  const index = controls.indexOf(document.activeElement as HTMLElement)
  const step = event.shiftKey || key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 1
  controls[(index + step + controls.length) % controls.length].focus()
}

// Home owns both entrances to Explore. Inactive and retained Homes release
// the shared Work button so the other routes keep direct navigation.
export default function WorkChooser({ home, ready, onIntent, onExplore }: Options) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [button, setButton] = useState<HTMLButtonElement | null>(null)
  const [open, setOpen] = useState(false)
  const entry = useId()
  const pending = useRef<(() => void) | null>(null)

  // Consume just the modal's history entry before Explore creates its own.
  // A normal Work link replaces that entry directly, so Back always lands on Home.
  function dismiss(then?: () => void) {
    if (!dialog.current?.open) return
    dialog.current.close()
    if (history.state?.__workChoice === entry) {
      pending.current = then ?? null
      history.back()
    } else then?.()
  }

  useClientLayoutEffect(() => {
    const trigger = document.querySelector<HTMLButtonElement>('#footer button[aria-label="Work"]')
    const menu = dialog.current
    if (!trigger || !menu?.showModal) return
    setButton(trigger)
    const events = new AbortController()
    const options = { signal: events.signal }
    menu.querySelectorAll('a, button').forEach(control => pressFeedback(control, events.signal))
    const show = () => {
      if (menu.open) return
      trigger.focus({ preventScroll: true })
      menu.showModal()
      setOpen(true)
      trigger.setAttribute('aria-expanded', 'true')
    }
    trigger.setAttribute('aria-haspopup', 'dialog')
    trigger.setAttribute('aria-controls', menu.id)
    trigger.setAttribute('aria-expanded', 'false')
    trigger.addEventListener('mousedown', event => event.stopPropagation(), options)
    trigger.addEventListener('click', event => {
      event.stopPropagation()
      if (menu.open) return
      history.pushState({ ...history.state, __workChoice: entry }, '')
      show()
    }, options)
    menu.addEventListener('close', () => {
      if (menu.open) return
      menu.querySelectorAll('[data-held]').forEach(control => control.removeAttribute('data-held'))
      setOpen(false)
      trigger.setAttribute('aria-expanded', 'false')
      trigger.focus({ preventScroll: true })
    }, options)
    window.addEventListener('popstate', () => {
      if (history.state?.__workChoice === entry) return show()
      if (menu.open) menu.close()
      const launch = pending.current
      pending.current = null
      launch?.()
    }, options)
    const visibility = () => menu.toggleAttribute('data-paused', document.hidden)
    visibility()
    document.addEventListener('visibilitychange', visibility, options)
    return () => {
      events.abort()
      pending.current = null
      if (menu.open) menu.close()
      for (const name of ['aria-haspopup', 'aria-controls', 'aria-expanded']) trigger.removeAttribute(name)
    }
  }, [entry])

  return <>
    {ready && button && home.current && <Moonrise button={button} canvas={home.current} />}
    <dialog ref={dialog} id="work-choices" aria-labelledby="paths-title" className={styles.dialog}
      onKeyDown={keys} onCancel={event => { event.preventDefault(); dismiss() }}
      onClick={event => { if (event.target === event.currentTarget) dismiss() }}>
      <div className={styles.sheet}>
        <h2 id="paths-title">Choose Your Path</h2>
        <div className={styles.paths}>
          <Link className={`${styles.path} ${styles.history}`} href="/work" scroll={false} replace
            onClick={event => {
              if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) dialog.current?.close()
            }}>
            <span aria-hidden="true" className={styles.art}>{open && <WorkExperience />}</span>
            <span className={styles.caption}>
              <strong>Work History</strong><span>Roles, projects and education</span>
              <Arrow />
            </span>
          </Link>
          <button type="button" className={`${styles.path} ${styles.city}`} data-car-audio-interaction=""
            disabled={!ready} onFocus={onIntent} onPointerEnter={onIntent} onTouchStart={onIntent}
            onClick={({ currentTarget }) => dismiss(() => onExplore({ currentTarget }))}>
            <span aria-hidden="true" className={styles.art}>{open && <WorkSkyline />}</span>
            <span className={styles.caption}>
              <strong>Explore the City</strong><span>A 3D tour of career highlights</span>
              <Arrow />
            </span>
          </button>
        </div>
        <button type="button" aria-label="Close" className={styles.close} onClick={() => dismiss()}>
          <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8">
            <path d="m7 7 10 10M17 7 7 17"/>
          </svg>
        </button>
      </div>
    </dialog>
  </>
}
