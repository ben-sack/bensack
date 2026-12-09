import { useEffect, useRef, useState } from 'react'
import { useTheme } from 'next-themes'
import SEO from '../components/SEO'
import styles from '../components/WorldPreview.module.css'

// Working copy: kept separate from the entrance and easy to revise.
const COPY = { name: 'ben sack.', role: 'engineer at', ending: 'usually making', perch: 'something.' }
type WorldObject = { id: string; kind: string; label: string; x: number; y: number; size: number; mirror: boolean }
type WorldStatus = { ready?: boolean; paused?: boolean; scene?: string; destination?: string; weather?: string; dog?: boolean; wind?: number; objects?: WorldObject[]; selectedObject?: string; notice?: string; error?: string }
type Runtime = {
  setTheme: (dark: boolean) => void
  setPaused: (paused: boolean) => void
  setScene: (scene: string) => void
  setWeather: (weather: string) => void
  setDog: (enabled: boolean) => void
  setWind: (value: number) => void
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
  const perch = useRef<HTMLSpanElement>(null)
  const runtime = useRef<Runtime | null>(null)
  const { resolvedTheme } = useTheme()
  const dark = useRef(resolvedTheme === 'dark')
  const [status, setStatus] = useState<WorldStatus>({ ready: false, paused: false, scene: 'coastal', weather: 'none', dog: true })
  const [controls, setControls] = useState(false)
  const selected = status.objects?.find(object => object.id === status.selectedObject)

  useEffect(() => {
    let cancelled = false
    import('../lib/world/runtime.mjs').then(({ createWorld }) => {
      if (cancelled || !canvas.current || !perch.current) return
      runtime.current = createWorld({ canvas: canvas.current, perchElement: perch.current, dark: dark.current,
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

  return <>
    <SEO description="Engineer. Maker. Venice." />
    <div className={styles.world}>
      <canvas ref={canvas} className={styles.canvas} aria-hidden="true" />
      <div className={styles.intro}>
        <TimeLocation />
        <p className={styles.copy}>
          <span className={styles.name}>{COPY.name}</span>{' '}{COPY.role}{' '}
          <a href="https://databricks.com" target="_blank" rel="noopener noreferrer">databricks</a>.{' '}
          {COPY.ending.split(' ').map(word => <span key={word}><span data-world-perch>{word}</span>{' '}</span>)}
          <span ref={perch} data-world-perch className={styles.perch}>{COPY.perch}</span>
        </p>
        <h1 className="vh">Ben Sack — Engineer at Databricks. Venice, California.</h1>
      </div>
      <div className={styles.customize}>
        {status.error && <p className={styles.error} role="status">{status.error}</p>}
        {status.ready && <>
          {controls && <div id="world-settings" className={styles.panel}>
            <button type="button" onClick={() => runtime.current?.setPaused(!status.paused)}>{status.paused ? 'resume world' : 'pause world'}</button>
            <label>landscape<select value={status.destination || status.scene} onChange={e => runtime.current?.setScene(e.target.value)}>
              <option value="meadow">meadow</option><option value="alpine">alpine</option><option value="coastal">coastal</option>
            </select></label>
            <label>weather<select value={status.weather} onChange={e => runtime.current?.setWeather(e.target.value)}>
              <option value="none">clear</option><option value="rain">rain</option><option value="snow">snow</option>
            </select></label>
            <label>wind<input aria-label="wind" type="range" min="0" max="1" step=".05" value={status.wind ?? .25} onChange={e => runtime.current?.setWind(Number(e.target.value))} /></label>
            <label className={styles.companion}>Labrador<input type="checkbox" checked={status.dog} onChange={e => runtime.current?.setDog(e.target.checked)} /></label>
            <details className={styles.sceneryEditor}>
              <summary>edit scenery</summary>
              <fieldset disabled={!!status.destination}>
                <label>object<select aria-label="scenery object" value={status.selectedObject || ''} onChange={e => runtime.current?.selectObject(e.target.value)}>
                  <option value="">choose an object</option>
                  {status.objects?.map(object => <option key={object.id} value={object.id}>{object.label}</option>)}
                </select></label>
                {selected && <>
                  <label>position · {Math.round(selected.x)}<input aria-label="object horizontal position" type="range" min={selected.kind === 'coast-grass' ? '0' : '65'} max={selected.kind === 'coast-grass' ? '900' : '835'} step="1" value={selected.x} onChange={e => runtime.current?.updateObject(selected.id, { x: Number(e.target.value) })} /></label>
                  {selected.kind === 'driftwood' && <label>height · {Math.round(selected.y)}<input aria-label="object vertical position" type="range" min="450" max="490" step="1" value={selected.y} onChange={e => runtime.current?.updateObject(selected.id, { y: Number(e.target.value) })} /></label>}
                  <label>size · {Math.round(selected.size)}<input aria-label="object size" type="range" min={selected.kind === 'coast-grass' ? '8' : '18'} max={selected.kind === 'coast-grass' ? '80' : '55'} step="1" value={selected.size} onChange={e => runtime.current?.updateObject(selected.id, { size: Number(e.target.value) })} /></label>
                  <label className={styles.companion}>mirror<input type="checkbox" checked={selected.mirror} onChange={e => runtime.current?.updateObject(selected.id, { mirror: e.target.checked })} /></label>
                  <div className={styles.objectActions}>
                    {selected.id.startsWith('rocks:') && <button type="button" onClick={() => runtime.current?.seatObject(selected.id)}>sit on object</button>}
                    <button type="button" onClick={() => runtime.current?.removeObject(selected.id)}>remove object</button>
                  </div>
                </>}
                <div className={styles.objectActions}>
                  <button type="button" onClick={() => runtime.current?.addObject('driftwood')}>add driftwood</button>
                  <button type="button" onClick={() => runtime.current?.addObject('coast-grass')}>add dune grass</button>
                </div>
              </fieldset>
            </details>
            {(status.destination || status.notice) && <p className={styles.notice} role="status">{status.destination ? 'moving to '+status.destination+'…' : status.notice}</p>}
          </div>}
          <button type="button" aria-expanded={controls} aria-controls="world-settings" onClick={() => setControls(value => !value)}>{controls ? 'close' : 'customize world'}</button>
        </>}
      </div>
    </div>
  </>
}
