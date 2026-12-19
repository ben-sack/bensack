import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { OBJECT_PRESETS, SCENE_ADDITIONS } from '../lib/world/scene-objects.mjs'
import styles from './WorldPlay.module.css'

// World play's reward: a quiet "+" on the scene's ground line, revealed after
// a visitor first moves something. Loaded only on that first pick-up (or for
// a returning visitor who already found it); never part of Home's first load.
type PlayRuntime = {
  addCloud: () => void
  addObject: (kind: string) => void
  resetScene: () => boolean
  playAnchor: () => { x: number; y: number } | null
}
type Props = { runtime: { current: PlayRuntime | null | undefined }; scene: string; busy: boolean; fresh: boolean }

export default function WorldPlay({ runtime, scene, busy, fresh }: Props) {
  const root = useRef<HTMLDivElement>(null), plus = useRef<HTMLButtonElement>(null), panel = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  // Focus moves into the tools only when they were opened from the keyboard.
  const keyboard = useRef(false)
  const additions = SCENE_ADDITIONS[scene as keyof typeof SCENE_ADDITIONS] || []

  // Follow the runtime projection: the "+" stays on the horizon.
  useLayoutEffect(() => {
    const place = () => {
      const a = runtime.current?.playAnchor(), el = root.current
      if (!a || !el) return
      el.style.left = a.x.toFixed(1) + 'px'; el.style.top = a.y.toFixed(1) + 'px'
    }
    place()
    const observer = new ResizeObserver(place)
    if (root.current?.offsetParent) observer.observe(root.current.offsetParent)
    return () => observer.disconnect()
  }, [runtime, scene])

  useEffect(() => { if (busy) setOpen(false) }, [busy])
  useEffect(() => { if (open && keyboard.current) panel.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true }) }, [open])
  useEffect(() => {
    if (!open) return
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', outside, true)
    return () => document.removeEventListener('pointerdown', outside, true)
  }, [open])

  const close = () => { setOpen(false); plus.current?.focus({ preventScroll: true }) }
  return <div ref={root} className={styles.play} data-fresh={fresh || undefined} data-world-audio-interaction
    onKeyDown={event => { if (event.key === 'Escape' && open) { event.preventDefault(); close() } }}>
    <div ref={panel} id="world-play-tools" className={styles.panel} role="group" aria-label="add to the scene" hidden={!open}>
      {additions.map(kind => <button key={kind} type="button" disabled={busy}
        onClick={() => kind === 'cloud' ? runtime.current?.addCloud() : runtime.current?.addObject(kind)}>
        {kind === 'cloud' ? 'cloud' : OBJECT_PRESETS[kind].label}</button>)}
      <button type="button" className={styles.reset} disabled={busy} onClick={() => { runtime.current?.resetScene(); close() }}>reset scene</button>
    </div>
    <button ref={plus} type="button" className={styles.plus} aria-label="add to the scene" aria-expanded={open} aria-controls="world-play-tools"
      disabled={busy} onClick={event => { keyboard.current = event.detail === 0; setOpen(value => !value) }}>+</button>
  </div>
}
