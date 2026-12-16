import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { styled } from '../stitches.config'
import { Back, Intro } from './CraftExhibits'
import { Choices, HoldPad, Items, Note, holdHandlers } from './PlaygroundControls'
import { PLAYGROUND_PATH } from '../lib/exhibits'

// Graphite Garage shell. The runtime (lib/garage/garage.mjs) owns the canvas,
// clock, input and assets; React holds only the selection and a coarse status.
// Controls appear only for components the selected vehicle actually has.

type VehicleId = '993-turbo' | 'tacoma-2020'
type Mode = 'inspect' | 'drive'
type Status = {
  ready?: boolean; loading?: string; error?: string; vehicle?: VehicleId; mode?: Mode; paused?: boolean; lights?: boolean
  engine?: string; parked?: boolean; moving?: boolean; throttling?: boolean; braking?: boolean; parts?: Record<string, 'open' | 'closed'>; closed?: boolean
  direction?: 'left' | 'right'; rotation?: boolean; displayName?: string
}
type Garage = {
  select: (v: VehicleId) => Promise<boolean>; setMode: (m: Mode) => void; toggle: (part: string) => boolean
  command: (name: string) => void; setDirection: (side: 'left' | 'right') => void; setPaused: (v: boolean) => void; reset: () => void
  press: (intent: string, pointer: string) => void; release: (intent: string, pointer: string) => void; dispose: () => void
}

const VEHICLES: readonly VehicleId[] = ['993-turbo', 'tacoma-2020']
const NAMES: Record<VehicleId, string> = { '993-turbo': '911 turbo', 'tacoma-2020': 'tacoma' }
const ENGINE: Record<string, string> = { off: 'engine off', cranking: 'starting', settling: 'starting', running: 'idling', stopping: 'stopping' }

const Stage = styled('div', {
  position: 'relative',
  my: '$4',
  '& canvas': { display: 'block', width: '100%', height: 300, borderRadius: 2, background: '$gray1', outline: 'none', '@mobile': { height: 230 } },
  '@media (hover: none) and (orientation: landscape) and (max-height: 500px)': { '& canvas': { maxHeight: '48svh' } },
  '& canvas:focus-visible': { boxShadow: '0 0 0 1px $colors$gray8' },
  '[data-stage-note]': { position: 'absolute', left: 12, top: 10, fontFamily: '$body', fontSize: 12, color: '$gray9' },
})
const Controls = styled('div', { display: 'flex', flexWrap: 'wrap', gap: '6px 28px', mt: 22 })
const Hint = styled('p', { fontFamily: '$body', fontSize: 12, lineHeight: '20px', color: '$gray9', mt: 10, '@touch': { display: 'none' } })

export default function GraphiteGarage() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const region = useRef<HTMLDivElement>(null)
  const garage = useRef<Garage | null>(null)
  const [status, setStatus] = useState<Status>({})
  const [vehicle, setVehicle] = useState<VehicleId>('993-turbo')

  const requested = useRef(vehicle)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    setStatus({ loading: 'initializing' })
    import('../lib/garage/garage.mjs').then(({ createGarage }) => {
      if (cancelled || !canvas.current) return
      garage.current = createGarage({ canvas: canvas.current, vehicle: requested.current, region: () => region.current,
        onStatus: (next: Status) => { if (!cancelled) setStatus(next) } })
    }).catch(() => { if (!cancelled) setStatus({ error: 'The garage could not load.' }) })
    return () => { cancelled = true; garage.current?.dispose(); garage.current = null }
  }, [attempt])

  const choose = (v: VehicleId) => { requested.current = v; setVehicle(v); garage.current?.select(v) }
  const retry = () => {
    if (garage.current) void garage.current.select(requested.current)
    else setAttempt(value => value + 1)
  }
  const ready = !!status.ready, mode = status.mode ?? 'inspect', parts = status.parts ?? {}
  const g = () => garage.current
  const engineLabel = status.engine && status.engine !== 'off' && status.engine !== 'stopping' ? 'stop engine' : 'start engine'
  const name = status.displayName || (vehicle === '993-turbo' ? 'Porsche 911 Turbo (993)' : 'Toyota Tacoma')
  const engineStatus = status.engine === 'running' && status.moving ? (status.braking ? 'braking' : status.throttling ? 'driving' : 'coasting') : ENGINE[status.engine ?? 'off']
  const description = `${name}, ${status.direction === 'right' ? 'facing right' : 'facing left'}, ${status.paused ? 'paused' : engineStatus}`
    + `${parts.door === 'open' ? ', door open' : ''}${parts.tailgate === 'open' ? ', tailgate open' : ''}${status.lights ? ', lights on' : ''}`
  return (
    <div ref={region} data-garage-region="">
      <Back aria-label="Breadcrumb"><Link href={PLAYGROUND_PATH}>← playground</Link></Back>
      <Intro>
        <h1>Graphite Garage</h1>
        <p>A study of mechanical motion: a Porsche 911 Turbo and a Toyota Tacoma, drawn in graphite.</p>
      </Intro>
      <Choices label="vehicle" items={VEHICLES} value={vehicle} onChange={choose} format={v => NAMES[v]} />
      <Choices label="study" items={['inspect', 'drive'] as const} value={mode} disabled={!ready} onChange={m => g()?.setMode(m)} />
      <Stage data-garage={ready ? (status.paused ? 'paused' : 'ready') : status.error ? 'error' : 'loading'} data-garage-vehicle={status.vehicle} data-garage-mode={mode}>
        <canvas ref={canvas} tabIndex={0} role="img" aria-label={description} />
        {status.loading && <span data-stage-note="" role="status">loading…</span>}
        {status.error && <span data-stage-note="" role="status">{status.error}</span>}
        {ready && !status.error && <span data-stage-note="" aria-live="polite">{status.paused ? 'paused' : engineStatus}</span>}
      </Stage>
      <Controls>
        {mode === 'inspect' ? (
          <Items label="vehicle">{[
            <button key="engine" type="button" disabled={!ready || status.paused} onClick={() => g()?.command('engine')}>{engineLabel}</button>,
            'door' in parts && <button key="door" type="button" aria-pressed={parts.door === 'open'} disabled={!ready || status.paused || (!status.parked && parts.door !== 'open')} onClick={() => g()?.toggle('door')}>door</button>,
            'tailgate' in parts && <button key="gate" type="button" aria-pressed={parts.tailgate === 'open'} disabled={!ready || status.paused || (!status.parked && parts.tailgate !== 'open')} onClick={() => g()?.toggle('tailgate')}>tailgate</button>,
            <button key="lights" type="button" aria-pressed={!!status.lights} disabled={!ready || status.paused} onClick={() => g()?.command('lights')}>lights</button>,
          ]}</Items>
        ) : (
          <Items label="drive">{[
            <button key="engine" type="button" disabled={!ready || status.paused} onClick={() => g()?.command('engine')}>{engineLabel}</button>,
            <button key="lights" type="button" aria-pressed={!!status.lights} disabled={!ready || status.paused} onClick={() => g()?.command('lights')}>lights</button>,
            <span key="dir" style={{ display: 'inline-flex', gap: 10 }}>
              <button type="button" aria-label="face left" aria-pressed={status.direction !== 'right'} disabled={!ready || status.paused || !status.parked} onClick={() => g()?.setDirection('left')}>←</button>
              <button type="button" aria-label="face right" aria-pressed={status.direction === 'right'} disabled={!ready || status.paused || !status.parked} onClick={() => g()?.setDirection('right')}>→</button>
            </span>,
          ]}</Items>
        )}
        <Items label="stage">{[
          <button key="pause" type="button" disabled={!ready} onClick={() => g()?.setPaused(!status.paused)}>{status.paused ? 'resume' : 'pause'}</button>,
          <button key="reset" type="button" disabled={!ready} onClick={() => g()?.reset()}>reset</button>,
          status.error && <button key="retry" type="button" onClick={retry}>retry</button>,
        ]}</Items>
      </Controls>
      {mode === 'drive' && (
        <HoldPad aria-label="pedals" role="group">
          <span data-group="">
            <button type="button" aria-label="brake (hold)" disabled={!ready || status.paused} {...holdHandlers('brake', g)}>brake</button>
          </span>
          <span data-group="">
            <button type="button" aria-label="accelerate (hold)" disabled={!ready || status.paused || status.engine !== 'running' || !status.closed} {...holdHandlers('throttle', g)}>accelerate</button>
          </span>
        </HoldPad>
      )}
      {mode === 'drive'
        ? <Hint>Start the engine, then hold W or ↑ to accelerate; let go to coast, S or ↓ to brake. ← → choose a direction when stopped.</Hint>
        : <Note>{'tailgate' in parts ? 'The door and tailgate move' : 'The door moves'} only while parked, through every drawn frame. Driving closes {'tailgate' in parts ? 'them' : 'it'} first.</Note>}
    </div>
  )
}
