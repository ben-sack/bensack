import { useEffect, useRef, useState } from 'react'
import { useTheme } from 'next-themes'
import SEO from '../components/SEO'
import styles from '../components/WorldPreview.module.css'

// Working copy: kept separate from the entrance and easy to revise.
const COPY = { name: 'ben sack.', role: 'engineer at', ending: 'usually making', perch: 'something.' }
type WorldObject = { id: string; kind: string; label: string; x: number; y: number; size: number; mirror: boolean; weather?: string }
type WorldStatus = { ready?: boolean; paused?: boolean; scene?: string; destination?: string; weather?: string; dog?: boolean; wind?: number; objects?: WorldObject[]; selectedObject?: string; notice?: string; error?: string }
type Runtime = {
  setEditing: (enabled: boolean) => void
  setTheme: (dark: boolean) => void
  setPaused: (paused: boolean) => void
  setScene: (scene: string) => void
  addCloud: () => void
  selectObject: (id: string) => void
  updateObject: (id: string, patch: Partial<WorldObject>) => void
  addObject: (kind: string) => void
  removeObject: (id: string) => void
  seatObject: (id: string) => void
  dispose: () => void
}

function TimeLocation() {
  const [time, setTime] = useState('')
  useEffect(() => {
    const format = () => setTime(new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Los_Angeles', hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true,
    }).format(new Date()).toLowerCase())
    format()
    const interval = setInterval(format, 1000)
    return () => clearInterval(interval)
  }, [])
  return <header className={styles.meta}><time>{time}</time><span aria-hidden="true">·</span><span>venice, california</span></header>
}

export default function WorldPreview() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const nameTag = useRef<HTMLSpanElement>(null)
  const selection = useRef<HTMLDivElement>(null)
  const itemOptions = useRef<HTMLDetailsElement>(null)
  const perch = useRef<HTMLSpanElement>(null)
  const runtime = useRef<Runtime | null>(null)
  const { resolvedTheme } = useTheme()
  const dark = useRef(resolvedTheme === 'dark')
  const [status, setStatus] = useState<WorldStatus>({ ready: false, paused: false, scene: 'coastal', weather: 'none', dog: true })
  const [controls, setControls] = useState(false)
  const selected = status.objects?.find(object => object.id === status.selectedObject)
  const cloudSelected = selected?.id.startsWith('cloud:')

  useEffect(() => {
    let cancelled = false
    import('../lib/world/runtime.mjs').then(({ createWorld }) => {
      if (cancelled || !canvas.current || !perch.current) return
      runtime.current = createWorld({ canvas: canvas.current, nameTagElement: nameTag.current, selectionElement: selection.current, perchElement: perch.current, dark: dark.current,
        onStatus: setStatus })
    }).catch(error => {
      if (!cancelled) {
        console.error('World preview initialization:', error)
        setStatus({ error: 'The illustration could not load. The rest of the site is available.' })
      }
    })
    return () => { cancelled = true; runtime.current?.dispose(); runtime.current = null }
  }, [])

  useEffect(() => {
    dark.current = resolvedTheme === 'dark'
    runtime.current?.setTheme(dark.current)
  }, [resolvedTheme])

  useEffect(() => { runtime.current?.setEditing(controls) }, [controls])

  return <>
    <SEO description="Engineer. Maker. Venice." />
    <div className={styles.world}>
      <canvas ref={canvas} className={styles.canvas} data-editing={controls} aria-hidden="true" />
      <span ref={nameTag} className={styles.nameTag} role="tooltip" hidden />
      <div ref={selection} className={styles.selectionTools} role="group" aria-label="selected scenery" hidden>
        <span>{cloudSelected ? 'cloud' : selected?.kind.replace('coast-grass', 'dune grass')}</span>
        <button type="button" aria-label="remove selected scenery" onClick={() => runtime.current?.removeObject(status.selectedObject || '')}>remove</button>
        <button type="button" aria-label="deselect scenery" onClick={() => runtime.current?.selectObject('')}>×</button>
      </div>
      <div className={styles.intro}>
        <TimeLocation />
        <p className={styles.copy}>
          <span className={styles.name}>{COPY.name}</span>{' '}{COPY.role}{' '}
          <a href="https://databricks.com" target="_blank" rel="noopener noreferrer">databricks</a>.{' '}
          {COPY.ending.split(' ').map(word => <span key={word}><span data-world-perch>{word}</span>{' '}</span>)}
          <span ref={perch} data-world-perch className={styles.perch}>{COPY.perch}</span>
        </p>
        <h1 className="vh">Ben Sack — Engineer at Databricks. Venice, California.</h1>
      <div className={styles.customize}>
        {status.error && <p className={styles.error} role="status">{status.error}</p>}
        {status.ready && <>
          <div className={styles.toggleRow}>
            <span className={styles.rowLabel} aria-hidden="true">↳</span>
            <button className={styles.toggle} type="button" aria-expanded={controls} aria-controls="world-settings" onClick={() => setControls(value => !value)}>customize world</button>
            {controls && <button className={styles.pause} type="button" onClick={() => runtime.current?.setPaused(!status.paused)}>{status.paused ? 'resume world' : 'pause world'}</button>}
          </div>
          {controls && <div id="world-settings" className={styles.panel}>
            <div className={styles.controlRow} role="group" aria-label="landscape">
              <span className={styles.rowLabel}>scene</span>
              {['meadow', 'alpine', 'coastal'].map(scene => <button key={scene} type="button" aria-label={scene + ' scene'} aria-pressed={(status.destination || status.scene) === scene} onClick={() => runtime.current?.setScene(scene)}>{scene}</button>)}
            </div>
            <fieldset className={styles.additions} disabled={!!status.destination}>
              <legend className="vh">add scenery</legend>
              <div className={styles.controlRow}>
                <span className={styles.rowLabel}>add</span>
                <button type="button" aria-label="add cloud" onClick={() => { if (itemOptions.current) itemOptions.current.open = false; runtime.current?.addCloud() }}>cloud</button>
                <button type="button" aria-label="add driftwood" onClick={() => { if (itemOptions.current) itemOptions.current.open = false; runtime.current?.addObject('driftwood') }}>driftwood</button>
                <button type="button" aria-label="add dune grass" onClick={() => { if (itemOptions.current) itemOptions.current.open = false; runtime.current?.addObject('coast-grass') }}>dune grass</button>
              </div>
            </fieldset>
            <details ref={itemOptions} className={styles.sceneryEditor}>
              <summary>item options</summary>
              <fieldset disabled={!!status.destination}>
                <label>object<select aria-label="scenery object" value={status.selectedObject || ''} onChange={e => runtime.current?.selectObject(e.target.value)}>
                  <option value="">choose an object</option>
                  {status.objects?.map(object => <option key={object.id} value={object.id}>{object.label}</option>)}
                </select></label>
                {selected && <>
                  <label>size<input aria-label="object size" type="range" min={cloudSelected ? '12' : selected.kind === 'coast-grass' ? '8' : '18'} max={cloudSelected ? '100' : selected.kind === 'coast-grass' ? '80' : '55'} step="1" value={selected.size} onChange={e => runtime.current?.updateObject(selected.id, { size: Number(e.target.value) })} /></label>
                  {cloudSelected ? <label>weather<select aria-label="cloud weather" value={selected.weather || 'none'} onChange={e => runtime.current?.updateObject(selected.id, { weather: e.target.value })}>
                    <option value="none">clear</option><option value="rain">rain</option><option value="snow">snow</option>
                  </select></label> : <label className={styles.mirror}>mirror<input type="checkbox" checked={selected.mirror} onChange={e => runtime.current?.updateObject(selected.id, { mirror: e.target.checked })} /></label>}
                  <div className={styles.objectActions}>
                    {selected.id.startsWith('rocks:') && <button type="button" onClick={() => runtime.current?.seatObject(selected.id)}>sit on object</button>}
                    <button type="button" onClick={() => runtime.current?.removeObject(selected.id)}>remove object</button>
                  </div>
                  <p className={styles.hint}>arrow keys to move · delete to remove</p>
                </>}
              </fieldset>
            </details>
            {(status.destination || status.notice) && <p className={styles.notice} role="status">{status.destination ? 'moving to '+status.destination+'…' : status.notice}</p>}
          </div>}
        </>}
      </div>
      </div>
    </div>
  </>
}
