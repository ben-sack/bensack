import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { styled } from '../stitches.config'
import { Back, Intro } from './CraftExhibits'
import { AnimeCard, AnimeCaption, DrivePad, type AnimeUpdate } from './AnimeControls'
import { Choices, Items, Note } from './PlaygroundControls'
import { setChromeHidden } from '../lib/uiChrome'
import { useCarSound } from '../lib/useCarSound'
import { SoundDebug } from './GraphiteSoundDebug'

// The development journey owns the stage until the visitor starts driving.
type Landing = 'stop' | 'slide'
const LANDINGS: readonly Landing[] = ['stop', 'slide']
type Status = {
  ready?: boolean; loading?: boolean; error?: string; playing?: boolean; waiting?: boolean; t?: number; end?: number; phase?: string
  control?: boolean; driver?: string; handover?: string; progressionSpeed?: number; markers?: Record<string, number>; speed?: number; style?: string; styleLoading?: string | null
}
type Journey = {
  play: () => void; pause: () => void; toggle: () => void; seek: (ms: number) => void; replay: () => void; toHandover: () => void; toControl: () => void
  command: (action: string) => void; focusCity: () => void; press: (intent: string, id: string) => void; release: (intent: string, id: string) => void; dispose: () => void
}
type Handover = 'reveal' | 'dissolve' | 'cut'
const HANDOVERS: readonly Handover[] = ['reveal', 'dissolve', 'cut']
// The progression's pace (× the City demo's 21.4 s; lib/graphite-journey/match.mjs JOURNEY): 3× is the candidate.
type Speed = 1 | 2 | 3 | 4
const SPEEDS: readonly Speed[] = [1, 2, 3, 4], DEFAULT_SPEED: Speed = 3
// The progression: 'chain' (default: the morphs back to back, 1.25–4 × the demo's morph speed, 2.5× default),
// 'steps' (with holds, 1–4 ×) or the 'cascade' experiment (every change after graphite in 0.4 / 0.7 / 1 s).
type Mode = 'chain' | 'steps' | 'cascade'
const MODES: readonly Mode[] = ['chain', 'steps', 'cascade']
type ChainSpeed = 1.25 | 1.5 | 2 | 2.5 | 3 | 4
const CHAIN_SPEEDS: readonly ChainSpeed[] = [1.25, 1.5, 2, 2.5, 3, 4]
type Cascade = 0.4 | 0.7 | 1
const CASCADES: readonly Cascade[] = [0.4, 0.7, 1]
// The drive's drama (camera pull-back, lag, rumble, speed effect): a dev knob, ?drama=0|0.5|1.
type Drama = 0 | 0.5 | 1
const DRAMAS: readonly Drama[] = [0, 0.5, 1]
const BEATS: [string, string][] = [['drive', 'drive'], ['swap', 'change'], ['drift', 'drift'], ['handover', 'hand-over'], ['city', 'city'], ['progression', 'progression'], ['land', 'brake'], ['anime', 'anime'], ['tour', 'tour'], ['control', 'wheel']]

// The Between Worlds stage (the drawing keeps its approved framing); the City draws in the same box, beneath.
const Stage = styled('div', {
  position: 'relative', width: 'min(1180px, calc(100vw - 24px))', left: '50%', transform: 'translateX(-50%)', my: '$4',
  height: 'min(62vh, 620px)', minHeight: 320,
  '& canvas': { position: 'absolute', inset: 0, display: 'block', width: '100%', height: '100%', borderRadius: 2, outline: 'none' },
  '& canvas[data-city]': { pointerEvents: 'none', background: '#f0ede6' },
  '& canvas[data-anime]': { pointerEvents: 'none' },
  '& canvas[data-anime][tabindex="0"]': { pointerEvents: 'auto', touchAction: 'none' },
  '& canvas[data-anime]:focus-visible + [data-anime-card]': { borderLeftColor: '#fff1ac', boxShadow: '0 0 0 2px #ffbe67' },
  '@mobile': { height: 420, minHeight: 0, '& [data-anime-card]': { position:'absolute', top: 8, left: 8, right: 8 } },
  // The drawing covers the City from the first moment (the lab's paper, rgb 240 237 230), so the City
  // canvas can be presented under it while it warms during loading.
  '& [data-anime-card] ~ pre': { top: 'auto', bottom: 9 },
  '& canvas[data-lab]': { background: '#f0ede6' },
  '&[data-loading=true]::before': { content: '""', position:'absolute', inset:0, background:'#f0ede6', zIndex:1 },
  '& [role=status]': { zIndex: 2 },
})
const Hud = styled('div', {
  position: 'absolute', pointerEvents: 'none', fontFamily: '$body', color: '#5f5a52', fontSize: 12, letterSpacing: '.02em',
  variants: {
    at: {
      note: { left: 12, bottom: 10, color: '#6f6a61', background: 'rgba(240,237,230,.72)', borderRadius: 3, px: 5 },
    },
  },
})
const Pads = styled('div', { position: 'absolute', left: 10, right: 10, bottom: 10, '& > div': { mt: 0 } })
const Scrub = styled('input', { width: '100%', accentColor: '#6d756a', mt: 6 })
const Controls = styled('div', { display: 'flex', flexWrap: 'wrap', gap: '6px 28px', mt: 14 })

export default function GraphiteJourney() {
  // The 993's sound: silent until a click or key on the journey (or the dock's sound toggle).
  const sound = useCarSound()
  const bwCanvas = useRef<HTMLCanvasElement>(null), cityCanvas = useRef<HTMLCanvasElement>(null), carCanvas = useRef<HTMLCanvasElement>(null)
  const animeCanvas = useRef<HTMLCanvasElement>(null)
  const [anime, setAnime] = useState<AnimeUpdate | null>(null)
  const [landing, setLanding] = useState<Landing>('stop')
  const journey = useRef<Journey | null>(null)
  const [status, setStatus] = useState<Status>({ loading: true })
  const [handover, setHandover] = useState<Handover>('reveal')
  const [speed, setSpeed] = useState<Speed>(DEFAULT_SPEED)
  const [mode, setMode] = useState<Mode>('chain')
  const [chainSpeed, setChainSpeed] = useState<ChainSpeed>(2.5)
  const [drama, setDrama] = useState<Drama>(1)
  const [cascade, setCascade] = useState<Cascade>(0.7)

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (params.get('landing') === 'slide') setLanding('slide')
    const q = params.get('handover') as Handover | null
    if (q && HANDOVERS.includes(q)) setHandover(q)
    const sp = Number(params.get('progression-speed')) as Speed
    if (SPEEDS.includes(sp)) setSpeed(sp)
    // ?progression=chain|steps|cascade (or ?progression-mode=); ?chain-speed=1.25|1.5|2|2.5|3|4; ?cascade=0.4|0.7|1
    const md = (params.get('progression-mode') ?? params.get('progression')) as Mode | null
    if (md && MODES.includes(md)) setMode(md)
    const cd = Number(params.get('cascade')) as Cascade
    if (CASCADES.includes(cd)) setCascade(cd)
    const cs = Number(params.get('chain-speed')) as ChainSpeed
    if (CHAIN_SPEEDS.includes(cs)) setChainSpeed(cs)
    const dr = params.get('drama'), drn = Number(dr) as Drama
    if (dr !== null && DRAMAS.includes(drn)) setDrama(drn)
  }, [])

  useEffect(() => {
    let cancelled = false
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    setStatus({ loading: true })
    setAnime(null)
    import('../lib/graphite-journey/journey.mjs').then(({ createJourney }) => {
      if (cancelled || !bwCanvas.current || !cityCanvas.current || !animeCanvas.current) return
      journey.current = createJourney({
        bwCanvas: bwCanvas.current, cityCanvas: cityCanvas.current, carCanvas: carCanvas.current,
        animeCanvas: animeCanvas.current, startAt: new URLSearchParams(location.search).get('start') ?? '',
        sound: sound.current, handover, speed, mode, cascade, chainSpeed, drama, reducedMotion, landing,
        onStatus: (s: Status) => { if (!cancelled) setStatus(s) },
        onAnime: (s: AnimeUpdate) => { if (!cancelled) setAnime(s) },
      })
    }).catch(() => { if (!cancelled) setStatus({ error: 'The journey could not load (WebGL 2 is required).' }) })
    return () => { cancelled = true; journey.current?.dispose(); journey.current = null }
  }, [handover, speed, mode, cascade, chainSpeed, drama, landing])

  // Once the wheel is offered the City's keys act on its canvas: focus it.
  useEffect(() => { if (status.control) journey.current?.focusCity() }, [status.control])
  // The site dock would sit over the road while the visitor drives.
  useEffect(() => { setChromeHidden(!!status.control) }, [status.control])
  useEffect(() => () => setChromeHidden(false), [])

  const j = () => journey.current, ready = !!status.ready, m = status.markers ?? {}
  const beat = BEATS.filter(([k]) => Number.isFinite(m[k])).reduce<string | null>((cur, [k]) => (status.t ?? 0) >= m[k] ? k : cur, null)
  const card = ready && (status.phase === 'tour' || status.control) ? anime : null
  const selectLanding = (value: Landing) => {
    const url = new URL(window.location.href)
    url.searchParams.set('landing', value)
    url.searchParams.set('start', 'anime')
    window.history.replaceState(window.history.state, '', url)
    setLanding(value)
  }
  const act = (action: string) => {
    j()?.command(action)
    if (status.control && action !== 'tour') j()?.focusCity()
  }

  return (
    <div data-journey={ready ? 'ready' : status.error ? 'error' : 'loading'} data-phase={status.phase} data-car-audio-interaction="">
      <Back aria-label="Breadcrumb"><Link href="/craft/playground">← playground</Link></Back>
      <Intro>
        <h1>Graphite journey · dev</h1>
        <p>Follow the 993 from a pencil drawing through Graphite City to a six-stop tour of Anime City. Take the wheel after dark.</p>
      </Intro>
      {/* Reconfiguration disposes both WebGL contexts. Start on fresh canvases. */}
      <Stage key={[handover, speed, mode, cascade, chainSpeed, drama, landing].join('-')} data-stage="" data-loading={!!status.loading}>
        <canvas ref={cityCanvas} data-city="" aria-hidden="true" />
        <canvas ref={bwCanvas} data-lab="" role="img" aria-label="Ben drives away in the drawn Porsche. It becomes a rendered car and enters the city." />
        <canvas ref={carCanvas} data-car="" aria-hidden="true" width={0} height={0} style={{ display: 'none', pointerEvents: 'none' }} />
        <canvas ref={animeCanvas} data-anime="" tabIndex={status.control ? 0 : -1} role={status.control ? 'application' : 'img'}
          aria-label="Anime City. Enter to drive, WASD or arrows to steer and accelerate, R to reset." />
        {card && <AnimeCard state={card} act={act} />}
        {status.loading && <Hud at="note" role="status">drawing the city…</Hud>}
        {status.error && <Hud at="note" role="status">{status.error}</Hud>}
        {ready && !card && <Hud at="note" aria-live="polite">{status.phase}{status.waiting ? ' · preparing…' : ''}</Hud>}
        <SoundDebug sound={sound} />
        {card?.mode === 'drive' && <Pads><DrivePad playing={card.playing} target={j} /></Pads>}
      </Stage>
      {card && <AnimeCaption state={card} />}
      <Scrub type="range" min={0} max={status.end || 1} step={1} value={status.t ?? 0} disabled={!ready} aria-label="Journey time"
        onChange={e => { j()?.pause(); j()?.seek(Number(e.target.value)) }} />
      <Controls>
        <Items label="play">{[
          <button key="play" type="button" disabled={!ready || !!status.control} onClick={() => j()?.toggle()}>{status.playing ? 'pause' : 'play'}</button>,
          <button key="replay" type="button" disabled={!ready} onClick={() => j()?.replay()}>replay</button>,
          <button key="handover" type="button" disabled={!ready} onClick={() => { j()?.toHandover(); j()?.play() }}>to the hand-over</button>,
          <button key="control" type="button" disabled={!ready} onClick={() => j()?.toControl()}>skip to the wheel</button>,
        ]}</Items>
        <Items label="beats">{BEATS.filter(([k]) => Number.isFinite(m[k])).map(([k, label]) => (
          <button key={k} type="button" aria-pressed={beat === k} disabled={!ready} onClick={() => { j()?.pause(); j()?.seek(m[k]) }}>{label}</button>
        ))}</Items>
        <Choices label="hand-over" items={HANDOVERS} value={handover} onChange={v => setHandover(v)} />
        <Choices label="progression" items={MODES} value={mode} onChange={v => setMode(v)} />
        {mode === 'chain' && <Choices label="chain" items={CHAIN_SPEEDS} value={chainSpeed} onChange={v => setChainSpeed(v)} format={v => `${v}×`} />}
        {mode === 'steps' && <Choices label="steps" items={SPEEDS} value={speed} onChange={v => setSpeed(v)} format={v => `${v}×`} />}
        <Choices label="landing" items={LANDINGS} value={landing} onChange={selectLanding} />
        <Choices label="drama" items={DRAMAS} value={drama} onChange={v => setDrama(v)} format={v => v === 0 ? 'off' : v === 1 ? 'full' : 'half'} />
        {mode === 'cascade' && <Choices label="cascade" items={CASCADES} value={cascade} onChange={v => setCascade(v)} format={v => `${v} s`} />}
      </Controls>
      <Note css={{ maxWidth: 640 }}>
        Click or press a key to enable sound. Compare the landing during the slide or after the stop. Replay starts at the drawing.
        Use WASD or arrows to drive, Space for the handbrake and R to reset.
        {ready && ` ${((status.t ?? 0) / 1000).toFixed(1)} / ${((status.end ?? 0) / 1000).toFixed(1)} s · ${status.style ?? ''}${status.styleLoading ? ` (loading ${status.styleLoading})` : ''}.`}
      </Note>
    </div>
  )
}
