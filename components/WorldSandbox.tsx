import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import styles from './WorldPreview.module.css'
import own from './WorldSandbox.module.css'
import WorldEditorToolbar, { WorldIcon } from './WorldEditorToolbar'
import { ACTIVE_SCENES, DEFAULT_SCENE } from '../lib/world/scene-config.mjs'
import { OBJECT_PRESETS, SCENE_ADDITIONS } from '../lib/world/scene-objects.mjs'
import { sandboxFeatures } from '../lib/world/traversal-config.mjs'
import { sandboxSceneStorage, clearSandbox } from '../lib/world/sandbox-storage.mjs'
import { useWorldAmbience } from '../lib/useWorldAmbience'
import { PLAYGROUND_PATH } from '../lib/exhibits'
import { SANDBOX_PRESETS, SANDBOX_HINT_KEY } from '../lib/world/sandbox-presets.mjs'
import { setChromeHidden } from '../lib/uiChrome'

// The public Graphite world sandbox. It is a presentation shell, not a second
// engine: the same createWorld runtime, scheduler, renderers, living policy and
// traversal as Home, admitted with `sandboxFeatures()` (no welcome, no review
// APIs) and an injected sandbox scene store, so Home's saved layout and welcome
// claim are never read or written. Only one world exists: the route is isolated
// (ISOLATED_ROUTES), so retained Home is disposed before this one is built.

type WorldObject = { id: string; kind: string; size: number; mirror: boolean }
type Status = { ready?: boolean; paused?: boolean; scene?: string; destination?: string; selected?: WorldObject; notice?: string; error?: string }
type Runtime = {
  setEditing: (v: boolean) => void; reflowEditor: () => void; setPaused: (v: boolean) => void; setScene: (s: string) => void
  addCloud: () => void; addObject: (kind: string) => void; updateObject: (id: string, patch: Partial<WorldObject>) => void
  removeObject: (id: string) => void; dispose: () => void
}

const label = (scene: string) => scene === 'coastal' ? 'beach' : scene

export default function WorldSandbox() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const nameTag = useRef<HTMLSpanElement>(null)
  const selection = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const runtime = useRef<Runtime | null>(null)
  const [status, setStatus] = useState<Status>({ ready: false, scene: DEFAULT_SCENE })
  const [arranging, setArranging] = useState(false)
  const [revision, setRevision] = useState(0)
  const [reduced, setReduced] = useState(false)
  const [hint, setHint] = useState(false)
  const arrangement = useRef<(typeof SANDBOX_PRESETS)[number] | undefined>()
  useEffect(() => {
    const query = matchMedia('(hover: none) and (max-height: 520px)')
    const sync = () => { setChromeHidden(arranging && query.matches); runtime.current?.reflowEditor() }
    sync(); query.addEventListener('change', sync)
    return () => { query.removeEventListener('change', sync); setChromeHidden(false) }
  }, [arranging])
  useEffect(() => {
    try { setHint(sessionStorage.getItem(SANDBOX_HINT_KEY) !== 'seen') } catch { setHint(true) }
  }, [])
  useWorldAmbience(status)

  useEffect(() => {
    let cancelled = false
    setReduced(matchMedia('(prefers-reduced-motion: reduce)').matches)
    import('../lib/world/runtime.mjs').then(({ createWorld }) => {
      if (cancelled || !canvas.current) return
      const preset = arrangement.current
      arrangement.current = undefined
      runtime.current = createWorld({
        canvas: canvas.current, nameTagElement: nameTag.current, selectionElement: selection.current, dark: false,
        ...sandboxFeatures(),
        sceneStorage: sandboxSceneStorage(),
        arrangement: preset,
        // Avoid actual copy/controls, not a large empty panel rectangle. This
        // leaves safe toolbar positions beside the short-landscape control rows.
        getEditorAvoidRects: () => [
          ...Array.from(panel.current?.querySelectorAll<HTMLElement>('nav,h1,p,button') ?? [])
            .filter(el => el.getClientRects().length > 0).map(el => el.getBoundingClientRect()),
          document.getElementById('footer')?.getBoundingClientRect(),
        ].filter(Boolean),
        onStatus: (next: Status) => { if (!cancelled) setStatus(next) },
      })
    }).catch((error) => {
      if (cancelled) return
      console.error('World sandbox initialization:', error)
      setStatus({ error: 'The world could not load. The rest of the playground is available.' })
    })
    return () => { cancelled = true; runtime.current?.dispose(); runtime.current = null }
  }, [revision])

  useEffect(() => {
    runtime.current?.setEditing(arranging)
    if (!arranging && selection.current?.contains(document.activeElement)) canvas.current?.focus({ preventScroll: true })
  }, [arranging, status.ready])
  useEffect(() => { runtime.current?.reflowEditor() }, [arranging, status.ready])

  const reset = useCallback(() => {
    clearSandbox()
    setArranging(false)
    setStatus({ ready: false, scene: DEFAULT_SCENE })
    setRevision((r) => r + 1)
  }, [])

  const selected = status.selected
  const arrange = () => {
    setArranging(v => !v); setHint(false)
    try { sessionStorage.setItem(SANDBOX_HINT_KEY, 'seen') } catch { /* optional */ }
  }
  const applyPreset = (preset: (typeof SANDBOX_PRESETS)[number]) => {
    arrangement.current = preset
    setArranging(false)
    setStatus({ ready: false, scene: preset.scene })
    setRevision(r => r + 1)
  }
  const current = status.destination || status.scene || DEFAULT_SCENE
  const additions = SCENE_ADDITIONS[current as keyof typeof SCENE_ADDITIONS] ?? []
  return (
    <div className={`${styles.world} ${own.sandbox}`} data-world-sandbox={status.ready ? 'ready' : 'loading'}>
      <canvas ref={canvas} className={styles.canvas} data-world-audio-interaction data-editing={arranging}
        aria-hidden={!arranging} tabIndex={arranging ? 0 : -1} role={arranging ? 'group' : undefined}
        aria-label={arranging ? 'world editor' : undefined} aria-describedby={arranging ? 'sandbox-edit-help' : undefined} />
      <p id="sandbox-edit-help" className="vh" hidden={!arranging}>Press Enter to select the next scene object, or Shift and Enter for the previous one. Arrow keys move the selection. Delete removes it. Escape deselects.</p>
      <span ref={nameTag} className={styles.nameTag} role="tooltip" hidden />
      <WorldEditorToolbar ref={selection} selected={selected} disabled={!arranging || !!status.destination}
        onScale={(size) => selected && runtime.current?.updateObject(selected.id, { size })}
        onFlip={() => selected && runtime.current?.updateObject(selected.id, { mirror: !selected.mirror })}
        onRemove={() => selected && runtime.current?.removeObject(selected.id)} />
      <div ref={panel} className={`${styles.intro} ${own.panel}`}>
        <nav aria-label="Breadcrumb" className={own.back}><Link href={PLAYGROUND_PATH}>← playground</Link></nav>
        <h1 className={own.title}>graphite world.</h1>
        <p className={own.lede}>The same world as the home page, yours to rearrange. Ben and Andy carry on around you. Changes stay in this tab and never touch the home page.</p>
        <div className={`${styles.customize} ${own.controls}`} data-world-audio-interaction>
          <div className={styles.controlRow} role="group" aria-label="scene">
            <span className={styles.rowLabel} aria-hidden="true">scene</span>
            {ACTIVE_SCENES.map((scene) => <button key={scene} type="button" disabled={!status.ready} aria-pressed={status.ready ? current === scene : undefined}
              aria-label={label(scene) + ' scene'} onClick={() => runtime.current?.setScene(scene)}>{label(scene)}</button>)}
          </div>
          <div className={styles.toggleRow}>
            <span className={styles.rowLabel} aria-hidden="true">↳</span>
            <button type="button" disabled={!status.ready || !!status.destination} aria-expanded={arranging} aria-controls="sandbox-additions" className={styles.toggle} onClick={arrange}>{arranging ? 'done arranging' : 'arrange the world'}</button>
            <button type="button" className={styles.pause} disabled={!status.ready || reduced} aria-label={status.paused ? 'resume the world' : 'pause the world'} title={reduced ? 'still for reduced motion' : status.paused ? 'resume' : 'pause'} onClick={() => runtime.current?.setPaused(!status.paused)}><WorldIcon name={status.paused ? 'play' : 'pause'} /></button>
            <button type="button" disabled={!status.ready && !status.error} title="Reset this tab’s sandbox only; Home stays unchanged" onClick={reset}>reset sandbox</button>
          </div>
          {arranging && <fieldset id="sandbox-additions" className={styles.additions} disabled={!!status.destination}>
            <legend className="vh">add scenery</legend>
            <div className={styles.controlRow}>
              <span className={styles.rowLabel} aria-hidden="true">add</span>
              {additions.map((kind) => <button key={kind} type="button" aria-label={'add ' + (kind === 'cloud' ? 'cloud' : OBJECT_PRESETS[kind].label)}
                onClick={() => kind === 'cloud' ? runtime.current?.addCloud() : runtime.current?.addObject(kind)}>+ {kind === 'cloud' ? 'cloud' : OBJECT_PRESETS[kind].label}</button>)}
            </div>
            <p className={own.hint}>Drag scenery to move it. Select a piece to scale, flip or remove it.</p>
            <div className={styles.controlRow} role="group" aria-label="starting arrangement">
              <span className={styles.rowLabel} aria-hidden="true">start</span>
              {SANDBOX_PRESETS.map(p => <button key={p.id} type="button" onClick={() => applyPreset(p)}>{p.label}</button>)}
            </div>
            <p className={own.hint}>Starting arrangements replace coastal obstacles only. Reset restores both original scenes.</p>
          </fieldset>}
          {hint && !arranging && <p className={own.hint}>Choose “arrange the world” to select, drag or add scenery.</p>}
          {(status.destination || status.notice) && <p className={styles.notice} role="status">{status.destination ? 'moving to ' + label(status.destination) + '…' : status.notice}</p>}
          {reduced && status.ready && <p className={own.hint}>Shown still for reduced motion. Arranging still works.</p>}
          {status.error && <p className={styles.error} role="status">{status.error}</p>}
        </div>
      </div>
    </div>
  )
}
