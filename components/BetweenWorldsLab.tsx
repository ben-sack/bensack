import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { styled } from '../stitches.config'
import { Back, Intro } from './CraftExhibits'
import { Choices, Items, Note } from './PlaygroundControls'

// Graphite — Between Worlds transition lab (development only). The runtime
// (lib/between-worlds/lab.mjs) owns the canvas, clock and assets and is loaded
// only after mount; React holds a coarse status for the controls.

type Status = {
  ready?: boolean; loading?: boolean; error?: string; playing?: boolean; waiting?: boolean; rate?: number
  debug?: boolean; compare?: boolean; t?: number; end?: number; phase?: string; painted?: string; view?: number | null
  speed?: number; wheelsReady?: boolean; reducedMotion?: boolean; markers?: Record<string, number>; pack?: string
}
type Lab = {
  play: () => void; pause: () => void; toggle: () => void; seek: (ms: number) => void; replay: () => void; skipIntro: () => void
  setRate: (r: number) => void; setDebug: (on: boolean) => void; setCompare: (on: boolean) => void; dispose: () => void
}

// The rendered car after the swap (the 3D lab's packs): the 993 Turbo by default; the Carrera S and 930 to compare.
type Vehicle = '993-turbo' | '993-carrera-s' | '930-turbo'
const VEHICLE_ITEMS = ['993-turbo', '993-carrera-s', '930-turbo'] as const
const VEHICLE_LABEL: Record<Vehicle, string> = { '993-turbo': '993 Turbo', '993-carrera-s': '993 C2S', '930-turbo': '930' }

const BEATS: [string, string][] = [['approach', 'approach'], ['enter', 'enter'], ['ignition', 'ignition'], ['drive', 'drive'], ['junction', 'launch'], ['swap', 'change'], ['drift', 'drift'], ['chase', 'chase']]

// The stage breaks out of the text column: the transition needs width.
const Stage = styled('div', {
  position: 'relative', width: 'min(1180px, calc(100vw - 24px))', left: '50%', transform: 'translateX(-50%)', my: '$4',
  '& canvas': { display: 'block', width: '100%', height: 'min(62vh, 620px)', minHeight: 320, borderRadius: 2, outline: 'none', '@mobile': { height: 420, minHeight: 0 } },
  '& canvas:focus-visible': { boxShadow: '0 0 0 1px $colors$gray8' },
  '[data-stage-note]': { position: 'absolute', left: 12, bottom: 10, fontFamily: '$body', fontSize: 12, color: '#8a8478' },
})
const Scrub = styled('input', { width: '100%', accentColor: '#6d756a', mt: 6 })
const Controls = styled('div', { display: 'flex', flexWrap: 'wrap', gap: '6px 28px', mt: 14 })

export default function BetweenWorldsLab() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const lab = useRef<Lab | null>(null)
  const [status, setStatus] = useState<Status>({ loading: true })
  const [vehicle, setVehicle] = useState<Vehicle>('993-turbo')

  useEffect(() => {
    let cancelled = false
    setStatus({ loading: true })
    import('../lib/between-worlds/lab.mjs').then(({ createBetweenWorldsLab }) => {
      if (cancelled || !canvas.current) return
      lab.current = createBetweenWorldsLab({ canvas: canvas.current, vehicle, onStatus: (s: Status) => { if (!cancelled) setStatus(s) } })
    }).catch(() => { if (!cancelled) setStatus({ error: 'The lab could not load.' }) })
    return () => { cancelled = true; lab.current?.dispose(); lab.current = null }
  }, [vehicle])

  const l = () => lab.current, ready = !!status.ready, m = status.markers ?? {}
  const beat = BEATS.filter(([k]) => Number.isFinite(m[k])).reduce<string | null>((cur, [k]) => (status.t ?? 0) >= m[k] ? k : cur, null)

  return (
    <div>
      <Back aria-label="Breadcrumb"><Link href="/craft/playground">← playground</Link></Back>
      <Intro>
        <h1>Between Worlds · dev</h1>
        <p>Transition lab: the approved departure turns into the street and becomes the rendered car. Development only.</p>
      </Intro>
      <Stage data-lab={ready ? 'ready' : status.error ? 'error' : 'loading'}>
        <canvas ref={canvas} tabIndex={0} role="img" aria-label={`Ben drives the Porsche away; ${status.phase ?? 'loading'}`} />
        {status.loading && <span data-stage-note="" role="status">loading…</span>}
        {status.error && <span data-stage-note="" role="status">{status.error}</span>}
        {ready && <span data-stage-note="" aria-live="polite">{status.phase}{status.waiting ? ' · preparing the rendered car…' : ''}</span>}
      </Stage>
      <Scrub type="range" min={0} max={status.end || 1} step={1} value={status.t ?? 0} disabled={!ready} aria-label="Sequence time"
        onChange={e => { l()?.pause(); l()?.seek(Number(e.target.value)) }} />
      <Controls>
        <Items label="play">{[
          <button key="play" type="button" disabled={!ready} onClick={() => l()?.toggle()}>{status.playing ? 'pause' : 'play'}</button>,
          <button key="replay" type="button" disabled={!ready} onClick={() => l()?.replay()}>replay</button>,
          <button key="skip" type="button" disabled={!ready} onClick={() => l()?.skipIntro()}>skip to bridge</button>,
        ]}</Items>
        <Choices label="car" items={VEHICLE_ITEMS} value={vehicle} disabled={!ready} onChange={v => setVehicle(v)} format={v => VEHICLE_LABEL[v]} />
        <Choices label="speed" items={[1, .5, .25] as const} value={(status.rate ?? 1) as 1 | .5 | .25} disabled={!ready} onChange={r => l()?.setRate(r)} format={r => r === 1 ? '1×' : r === .5 ? '½×' : '¼×'} />
        <Items label="beats">{BEATS.filter(([k]) => Number.isFinite(m[k])).map(([k, label]) => (
          <button key={k} type="button" aria-pressed={beat === k} disabled={!ready} onClick={() => { l()?.pause(); l()?.seek(m[k]) }}>{label}</button>
        ))}</Items>
        <Items label="review">{[
          <button key="debug" type="button" aria-pressed={!!status.debug} disabled={!ready} onClick={() => l()?.setDebug(!status.debug)}>anchors</button>,
          <button key="compare" type="button" aria-pressed={!!status.compare} disabled={!ready} onClick={() => l()?.setCompare(!status.compare)}>compare cars</button>,
        ]}</Items>
      </Controls>
      <Note css={{ maxWidth: 620 }}>
        The approved v0.6 departure plays unchanged until the bridge. From there the car launches down the straight, and at speed the render is
        pencilled in over the 2D car, line first, then tone. Then it handbrake-drifts (Graphite City&apos;s vehicle model) into the street as the camera
        eases from the stage&apos;s flat view into a rear chase at the rendered car&apos;s 10° elevation, turning continuously between its 10° Blender views: {status.pack || 'the vehicle pack'}{vehicle === '930-turbo' ? ', a 930 stand-in, so its silhouette differs' : vehicle === '993-carrera-s' ? ', a Carrera S (no wing), to compare' : ''}. The street is greybox.
        Space plays or pauses, ← → step (shift: one second).
        {status.painted ? ` Painted: ${status.painted}${status.view != null ? ` · view ${status.view}°` : ''} · ${status.speed} m/s.` : ''}
      </Note>
    </div>
  )
}
