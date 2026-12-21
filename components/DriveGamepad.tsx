import { useEffect, useRef, type PointerEvent } from 'react'
import css from './DriveGamepad.module.css'

type Driver = {
  press: (action: string, id: string, value?: number) => void
  release: (action: string, id: string) => void
}
type Hold = { key: HTMLElement; driver: Driver }

// One pointer owns the rack. The other thumb can slide between pedals
// without lifting, or another finger can hold the handbrake independently.
export function DriveGamepad({ playing, target }: { playing: boolean; target: () => Driver | null }) {
  const pad = useRef<HTMLDivElement>(null)
  const holds = useRef(new Map<string, Hold>()).current
  const held = (key: HTMLElement) => Array.from(holds.values()).some(h => h.key === key)
  function release(id: string) {
    const h = holds.get(id)
    if (!h) return
    holds.delete(id)
    h.driver.release(h.key.dataset.action!, id)
    if (held(h.key)) return
    delete h.key.dataset.held
    if (h.key instanceof HTMLInputElement) h.key.value = '0'
  }
  useEffect(() => {
    const clear = () => holds.forEach((_, id) => release(id))
    window.addEventListener('blur', clear)
    document.addEventListener('visibilitychange', clear)
    return () => {
      clear()
      window.removeEventListener('blur', clear)
      document.removeEventListener('visibilitychange', clear)
    }
  }, [playing])

  function press(key: HTMLElement, id: string, driver: Driver) {
    holds.set(id, { key, driver })
    key.dataset.held = ''
    driver.press(key.dataset.action!, id, key instanceof HTMLInputElement ? -key.valueAsNumber / 100 : undefined)
  }
  function steer(key: HTMLInputElement, x: number) {
    const { left, width } = key.getBoundingClientRect()
    // Leave a quiet centre for thumb jitter and more travel for small corrections.
    const offset = x - left - width / 2
    const travel = Math.max(0, Math.min(1, (Math.abs(offset) - 4) / (width / 2 - 28)))
    key.value = String(Math.round(100 * Math.sign(offset) * travel ** 1.35))
  }
  function down(e: PointerEvent<HTMLElement>) {
    const key = e.currentTarget, driver = target()
    if (!playing || !driver || e.button !== 0) return
    e.preventDefault()
    if (key instanceof HTMLInputElement) {
      if (held(key)) return
      steer(key, e.clientX)
    }
    key.setPointerCapture(e.pointerId)
    press(key, String(e.pointerId), driver)
  }
  function move(e: PointerEvent<HTMLElement>) {
    const id = String(e.pointerId), h = holds.get(id)
    if (!h) return
    if (h.key instanceof HTMLInputElement) {
      steer(h.key, e.clientX)
      h.driver.press('steer', id, -h.key.valueAsNumber / 100)
    } else {
      const next = document.elementFromPoint(e.clientX, e.clientY)?.closest('button')
      if (!next || next === h.key || !pad.current?.contains(next)) return
      release(id)
      press(next, id, h.driver)
    }
  }
  const up = (e: PointerEvent) => release(String(e.pointerId))
  const events = { onPointerDown: down, onPointerMove: move, onPointerUp: up, onPointerCancel: up, onLostPointerCapture: up }
  function pedal(action: string, label: string, icon: string) {
    return <button type="button" data-action={action} aria-label={action} disabled={!playing} {...events}
      onKeyDown={e => {
        const driver = target()
        if (driver && !e.repeat && (e.key === ' ' || e.key === 'Enter')) press(e.currentTarget, action, driver)
      }}
      onKeyUp={() => release(action)} onBlur={() => release(action)}>
      <svg width="24" height="20" viewBox="0 0 24 20" fill="none" stroke="currentColor" strokeWidth="2"
        strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icon} /></svg>
      {label}
    </button>
  }
  return <div ref={pad} className={css.pad} role="group" aria-label="Driving controls" onContextMenu={e => e.preventDefault()}>
    <div className={css.track}>
      <input type="range" data-action="steer" aria-label="Steer left or right" min={-100} max={100} defaultValue={0}
        disabled={!playing} {...events} onChange={e => {
          const driver = target()
          if (driver && document.activeElement === e.currentTarget) press(e.currentTarget, 'keyboard', driver)
        }} onKeyUp={() => release('keyboard')} onBlur={() => release('keyboard')} />
    </div>
    <div className={css.pedals}>
      {pedal('handbrake', 'drift', 'M4 17c9-3-4-5 5-8M13 17c9-3-4-5 5-8M8 6l2-4 10 1 1 4z')}
      {pedal('brake', 'brake / R', 'M5 6h14M5 13h14')}
      {pedal('gas', 'gas', 'M5 10l7-6 7 6M5 17l7-6 7 6')}
    </div>
  </div>
}
