import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTheme } from 'next-themes'
import dynamic from 'next/dynamic'
import type { BehaviorStatus } from './WorldBehaviorReview'
import type { PreviewOverview } from './WorldPreviewControls'
import SEO from './SEO'
import ExploreChip from './ExploreChip'
import WorkChooser from './WorkChooser'
import styles from './WorldPreview.module.css'
import WorldEditorToolbar, { WorldIcon } from './WorldEditorToolbar'
import { ACTIVE_SCENES, DEFAULT_SCENE } from '../lib/world/scene-config.mjs'
import { OBJECT_PRESETS, SCENE_ADDITIONS } from '../lib/world/scene-objects.mjs'
import { useWorldAmbience } from '../lib/useWorldAmbience'
import { worldFeatures } from '../lib/world/traversal-config.mjs'
import { worldPlayEnabled, WORLD_PLAY_PRODUCTION } from '../lib/world/play-gate.mjs'
import type { ExploreHandover } from './ExploreStage'
import { exploreStage } from './ExploreStage.style'

const WorldBehaviorReview=dynamic(()=>import('./WorldBehaviorReview'),{ssr:false})
const WorldTraversalReview=dynamic(()=>import('./WorldTraversalReview'),{ssr:false})
const WorldPreviewControls=dynamic(()=>import('./WorldPreviewControls'),{ssr:false})
// World play's "+" and tools: fetched on the first pick-up, never with Home.
const loadPlay = () => import('./WorldPlay')
const WorldPlay = dynamic(loadPlay, { ssr: false })
// Build-time gate (lib/explore/gate.mjs): with EXPLORE_PRODUCTION off, the
// inlined literal folds Explore out of production Home entirely.
const EXPLORE = process.env.NODE_ENV !== 'production' || process.env.EXPLORE_BUILD === '1'
// Inlined (not via EXPLORE) so webpack drops the import itself when off: no chunk.
const ExploreStage = process.env.NODE_ENV !== 'production' || process.env.EXPLORE_BUILD === '1' ? dynamic(() => import('./ExploreStage'), { ssr: false }) : null
// The Explore stage's styles load with Home, never at the press (see
// ExploreStage.style): inserting them then repainted the whole page.
if (process.env.NODE_ENV !== 'production' || process.env.EXPLORE_BUILD === '1') exploreStage()
// Intent (pointer over, touch or focus on "explore"): fetch Explore's code
// only, once, so the press starts on art rather than on scripts. No art and
// no idle prefetch: Home's own load is untouched until the visitor reaches.
let warmed = false
const warmExplore = process.env.NODE_ENV !== 'production' || process.env.EXPLORE_BUILD === '1' ? () => {
  if (warmed) return
  warmed = true
  const quiet = (p: Promise<unknown>) => { p.catch(() => { warmed = false }) }
  quiet(import('./ExploreStage')); quiet(import('../lib/anime-city/view.mjs')); quiet(import('../lib/anime-city/coast.mjs'))
} : undefined
// This module is admitted only for Home or /dev. Discover its runtime chunk as
// soon as that boundary loads, without adding Home requests to other routes.
// The promise retains code only; decoded artwork still belongs to each world.
const runtimeModule = typeof window === 'undefined' ? null : import('../lib/world/runtime.mjs').then(value => ({ value }), error => ({ error }))

// Working copy: kept separate from the entrance and easy to revise.
const COPY = { name: 'ben sack.', role: 'engineer at', ending: 'usually making', perch: 'something.' }
type WorldObject = { id: string; kind: string; size: number; mirror: boolean }
type WorldStatus = { ready?: boolean; paused?: boolean; scene?: string; destination?: string; selected?: WorldObject; notice?: string; error?: string; behavior?: BehaviorStatus; phase?: string; preview?: PreviewOverview }
type Runtime = {
  requestAction: (name: string, options?: Record<string, unknown>) => Promise<boolean>
  spawnProp: (kind: string) => Promise<boolean>
  cancelAction: () => void
  clearProp: () => void
  addReviewRock: () => void
  reviewTraversal?: (options:{kind:string;height:number;dir:number;mirror:boolean;seat:boolean;mode?:string;dark?:boolean;guides?:boolean}) => Promise<boolean>
  clearTraversalReview?: () => void
  setEditing: (enabled: boolean) => void
  reflowEditor: () => void
  setTheme: (dark: boolean) => void
  setPaused: (paused: boolean) => void
  setScene: (scene: string) => void
  addCloud: () => void
  updateObject: (id: string, patch: Partial<WorldObject>) => void
  addObject: (kind: string) => void
  removeObject: (id: string) => void
  resetScene: () => boolean
  dispose: () => void
  suspend?: () => boolean
  resume?: () => boolean
  memento?: () => HomeMemento | null
  exploreBegin?: (options?: { walk?: boolean }) => boolean
  exploreState?: () => ExploreHandover | null
  exploreEnd?: () => boolean
  exploreCatchUp?: (time: number, place?: { andy?: { x: number; facing: number } }) => boolean
}
type HomeMemento = { scene: string; ben: { x: number; facing: number }; andy: { x: number; facing: number } }
// Per-document Home memory for a runtime rebuilt after bounded eviction: an
// established scene does not replay its reveal; actors keep their last places.
const homeMemory: { established: boolean; memento: HomeMemento | null } = { established: false, memento: null }
// Browser-safe layout effect (the page is statically rendered).
const useClientLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

// Audio follows the visible Home only. Unmounting releases the world-audio
// registration exactly as leaving the route did before Home was retained.
function HomeAmbience({ status }: { status: WorldStatus }) { useWorldAmbience(status); return null }

function TimeLocation() {
  // Static HTML and the hydration render agree. Reserve the existing clock
  // footprint without publishing a stale build-time date; fill before paint.
  const [time, setTime] = useState('—:——:—— —')
  useClientLayoutEffect(() => {
    const format = () => setTime(new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Los_Angeles', hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true,
    }).format(new Date()).toLowerCase())
    format()
    const interval = setInterval(format, 1000)
    return () => clearInterval(interval)
  }, [])
  return <header className={styles.meta}><time>{time}</time><span aria-hidden="true">·</span><span>venice, california</span></header>
}

export default function WorldHome({ preview = false, active = true }: { preview?: boolean; active?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const nameTag = useRef<HTMLSpanElement>(null)
  const selection = useRef<HTMLDivElement>(null)
  const intro = useRef<HTMLDivElement>(null)
  const customize = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const perch = useRef<HTMLSpanElement>(null)
  const runtime = useRef<Runtime | null>(null)
  const { resolvedTheme, forcedTheme } = useTheme()
  const worldTheme = forcedTheme || resolvedTheme
  const dark = useRef(worldTheme === 'dark')
  const [status, setStatus] = useState<WorldStatus>({ ready: false, paused: false, scene: DEFAULT_SCENE })
  const activeRef = useRef(active), readyRef = useRef(false), pendingCreate = useRef<(() => void) | null>(null)
  const pendingStatus = useRef<WorldStatus | null>(null)
  activeRef.current = active
  readyRef.current = !!status.ready
  const [controls, setControls] = useState(false)
  // World play (gated): each move of the visitor's (a pulse) shows the mark
  // beside "explore"; it fades again when idle. Nothing about it is stored.
  const [pulse, setPulse] = useState(0)
  // Decided before first paint: with play on the header never shows "scene".
  const [playing, setPlaying] = useState(() => (WORLD_PLAY_PRODUCTION || process.env.WORLD_PLAY_REVIEW === '1') && !preview)
  useClientLayoutEffect(() => { setPlaying(!preview && worldPlayEnabled(window.location.search)) }, [preview])
  const playCursor = useRef('')
  // Keyboard reach: Tab from "explore" lands on an invisible "edit scene" stand-in
  // that loads the mark and hands focus to it, so the mark shows on focus too.
  const [focusReveal, setFocusReveal] = useState(false)
  const playProxy = useRef<HTMLButtonElement>(null)
  const revealByFocus = () => {
    loadPlay().then(() => { if (document.activeElement === playProxy.current) setFocusReveal(true) }).catch(() => {})
  }
  const [scenesOpen, setScenesOpen] = useState(false)
  const [studio,setStudio]=useState(false)
  const [legacyReview,setLegacyReview]=useState({behavior:false,traversal:false,supported:false})
  const [legacyRock,setLegacyRock]=useState<string>()
  useEffect(()=>{if(process.env.NODE_ENV==='production'&&preview){const q=new URLSearchParams(window.location.search);setLegacyReview({behavior:q.get('behaviors')==='1',traversal:q.get('traversal')==='1'||q.get('supported')==='1',supported:q.get('supported')==='1'})}},[preview])
  const [reviewRestart,setReviewRestart]=useState<{seed?:number;revision:number}>({revision:0})
  const [explore, setExplore] = useState<{ handover: Promise<ExploreHandover>; alpine: boolean; reduced: boolean } | null>(null)
  // Clear busy when the coast takes over. The lit chip fades with the intro.
  const [exploreShown, setExploreShown] = useState(false)
  useEffect(() => {
    if (!explore) { setExploreShown(false); return }
    // The pressed state paints on the next frame (explore-start-browser).
    const frame = requestAnimationFrame(() => performance.mark('explore:ack'))
    return () => cancelAnimationFrame(frame)
  }, [explore])
  // Tickets key Explore's history entries; random per page load, so an entry
  // left by an earlier load (same URL) is never mistaken for the live one.
  const exploreReturn = useRef<{ ambientTime: number; andy?: { x: number; facing: number } } | null>(null)
  const exploreHeld = useRef(false), exploreTicket = useRef(1 + Math.floor(Math.random() * 1e9)), exploreLive = useRef(false)
  // Explore: Home winds Ben down with its own transitions, the coast loads
  // meanwhile, then Home suspends (one loop) until the visitor comes back.
  function startExplore(event: { currentTarget: HTMLElement }) {
    if (!EXPLORE) return
    const world = runtime.current
    if (preview || explore || !world?.exploreBegin || !world.exploreState) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!world.exploreBegin({ walk: !reduced })) return
    // The pressed label paints with this task's frame, ahead of React's
    // commit (which then renders the same attribute).
    event.currentTarget.setAttribute('aria-busy', 'true')
    const ticket = ++exploreTicket.current, begun = performance.now()
    const handover = new Promise<ExploreHandover>(resolve => {
      const poll = () => {
        if (ticket !== exploreTicket.current) return
        const state = world.exploreState?.()
        if (!state) return
        // Reduced motion never shows the hand-over; a stuck wind-down hands over anyway.
        if (state.settled || reduced || performance.now() - begun > 12000) resolve(state)
        else requestAnimationFrame(poll)
      }
      poll()
    })
    exploreLive.current = true
    window.history.pushState({ ...window.history.state, __explore: ticket }, '')
    setScenesOpen(false); setControls(false)
    setExplore({ handover, alpine: (status.destination || status.scene) === 'alpine', reduced })
  }
  function endExplore() {
    if (!EXPLORE) return
    exploreLive.current = false
    exploreTicket.current++
    setExplore(null)
    runtime.current?.exploreEnd?.()
    // City edges candidate: the way out ended on Home's frame; carry Home's
    // water, foam, clouds and birds on to the coast's clock before resuming.
    const returned = exploreReturn.current
    exploreReturn.current = null
    if (returned) runtime.current?.exploreCatchUp?.(returned.ambientTime, { andy: returned.andy })
    if (exploreHeld.current) { exploreHeld.current = false; if (activeRef.current) runtime.current?.resume?.() }
    // Development: Home's first frame after the way out, beside the coast's
    // last (explore-exit-browser compares the two at the swap instant).
    const review = window as unknown as { __exploreReturn?: { coast: string; home?: string } }
    if (process.env.NODE_ENV !== 'production' && returned && review.__exploreReturn && canvas.current)
      review.__exploreReturn.home = canvas.current.toDataURL('image/png')
  }
  // Back leaves the city; the exit control and Esc go back through history.
  function leaveExplore(returned?: { ambientTime: number; andy?: { x: number; facing: number } }) {
    if (!EXPLORE) return
    exploreReturn.current = returned ?? null
    // Only this Explore's own entry: Forward can leave Home on an older one.
    if (window.history.state?.__explore === exploreTicket.current) window.history.back()
    else endExplore()
  }
  useEffect(() => {
    if (!EXPLORE || preview) return
    // Back leaves the city. An Explore entry reached by Back/Forward that is
    // not the live one never replays the city: it becomes a plain Home entry.
    const pop = () => {
      const entry = window.history.state?.__explore
      if (exploreLive.current && entry !== exploreTicket.current) endExplore()
      if (entry && entry !== exploreTicket.current) {
        const { __explore, ...plain } = window.history.state
        window.history.replaceState(plain, '')
      }
    }
    window.addEventListener('popstate', pop)
    return () => window.removeEventListener('popstate', pop)
  }, [])
  useEffect(()=>{setStudio(process.env.NODE_ENV!=='production'&&preview)},[preview])
  const selected = status.selected
  const additions = SCENE_ADDITIONS[status.destination || status.scene || 'coastal']

  useEffect(() => {
    let cancelled = false
    const features=worldFeatures(preview,window.location.search)
    const load = runtimeModule ?? import('../lib/world/runtime.mjs').then(value => ({ value }), error => ({ error }))
    load.then(result => {
      if ('error' in result) throw result.error
      const { createWorld } = result.value
      const create = () => {
        pendingCreate.current = null
        if (cancelled || !canvas.current || !perch.current) return
        const play = !preview && worldPlayEnabled(window.location.search)
        runtime.current = createWorld({ canvas: canvas.current, nameTagElement: nameTag.current, selectionElement: selection.current, perchElement: perch.current, dark: dark.current,
          ...features,
          ...(!preview ? { established: homeMemory.established, memento: homeMemory.memento } : {}),
          // The Explore gate also admits the shorter, interruptible welcome.
          ...(EXPLORE && !preview ? { exploreWelcome: true } : {}),
          ...(play ? { play: true, onPlayIntent: () => { loadPlay().catch(() => {}) },
            // Clouds reach behind the copy: a press on its text (not a link
            // or control) may pick one up; the copy shows the grab cursor there.
            playPassThrough: (target: Element) => !!intro.current?.contains(target) &&
              !target.closest('a,button,input,select,textarea,label,summary,[role="button"],[tabindex],[data-world-audio-interaction]'),
            onPlayCursor: (cursor: string) => { if (cursor !== playCursor.current && intro.current) intro.current.style.cursor = playCursor.current = cursor },
            onPlay: () => { if (!cancelled) setPulse(value => value + 1) } } : {}),
          ...(features.previewStudio&&reviewRestart.seed!==undefined?{livingSeed:reviewRestart.seed,welcomeAutoplay:false}:{}),
          // Development review chrome (present only in the /dev studio) is avoided like
          // other page chrome, so the scenery toolbar never lands beneath its launcher.
          getEditorAvoidRects: () => [intro.current?.querySelector('header')?.getBoundingClientRect(), intro.current?.querySelector('p')?.getBoundingClientRect(), customize.current?.getBoundingClientRect(), document.getElementById('footer')?.getBoundingClientRect(), document.querySelector('[data-world-preview-controls]')?.getBoundingClientRect()].filter(Boolean),
          onStatus: (next: WorldStatus) => {
            if (cancelled) return
            if (!activeRef.current) { pendingStatus.current = next; return }
            if (canvas.current?.dataset.editing === 'true' && !next.selected && selection.current?.contains(document.activeElement)) canvas.current?.focus({ preventScroll: true })
            if(next.selected?.kind==='boulder')setLegacyRock(next.selected.id)
            setStatus(next)
          } })
      }
      // A world needs real layout: if Home was left before the runtime module
      // arrived, construct it when Home is next shown.
      if (activeRef.current) create(); else pendingCreate.current = create
    }).catch(error => {
      if (!cancelled) {
        console.error('World preview initialization:', error)
        setStatus({ error: 'The illustration could not load. The rest of the site is available.' })
      }
    })
    return () => {
      cancelled = true; pendingCreate.current = null
      if (!preview && runtime.current) {
        homeMemory.memento = runtime.current.memento?.() ?? homeMemory.memento
        if (readyRef.current) homeMemory.established = true
      }
      runtime.current?.dispose(); runtime.current = null
    }
  }, [reviewRestart.revision])

  // Retained Home: suspend before the hidden route paints; resume and repaint
  // synchronously before the returning frame is presented.
  useClientLayoutEffect(() => {
    if (active) {
      if (pendingStatus.current) { setStatus(pendingStatus.current); pendingStatus.current = null }
      if (pendingCreate.current) pendingCreate.current()
      else runtime.current?.resume?.()
    } else {
      // Leaving Home for another route ends Explore; Home suspends below.
      if (EXPLORE && exploreLive.current) { exploreLive.current = false; exploreHeld.current = false; exploreTicket.current++; setExplore(null); runtime.current?.exploreEnd?.() }
      if (readyRef.current && !preview) homeMemory.established = true
      setControls(false); setScenesOpen(false)
      runtime.current?.suspend?.()
      if (!runtime.current && canvas.current) { canvas.current.width = 0; canvas.current.height = 0 }
    }
  }, [active])

  useEffect(() => {
    dark.current = worldTheme === 'dark'
    runtime.current?.setTheme(dark.current)
  }, [worldTheme])

  useEffect(() => {
    runtime.current?.setEditing(controls)
    if (!controls && (document.activeElement === canvas.current || selection.current?.contains(document.activeElement))) trigger.current?.focus({ preventScroll: true })
  }, [controls])
  useEffect(() => { runtime.current?.reflowEditor() }, [controls, status.ready])

  return <>
    {active && <SEO title={preview?'Dev':undefined} description="Engineer. Maker. Venice." canonicalPath="/" noIndex={preview} />}
    {active && !explore && <HomeAmbience status={status} />}
    {studio&&<WorldPreviewControls runtime={runtime} status={status} onRestart={seed=>{setControls(false);setStatus({ready:false,scene:status.scene});setReviewRestart(prior=>({seed,revision:prior.revision+1}))}} />}
    {legacyReview.behavior&&<WorldBehaviorReview runtime={runtime} status={status.behavior} paused={status.paused} selected={selected?.id||legacyRock}>
      {legacyReview.traversal&&<WorldTraversalReview embedded runtime={runtime} ready={status.ready&&!controls} paused={status.paused} supported={legacyReview.supported}/>}
    </WorldBehaviorReview>}
    {legacyReview.traversal&&!legacyReview.behavior&&<WorldTraversalReview runtime={runtime} ready={status.ready&&!controls} paused={status.paused} supported={legacyReview.supported}/>}
    <div className={styles.world}>
      {ExploreStage && explore && <ExploreStage handover={explore.handover} resync={() => runtime.current?.exploreState?.() ?? null} alpine={explore.alpine} reduced={explore.reduced}
        intro={intro.current} home={canvas.current} onExit={leaveExplore}
        onReady={() => { setExploreShown(true); if (runtime.current?.suspend?.()) exploreHeld.current = true }} />}
      <canvas ref={canvas} className={styles.canvas} data-world-audio-interaction data-editing={controls} data-play={playing || undefined} aria-hidden={!controls} tabIndex={controls ? 0 : -1} role={controls ? 'group' : undefined} aria-label={controls ? 'world editor' : undefined} aria-describedby={controls ? 'world-edit-help' : undefined} />
      <p id="world-edit-help" className="vh" hidden={!controls}>Press Enter to select the next scene object, or Shift and Enter for the previous one. Arrow keys move the selection. Delete removes it. Escape deselects.</p>
      <span ref={nameTag} className={styles.nameTag} role="tooltip" hidden />
      <WorldEditorToolbar ref={selection} selected={selected} disabled={!controls || !!status.destination}
        onScale={size => selected && runtime.current?.updateObject(selected.id, { size })}
        onFlip={() => selected && runtime.current?.updateObject(selected.id, { mirror: !selected.mirror })}
        onRemove={() => selected && runtime.current?.removeObject(selected.id)} />
      <div ref={intro} className={styles.intro}>
        {active && <TimeLocation />}
        <p className={styles.copy}>
          <span className={styles.name}>{COPY.name}</span>{' '}{COPY.role}{' '}
          <a href="https://databricks.com" target="_blank" rel="noopener noreferrer">databricks</a>.{' '}
          {COPY.ending.split(' ').map(word => <span key={word}><span data-world-perch>{word}</span>{' '}</span>)}
          <span ref={perch} data-world-perch className={styles.perch}>{COPY.perch}</span>
        </p>
        <h1 className="vh">Ben Sack — Engineer at Databricks. Venice, California.</h1>
      <div ref={customize} className={styles.customize} data-world-audio-interaction
        {...(explore ? { inert: '' } as object : {})}>
        {(() => {
          const chip = EXPLORE && !preview && <ExploreChip active={active} type="button" data-car-audio-interaction="" disabled={!status.ready || !!status.destination}
            aria-busy={explore && !exploreShown ? true : undefined}
            onClick={startExplore} onPointerEnter={warmExplore} onTouchStart={warmExplore} onFocus={warmExplore} />
          if (!playing) return chip
          // World play: the mark's slot is always reserved, so showing it never moves the header.
          return <div className={styles.chipRow}>
            {chip}
            <span className={styles.playSlot}>
              {(pulse > 0 || controls || focusReveal) && status.ready && active ? <WorldPlay runtime={runtime} scene={status.destination || status.scene || DEFAULT_SCENE}
                busy={!!status.destination} pulse={pulse} hold={controls} focusOnMount={focusReveal && pulse === 0}
                advanced={process.env.NODE_ENV === 'development' ? { on: controls, toggle: () => setControls(value => !value) } : undefined} />
                : status.ready && active && <button ref={playProxy} type="button" className={styles.playProxy} aria-label="edit scene" onFocus={revealByFocus} onClick={revealByFocus} />}
            </span>
          </div>
        })()}
        {/* World play: the "+" in the scene is the single entry (scene, add, editor). */}
        {!playing && <div className={styles.toggleRow}>
          {EXPLORE && <span aria-hidden="true" className={styles.rowLabel}>↳</span>}
          <div className={styles.scenePicker} role="group" aria-label="scene">
            <button className={styles.rowLabel} type="button" aria-expanded={scenesOpen} aria-controls="world-scene-options" onClick={() => setScenesOpen(value => !value)}>scene</button>
            <div id="world-scene-options" className={styles.sceneOptions} hidden={!scenesOpen}>
              {ACTIVE_SCENES.map(scene => <button key={scene} type="button" disabled={!status.ready} aria-label={(scene === 'coastal' ? 'beach' : scene) + ' scene'} aria-pressed={status.ready ? (status.destination || status.scene) === scene : undefined} onClick={() => runtime.current?.setScene(scene)}>{scene === 'coastal' ? 'beach' : scene}</button>)}
            </div>
          </div>
          {status.ready && process.env.NODE_ENV === 'development' && <>
            <span aria-hidden="true">·</span>
            <button ref={trigger} className={styles.toggle} type="button" aria-expanded={controls} aria-controls="world-settings" onClick={() => setControls(value => !value)}>customize world</button>
            {preview && !studio && <button className={styles.pause} type="button" aria-label={status.paused ? 'resume world' : 'pause world'} title={status.paused ? 'resume world' : 'pause world'} onClick={() => runtime.current?.setPaused(!status.paused)}><WorldIcon name={status.paused ? 'play' : 'pause'} /></button>}
          </>}
        </div>}
        {status.error && <p className={styles.error} role="status">{status.error}</p>}
        {status.ready && process.env.NODE_ENV === 'development' && !playing && <>
          {controls && <div id="world-settings" className={styles.editorRows}>
            <div className={styles.controlRow} role="group" aria-label="landscape">
              <span className={styles.rowLabel}>scene</span>
              {ACTIVE_SCENES.map(scene => <button key={scene} type="button" aria-label={scene + ' scene'} aria-pressed={(status.destination || status.scene) === scene} onClick={() => runtime.current?.setScene(scene)}>{scene}</button>)}
            </div>
            <fieldset className={styles.additions} disabled={!!status.destination}>
              <legend className="vh">add scenery</legend>
              <div className={styles.controlRow}>
                <span className={styles.rowLabel}>add</span>
                {additions.map(kind => <button key={kind} type="button" aria-label={'add ' + (kind === 'cloud' ? 'cloud' : OBJECT_PRESETS[kind].label)} onClick={() => kind === 'cloud' ? runtime.current?.addCloud() : runtime.current?.addObject(kind)}>+ {kind === 'cloud' ? 'cloud' : OBJECT_PRESETS[kind].label}</button>)}
              </div>
            </fieldset>
            {(status.destination || status.notice) && <p className={styles.notice} role="status">{status.destination ? 'moving to '+status.destination+'…' : status.notice}</p>}
          </div>}
        </>}
      </div>
      </div>
    </div>
    {EXPLORE && active && !preview && !explore &&
      <WorkChooser home={canvas} ready={!!status.ready && !status.destination}
        onIntent={warmExplore} onExplore={startExplore} />}
  </>
}
