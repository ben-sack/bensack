import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { OBJECT_PRESETS, SCENE_ADDITIONS } from '../lib/world/scene-objects.mjs'
import { ACTIVE_SCENES } from '../lib/world/scene-config.mjs'
import styles from './WorldPlay.module.css'

// World play's mark beside "explore": shown by the visitor's own moves (each
// move is a pulse), it fades and blurs away after a quiet spell and returns on
// the next move, or whenever keyboard focus reaches it (faded, it stays in the
// tab order). Loaded on the first pick-up or focus; never part of Home's load.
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

function KeyFace() {
  return <span className={styles.rise} aria-hidden="true">
    <span className={styles.cap}>
      <svg viewBox="0 0 24 18" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
        <g className={styles.lead}>
          <path d="m3 15 1.7-4.9L12.6 2q.8-.8 1.6 0l1.9 1.9q.8.9 0 1.7l-8 7.9z" strokeWidth="1.15"/>
          <path d="m5 10.1 3.2 3.2m-1.5-1.8 6.4-6.4" strokeWidth="1"/>
          <path d="m11.7 3.3 3.1 3.1" stroke="#ffbf9e" strokeWidth="1.8"/>
          <path d="m3.4 14.5.9-2 1.2 1.3z" fill="currentColor"/>
        </g>
        <path className={styles.cross} d="M18 8.9v6.2M14.9 12h6.2" strokeWidth="1.7"/>
      </svg>
    </span>
  </span>
}

// The little drawings in the tool palette correspond to the active scene's
// own additions. All controls still use the runtime's labels and commands.
function Sketch({ name }: { name: string }) {
  return <svg className={styles.sketch} viewBox="0 0 32 24" fill="none" stroke="currentColor" strokeWidth="1.35"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {name === 'coastal' && <>
      <path d="M2 14h28M8 14a8 8 0 0 1 16 0M5 18h12m3 0h7m-16 3h8"/>
      <path d="M16 1v2M6 5l1.5 1.5M26 5l-1.5 1.5"/>
    </>}
    {name === 'alpine' && <path d="m12 18 7-8h-4l7-8 6 8h-3l6 8H12Zm10 0v4M2 10l5-6 4 5H9l3 4-4 5H1l4-8H2Zm5 8v3"/>}
    {name === 'cloud' && <>
      <path d="M8 18c-7 0-7-9.8-.5-10C9.4 0 21 0 23 8c7-.6 8.5 10 .7 10-5 .2-10.4-.3-15.7 0Z"/>
      <path d="M4.8 14.2q.5 2.6 4.3 2.3M9 8q1-3 4-3.8m1.1 16H25" opacity=".46" strokeWidth=".9"/>
    </>}
    {name === 'boulder' && <>
      <path d="M3 19 6 9l8-5 9 2 6 12-7 2-17-.2ZM6 9l9 1 8-4m-8 4 2 9"/>
      <path d="m18 11 4-2m-4 5 5-4m-4 7 5-5m-3 6 4-4m-1 4 2-2" opacity=".55" strokeWidth=".9"/>
    </>}
    {name === 'driftwood' && <>
      <path d="m2 15 9-3-3-7 3 1 5 5 8-2 5-5-1 7-6 4-9 1-9 3z"/>
      <path d="m6 16 7-2 9-1 4-3m-13 3-2-3" opacity=".55" strokeWidth=".9"/>
    </>}
    {(name === 'grass' || name === 'coast-grass') && <>
      <path d="M3 20q4-2 10 0h16m-13-1Q14 7 20 3m-3 16q2-12 10-13m-7 13q4-7 10-7m-17 7Q12 9 5 5m5 14q-2-6-8-6"/>
      <path d="M15 18q-1-8-4-11m7 11 5-8m-10 8-5-6m14 7 5-3" opacity=".55" strokeWidth=".8"/>
    </>}
  </svg>
}

type Props = { runtime: { current: PlayRuntime | null | undefined }; scene: string; busy: boolean; pulse: number; hold?: boolean
  // Revealed by keyboard focus (Tab from "explore"): take that focus on mount.
  focusOnMount?: boolean
  // Development only: the full scenery editor (select, scale, flip, remove).
  advanced?: { on: boolean; toggle: () => void } }

export default function WorldPlay({ runtime, scene, busy, pulse, hold = false, focusOnMount = false, advanced }: Props) {
  const root = useRef<HTMLDivElement>(null), trigger = useRef<HTMLButtonElement>(null), panel = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false), [shown, setShown] = useState(true), [engaged, setEngaged] = useState(false)
  // Focus moves into the tools only when they were opened from the keyboard.
  const keyboard = useRef(false)
  const additions = SCENE_ADDITIONS[scene as keyof typeof SCENE_ADDITIONS] || []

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
  useLayoutEffect(() => { if (focusOnMount) trigger.current?.focus({ preventScroll: true }) }, [])

  useEffect(() => { if (open && keyboard.current) panel.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true }) }, [open])
  useEffect(() => {
    if (!open) return
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', outside, true)
    return () => document.removeEventListener('pointerdown', outside, true)
  }, [open])

  const close = () => { setOpen(false); trigger.current?.focus({ preventScroll: true }) }
  return <div ref={root} className={styles.play} data-shown={shown || undefined}
    onPointerEnter={() => setEngaged(true)} onPointerLeave={() => setEngaged(false)}
    onFocus={() => setEngaged(true)} onBlur={event => { if (!root.current?.contains(event.relatedTarget as Node)) setEngaged(false) }}
    onKeyDown={event => { if (event.key === 'Escape' && open) { event.preventDefault(); close() } }}>
    <button ref={trigger} type="button" className={styles.key} aria-label="edit scene" aria-expanded={open} aria-controls="world-play-tools"
      onPointerDown={event => { if (event.isPrimary && event.button === 0) event.currentTarget.setAttribute('data-held', '') }}
      onPointerUp={event => event.currentTarget.removeAttribute('data-held')}
      onPointerLeave={event => event.currentTarget.removeAttribute('data-held')}
      onPointerCancel={event => event.currentTarget.removeAttribute('data-held')}
      onClick={event => { keyboard.current = event.detail === 0; setOpen(value => !value) }}>
      <KeyFace />
    </button>
    <div ref={panel} id="world-play-tools" className={styles.panel} role="group" aria-label="scene tools" hidden={!open} onClick={used}>
      <div className={styles.scenes} role="group" aria-label="scene">
        {SCENE_ORDER.map(name => <button key={name} type="button" disabled={busy} aria-pressed={scene === name}
          aria-label={SCENE_NAMES[name] + ' scene'} onClick={() => runtime.current?.setScene(name)}>
          <Sketch name={name} />{SCENE_NAMES[name]}</button>)}
      </div>
      <div className={styles.add} role="group" aria-label="add">
        {additions.map(kind => <button key={kind} type="button" disabled={busy} aria-label={'add ' + (kind === 'cloud' ? 'cloud' : OBJECT_PRESETS[kind].label)}
          onClick={() => kind === 'cloud' ? runtime.current?.addCloud() : runtime.current?.addObject(kind)}>
          <Sketch name={kind} />{kind === 'cloud' ? 'cloud' : OBJECT_PRESETS[kind].label}</button>)}
      </div>
      <button type="button" className={styles.quiet} disabled={busy} onClick={() => { runtime.current?.resetScene(); close() }}>reset scene</button>
      {advanced && <button type="button" className={styles.quiet} aria-pressed={advanced.on}
        onClick={() => { advanced.toggle(); close() }}>advanced{advanced.on ? ' ✓' : ''}</button>}
    </div>
  </div>
}
