import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import styles from './WorldPreviewControls.module.css'
import { CRAFT_REVIEW_KEY, resetCraftEntranceClaim } from '../lib/world/craft-entrance.mjs'

// Development-only review of the Craft entrance and its alternatives on the
// real Craft page (never in production builds: DocumentWorld drops the import).
// Portaled outside the measured gallery, so it is never a document blocker.
// Replays bypass the proposed once-per-session claim; the selection persists
// for this tab so a reload shows the chosen candidate on a fresh claim.
type Snapshot = {
  candidate: string; consumed: boolean; admission: string; stage: string; paused: boolean; rate: number; owner: string; phase: string
  age: number; total: number; frame: string | null; activity: string | null; facing: number | null
  reveal: { t: number; progress: number; revealed: boolean; done: boolean } | null
  arrival: { x: number; walking: boolean; from: number } | null
  root: { x: number; y: number } | null
}
type EntranceAPI = { inspect: () => Snapshot; replay: (o: { mode: string }) => boolean; skip: () => boolean
  pause: (v: boolean) => boolean; step: () => boolean; setRate: (r: number) => number; diagnostics: (v: boolean) => boolean }

const CANDIDATES = [
  ['arrive', 'Arriving at the studio · production', 'Ben pulls up from behind the hairline at its far end (the approved climb, clipped at the line’s real edge), walks a few steps to his place, sits down natively and takes out his sketchbook.'],
  ['instant', 'Instant seat · rollback', 'The earlier placement, kept as the rollback and safe fallback: Ben is already seated and sketching when the page settles.'],
  ['drawn', 'Drawn into existence · not chosen', 'Ben is sketched in where he sits, using the Home scenery’s own graphite strokes and paper grain over a faint underdrawing. Review only.'],
] as const
const PHASES: Record<string, string> = {
  waiting: 'Waiting for a settled hairline', hidden: 'Hidden behind the hairline', gripReveal: 'Hands appearing', grip: 'Gripping the line',
  peek: 'Head and shoulders', pull: 'Pulling up', hoist: 'Hoisting onto the line', recover: 'Recovering', climbEndpoint: 'Standing on the line',
  settle: 'Settling', sitDown: 'Walking to his place, then sitting', autonomous: 'Craft autonomy',
}

export default function CraftEntranceControls({ canvas }: { canvas: React.RefObject<HTMLCanvasElement> }) {
  const [mounted, setMounted] = useState(false), [open, setOpen] = useState(false)
  const [mode, setMode] = useState('arrive'), [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const launch = useRef<HTMLButtonElement>(null)
  const api = () => (canvas.current as unknown as { __documentWorld?: { entrance?: EntranceAPI } } | null)?.__documentWorld?.entrance ?? null
  useEffect(() => {
    setMounted(true)
    try { setMode(window.sessionStorage.getItem(CRAFT_REVIEW_KEY) || 'arrive') } catch { /* default */ }
    const target = canvas.current
    if (!target) return
    // Transition events, plus a slow refresh while a reveal runs (dev only).
    const update = (e: Event) => setSnapshot((e as CustomEvent<Snapshot>).detail)
    target.addEventListener('document-world-entrance', update)
    const timer = setInterval(() => { const s = api()?.inspect(); if (s?.reveal || s?.stage === 'entrance') setSnapshot(s) }, 250)
    return () => { target.removeEventListener('document-world-entrance', update); clearInterval(timer) }
  }, [canvas])
  if (!mounted) return null
  const s = snapshot, ready = !!api()
  const close = () => { setOpen(false); launch.current?.focus() }
  const choose = (value: string) => { setMode(value); try { window.sessionStorage.setItem(CRAFT_REVIEW_KEY, value) } catch { /* review only */ } }
  const replay = () => { setSnapshot(null); api()?.replay({ mode }) }
  const label = !ready ? 'Loading Craft actor' : s?.paused ? 'Paused' : s?.reveal ? `Drawing in · ${Math.round(s.reveal.progress * 100)}%` : PHASES[s?.phase ?? 'waiting'] ?? s?.phase
  const description = CANDIDATES.find(c => c[0] === mode)?.[2]
  const declined = s && s.candidate !== 'instant' && s.admission && !['admitted', 'waiting for settled hairline', 'confirming settled hairline'].includes(s.admission)
  return createPortal(<div data-craft-entrance-controls className={styles.root} onKeyDown={e => { if (e.key === 'Escape' && open) { e.stopPropagation(); close() } }}>
    <button ref={launch} className={styles.launcher} aria-expanded={open} aria-controls="craft-entrance-panel" onClick={() => setOpen(!open)}>
      Craft entrance<span className={styles.dev}>dev</span></button>
    {open && <aside id="craft-entrance-panel" className={styles.panel} aria-label="Craft entrance review">
      <header className={styles.header}><div><span className={styles.eyebrow}>Animation workspace</span><h2>Craft</h2></div>
        <button className={styles.iconButton} onClick={close} aria-label="Hide Craft entrance controls" title="Hide controls · Esc">×</button></header>
      <div className={styles.status} role="status"><span className={s?.paused ? styles.pausedDot : styles.dot} /><strong>{label}</strong><span>{s?.owner ?? 'Craft document world'}</span></div>
      <div className={styles.body}>
        <section className={styles.section} aria-label="Candidate">
          <label className={styles.label} htmlFor="craft-entrance-mode">Arrival</label>
          <select id="craft-entrance-mode" value={mode} onChange={e => choose(e.target.value)}>
            {CANDIDATES.map(([id, title]) => <option key={id} value={id}>{title}</option>)}
          </select>
          <div className={styles.description}><span>{mode === 'instant' ? 'Immediate' : mode === 'arrive' ? 'About 5 seconds' : 'About 3 seconds'}</span><p>{description}</p></div>
          {declined && <p className={styles.warning}>Candidate declined safely ({s!.admission}). Ben uses the approved seated placement.</p>}
          <p className={styles.hint}>Reduced motion, narrow layouts (&lt; 640 px) and unsafe geometry keep the approved still seat. Production plays once per tab session; replays here bypass it.</p>
        </section>
        <section className={styles.section} aria-label="Inspection"><h3>Inspection</h3>
          <dl className={styles.inspector} style={{ display: 'grid', gridTemplateColumns: '90px 1fr', gap: '6px 10px', margin: 0 }}>
            <dt>Admission</dt><dd>{s?.admission ?? '—'}</dd>
            <dt>Stage</dt><dd>{s?.stage ?? '—'} · {s?.activity ?? 'standing'}</dd>
            <dt>Frame</dt><dd><code>{s?.frame ?? '—'}</code></dd>
            <dt>Walk</dt><dd>{s?.arrival ? `${s.arrival.from.toFixed(0)} → ${s.arrival.x.toFixed(0)} px${s.arrival.walking ? ' · walking' : ''}` : '—'}</dd>
          </dl>
          <label className={styles.check}><input type="checkbox" disabled={!ready} onChange={e => api()?.diagnostics(e.target.checked)} />Geometry diagnostics overlay</label>
        </section>
        <button className={styles.secondary} style={{ width: '100%' }} onClick={() => { resetCraftEntranceClaim(window.sessionStorage); setSnapshot(api()?.inspect() ?? null) }}>Reset session claim</button>
        <p className={styles.footer}>Development review only. Production plays the arrival; roll back with CRAFT_ENTRANCE_PRODUCTION=false.</p>
      </div>
      <div className={styles.controls}>
        <div className={styles.playRow}><button className={styles.primary} disabled={!ready} onClick={replay}>Replay arrival</button></div>
        <div className={styles.transport}>
          <button disabled={!ready} onClick={() => { api()?.pause(!s?.paused); setSnapshot(api()?.inspect() ?? null) }}>{s?.paused ? 'Resume' : 'Pause'}</button>
          <button disabled={!ready || !s?.paused} onClick={() => { api()?.step(); setSnapshot(api()?.inspect() ?? null) }}>Step</button>
          <select aria-label="Review speed" value={s?.rate ?? 1} onChange={e => { api()?.setRate(Number(e.target.value)); setSnapshot(api()?.inspect() ?? null) }} style={{ minHeight: 33, padding: 6 }}>
            <option value={1}>1×</option><option value={0.5}>0.5×</option><option value={0.25}>0.25×</option></select>
        </div>
      </div>
    </aside>}
  </div>, document.body)
}
