import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { styled } from '../stitches.config'
import { Back, Intro } from './CraftExhibits'
import { PLAYGROUND_PATH } from '../lib/exhibits'
import { Choices, Items, Note, Row } from './PlaygroundControls'

// Graphite — Between Worlds (Playground exhibit). The runtime
// (lib/between-worlds/lab.mjs) owns the canvas, clock and assets and is loaded
// only after mount; React holds a coarse status for the controls. Visitors get
// the piece with play/pause and replay; the review tools (scrub, rate, beats,
// anchors, car comparison, readouts) exist only in development builds.

type Status = {
  ready?: boolean; loading?: boolean; error?: string; playing?: boolean; waiting?: boolean; rate?: number
  debug?: boolean; compare?: boolean; t?: number; end?: number; phase?: string; painted?: string; view?: number | null
  speed?: number; markers?: Record<string, number>; pack?: string
}
type Lab = {
  play: () => void; pause: () => void; toggle: () => void; seek: (ms: number) => void; replay: () => void; skipIntro: () => void
  setRate: (r: number) => void; setDebug: (on: boolean) => void; setCompare: (on: boolean) => void; dispose: () => void
}

const DEV = process.env.NODE_ENV !== 'production'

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

  useEffect(() => {
    let cancelled = false
    setStatus({ loading: true })
    // v0.1 loads its pinned artwork (lib/between-worlds/v01.mjs), never the lab's default vehicle.
    Promise.all([import('../lib/between-worlds/lab.mjs'), import('../lib/between-worlds/v01.mjs')]).then(([{ createBetweenWorldsLab }, { BETWEEN_WORLDS_V01 }]) => {
      if (cancelled || !canvas.current) return
      lab.current = createBetweenWorldsLab({ canvas: canvas.current, assets: BETWEEN_WORLDS_V01, onStatus: (s: Status) => { if (!cancelled) setStatus(s) } })
    }).catch(() => { if (!cancelled) setStatus({ error: 'The lab could not load.' }) })
    return () => { cancelled = true; lab.current?.dispose(); lab.current = null }
  }, [])

  const l = () => lab.current, ready = !!status.ready, m = status.markers ?? {}
  const beat = BEATS.filter(([k]) => Number.isFinite(m[k])).reduce<string | null>((cur, [k]) => (status.t ?? 0) >= m[k] ? k : cur, null)

  const state = ready ? 'ready' : status.error ? 'error' : 'loading'

  return (
    <div data-between-worlds={state} data-playing={status.playing ? 'true' : 'false'}>
      <Back aria-label="Breadcrumb"><Link href={PLAYGROUND_PATH}>← playground</Link></Back>
      <Intro>
        <h1>Between Worlds v0.1</h1>
        <p>The first 2D→3D study, December 2026.</p>
        <p>Ben drives the drawn Porsche 911 away. At speed the drawing becomes a rendered car, line first, then tone, and drifts into the street.</p>
      </Intro>
      <Stage data-lab={state}>
        <canvas ref={canvas} tabIndex={0} role="img" aria-label={DEV ? `Ben drives the Porsche away; ${status.phase ?? 'loading'}` : 'Ben drives a drawn Porsche 911 away; it becomes a rendered car and drifts into a street.'} />
        {status.loading && <span data-stage-note="" role="status">loading…</span>}
        {status.error && <span data-stage-note="" role="status">{DEV ? status.error : 'This piece could not load.'}</span>}
        {ready && (DEV || status.waiting) && <span data-stage-note="" aria-live="polite">{DEV ? status.phase : ''}{status.waiting ? `${DEV ? ' · ' : ''}preparing the rendered car…` : ''}</span>}
      </Stage>
      {DEV ? <DevControls status={status} lab={l} ready={ready} beat={beat} markers={m} /> : (
        // One group, so no visible label: the label column read as a third
        // control beside play/pause and replay on phones.
        <Controls>
          <Row role="group" aria-label="play">
            <span data-item=""><button type="button" disabled={!ready} onClick={() => l()?.toggle()}>{status.playing ? 'pause' : 'play'}</button></span>
            <span data-item=""><span aria-hidden="true">·</span><button type="button" disabled={!ready} onClick={() => l()?.replay()}>replay</button></span>
          </Row>
        </Controls>
      )}
      {!DEV && <Note css={{ '@touch': { display: 'none' }, '@media (pointer: coarse)': { display: 'none' } }}>Space plays or pauses when the drawing is focused.</Note>}
    </div>
  )
}

// Review tools: development builds only (the inspect API is absent in production too).
function DevControls({ status, lab, ready, beat, markers: m }: { status: Status; lab: () => Lab | null; ready: boolean; beat: string | null; markers: Record<string, number> }) {
  const l = lab
  return (
    <>
      <Scrub type="range" min={0} max={status.end || 1} step={1} value={status.t ?? 0} disabled={!ready} aria-label="Sequence time"
        onChange={e => { l()?.pause(); l()?.seek(Number(e.target.value)) }} />
      <Controls>
        <Items label="play">{[
          <button key="play" type="button" disabled={!ready} onClick={() => l()?.toggle()}>{status.playing ? 'pause' : 'play'}</button>,
          <button key="replay" type="button" disabled={!ready} onClick={() => l()?.replay()}>replay</button>,
          <button key="skip" type="button" disabled={!ready} onClick={() => l()?.skipIntro()}>skip to bridge</button>,
        ]}</Items>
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
        eases from the stage&apos;s flat view into a rear chase at the rendered car&apos;s 10° elevation, turning continuously between its 10° Blender views: {status.pack || 'the vehicle pack'}. The street is greybox.
        Space plays or pauses, ← → step (shift: one second).
        {status.painted ? ` Painted: ${status.painted}${status.view != null ? ` · view ${status.view}°` : ''} · ${status.speed} m/s.` : ''}
      </Note>
    </>
  )
}
