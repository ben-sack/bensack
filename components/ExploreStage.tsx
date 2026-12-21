import { useEffect, useRef, useState } from 'react'
import type { CoastControls as Controls, CoastState, Story } from './CoastControls'
import { exploreStage } from './ExploreStage.style'
import { setChromeHidden } from '../lib/uiChrome'
import { useCarSound } from '../lib/useCarSound'
import { mountCardCues } from '../lib/anime-city/card-sound.mjs'
import { WORLD_AUDIO_INTENT } from '../lib/world/ambience.mjs'
import { sackPlate } from '../lib/anime-city/plate.mjs'
import { cityEdgesEnabled } from '../lib/anime-city/edges-gate.mjs'

// Explore → Anime City on Home (EXPLORE_PRODUCTION). Loaded only when the
// visitor presses Explore; everything here is disposed on exit. Home keeps
// its intro on top; this stage replaces only Home's canvas.
export type ExploreHandover = {
  settled: boolean; scene: string; dark: boolean; wind: number
  ben: { x: number; facing: number }
  andy: { x: number; facing: number; state: string; elapsed: number }
  ground: unknown[]; rocks: unknown[]; clouds: unknown[]
}

type View = ReturnType<typeof import('../lib/anime-city/view.mjs').createView>

// A touch release can synthesize a click on a replacement control under the
// finger. Keep the opening keys mounted until that click has been delivered.
type OpeningTap = 'skip' | 'home' | 'released'

function OpeningKey({ name, tap, hold, onClick }: {
  name: 'skip' | 'home'; tap?: OpeningTap; hold: (key: OpeningTap) => void; onClick: () => void
}) {
  return <button type="button" title={name} onClick={onClick} onTouchStart={() => hold(name)} data-held={tap === name || undefined}>
    <span data-face="">
      {/* The tour's symbols, without loading the tour bar or its styles early. */}
      <svg width="14" height="14" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
        <path d={name === 'skip' ? 'M0 2.5 10 10 0 17.5zm10 0L20 10 10 17.5z'
          : 'M1 9.5 10 2l9 7.5-1.6 1.9L16 10.2V18h-4.5v-5.5h-3V18H4v-7.8l-1.4 1.2z'} />
      </svg>
      {name}
    </span>
  </button>
}

export default function ExploreStage({ handover, resync, alpine, reduced, intro, home: homeCanvas, onReady, onExit }: {
  handover: Promise<ExploreHandover>; alpine: boolean; reduced: boolean
  /** Home's state at this instant (the hand-over frame), or null. */
  resync: () => ExploreHandover | null
  intro: HTMLElement | null
  /** Home's canvas: its last frame is copied over the coast and dissolved. */
  home: HTMLCanvasElement | null
  /** The coast has painted its first frame: Home suspends now. */
  onReady: () => void
  /** Leave. After the way out (city edges candidate) Home resumes on the
   *  coast's last frame: its ambient clock catches up to `ambientTime`. */
  onExit: (returned?: { ambientTime: number; andy?: { x: number; facing: number } }) => void
}) {
  // Leaving with a card open still closes it for anything listening. Declared
  // before the sound hook so this cleanup runs while the cue player listens.
  const previousArt = useRef<string>()
  useEffect(() => () => {
    if (previousArt.current) window.dispatchEvent(new CustomEvent('anime-city:card', { detail: { open: false, art: previousArt.current } }))
  }, [])
  // Card cues share the car's one AudioContext. No startOnClick lock: the
  // Explore press (before this mounts) is the gesture, authorised on mount.
  const sound = useCarSound({ mountCues: mountCardCues })
  const stage = useRef<HTMLElement>(null)
  const drawing = useRef<HTMLCanvasElement>(null)
  const scene = useRef<HTMLCanvasElement>(null)
  const view = useRef<View | null>(null)
  const [state, setState] = useState<CoastState>()
  const [story, setStory] = useState<Story>()
  // As in the lab: each held tour stop opens its card once; closing it
  // dismisses it for that hold only.
  const [dismissed, setDismissed] = useState<Story>()
  const automatic = state?.holding && state.stop !== dismissed ? state.stop : undefined
  const panel = story ?? automatic
  const art = panel?.art
  // As in the lab: one 'anime-city:card' event per logical open/close edge
  // (the card SFX listen for it); a direct switch closes the outgoing card first.
  useEffect(() => {
    const previous = previousArt.current
    if (previous === art) return
    previousArt.current = art
    const emit = (art: string, open: boolean) => window.dispatchEvent(new CustomEvent('anime-city:card', { detail: { open, art } }))
    if (previous) emit(previous, false)
    if (art) emit(art, true)
  }, [art])
  const [status, setStatus] = useState('Drawing the coast…')
  const [shown, setShown] = useState(false)
  const [fade, setFade] = useState(false)
  const veil = useRef<HTMLCanvasElement>(null)
  const resume = useRef(false)
  const trigger = useRef<HTMLElement | null>(null)
  const exit = useRef(onExit)
  exit.current = onExit
  const { home = true, playing, mode = 'review', away } = state ?? {}
  // The way out plays like the opening: the city's controls step aside.
  const leaving = away === 'leaving' || away === 'returning' || away === 'home'
  const city = mode !== 'review' && !leaving
  const [openingTap, setOpeningTap] = useState<OpeningTap>()
  useEffect(() => {
    // A drag or long press can end without a click. Give the browser time to
    // dispatch one, then release the keys even if no activation followed.
    if (openingTap !== 'released') return
    const timer = setTimeout(() => setOpeningTap(undefined), 500)
    return () => clearTimeout(timer)
  }, [openingTap])
  // The city controls (and their stylesheets) load only once the city covers
  // the page. Activating a new stylesheet makes Chrome re-match fonts and
  // repaint the whole document; done at the Explore press, that repaint showed
  // on Home as a one-frame shift of the page's paper (the bar isn't needed before).
  const [CoastControls, setCoastControls] = useState<typeof Controls | null>(null)
  useEffect(() => {
    if (!city || CoastControls) return
    let live = true
    import('./CoastControls').then(m => { if (live) setCoastControls(() => m.CoastControls) })
    return () => { live = false }
  }, [city, CoastControls])

  function update(next: CoastState) {
    setDismissed(last => next.holding && next.stop === last ? last : undefined)
    setState(next)
  }
  function act(action: string) {
    if (story) {
      setStory(undefined)
      view.current?.readPanel(false)
      if (state?.holding) setDismissed(state.stop)
      if (action === 'next' && resume.current) view.current?.play(true)
    }
    view.current?.command(action)
    if (city) scene.current?.focus()
  }
  function read(item: Story) {
    if (!story) {
      trigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
      resume.current = !!playing
      view.current?.readPanel(true)
    }
    setStory(item)
  }
  function close() {
    if (state?.holding) setDismissed(state.stop)
    setStory(undefined)
    if (story && mode !== 'drive' && trigger.current?.isConnected) trigger.current.focus()
    else scene.current?.focus()
    if (story) view.current?.readPanel(false)
    if (story && resume.current) view.current?.play(true)
  }

  // The way out has reached Home's own frame: hand back, Home's clock caught up.
  useEffect(() => {
    if (away !== 'home') return
    const ambientTime = view.current?.exitAmbient?.()
    // Development: the coast's last frame, for the hand-back check.
    if (process.env.NODE_ENV !== 'production' && drawing.current)
      (window as unknown as { __exploreReturn?: { coast: string } }).__exploreReturn = { coast: drawing.current.toDataURL('image/png') }
    exit.current(Number.isFinite(ambientTime) ? { ambientTime: ambientTime as number, andy: view.current?.exitAndy?.() ?? undefined } : undefined)
  }, [away])
  useEffect(() => {
    if (city && !panel && document.activeElement === document.body) scene.current?.focus()
  }, [city, panel])
  // In the city Home's intro is faded out by the coast; take it out of the
  // hit-testing and focus order too, so it never sits over the city controls.
  useEffect(() => {
    if (!intro) return
    intro.style.visibility = city ? 'hidden' : ''
    return () => { intro.style.visibility = '' }
  }, [city, intro])
  useEffect(() => {
    if (!state) return
    const key = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.ctrlKey || event.altKey || event.metaKey) return
      // Esc closes an open card first.
      if (event.code === 'Escape' && panel) { event.preventDefault(); close(); return }
      if (story) return
      if (event.code === 'Escape') {
        // Anywhere in the opening Esc skips to the tour; from the city it goes home.
        if (leaving) exit.current()
        else if (!city) act('tour')
        else exit.current()
        return
      }
      if (event.target instanceof HTMLButtonElement || event.target instanceof HTMLAnchorElement) return
      const item = mode === 'drive' ? state.near : city ? state.stop : undefined
      if (item && (event.code === 'KeyE' || (mode === 'drive' && event.code === 'Enter'))) {
        event.preventDefault()
        read(item)
        return
      }
      if (mode === 'drive') return
      if (event.code === 'Space') { event.preventDefault(); act('pause') }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [state, story, panel, city, home])

  useEffect(() => {
    const ctl = new AbortController()
    let coastRef: { resync: (next: ExploreHandover) => void; prefetch: () => void } | null = null
    // Explore itself was the gesture: authorize audio now, not before.
    window.dispatchEvent(new Event(WORLD_AUDIO_INTENT))
    const opacity = intro?.style.opacity ?? ''
    const start = async () => {
      const [{ createView, prefetchCity }, { loadCoast }] = await Promise.all([
        import('../lib/anime-city/view.mjs'), import('../lib/anime-city/coast.mjs'),
      ])
      if (ctl.signal.aborted || !intro || !drawing.current || !scene.current) return
      const plate = sackPlate()
      // Everything the car's arrival needs, at once: the coast's art and the
      // city's model and panels. The packs for the turn follow (below).
      const early = prefetchCity(ctl.signal, plate)
      const coast = await loadCoast(drawing.current, intro, ctl.signal, setChromeHidden,
        { live: handover }, alpine, plate)
      if (ctl.signal.aborted) { coast.dispose(); return }
      coastRef = coast
      // The arrival's art is in: start the turn's coast packs (~5 MB) now,
      // beside the city, so they are in before the launch.
      if (!reduced) coast.prefetch()
      // The view reports '' once WebGL and the city are ready; only then
      // does it accept commands. Hand over on that first ready report.
      let handed = false
      const ready = (text: string) => {
        setStatus(text)
        if (text || handed || ctl.signal.aborted || !view.current) return
        handed = true
        handOver()
      }
      view.current = createView(scene.current, ready, update, { coast, sound: sound.current, plate, early,
        edges: cityEdgesEnabled(window.location.search) })
    }
    const handOver = async () => {
      const { dark } = await handover
      if (reduced) {
        // Reduced motion: no opening. Park at the first highlight.
        view.current?.command('tour')
        requestAnimationFrame(() => {
          if (ctl.signal.aborted) return
          if (stage.current) stage.current.style.visibility = 'visible'
          setShown(true); onReady()
        })
        return
      }
      requestAnimationFrame(() => {
        if (ctl.signal.aborted) return
        // One synchronous swap, inside a single frame: re-sync the coast to
        // Home's state now (Andy, clouds, birds, its ambient clock for water
        // and foam), paint it, show it, then suspend Home. The coast's frame
        // continues Home's last one, so in light there is no cross-fade at all.
        const now = resync()
        if (now) coastRef?.resync(now)
        view.current?.command('coast')
        // Development: both frames of the swap, for the hand-over check.
        const review = window as unknown as { __exploreSwap?: { home: string; coast: string } }
        if (process.env.NODE_ENV !== 'production' && homeCanvas && drawing.current)
          review.__exploreSwap = { home: homeCanvas.toDataURL('image/png'), coast: drawing.current.toDataURL('image/png') }
        // Dark Home only: its last frame dissolves into the light coast.
        const v = veil.current
        if (dark && v && homeCanvas) {
          v.width = homeCanvas.width; v.height = homeCanvas.height
          v.getContext('2d')?.drawImage(homeCanvas, 0, 0)
        }
        if (stage.current) stage.current.style.visibility = 'visible'
        setShown(true)
        onReady()
        {
          const hold = dark ? 650 : 0
          if (v) v.style.transitionDuration = hold + 'ms'
          requestAnimationFrame(() => { if (!ctl.signal.aborted) setFade(true) })
          // Development review: `window.__exploreHold = true` keeps the held
          // hand-over frame for comparison; `__exploreGo()` continues.
          const go = () => { if (!ctl.signal.aborted) view.current?.command('explore') }
          const w = window as unknown as { __exploreHold?: boolean; __exploreGo?: () => void }
          if (process.env.NODE_ENV !== 'production' && w.__exploreHold) w.__exploreGo = go
          else setTimeout(go, hold)
        }
      })
    }
    start().catch(error => {
      if (ctl.signal.aborted) return
      console.error(error)
      setStatus('The coast could not load.')
      exit.current()
    })
    return () => {
      ctl.abort()
      view.current?.dispose()
      view.current = null
      setChromeHidden(false)
      if (intro) intro.style.opacity = opacity
    }
  }, [sound])

  return (
    <section ref={stage} className={exploreStage()} data-car-audio-interaction="" data-explore={shown ? 'ready' : 'loading'} data-city={city || undefined}
      style={{ visibility: shown ? 'visible' : 'hidden', ...(mode === 'drive' && !panel && {
        touchAction: 'none', WebkitUserSelect: 'none', userSelect: 'none', WebkitTouchCallout: 'none',
      }) }}>
      <canvas ref={scene} aria-hidden={!city} tabIndex={city ? 0 : undefined}
        aria-label="Anime City. Select a billboard to read more. Drive with the arrow keys or WASD."
        onClick={e => {
          if (!city) return act('pause')
          scene.current?.focus()
          const item = view.current?.panelAt(e.clientX, e.clientY)
          if (item) read(item)
        }} />
      <canvas ref={drawing} role="img" aria-label="Ben walks to the 993 and drives along the coast into Anime City." onClick={() => { if (!home) act('pause') }} />
      <canvas ref={veil} data-veil="" aria-hidden="true" width={0} height={0} style={{ opacity: fade ? 0 : 1 }}
        onTransitionEnd={e => { e.currentTarget.width = e.currentTarget.height = 0 }} />
      {status && status !== 'Drawing the coast…' && <p role="status" className="vh">{status}</p>}
      {city && state && CoastControls && !openingTap
        ? <CoastControls state={state} act={act} read={read} close={close} card={panel} target={() => view.current} exit={() => exit.current()}
          homeward={away === undefined ? undefined : {
            home: () => view.current?.homewardPlays() ? act('home') : exit.current(),
            stay: () => act('stay'),
          }} />
        : <div data-controls="" data-returning={away === 'returning' || away === 'home' || undefined}
          onTouchEnd={event => { if (!event.touches.length) setOpeningTap('released') }}
          onTouchCancel={() => setOpeningTap(undefined)} onClick={() => setOpeningTap(undefined)}>
          {!home && !leaving && <OpeningKey name="skip" tap={openingTap} hold={setOpeningTap} onClick={() => { if (!city) act('tour') }} />}
          <OpeningKey name="home" tap={openingTap} hold={setOpeningTap} onClick={() => exit.current()} />
        </div>}
    </section>
  )
}
