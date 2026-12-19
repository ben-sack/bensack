import Link from 'next/link'
import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import Moonrise from './Moonrise'
import { Night } from './MoonriseCoin'
import { pressFeedback, type Options } from './WorkChooser'
import { Desk, Skyline } from './WorkPathArt'
import WorkExperience from './WorkExperience'
import styles from './WorkPaths.module.css'

type Variant = 'chooser-a' | 'chooser-b' | 'chooser-c'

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
  const controls = Array.from(currentTarget.querySelectorAll<HTMLElement>(tab ? 'a, button:enabled' : 'a, [data-car-audio-interaction]:enabled'))
  const index = controls.indexOf(document.activeElement as HTMLElement)
  const step = event.shiftKey || key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 1
  controls[(index + step + controls.length) % controls.length].focus()
}

export default function WorkPaths({ variant, home, ready, onIntent, onExplore }: Options & { variant: Variant }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [button, setButton] = useState<HTMLButtonElement | null>(null)
  const [open, setOpen] = useState(false)
  const entry = useId()
  const pending = useRef<(() => void) | null>(null)
  const coin = variant === 'chooser-b'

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

  useLayoutEffect(() => {
    const trigger = document.querySelector<HTMLButtonElement>('#footer button[aria-label="Work"]')
    const menu = dialog.current
    if (!trigger || !menu) return
    setButton(trigger)
    const release = Array.from(menu.querySelectorAll('a, button'), pressFeedback)
    const events = new AbortController()
    const options = { signal: events.signal }
    function show() {
      if (!trigger || !menu || menu.open) return
      trigger.focus({ preventScroll: true })
      if (coin) {
        const { x, y, width, height } = trigger.getBoundingClientRect()
        menu.style.setProperty('--dx', (x + width / 2 - innerWidth / 2) + 'px')
        menu.style.setProperty('--dy', (y + height / 2 - innerHeight / 2) + 'px')
        menu.style.setProperty('--from', String(width / 36))
      }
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
      release.forEach(dispose => dispose())
      if (menu.open) menu.close()
      for (const name of ['aria-haspopup', 'aria-controls', 'aria-expanded']) trigger.removeAttribute(name)
    }
  }, [coin, entry])

  return <>
    {ready && button && home.current && <Moonrise button={button} canvas={home.current} />}
    <dialog ref={dialog} id="work-choices" aria-labelledby="paths-title" data-paths={variant}
      className={`${styles.dialog} ${variant === 'chooser-a' ? styles.pair : coin ? styles.coin : styles.postcards}`}
      onKeyDown={keys} onCancel={event => { event.preventDefault(); dismiss() }}
      onClick={event => {
        const outsidePrints = variant === 'chooser-c' && !(event.target as Element).closest('a,button')
        if (event.target === event.currentTarget || outsidePrints) dismiss()
      }}>
      {coin && <span className={styles.flight} aria-hidden="true"><Night /></span>}
      <div className={styles.sheet}>
        <h2 id="paths-title">{coin ? 'Work' : 'Choose Your Path'}</h2>
        <div className={styles.paths}>
          <Link className={`${styles.path} ${styles.history}`} href="/work" scroll={false} replace
            onClick={event => {
              if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) dialog.current?.close()
            }}>
            {variant === 'chooser-a'
              ? <span aria-hidden="true" className={styles.art}><WorkExperience open={open} /></span>
              : <Desk />}
            <span className={styles.caption}>
              <strong>Work History</strong><span>{coin ? 'Roles and projects' : 'Roles, projects and education'}</span>
              <Arrow />
            </span>
          </Link>
          <button type="button" className={`${styles.path} ${styles.city}`} data-car-audio-interaction=""
            disabled={!ready} onFocus={onIntent} onPointerEnter={onIntent} onTouchStart={onIntent}
            onClick={({ currentTarget }) => dismiss(() => onExplore({ currentTarget }))}>
            <Skyline />
            <span className={styles.caption}>
              <strong>Explore the City</strong><span>{coin ? 'Career highlights in 3D' : 'A 3D tour of career highlights'}</span>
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
