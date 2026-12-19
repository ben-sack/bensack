import { useEffect, useRef, useState } from 'react'
import { OBJECT_PRESETS, SCENE_ADDITIONS } from '../lib/world/scene-objects.mjs'
import { ACTIVE_SCENES } from '../lib/world/scene-config.mjs'
import styles from './WorldPlay.module.css'

// World play's mark beside "explore": shown by the visitor's own moves (each
// move is a pulse), it fades and blurs away after a quiet spell and returns on
// the next move. Loaded only on the first pick-up; never part of Home's load.
type PlayRuntime = {
  addCloud: () => void
  addObject: (kind: string) => void
  resetScene: () => boolean
  setScene: (scene: string) => void
}
// The scene switch names what the visitor sees, not the internal scene key.
const SCENE_NAMES: Record<string, string> = { coastal: 'beach', alpine: 'forest' }
const SCENE_ORDER = ['coastal', ...ACTIVE_SCENES.filter(name => name !== 'coastal')]
const IDLE_MS = 8000

// Glyph candidates for Ben's review (development `?plus=a|b|c`; b is recommended).
type Mark = 'a' | 'b' | 'c'
function PlayMark({ mark }: { mark: Mark }) {
  return <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {/* a: a pencil glint, the four-point sparkle of something new in the scene */}
    {mark === 'a' && <><path d="M9 2.2c.35 3.6 2.1 5.4 5.8 6.8-3.7 1.3-5.45 3.1-5.8 6.8-.4-3.7-2.15-5.5-5.8-6.8C6.85 7.6 8.6 5.8 9 2.2Z" /><path d="M14.6 2.6v2.2M13.5 3.7h2.2" strokeWidth=".9" /></>}
    {/* b: a small sketched cloud carrying a +, the thing visitors move first */}
    {mark === 'b' && <><path d="M4.6 13.2h8.9a2.7 2.7 0 0 0 .3-5.38A3.9 3.9 0 0 0 6.3 6.4a2.9 2.9 0 0 0-1.7 6.8Z" /><path d="M9.2 8.4v3.2M7.6 10h3.2" strokeWidth="1" /></>}
    {/* c: a hand-drawn ring, slightly open, around a + (a pencil seal) */}
    {mark === 'c' && <><path d="M14.9 7.3A6.1 6.1 0 1 1 11.6 3.4" /><path d="M9 6.3v5.4M6.3 9h5.4" /></>}
  </svg>
}

type Props = { runtime: { current: PlayRuntime | null | undefined }; scene: string; busy: boolean; pulse: number; hold?: boolean
  // Development only: the full scenery editor (select, scale, flip, remove).
  advanced?: { on: boolean; toggle: () => void } }

export default function WorldPlay({ runtime, scene, busy, pulse, hold = false, advanced }: Props) {
  const root = useRef<HTMLDivElement>(null), plus = useRef<HTMLButtonElement>(null), panel = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false), [shown, setShown] = useState(true), [engaged, setEngaged] = useState(false)
  const [mark, setMark] = useState<Mark>('b')
  // Focus moves into the tools only when they were opened from the keyboard.
  const keyboard = useRef(false)
  const additions = SCENE_ADDITIONS[scene as keyof typeof SCENE_ADDITIONS] || []
  useEffect(() => {
    if (process.env.NODE_ENV === 'production') return
    const choice = new URLSearchParams(window.location.search).get('plus')
    if (choice === 'a' || choice === 'b' || choice === 'c') setMark(choice)
  }, [])

  // Each move (or use of the tools) shows the mark; it fades after IDLE_MS
  // unless the tools are open, hovered or focused.
  const [touch, setTouch] = useState(0)
  useEffect(() => { setShown(true); setTouch(value => value + 1) }, [pulse])
  useEffect(() => {
    if (open || engaged || hold) { setShown(true); return }
    const timer = setTimeout(() => setShown(false), IDLE_MS)
    return () => clearTimeout(timer)
  }, [touch, open, engaged, hold])
  const used = () => setTouch(value => value + 1)

  useEffect(() => { if (open && keyboard.current) panel.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true }) }, [open])
  useEffect(() => {
    if (!open) return
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', outside, true)
    return () => document.removeEventListener('pointerdown', outside, true)
  }, [open])

  const close = () => { setOpen(false); plus.current?.focus({ preventScroll: true }) }
  return <div ref={root} className={styles.play} data-shown={shown || undefined} {...(!shown ? { inert: '' } as object : {})}
    onPointerEnter={() => setEngaged(true)} onPointerLeave={() => setEngaged(false)}
    onFocus={() => setEngaged(true)} onBlur={event => { if (!root.current?.contains(event.relatedTarget as Node)) setEngaged(false) }}
    onKeyDown={event => { if (event.key === 'Escape' && open) { event.preventDefault(); close() } }}>
    <button ref={plus} type="button" className={styles.plus} aria-label="scene tools" aria-expanded={open} aria-controls="world-play-tools"
      onClick={event => { keyboard.current = event.detail === 0; setOpen(value => !value) }}><PlayMark mark={mark} /></button>
    <div ref={panel} id="world-play-tools" className={styles.panel} role="group" aria-label="scene tools" hidden={!open} onClick={used}>
      <div className={styles.scenes} role="group" aria-label="scene">
        {SCENE_ORDER.map((name, index) => <span key={name}>{index > 0 && <span aria-hidden="true" className={styles.dot}>·</span>}
          <button type="button" disabled={busy} aria-pressed={scene === name} aria-label={SCENE_NAMES[name] + ' scene'}
            onClick={() => runtime.current?.setScene(name)}>{SCENE_NAMES[name]}</button></span>)}
      </div>
      <div className={styles.rule} aria-hidden="true" />
      <div role="group" aria-label="add">
        {additions.map(kind => <button key={kind} type="button" disabled={busy} aria-label={'add ' + (kind === 'cloud' ? 'cloud' : OBJECT_PRESETS[kind].label)}
          onClick={() => kind === 'cloud' ? runtime.current?.addCloud() : runtime.current?.addObject(kind)}>
          + {kind === 'cloud' ? 'cloud' : OBJECT_PRESETS[kind].label}</button>)}
      </div>
      <button type="button" className={styles.quiet} disabled={busy} onClick={() => { runtime.current?.resetScene(); close() }}>reset scene</button>
      {advanced && <button type="button" className={styles.quiet} aria-pressed={advanced.on} onClick={advanced.toggle}>advanced{advanced.on ? ' ✓' : ''}</button>}
    </div>
  </div>
}
