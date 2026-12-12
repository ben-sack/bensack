import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import styles from './WorldPreviewControls.module.css'

// Development-only review of the Work entrance and the compact typography
// terrain on the real Work page. Portaled outside the measured content so it
// never becomes a document blocker.
type Surface = { id: string; label: string; primary: boolean; x: number; y: number; w: number }
type Candidate = { from: string; target: string; dir: number; up?: boolean; ok: boolean; reason: string; landingX?: number; candidate?: { ok: boolean; reason: string } | null }
type Snapshot = {
  mode: string; consumed: boolean; admission: string; stage: string; paused: boolean; rate: number; owner: string
  phase: string; age: number; total: number; reason: string; handoffs: number; starts: number
  support: { id: string; kind: string; x: number; y: number; w: number } | null
  divider: { x: number; y: number; w: number; h: number } | null
  root: { x: number; y: number; viewportX: number; viewportY: number } | null
  scale: number | null; facing: number | null; frame: string | null; revealOffset: number; clipY: number | null
  terrain: string; terrainReason: string; policy: string; contactY: number | null; activity: string | null
  cadence: { frame: string; phase: string } | null
  review: { force: string | null; scale: number | null; contactOffset: number; perchInset: number; perch: string | null; diagnostics: boolean }
  surfaces: Surface[]; routes: { support: string; scale: number; candidates: Candidate[] } | null
}
type EntranceAPI = {
  inspect: () => Snapshot; skip: () => boolean
  replay: (o: { mode: string; facing: number; terrain?: string | null; scale?: number | null; contact?: number; inset?: number; perch?: string | null }) => boolean
  pause: (v: boolean) => boolean; step: () => boolean; setRate: (r: number) => number
  routes: () => Snapshot['routes']; diagnostics: (v: boolean) => boolean
}
type WorldAPI = { entrance?: EntranceAPI; review?: (name: string, id?: string | null, options?: Record<string, unknown>) => Promise<boolean> }
const PHASES: Record<string, string> = {
  waiting: 'Waiting for a settled surface', hidden: 'Hidden behind the support', gripReveal: 'Hands appearing', grip: 'Gripping the edge',
  peek: 'Head and shoulders', pull: 'Pulling up', hoist: 'Hoisting onto the line', recover: 'Recovering', climbEndpoint: 'Standing on the support',
  settle: 'Settling', sitDown: 'Sitting down', autonomous: 'Work autonomy',
}
const POSES = [['sit', 'Sit'], ['rest', 'Rest'], ['read', 'Read'], ['sketch', 'Sketch'], ['walk', 'Walk'], ['stretch', 'Stretch']] as const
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
  if (s.terrain === 'none') return `No character: ${s.terrainReason}.`
  if (s.mode === 'instant') return 'Showing the instant-seat rollback: Ben appears seated.'
  const a = s.admission
  if (a === 'admitted' || a.startsWith('confirming') || a.startsWith('waiting')) return null
  if (a.startsWith('admitted')) return `Climb ${a}.`
  return `Climb declined safely (${a}). Ben uses the safe seated placement instead.`
}

export default function WorkEntranceControls({ canvas }: { canvas: React.RefObject<HTMLCanvasElement> }) {
  const [mounted, setMounted] = useState(false), [open, setOpen] = useState(false)
  const [mode, setMode] = useState('climb'), [facing, setFacing] = useState('1')
  const [terrain, setTerrain] = useState('auto'), [scale, setScale] = useState('auto'), [perch, setPerch] = useState('')
  const [contact, setContact] = useState(0), [inset, setInset] = useState(1)
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null), [details, setDetails] = useState<Snapshot | null>(null)
  const launch = useRef<HTMLButtonElement>(null)
  const world = () => (canvas.current as unknown as { __documentWorld?: WorldAPI } | null)?.__documentWorld ?? null
  const api = () => world()?.entrance ?? null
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
  const s = snapshot, ready = !!api(), active = s?.stage === 'entrance', typographic = s?.terrain === 'typography'
  const close = () => { setOpen(false); launch.current?.focus() }
  const label = !ready ? 'Loading Work world' : s?.paused ? 'Paused' : PHASES[s?.phase ?? 'waiting'] ?? s?.phase
  const note = feedback(s)
  const replay = () => api()?.replay({ mode, facing: Number(facing), terrain: terrain === 'auto' ? null : terrain,
    scale: scale === 'auto' ? null : Number(scale), contact, inset, perch: perch || null })
  const pose = (name: string) => { void world()?.review?.(name) }
  const routes = s?.routes?.candidates ?? []
  return createPortal(<div data-work-entrance-controls className={styles.root} onKeyDown={e => { if (e.key === 'Escape' && open) { e.stopPropagation(); close() } }}>
    <button ref={launch} className={styles.launcher} aria-expanded={open} aria-controls="work-entrance-panel" onClick={() => setOpen(!open)}>
      <Icon name="sliders" />Work entrance<span className={styles.dev}>dev</span></button>
    {open && <aside id="work-entrance-panel" className={styles.panel} aria-label="Work entrance review">
      <header className={styles.header}><div><span className={styles.eyebrow}>Animation workspace</span><h2>Work</h2></div>
        <button className={styles.iconButton} onClick={close} aria-label="Hide Work entrance controls" title="Hide controls · Esc"><Icon name="close" /></button></header>
      <div className={styles.status} role="status"><span className={s?.paused ? styles.pausedDot : styles.dot} /><strong>{label}</strong><span>{s?.owner ?? 'Work document world'} · {s?.terrain ?? '—'}</span></div>
      <div className={styles.body}>
        <section className={styles.section} aria-label="Entrance selection">
          <label className={styles.label} htmlFor="work-entrance-mode">Entrance</label>
          <select id="work-entrance-mode" value={mode} onChange={e => setMode(e.target.value)}>
            <option value="climb">Climb onto the support · production</option>
            <option value="instant">Instant seat · rollback</option>
          </select>
          <div className={styles.description}><span>{mode === 'climb' ? 'About 3 seconds' : 'Immediate'}</span>
            <p>{mode === 'climb' ? 'Hidden behind the real divider or title lettering, Ben grips the edge, pulls up, recovers, sits down and returns to ordinary Work life.' : 'The earlier entrance, kept as the rollback and safe fallback: Ben appears already seated and dangling.'}</p></div>
          {mode === 'climb' && <div className={styles.fields}><label>Facing<select aria-label="Entrance facing" value={facing} onChange={e => setFacing(e.target.value)}>
            <option value="1">Right · production</option><option value="-1">Left · review only</option></select></label></div>}
          {note && <p className={styles.warning}>{note}</p>}
        </section>
        <section className={styles.section} aria-label="Terrain"><h3>Terrain</h3>
          <div className={styles.fields}>
            <label>Terrain<select aria-label="Terrain" value={terrain} onChange={e => setTerrain(e.target.value)}>
              <option value="auto">Automatic (geometry)</option><option value="divider">Dividers · forced</option><option value="typography">Typography · forced</option></select></label>
            <label>Compact scale<select aria-label="Compact scale" value={scale} onChange={e => setScale(e.target.value)}>
              <option value="auto">0.375 · proposed</option><option value="0.42">0.42 · review</option><option value="0.5">0.5 · desktop reference</option></select></label>
            <label>Title perch<select aria-label="Title perch" value={perch} onChange={e => setPerch(e.target.value)}>
              <option value="">Current role (Architect)</option>{(s?.surfaces ?? []).filter(v => !v.primary).map(v => <option key={v.id} value={v.id}>{v.label}</option>)}</select></label>
            <label>Contact offset (px)<input aria-label="Contact offset" type="number" min={-4} max={4} step={0.5} value={contact} onChange={e => setContact(Number(e.target.value))} /></label>
            <label>Perch inset (px)<input aria-label="Perch inset" type="number" min={-6} max={12} step={1} value={inset} onChange={e => setInset(Number(e.target.value))} /></label>
          </div>
          <p className={styles.hint}>Applied on Replay. Automatic terrain uses dividers when the first Experience divider is at least 160 px wide (192 px to return from typography), titles otherwise.</p>
          <label className={styles.check}><input type="checkbox" checked={!!s?.review?.diagnostics} disabled={!ready} onChange={e => api()?.diagnostics(e.target.checked)} />Geometry diagnostics overlay</label>
        </section>
        {typographic && <section className={styles.section} aria-label="Poses"><h3>Poses on the current title</h3>
          <div className={styles.transport}>{POSES.slice(0, 3).map(([k, t]) => <button key={k} disabled={!ready || active} onClick={() => pose(k)}>{t}</button>)}</div>
          <div className={styles.transport} style={{ marginTop: 7 }}>{POSES.slice(3).map(([k, t]) => <button key={k} disabled={!ready || active} onClick={() => pose(k)}>{t}</button>)}</div>
          {s?.cadence && <p className={styles.hint}>Cadence: {s.cadence.frame} · {s.cadence.phase}</p>}
        </section>}
        {typographic && <section className={styles.section} aria-label="Routes"><h3>Vertical routes</h3>
          <div className={styles.transport}><button disabled={!ready || active} onClick={() => api()?.routes()}>Check routes from here</button></div>
          {routes.map(r => <div key={`${r.target}${r.dir}${r.up}`} className={styles.hint}>
            <strong>{r.up ? '↑' : '↓'} {r.target.split(':')[1]}{r.dir ? (r.dir > 0 ? ' →' : ' ←') : ''}</strong>: {r.ok ? 'certified (autonomous)' : r.reason}
            {r.candidate && <> · review candidate: {r.candidate.ok ? <button style={{ display: 'inline', padding: '2px 6px', marginLeft: 4 }} onClick={() => world()?.review?.('step', null, { target: r.target, dir: r.dir, candidate: true })}>Play</button> : r.candidate.reason}</>}
          </div>)}
          <p className={styles.hint}>Autonomy uses only strictly certified routes. Review candidates use a relaxed step-off past the last glyph and are never autonomous.</p>
        </section>}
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
            <dt>Terrain</dt><dd>{details.terrain} ({details.policy}) · {details.terrainReason}</dd>
            <dt>Admission</dt><dd>{details.admission}{details.reason ? ` · ended: ${details.reason}` : ''}</dd>
            <dt>Support</dt><dd>{details.support ? `${details.support.id} (${details.support.kind})` : '—'}</dd>
            <dt>Support box</dt><dd>{details.divider ? `${n(details.divider.x)}, ${n(details.divider.y)} · ${n(details.divider.w)} × ${n(details.divider.h)} px` : '—'}</dd>
            <dt>Contact line</dt><dd>{details.contactY === null ? '—' : `y ${n(details.contactY)} px (offset ${details.review.contactOffset})`}</dd>
            <dt>Root</dt><dd>{details.root ? `${n(details.root.x)}, ${n(details.root.y)} px (viewport ${n(details.root.viewportY)})` : '—'}</dd>
            <dt>Frame</dt><dd><code>{details.frame ?? '—'}</code> · reveal {n(details.revealOffset, 2)} px · {details.activity ?? 'no activity'}</dd>
            <dt>Scale · facing</dt><dd>{n(details.scale, 3)}× · {details.facing === -1 ? 'left' : 'right'}</dd>
            <dt>Clip line</dt><dd>{details.clipY === null ? 'none (full silhouette)' : `y ${n(details.clipY)} px`}</dd>
          </dl>}
        </details>
        <p className={styles.footer}>Development review only. Production runs the shipped divider climb without these controls; compact typography is review-gated.</p>
      </div>
      <div className={styles.controls}>
        <div className={styles.playRow}>
          <button className={styles.primary} disabled={!ready} onClick={replay}><Icon name="play" />Replay entrance</button>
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
