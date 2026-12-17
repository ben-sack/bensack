import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { styled } from '../stitches.config'
import { Back, Intro } from './CraftExhibits'
import { Choices, HoldPad, Items, Note, holdHandlers } from './PlaygroundControls'

// Graphite 3D lab shell (development only). The runtime (lib/graphite-3d/lab.mjs)
// owns the canvas, clock, input and assets; React holds only a coarse status.

type Status = {
  ready?: boolean; loading?: boolean; error?: string; heading?: number | null; headings?: number
  turning?: boolean; rolling?: boolean; compare?: boolean; rollAvailable?: boolean; reducedMotion?: boolean
  mode?: 'inspect' | 'drive'; lights?: boolean; brake?: boolean; steer?: number; steerAngles?: number[]; lampsAvailable?: boolean
  engine?: string; gear?: number; paused?: boolean; speed?: number; body?: string; bodyPresets?: string[]; handling?: string; handlings?: string[]
  displayName?: string; version?: string; vehicleId?: string; credit?: string
}
type Vehicle = { id: string; label: string; pack: string }
type Control = 'throttle' | 'brake' | 'left' | 'right'
type Lab = {
  step: (dir: number) => void; face: (heading: number) => void; setTurning: (on: boolean) => void
  setRolling: (on: boolean) => void; setCompare: (on: boolean) => Promise<void>; dispose: () => void
  setLights: (on: boolean) => void; setBrake: (on: boolean) => void; setSteer: (deg: number) => void
  setMode: (mode: 'inspect' | 'drive') => void; press: (control: Control, on: boolean) => void
  setBody: (preset: string) => void; ignition: () => void; toggleGear: () => void; reset: () => void; setPaused: (on: boolean) => void
  setHandling: (name: string) => void
}
const VEHICLE_KEY = 'graphite-3d-lab:vehicle'
const ENGINE: Record<string, string> = { off: 'off', cranking: 'cranking', settling: 'settling', running: 'running', stopping: 'stopping' }

const FACING: Record<number, string> = { 0: 'facing right', 90: 'facing the viewer', 180: 'facing left', 270: 'facing away' }

const Stage = styled('div', {
  position: 'relative',
  my: '$4',
  '& canvas': { display: 'block', width: '100%', height: 300, borderRadius: 2, background: '$gray1', outline: 'none', touchAction: 'pan-y', cursor: 'grab', '@mobile': { height: 230 } },
  '& canvas:active': { cursor: 'grabbing' },
  '& canvas:focus-visible': { boxShadow: '0 0 0 1px $colors$gray8' },
  '[data-stage-note]': { position: 'absolute', left: 12, top: 10, fontFamily: '$body', fontSize: 12, color: '$gray9' },
})
const Controls = styled('div', { display: 'flex', flexWrap: 'wrap', gap: '6px 28px', mt: 22 })

export default function Graphite3DLab() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const lab = useRef<Lab | null>(null)
  const [status, setStatus] = useState<Status>({ loading: true })
  const [vehicles, setVehicles] = useState<readonly Vehicle[]>([])
  // The car choice persists for the tab, like the other /dev review choices.
  const [vehicle, setVehicle] = useState<string | null>(null)
  useEffect(() => { setVehicle(sessionStorage.getItem(VEHICLE_KEY) ?? '') }, [])

  useEffect(() => {
    if (vehicle === null) return
    let cancelled = false
    setStatus({ loading: true })
    import('../lib/graphite-3d/lab.mjs').then(({ createGraphite3DLab, VEHICLES }) => {
      if (cancelled || !canvas.current) return
      setVehicles(VEHICLES)
      const pack = (VEHICLES.find((v: Vehicle) => v.id === vehicle) ?? VEHICLES[0]).pack
      lab.current = createGraphite3DLab({ canvas: canvas.current, pack, onStatus: (next: Status) => { if (!cancelled) setStatus(next) } })
    }).catch(() => { if (!cancelled) setStatus({ error: 'The lab could not load.' }) })
    return () => { cancelled = true; lab.current?.dispose(); lab.current = null }
  }, [vehicle])
  const chooseVehicle = (id: string) => { sessionStorage.setItem(VEHICLE_KEY, id); setVehicle(id) }

  const l = () => lab.current, ready = !!status.ready
  const heading = status.heading ?? 180
  const label = `${status.displayName || 'vehicle'}, ${FACING[heading] ?? heading + '°'}`
  const driving = status.mode === 'drive'
  const hold = () => lab.current && { press: (c: string) => lab.current?.press(c as Control, true), release: (c: string) => lab.current?.press(c as Control, false) }
  const steers = [...(status.steerAngles ?? [])].sort((a, b) => b - a)
  const steerItems = [...steers.filter(a => a > 0), 0, ...steers.filter(a => a < 0)]

  return (
    <div>
      <Back aria-label="Breadcrumb"><Link href="/dev">← dev</Link></Back>
      <Intro>
        <h1>Graphite 3D · dev</h1>
        <p>Blender renders in the Graphite treatment, reviewed on the Garage&apos;s stage at the same scale. Development only.</p>
      </Intro>
      <Stage data-lab={ready ? 'ready' : status.error ? 'error' : 'loading'}>
        <canvas ref={canvas} tabIndex={0} role="img" aria-label={label} />
        {status.loading && <span data-stage-note="" role="status">loading…</span>}
        {status.error && <span data-stage-note="" role="status">{status.error}</span>}
        {ready && !driving && <span data-stage-note="" aria-live="polite">{heading}° · {FACING[heading] ?? 'turning'}</span>}
        {ready && driving && <span data-stage-note="" aria-live="polite">engine {ENGINE[status.engine ?? 'off']} · {status.gear === -1 ? 'reverse' : 'drive'} · {status.speed} px/s{status.paused ? ' · paused' : ''}</span>}
      </Stage>
      <Controls>
        {vehicles.length > 1 && <Choices label="car" items={vehicles.map(v => v.id)} value={status.vehicleId || vehicles[0].id} disabled={!ready && !status.error}
          onChange={chooseVehicle} format={id => vehicles.find(v => v.id === id)?.label ?? id} />}
        <Choices label="mode" items={['inspect', 'drive'] as const} value={status.mode ?? 'inspect'} disabled={!ready} onChange={m => l()?.setMode(m)} />
        {!driving && <Items label="view">{[
          <span key="step" style={{ display: 'inline-flex', gap: 10 }}>
            <button type="button" aria-label="previous heading" disabled={!ready} onClick={() => l()?.step(1)}>←</button>
            <button type="button" aria-label="next heading" disabled={!ready} onClick={() => l()?.step(-1)}>→</button>
          </span>,
          <button key="left" type="button" aria-pressed={heading === 180} disabled={!ready} onClick={() => l()?.face(180)}>side</button>,
          <button key="front" type="button" aria-pressed={heading === 90} disabled={!ready} onClick={() => l()?.face(90)}>front</button>,
          <button key="rear" type="button" aria-pressed={heading === 270} disabled={!ready} onClick={() => l()?.face(270)}>rear</button>,
        ]}</Items>}
        {!driving && <Items label="motion">{[
          <button key="turn" type="button" aria-pressed={!!status.turning} disabled={!ready} onClick={() => l()?.setTurning(!status.turning)}>turn</button>,
          <button key="roll" type="button" aria-pressed={!!status.rolling} disabled={!ready || (!status.rollAvailable && !status.rolling)} onClick={() => l()?.setRolling(!status.rolling)}>roll wheels</button>,
        ]}</Items>}
        <Items label="lamps">{[
          <button key="lights" type="button" aria-pressed={!!status.lights} disabled={!ready || !status.lampsAvailable} onClick={() => l()?.setLights(!status.lights)}>lights</button>,
          !driving && <button key="brake" type="button" aria-pressed={!!status.brake} disabled={!ready || !status.lampsAvailable} onClick={() => l()?.setBrake(!status.brake)}>brake</button>,
        ]}</Items>
        {!driving && <Choices label="steer" items={steerItems} value={status.steer ?? 0} disabled={!ready || !steers.length} onChange={d => l()?.setSteer(d)}
          format={d => d === 0 ? 'straight' : `${Math.abs(d)}° ${d > 0 ? 'left' : 'right'}`} />}
        {!driving && !!status.bodyPresets?.length && <Choices label="body" items={status.bodyPresets} value={status.body ?? 'rest'} disabled={!ready} onChange={b => l()?.setBody(b)} />}
        {driving && <Items label="engine">{[
          <button key="ign" type="button" aria-pressed={status.engine !== 'off'} onClick={() => l()?.ignition()}>ignition</button>,
          <button key="gear" type="button" aria-pressed={status.gear === -1} disabled={(status.speed ?? 0) > 0} onClick={() => l()?.toggleGear()}>reverse</button>,
          <button key="reset" type="button" onClick={() => l()?.reset()}>reset</button>,
        ]}</Items>}
        {driving && !!status.handlings?.length && <Choices label="handling" items={status.handlings} value={status.handling ?? ''} disabled={!ready} onChange={h => l()?.setHandling(h)} />}
        {!driving && <Items label="review">{[
          <button key="compare" type="button" aria-pressed={!!status.compare} disabled={!ready} onClick={() => void l()?.setCompare(!status.compare)}>993 overlay</button>,
        ]}</Items>}
      </Controls>
      {driving && <HoldPad>
        <span data-group="">
          <button type="button" aria-label="steer left" {...holdHandlers('left', hold)}>◀</button>
          <button type="button" aria-label="steer right" {...holdHandlers('right', hold)}>▶</button>
        </span>
        <span data-group="">
          <button type="button" {...holdHandlers('brake', hold)}>brake</button>
          <button type="button" {...holdHandlers('throttle', hold)}>throttle</button>
        </span>
      </HoldPad>}
      <Note>
        {driving
          ? <>Focus the stage, press E to start, W or ↑ to drive, S or ↓ to brake, A D or ← → to steer. G reverses at rest, L lights, R resets, Esc pauses.
            Speed, pitch and engine shake are the 993&apos;s dynamics, unchanged; body roll follows cornering. Handling: kinematic is the true geometry, responsive a quicker rack and tighter path, arcade a set turn rate. The nearest of {status.headings} renders is painted as the car turns.</>
          : <>Drag the stage or use ← → to turn through {status.headings || 'the'} rendered headings; the nearest render is shown, never warped.
            Wheels roll and steer at every heading. Lamp, wheel and body states are rendered in Blender; the body moves on its suspension, the wheels stay planted. The overlay draws the approved 993 side sprite at the same scale and ground line.</>}
        {status.version ? ` Pack ${status.version}.` : ''}
        {status.credit ? <> Model: {status.credit}</> : null}
      </Note>
    </div>
  )
}
