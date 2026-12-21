import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import css from './DriveGamepad.module.css'

const modes = { a: 'aim', b: 'axes', c: 'pedal', d: 'auto' }
type Mode = keyof typeof modes
export type Stick = { x: number; y: number; mode: Mode }
type Driver = {
  press: (action: string, id: string, value?: Stick) => void
  release: (action: string, id: string) => void
}
type Hold = { key: HTMLElement; driver: Driver; x: number; y: number }
const radius = 46
const limit = (v: number, max: number) => Math.max(-max, Math.min(max, v))

function initialMode(): Mode {
  const mode = new URLSearchParams(window.location.search).get('pad')
  return mode === 'b' || mode === 'c' || mode === 'd' ? mode : 'a'
}

// Each pointer owns one hold. Movement updates the rim and knob directly so
// the city's single frame loop remains the only simulation and render clock.
export function DriveGamepad({ playing, target, reversing }: {
  playing: boolean; target: () => Driver | null; reversing?: boolean
}) {
  const [mode, setMode] = useState<Mode>(initialMode)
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

  function select(next: Mode) {
    clear()
    setMode(next)
    const url = new URL(window.location.href)
    url.searchParams.set('pad', next)
    history.replaceState(history.state, '', url)
  }
  function move(e: PointerEvent<HTMLElement>) {
    const id = String(e.pointerId), h = holds.get(id)
    if (!h) return
    // Slide off the split pedal onto drift and back with the same thumb.
    if (mode === 'c' && h.key.dataset.action !== 'stick') {
      const next = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-action]')
      if (next && next !== h.key && h.key.parentElement?.contains(next)) {
        release(id)
        h.key = next
        const rect = next.getBoundingClientRect()
        h.y = rect.top+rect.height/2
        holds.set(id, h)
        next.dataset.held = ''
        if (next.dataset.action === 'handbrake') h.driver.press('handbrake', id)
      }
    }
    const { key, driver } = h, action = key.dataset.action!
    if (action === 'stick') {
      const dx = e.clientX-h.x, dy = e.clientY-h.y
      const length = Math.hypot(dx, dy), scale = Math.min(1, radius/(length || 1))
      key.style.setProperty('--x', dx*scale+'px')
      key.style.setProperty('--y', dy*scale+'px')
      const reach = Math.max(0, Math.min(1, (length-5)/(radius-5))) / (length || 1)
      driver.press(action, id, { x: dx*reach, y: -dy*reach, mode })
    } else if (action === 'pedal') {
      const y = limit((h.y-e.clientY)/radius, 1)
      key.style.setProperty('--y', -y*radius+'px')
      driver.press(action, id, { x: 0, y: Math.abs(y)<.1 ? 0 : y, mode })
    }
  }
  function down(e: PointerEvent<HTMLElement>) {
    const key = e.currentTarget, driver = target(), id = String(e.pointerId)
    if (!playing || !driver || e.button !== 0) return
    e.preventDefault()
    if (held(key)) return
    const r = key.getBoundingClientRect(), action = key.dataset.action!
    const x = e.clientX, y = action === 'pedal' ? r.top+r.height/2 : e.clientY
    if (action === 'stick') {
      // Keep the dial inside safe edges, but always measure travel from
      // the actual landing point. Touching down never kicks the wheel.
      key.style.setProperty('--cx', Math.max(59, x-r.left)+'px')
      key.style.setProperty('--cy', Math.min(r.height-59, y-r.top)+'px')
    }
    key.setPointerCapture(e.pointerId)
    holds.set(id, { key, driver, x, y })
    key.dataset.held = ''
    if (action === 'stick' || action === 'pedal') move(e)
    else driver.press(action, id)
  }
  const up = (e: PointerEvent) => release(String(e.pointerId))
  const events = { onPointerDown: down, onPointerMove: move, onPointerUp: up, onPointerCancel: up, onLostPointerCapture: up }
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
    onBlur: () => { release('handbrake'); release('brake') },
  }
  const brake = reversing ? 'reverse' : 'brake'
  const hints = {
    a: 'Point toward a heading. Push farther for gas, pull back to brake and reverse.',
    b: 'Left and right steer. Push up for gas, down to brake and reverse.',
    c: 'Steer here. Slide the right pedal up for gas or down to brake and reverse.',
    d: 'Hold to accelerate and steer. Lift to coast. Hold brake to reverse.',
  }
  return <div className={css.pad} data-pad={mode} role="group" aria-label="Driving controls" onContextMenu={e => e.preventDefault()}>
    <div className={css.modes} role="group" aria-label="Compare driving controls">
      {(Object.keys(modes) as Mode[]).map(m => <button type="button" key={m} data-mode={m}
        aria-pressed={mode===m} title={hints[m]} onClick={() => select(m)}>
        <span>{m.toUpperCase()} {modes[m]}</span>
      </button>)}
    </div>
    <div className={css.zone} data-action="stick" role="group" aria-label={hints[mode]} {...events}>
      <div className={css.ring}>
        <svg viewBox="0 0 120 120" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
          <path d="M16 54l-6 6 6 6m88-12 6 6-6 6" />
          {mode==='a' && <path d="M54 16l6-6 6 6M54 104l6 6 6-6M27 27l-4-4m70 4 4-4M27 93l-4 4m70-4 4 4" />}
          {mode==='b' && <path d="M60 25v70M25 60h70" opacity=".5" />}
        </svg>
        {mode==='b' && <><span>gas</span><span>{brake}</span></>}
        <i>{mode==='d' ? 'auto' : null}</i>
      </div>
    </div>
    <div className={css.keys}>
      <button type="button" data-action="handbrake" aria-label="Handbrake drift" disabled={!playing} {...keys} {...events}>
        <svg width="29" height="24" viewBox="0 0 24 20" fill="none" stroke="currentColor" strokeWidth="1.8"
          strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 17c9-3-4-5 5-8M13 17c9-3-4-5 5-8M8 6l2-4 10 1 1 4z" /></svg>
        drift
      </button>
      {mode==='c' && <div className={css.pedal} data-action="pedal" role="group" aria-label="Gas, brake and reverse" {...events}>
        <span>gas</span><i /><span>{brake}</span>
      </div>}
      {mode==='d' && <button type="button" data-action="brake" disabled={!playing} {...keys} {...events}>
        <svg width="26" height="24" viewBox="0 0 26 24" fill="none" stroke="currentColor" strokeWidth="2"
          strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          {reversing ? <path d="M6 5l-4 4 4 4M3 9h13a5 5 0 0 1 0 10H9" />
            : <><circle cx="13" cy="12" r="7.5" /><path d="M5 4a12 12 0 0 0 0 16M21 4a12 12 0 0 1 0 16M13 8v5m0 3v.1" /></>}
        </svg>
        {brake}
      </button>}
    </div>
  </div>
}
