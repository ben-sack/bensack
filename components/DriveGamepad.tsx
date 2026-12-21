import { useEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react'
import css from './DriveGamepad.module.css'

export type Stick = { x: number; y: number }
type Driver = {
  press: (action: string, id: string, value?: Stick) => void
  release: (action: string, id: string) => void
}
type Hold = { key: HTMLElement; driver: Driver; x: number; y: number }
const radius = 46

// Each pointer owns one hold. Movement updates the rim and knob directly so
// the city's single frame loop remains the only simulation and render clock.
export function DriveGamepad({ playing, target, reversing }: {
  playing: boolean; target: () => Driver | null; reversing?: boolean
}) {
  const holds = useRef(new Map<string, Hold>()).current
  const held = (key: HTMLElement) => Array.from(holds.values()).some(h => h.key === key)
  function release(id: string) {
    const h = holds.get(id)
    if (!h) return
    holds.delete(id)
    h.driver.release(h.key.dataset.action!, id)
    if (held(h.key)) return
    delete h.key.dataset.held
    for (const prop of ['--x','--y','--cx','--cy']) h.key.style.removeProperty(prop)
  }
  const clear = () => holds.forEach((_, id) => release(id))
  useEffect(() => {
    window.addEventListener('blur', clear)
    document.addEventListener('visibilitychange', clear)
    window.addEventListener('resize', clear)
    return () => {
      clear()
      window.removeEventListener('blur', clear)
      document.removeEventListener('visibilitychange', clear)
      window.removeEventListener('resize', clear)
    }
  }, [playing])

  function move(e: PointerEvent<HTMLElement>) {
    const id = String(e.pointerId), h = holds.get(id)
    if (!h) return
    const dx = e.clientX-h.x, dy = e.clientY-h.y
    const length = Math.hypot(dx, dy), scale = Math.min(1, radius/(length || 1))
    h.key.style.setProperty('--x', dx*scale+'px')
    h.key.style.setProperty('--y', dy*scale+'px')
    // A radial dead zone leaves the axes continuous in every direction.
    const reach = Math.max(0, Math.min(1, (length-5)/(radius-5))) / (length || 1)
    h.driver.press('stick', id, { x: dx*reach, y: -dy*reach })
  }
  function down(e: PointerEvent<HTMLElement>) {
    const key = e.currentTarget, driver = target(), id = String(e.pointerId)
    if (!playing || !driver || e.button !== 0) return
    e.preventDefault()
    if (held(key)) return
    const action = key.dataset.action!, x = e.clientX, y = e.clientY
    if (action === 'stick') {
      const r = key.getBoundingClientRect()
      // Keep the dial inside safe edges, but always measure travel from
      // the actual landing point. Touching down never kicks the wheel.
      key.style.setProperty('--cx', Math.max(59, x-r.left)+'px')
      key.style.setProperty('--cy', Math.min(r.height-59, y-r.top)+'px')
    }
    key.setPointerCapture(e.pointerId)
    holds.set(id, { key, driver, x, y })
    key.dataset.held = ''
    if (action === 'stick') move(e)
    else driver.press(action, id)
  }
  const up = (e: PointerEvent) => release(String(e.pointerId))
  const events = { onPointerDown: down, onPointerUp: up, onPointerCancel: up, onLostPointerCapture: up }
  const keys = {
    onKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
      if (e.repeat || (e.key !== ' ' && e.key !== 'Enter')) return
      const driver = target(), key = e.currentTarget, id = key.dataset.action!
      if (!driver) return
      holds.set(id, { key, driver, x:0, y:0 })
      key.dataset.held = ''
      driver.press(id, id)
    },
    onKeyUp: (e: KeyboardEvent<HTMLButtonElement>) => release(e.currentTarget.dataset.action!),
    onBlur: () => release('handbrake'),
  }
  return <div className={css.pad} data-pad="" role="group" aria-label="Driving controls" onContextMenu={e => e.preventDefault()}>
    <div className={css.zone} data-action="stick" role="group" {...events} onPointerMove={move}
      aria-label="Left and right steer. Push up for gas, down to brake and reverse.">
      <div className={css.ring}>
        <svg viewBox="0 0 120 120" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
          <path d="M16 54l-6 6 6 6m88-12 6 6-6 6" />
          <path d="M60 25v70M25 60h70" opacity=".5" />
        </svg>
        <span>gas</span>
        <span>{reversing ? 'reverse' : 'brake'}</span>
        <i />
      </div>
    </div>
    <button className={css.drift} type="button" data-action="handbrake" aria-label="Handbrake drift"
      disabled={!playing} {...keys} {...events}>
      <svg width="29" height="24" viewBox="0 0 24 20" fill="none" stroke="currentColor" strokeWidth="1.8"
        strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 17c9-3-4-5 5-8M13 17c9-3-4-5 5-8M8 6l2-4 10 1 1 4z" /></svg>
      drift
    </button>
  </div>
}
