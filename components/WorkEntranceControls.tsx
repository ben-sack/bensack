import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import styles from './WorldPreviewControls.module.css'

// Development-only review of the Work divider entrance on the real Work page.
// Portaled outside the measured content so it never becomes a document blocker.
type Snapshot = {
  mode: string; consumed: boolean; admission: string; stage: string; paused: boolean; rate: number; owner: string
  phase: string; age: number; total: number; reason: string; handoffs: number; starts: number
  support: { id: string; kind: string; x: number; y: number; w: number } | null
  divider: { x: number; y: number; w: number; h: number } | null
  root: { x: number; y: number; viewportX: number; viewportY: number } | null
  scale: number | null; facing: number | null; frame: string | null; revealOffset: number; clipY: number | null
}
type EntranceAPI = {
  inspect: () => Snapshot; replay: (o: { mode: string; facing: number }) => boolean; skip: () => boolean
  pause: (v: boolean) => boolean; step: () => boolean; setRate: (r: number) => number
}
const PHASES: Record<string, string> = {
  waiting: 'Waiting for a settled divider', hidden: 'Hidden behind the divider', gripReveal: 'Hands appearing', grip: 'Gripping the divider',
  peek: 'Head and shoulders', pull: 'Pulling up', hoist: 'Hoisting onto the line', recover: 'Recovering', climbEndpoint: 'Standing on the divider',
  settle: 'Settling', sitDown: 'Sitting down', autonomous: 'Work autonomy',
}
const n = (v: number | null | undefined, d = 1) => v === null || v === undefined ? '—' : v.toFixed(d)
function Icon({ name }: { name: 'play' | 'pause' | 'close' | 'sliders' | 'step' | 'skip' }) {
  return <svg aria-hidden="true" viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    {name === 'play' ? <path d="m7 4 9 6-9 6Z" fill="currentColor" stroke="none" /> : name === 'pause' ? <path d="M7 5v10M13 5v10" strokeWidth="3" />
      : name === 'close' ? <path d="m5 5 10 10M15 5 5 15" /> : name === 'step' ? <><path d="m5 5 7 5-7 5Z" /><path d="M15 5v10" /></>
      : name === 'skip' ? <><path d="m4 5 6 5-6 5Z" /><path d="m10 5 6 5-6 5Z" /></>
      : <><path d="M4 5h12M4 10h12M4 15h12" /><path d="M7 3v4M13 8v4M8 13v4" strokeWidth="3" /></>}
  </svg>
}
function feedback(s: Snapshot | null) {
  if (!s) return null
  if (s.mode === 'instant') return 'Showing the instant-seat rollback: Ben appears seated.'
  const a = s.admission
  if (a === 'admitted' || a.startsWith('confirming') || a.startsWith('waiting')) return null
  return `Climb declined safely (${a}). Ben uses the current seated placement instead.`
}

export default function WorkEntranceControls({ canvas }: { canvas: React.RefObject<HTMLCanvasElement> }) {
  const [mounted, setMounted] = useState(false), [open, setOpen] = useState(false)
  const [mode, setMode] = useState('climb'), [facing, setFacing] = useState('1')
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null), [details, setDetails] = useState<Snapshot | null>(null)
  const launch = useRef<HTMLButtonElement>(null)
  const api = () => (canvas.current as unknown as { __documentWorld?: { entrance?: EntranceAPI } } | null)?.__documentWorld?.entrance ?? null
  useEffect(() => {
    setMounted(true)
    const target = canvas.current
    if (!target) return
    // Transition events only; no React poller or extra animation frame.
    const update = (e: Event) => setSnapshot((e as CustomEvent<Snapshot>).detail)
    target.addEventListener('document-world-entrance', update)
    setSnapshot(api()?.inspect() ?? null)
    return () => target.removeEventListener('document-world-entrance', update)
  }, [canvas])
  if (!mounted) return null
  const s = snapshot, ready = !!api(), active = s?.stage === 'entrance'
  const close = () => { setOpen(false); launch.current?.focus() }
  const label = !ready ? 'Loading Work world' : s?.paused ? 'Paused' : PHASES[s?.phase ?? 'waiting'] ?? s?.phase
  const note = feedback(s)
  return createPortal(<div data-work-entrance-controls className={styles.root} onKeyDown={e => { if (e.key === 'Escape' && open) { e.stopPropagation(); close() } }}>
    <button ref={launch} className={styles.launcher} aria-expanded={open} aria-controls="work-entrance-panel" onClick={() => setOpen(!open)}>
      <Icon name="sliders" />Work entrance<span className={styles.dev}>dev</span></button>
    {open && <aside id="work-entrance-panel" className={styles.panel} aria-label="Work entrance review">
      <header className={styles.header}><div><span className={styles.eyebrow}>Animation workspace</span><h2>Work</h2></div>
        <button className={styles.iconButton} onClick={close} aria-label="Hide Work entrance controls" title="Hide controls · Esc"><Icon name="close" /></button></header>
      <div className={styles.status} role="status"><span className={s?.paused ? styles.pausedDot : styles.dot} /><strong>{label}</strong><span>{s?.owner ?? 'Work document world'}</span></div>
      <div className={styles.body}>
        <section className={styles.section} aria-label="Entrance selection">
          <label className={styles.label} htmlFor="work-entrance-mode">Entrance</label>
          <select id="work-entrance-mode" value={mode} onChange={e => setMode(e.target.value)}>
            <option value="climb">Climb from behind the divider · production</option>
            <option value="instant">Instant seat · rollback</option>
          </select>
          <div className={styles.description}><span>{mode === 'climb' ? 'About 3 seconds' : 'Immediate'}</span>
            <p>{mode === 'climb' ? 'Hidden behind the real Experience divider, Ben grips the line, pulls up, recovers, sits down and returns to ordinary Work life.' : 'The earlier entrance, kept as the rollback and safe fallback: Ben appears already seated and dangling.'}</p></div>
          {mode === 'climb' && <div className={styles.fields}><label>Facing<select aria-label="Entrance facing" value={facing} onChange={e => setFacing(e.target.value)}>
            <option value="1">Right · production</option><option value="-1">Left · review only</option></select></label></div>}
          <p className={styles.hint}>Uses the actual Work markup, measured divider and runtime. Replay keeps your scroll position and picks the first safe divider in view.</p>
          {note && <p className={styles.warning}>{note}</p>}
        </section>
        <section className={styles.section} aria-label="Playback controls"><h3>Playback</h3>
          <label className={styles.speed}>Playback speed<select aria-label="Playback speed" value={s?.rate ?? 1} onChange={e => api()?.setRate(Number(e.target.value))}>
            <option value={1}>1× · normal</option><option value={.5}>0.5× · slow</option><option value={.25}>0.25× · very slow</option></select></label>
          <p className={styles.hint}>Pause holds the current pose. Step advances one 1/120-second simulation step.</p>
        </section>
        <details className={styles.inspector}><summary>Inspect entrance</summary><p>Values are read on refresh and stay still while you inspect them.</p>
          <button onClick={() => setDetails(api()?.inspect() ?? null)} disabled={!ready}>Refresh details</button>
          {details && <dl>
            <dt>Phase</dt><dd>{PHASES[details.phase] ?? details.phase} · {n(details.age, 2)} s</dd>
            <dt>Owner</dt><dd>{details.owner} · handoffs {details.handoffs}</dd>
            <dt>Admission</dt><dd>{details.admission}{details.reason ? ` · ended: ${details.reason}` : ''}</dd>
            <dt>Support</dt><dd>{details.support ? `${details.support.id} (${details.support.kind})` : '—'}</dd>
            <dt>Divider box</dt><dd>{details.divider ? `${n(details.divider.x)}, ${n(details.divider.y)} · ${n(details.divider.w)} × ${n(details.divider.h)} px` : '—'}</dd>
            <dt>Root</dt><dd>{details.root ? `${n(details.root.x)}, ${n(details.root.y)} px (viewport ${n(details.root.viewportY)})` : '—'}</dd>
            <dt>Frame</dt><dd><code>{details.frame ?? '—'}</code> · reveal {n(details.revealOffset, 2)} px</dd>
            <dt>Scale · facing</dt><dd>{n(details.scale, 3)}× · {details.facing === -1 ? 'left' : 'right'}</dd>
            <dt>Clip line</dt><dd>{details.clipY === null ? 'none (full silhouette)' : `y ${n(details.clipY)} px`}</dd>
          </dl>}
        </details>
        <p className={styles.footer}>Development review only. Production runs the climb without these controls.</p>
      </div>
      <div className={styles.controls}>
        <div className={styles.playRow}>
          <button className={styles.primary} disabled={!ready} onClick={() => api()?.replay({ mode, facing: Number(facing) })}><Icon name="play" />Replay entrance</button>
          <button className={styles.secondary} disabled={!ready || !active} onClick={() => api()?.skip()}><Icon name="skip" />Skip</button>
        </div>
        <div className={styles.transport}>
          <button disabled={!ready} aria-label={s?.paused ? 'resume Work world' : 'pause Work world'} onClick={() => api()?.pause(!s?.paused)}><Icon name={s?.paused ? 'play' : 'pause'} />{s?.paused ? 'Resume' : 'Pause'}</button>
          <button disabled={!ready || !s?.paused} onClick={() => { api()?.step(); setDetails(api()?.inspect() ?? null) }}><Icon name="step" />Step one frame</button>
        </div>
      </div>
    </aside>}
  </div>, document.body)
}
