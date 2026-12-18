import { useEffect, useRef, useState } from 'react'
import { CoastControls, type CoastState, type Story } from './CoastControls'
import { styled } from '../stitches.config'
import { setChromeHidden } from '../lib/uiChrome'
import { useCarSound } from '../lib/useCarSound'
import { mountCardCues } from '../lib/anime-city/card-sound.mjs'
import { WORLD_AUDIO_INTENT } from '../lib/world/ambience.mjs'
import { sackPlate } from '../lib/anime-city/plate.mjs'

// Explore → Anime City on Home (EXPLORE_PRODUCTION). Loaded only when the
// visitor presses Explore; everything here is disposed on exit. Home keeps
// its intro on top; this stage replaces only Home's canvas.
export type ExploreHandover = {
  settled: boolean; scene: string; dark: boolean; wind: number
  ben: { x: number; facing: number }
  andy: { x: number; facing: number; state: string; elapsed: number }
  ground: unknown[]; rocks: unknown[]; clouds: unknown[]
}

const Stage = styled('section', {
  // Above Home's (suspended, transparent) canvas, which follows in the DOM;
  // Home's intro (z-index 1, later in the DOM) still paints over the opening.
  position: 'absolute', inset: 0, zIndex: 1, background: '$gray1', overflow: 'hidden',
  '& canvas': { position: 'absolute', inset: 0, width: '100%', height: '100%' },
  '& [data-veil]': { pointerEvents: 'none', transition: 'opacity .6s ease-out' },
  '& [data-controls]': {
    // Top right: the Dock owns the bottom edge on Home, the intro the top centre.
    position: 'absolute', right: 'max(12px, env(safe-area-inset-right))', top: 'max(12px, env(safe-area-inset-top))', zIndex: 2, background: '$gray1', color: '$gray11',
    px: 12, py: 6, borderRadius: 4, fontFamily: '$body', fontSize: 13,
    '& button': { font: 'inherit', border: 0, color: 'inherit', background: 'none', padding: 5, cursor: 'pointer', '@touch': { minHeight: 42 } },
  },
  '& nav, & [data-pad], & button': { zIndex: 2 },
})

type View = ReturnType<typeof import('../lib/anime-city/view.mjs').createView>

export default function ExploreStage({ handover, resync, alpine, reduced, intro, home: homeCanvas, onReady, onExit }: {
  handover: Promise<ExploreHandover>; alpine: boolean; reduced: boolean
  /** Home's state at this instant (the hand-over frame), or null. */
  resync: () => ExploreHandover | null
  intro: HTMLElement | null
  /** Home's canvas: its last frame is copied over the coast and dissolved. */
  home: HTMLCanvasElement | null
  /** The coast has painted its first frame: Home suspends now. */
  onReady: () => void
  onExit: () => void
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
  const { home = true, playing, mode = 'review' } = state ?? {}
  const city = mode !== 'review'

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
        if (!city) act('tour')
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
    let coastRef: { resync: (next: ExploreHandover) => void } | null = null
    // Explore itself was the gesture: authorize audio now, not before.
    window.dispatchEvent(new Event(WORLD_AUDIO_INTENT))
    const opacity = intro?.style.opacity ?? ''
    const start = async () => {
      const [{ createView }, { loadCoast }] = await Promise.all([
        import('../lib/anime-city/view.mjs'), import('../lib/anime-city/coast.mjs'),
      ])
      if (ctl.signal.aborted || !intro || !drawing.current || !scene.current) return
      const plate = sackPlate()
      const coast = await loadCoast(drawing.current, intro, ctl.signal, setChromeHidden,
        { live: handover }, alpine, plate)
      if (ctl.signal.aborted) { coast.dispose(); return }
      coastRef = coast
      // The view reports '' once WebGL and the city are ready; only then
      // does it accept commands. Hand over on that first ready report.
      let handed = false
      const ready = (text: string) => {
        setStatus(text)
        if (text || handed || ctl.signal.aborted || !view.current) return
        handed = true
        handOver()
      }
      view.current = createView(scene.current, ready, update, { coast, sound: sound.current, plate })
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
    <Stage ref={stage} data-car-audio-interaction="" data-explore={shown ? 'ready' : 'loading'}
      style={{ visibility: shown ? 'visible' : 'hidden' }}>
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
      {city && state
        ? <CoastControls state={state} act={act} read={read} close={close} card={panel} target={() => view.current} exit={() => exit.current()} />
        : <div data-controls="">
          {!home && <button onClick={() => act('tour')}>skip opening</button>}
          <button onClick={() => exit.current()}>home</button>
        </div>}
    </Stage>
  )
}
