import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { styled } from '../stitches.config'
import { Back, Intro } from './CraftExhibits'
import { HoldPad, Note, holdHandlers } from './PlaygroundControls'
import { setChromeHidden } from '../lib/uiChrome'
import { useCarSound } from '../lib/useCarSound'
import { SoundDebug } from './GraphiteSoundDebug'
import { createFrame, fidelityOf } from '../lib/graphite-sound/model.mjs'

// Graphite City: a calm free-roam drive (development only). The runtime
// (lib/graphite-city/game.mjs) owns the canvas, clock, input, physics and three.js; it is
// imported only after mount, so three.js loads on this page alone.

type Status = {
  loading?: boolean; ready?: boolean; error?: string | null; paused?: boolean; speed?: number; gear?: string
  place?: string | null; placeAt?: number; camera?: string; color?: boolean; time?: string
  vehicle?: string | null; vehicleLoading?: string | null; vehicleError?: string | null
  paint?: string | null; paints?: { id: string; name: string }[]; style?: string; styles?: string[]
  styleLoading?: string | null; styleError?: string | null
  progression?: { t: number; duration: number; playing: boolean; stages: string[]; from: string; to: string; amount: number } | null
}
type Game = {
  press: (intent: string, pointer: string) => void; release: (intent: string, pointer: string, cancelled?: boolean) => void
  cycleCamera: () => void; reset: () => void; setVehicle: (id: string) => void; setPaint: (id: string) => void; setStyle: (name: string) => void; revealColor: (o?: { on?: boolean }) => void; togglePause: () => void; setHeadlights: (on?: boolean) => void; cycleTime: () => void; focus: () => void; dispose: () => void
  playProgression: (o?: { start?: string; t?: number }) => void; seekProgression: (t: number, o?: { start?: string }) => void; stopProgression: () => void
  setOnFrame: (fn: (() => void) | null) => void; audioState: (o: ReturnType<typeof createFrame>, fidelity: typeof fidelityOf) => void
}

const TIME_LABEL: Record<string, string> = { day: 'day', golden: 'golden hour', dusk: 'dusk' }
// The cars in lib/graphite-city/vehicles.mjs; a picker shows only when there is a choice.
const CARS: [string, string][] = [['993-turbo', '993']]
// Paint and render-style pickers are development explorations (?paint=, ?style=; the last choice
// is remembered in this browser). The defaults are the approved look.
const DEV = process.env.NODE_ENV !== 'production'
const KEY = { paint: 'graphite-city:paint', style: 'graphite-city:style' }
const remember = (k: string, v: string) => { try { window.localStorage.setItem(k, v) } catch {} }
const recall = (k: string) => { try { return window.localStorage.getItem(k) } catch { return null } }

const Stage = styled('div', {
  position: 'relative', width: 'min(1400px, calc(100vw - 24px))', left: '50%', transform: 'translateX(-50%)', my: '$4',
  '& canvas': { display: 'block', width: '100%', height: 'min(76vh, 820px)', minHeight: 360, borderRadius: 2, outline: 'none', touchAction: 'none', cursor: 'grab', '@mobile': { height: '70vh', minHeight: 0 } },
  '& canvas:active': { cursor: 'grabbing' },
  '& canvas:focus-visible': { boxShadow: '0 0 0 1px $colors$gray8' },
})
const Hud = styled('div', {
  position: 'absolute', pointerEvents: 'none', fontFamily: '$body', color: '#5f5a52', fontSize: 12, letterSpacing: '.02em',
  variants: {
    at: {
      speed: { right: 16, bottom: 12, textAlign: 'right', '& b': { display: 'block', fontSize: 28, fontWeight: 400, color: '#4a463f', fontVariantNumeric: 'tabular-nums', lineHeight: 1 } },
      place: { left: 0, right: 0, top: '14%', textAlign: 'center', fontSize: 15, color: '#4a463f', transition: 'opacity 1.2s ease', fontStyle: 'italic' },
      note: { left: 14, bottom: 12 },
      centre: { inset: 0, display: 'grid', placeItems: 'center', fontSize: 14 },
    },
  },
})
const Pads = styled('div', { position: 'absolute', left: 10, right: 10, bottom: 10, '& > div': { mt: 0 } })
const Keys = styled('p', { fontFamily: '$body', fontSize: 13, lineHeight: '22px', color: '$gray10', maxWidth: 640, '& kbd': { fontFamily: '$body', border: '1px solid $gray5', borderRadius: 4, px: 5, fontSize: 12 } })

// The progression demo (development only): blueprint → clay → watercolour → real around the car,
// optionally from graphite; play, replay, scrub.
function Progression({ p, g, start, setStart }: { p: Status['progression']; g: () => Game | null; start: string; setStart: (s: string) => void }) {
  return (
    <span data-progression="">
      {' '}· progression from <select value={start} onChange={e => setStart(e.target.value)} aria-label="progression starts from">
        <option value="blueprint">blueprint</option><option value="graphite">graphite</option>
      </select>
      {' '}<button type="button" onClick={() => { g()?.playProgression({ start }); g()?.focus() }}>{p ? 'replay' : 'play'}</button>
      {p && <>
        {' '}<input type="range" min={0} max={p.duration} step={0.02} value={p.t} aria-label="progression time"
          onChange={e => g()?.seekProgression(+e.target.value, { start })} style={{ verticalAlign: 'middle', width: 180 }} />
        {' '}{p.amount > 0 ? `${p.from} → ${p.to}` : p.from} · {p.t.toFixed(1)} / {p.duration.toFixed(1)} s
        {' '}<button type="button" onClick={() => { g()?.stopProgression(); g()?.focus() }}>stop</button>
      </>}
    </span>
  )
}

export default function GraphiteCity() {
  const canvas = useRef<HTMLCanvasElement>(null)
  // The 993's sound: silent until a click or key on the page (or the dock's sound toggle); the engine
  // starts (crank, catch) when it first plays with the car at rest.
  const sound = useCarSound()
  const game = useRef<Game | null>(null)
  const [status, setStatus] = useState<Status>({ loading: true })
  const [caption, setCaption] = useState<{ name: string; on: boolean } | null>(null)

  useEffect(() => {
    let cancelled = false
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    // `?car=993-turbo` picks the starting car (captures); otherwise the default.
    const q = new URLSearchParams(window.location.search)
    const vehicle = q.get('car') ?? undefined
    const paint = DEV ? q.get('paint') ?? recall(KEY.paint) ?? undefined : undefined
    const style = DEV ? q.get('style') ?? recall(KEY.style) ?? undefined : undefined
    // `?progression=blueprint|graphite` plays the progression demo once the car is in.
    const progression = DEV ? q.get('progression') : null
    import('../lib/graphite-city/game.mjs').then(({ createGraphiteCity }) => {
      if (cancelled || !canvas.current) return
      let started = !progression
      game.current = createGraphiteCity({ canvas: canvas.current, reducedMotion, vehicle, paint, style, onStatus: (s: Status) => {
        if (cancelled) return
        setStatus(s)
        if (DEV && !started && s.ready) { started = true; game.current?.playProgression({ start: progression === 'graphite' ? 'graphite' : 'blueprint' }) }
      } })
      const g = game.current, f = createFrame()
      f.reduced = reducedMotion
      g.setOnFrame(() => {
        const s = sound.current
        if (!s || cancelled) return
        g.audioState(f, fidelityOf); f.t = performance.now(); f.playing = true; f.ignition = NaN
        s.frame(f)
      })
    }).catch(() => { if (!cancelled) setStatus({ error: 'Graphite City could not start (WebGL 2 is required).' }) })
    return () => { cancelled = true; game.current?.dispose(); game.current = null }
  }, [])

  // The site dock would sit over the road: hide it while driving, bring it back on pause or exit.
  useEffect(() => { setChromeHidden(!!status.ready && !status.paused) }, [status.ready, status.paused])
  useEffect(() => () => setChromeHidden(false), [])

  // A quiet caption when the car arrives somewhere named.
  useEffect(() => {
    if (!status.place || !status.placeAt) return
    setCaption({ name: status.place, on: true })
    const t = window.setTimeout(() => setCaption(c => c && { ...c, on: false }), 3600)
    return () => window.clearTimeout(t)
  }, [status.place, status.placeAt])

  const g = () => game.current, ready = !!status.ready
  const [start, setStart] = useState('blueprint')
  const pad = (intent: string, label: string) => <button type="button" disabled={!ready} aria-label={intent} {...holdHandlers(intent, g)}>{label}</button>

  return (
    <div data-car-audio-interaction="">
      <Back aria-label="Breadcrumb"><Link href="/craft/playground">← playground</Link></Back>
      <Intro>
        <h1>Graphite City · dev</h1>
        <p>A calm drive through a drawn district. Development only.</p>
      </Intro>
      <Stage data-city={ready ? 'ready' : status.error ? 'error' : 'loading'}>
        <canvas ref={canvas} tabIndex={0} role="application" aria-label="Graphite City: drive with the arrow keys or W A S D" aria-describedby="city-keys" />
        <SoundDebug sound={sound} />
        {!ready && !status.error && <Hud at="centre" role="status">drawing the city…</Hud>}
        {status.error && <Hud at="centre" role="status">{status.error}</Hud>}
        {ready && status.paused && <Hud at="centre" role="status">paused · press Esc to drive on</Hud>}
        {ready && <Hud at="speed" aria-hidden="true"><b>{status.speed ?? 0}</b>km/h · {status.gear}</Hud>}
        {caption && <Hud at="place" style={{ opacity: caption.on ? 1 : 0 }} aria-live="polite">{caption.name}</Hud>}
        {ready && <Hud at="note" aria-hidden="true">{status.camera} camera</Hud>}
        <Pads>
          <HoldPad>
            <div data-group="">{pad('left', '◀')}{pad('right', '▶')}</div>
            <div data-group="">{pad('handbrake', 'hand')}{pad('brake', 'brake')}{pad('gas', 'drive')}</div>
          </HoldPad>
        </Pads>
      </Stage>
      <Keys id="city-keys">
        <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> or arrows to drive (hold brake at rest to reverse) · <kbd>Space</kbd> handbrake ·{' '}
        <kbd>C</kbd> camera · <kbd>R</kbd> back to the road · <kbd>H</kbd> lamps · <kbd>T</kbd> time of day · <kbd>Esc</kbd> pause · drag to look around. A gamepad works too.
      </Keys>
      <Note css={{ maxWidth: 640 }}>
        The car is a 993 Turbo, Ben&apos;s own build, drawn live with the approved Graphite tone treatment. The district is generated from a fixed seed. Places to find: a plaza, a park, a market, a court, a drawing school, a garage and a pier.
        {' '}<button type="button" onClick={() => { g()?.cycleCamera(); g()?.focus() }} disabled={!ready}>camera</button>
        {' '}<button type="button" onClick={() => { g()?.reset(); g()?.focus() }} disabled={!ready}>reset</button>
        {' '}<button type="button" onClick={() => { g()?.cycleTime(); g()?.focus() }} disabled={!ready}>{TIME_LABEL[status.time ?? 'day'] ?? 'day'}</button>
        {CARS.length > 1 && <>{' '}car:{CARS.map(([id, label]) => (
          <span key={id}>{' '}<button type="button" aria-pressed={status.vehicle === id} onClick={() => { g()?.setVehicle(id); g()?.focus() }} disabled={!ready || !!status.vehicleLoading}>
            {status.vehicleLoading === id ? `${label}…` : label}</button></span>))}</>}
        {status.vehicleError && <> · {status.vehicleError}</>}
        {DEV && ready && !!status.paints?.length && (
          <> · <label>paint <select value={status.paint ?? ''} onChange={e => { remember(KEY.paint, e.target.value); g()?.setPaint(e.target.value); g()?.focus() }}>
            {status.paints.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select></label></>
        )}
        {DEV && ready && !!status.styles?.length && (
          <> · <label>style <select value={status.style ?? 'graphite'} onChange={e => { remember(KEY.style, e.target.value); g()?.setStyle(e.target.value); g()?.focus() }}>
            {status.styles.map(n => <option key={n} value={n}>{n}</option>)}
          </select></label>{status.styleLoading && <> (loading {status.styleLoading}…)</>}{status.styleError && <> · {status.styleError}</>}</>
        )}
        {DEV && ready && <Progression p={status.progression ?? null} g={g} start={start} setStart={setStart} />}
        {' '}<button type="button" aria-pressed={!!status.color} onClick={() => { g()?.revealColor({ on: !status.color }); g()?.focus() }} disabled={!ready}>colour preview</button>
      </Note>
    </div>
  )
}
