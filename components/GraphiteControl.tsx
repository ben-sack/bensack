import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { styled } from '../stitches.config'
import { Back, Intro } from './CraftExhibits'
import { Choices, HoldPad, Items, Note, holdHandlers } from './PlaygroundControls'
import { PLAYGROUND_PATH } from '../lib/exhibits'

// Graphite Control shell. The runtime (lib/world/graphite-control.mjs) owns the
// canvas, physics, input and assets; React holds only the chosen place and a
// coarse status (which contextual actions are currently possible).

type Preset = 'ground' | 'ledges' | 'traversal'
type Action = 'pet' | 'sit' | 'stand' | 'read' | 'sketch'
type Status = { ready?: boolean; loading?: string; error?: string; notice?: string; preset?: Preset; paused?: boolean; actions?: Action[]; run?: boolean }
type Control = {
  select: (p: Preset) => Promise<boolean>; act: (a: Action) => boolean; setPaused: (v: boolean) => void; reset: () => void
  setRun: (v: boolean) => void; press: (intent: string, pointer: string) => void; release: (intent: string, pointer: string, cancelled?: boolean) => void; dispose: () => void
}

const PLACES: readonly Preset[] = ['ground', 'ledges', 'traversal']
const PLACE_LABEL: Record<Preset, string> = { ground: 'open ground', ledges: 'ledges', traversal: 'traversal' }
const PLACE_DESCRIPTION: Record<Preset, string> = {
  ground: 'on open ground with two low rocks and Andy',
  ledges: 'beneath two hairline ledges',
  traversal: 'on a path past two rocks and a hairline ledge',
}
const ACTION_LABEL: Record<Action, string> = { pet: 'pet Andy', sit: 'sit', stand: 'stand up', read: 'read', sketch: 'sketch' }

const Stage = styled('div', {
  position: 'relative',
  my: '$4',
  '& canvas': { display: 'block', width: '100%', height: 300, borderRadius: 2, background: '$gray1', outline: 'none', touchAction: 'pan-y', '@mobile': { height: 240 } },
  '@media (hover: none) and (orientation: landscape) and (max-height: 500px)': { '& canvas': { maxHeight: '48svh' } },
  '&[data-control-preset="ledges"] canvas': { height: 400, '@mobile': { height: 340 } },
  '& canvas:focus-visible': { boxShadow: '0 0 0 1px $colors$gray8' },
  '[data-stage-note]': { position: 'absolute', left: 12, top: 10, fontFamily: '$body', fontSize: 12, color: '$gray9' },
})
const Context = styled('div', {
  minHeight: 24, '@mobile': { minHeight: 44 }, '@touch': { minHeight: 44 },
})
const Actions = styled('div', {
  display: 'grid', gridTemplateColumns: '170px 1fr', gap: '4px 16px',
  '@mobile': { gridTemplateColumns: '1fr' },
  '@media (hover: none) and (orientation: landscape) and (max-height: 500px)': {
    gridTemplateColumns: '190px 1fr',
  },
})
const Hint = styled('p', { fontFamily: '$body', fontSize: 12, lineHeight: '20px', color: '$gray9', mt: 10, maxWidth: 560, '@touch': { display: 'none' } })

export default function GraphiteControl() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const region = useRef<HTMLDivElement>(null)
  const control = useRef<Control | null>(null)
  const [status, setStatus] = useState<Status>({})
  const [preset, setPreset] = useState<Preset>('ground')

  const requested = useRef(preset)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    setStatus({ loading: 'initializing' })
    import('../lib/world/graphite-control.mjs').then(({ createGraphiteControl }) => {
      if (cancelled || !canvas.current) return
      control.current = createGraphiteControl({ canvas: canvas.current, preset: requested.current, region: () => region.current,
        onStatus: (next: Status) => { if (!cancelled) setStatus(next) } })
    }).catch(() => { if (!cancelled) setStatus({ error: 'Graphite Control could not load.' }) })
    return () => { cancelled = true; control.current?.dispose(); control.current = null }
  }, [attempt])

  const choose = (p: Preset) => { requested.current = p; setPreset(p); control.current?.select(p) }
  const c = () => control.current
  const retry = () => {
    if (control.current) void control.current.select(requested.current)
    else setAttempt(value => value + 1)
  }
  const ready = !!status.ready, actions = status.actions ?? []
  const note = status.loading ? 'loading…' : status.error || (status.paused ? 'paused' : status.notice)
  return (
    <div ref={region} data-control-region="">
      <Back aria-label="Breadcrumb"><Link href={PLAYGROUND_PATH}>← playground</Link></Back>
      <Intro>
        <h1>Graphite Control</h1>
        <p>A hands-on exploration of movement, traversal and character behavior: walk, run, jump and climb with Ben.</p>
      </Intro>
      <Choices label="place" items={PLACES} value={preset} onChange={choose} format={p => PLACE_LABEL[p]} />
      <Stage data-control={ready ? (status.paused ? 'paused' : 'ready') : status.error ? 'error' : 'loading'} data-control-preset={preset}>
        <canvas ref={canvas} tabIndex={0} role="img"
          aria-label={`Ben ${PLACE_DESCRIPTION[preset]}${status.paused ? ', paused' : ''}. Move with the arrow keys or WASD.`} />
        {note && <span data-stage-note="" role="status">{note}</span>}
      </Stage>
      <Actions>
        <Items label="stage">{[
          <button key="pause" type="button" disabled={!ready} onClick={() => c()?.setPaused(!status.paused)}>{status.paused ? 'resume' : 'pause'}</button>,
          <button key="reset" type="button" disabled={!ready} onClick={() => c()?.reset()}>reset</button>,
          status.error && <button key="retry" type="button" onClick={retry}>retry</button>,
        ]}</Items>
        <Context>
          {actions.length > 0 && <Items label="actions">{actions.map(a =>
            <button key={a} type="button" onClick={() => c()?.act(a)}>{ACTION_LABEL[a]}</button>
          )}</Items>}
        </Context>
      </Actions>
      <HoldPad role="group" aria-label="movement">
        <span data-group="">
          <button type="button" aria-label="walk left (hold)" disabled={!ready || status.paused} {...holdHandlers('left', c)}>←</button>
          <button type="button" aria-label="walk right (hold)" disabled={!ready || status.paused} {...holdHandlers('right', c)}>→</button>
          <button type="button" aria-pressed={!!status.run} disabled={!ready || status.paused} onClick={() => c()?.setRun(!status.run)}>run</button>
        </span>
        <span data-group="">
          <button type="button" aria-label="drop down" disabled={!ready || status.paused} {...holdHandlers('down', c)}>↓</button>
          <button type="button" aria-label="climb up" disabled={!ready || status.paused} {...holdHandlers('up', c)}>↑</button>
          <button type="button" aria-label="jump (hold to grab)" disabled={!ready || status.paused} {...holdHandlers('jump', c)}>jump</button>
        </span>
      </HoldPad>
      <Hint>← → walk, Shift to run. Space jumps; keep it held to catch a ledge, then ↑ to pull up or ↓ to let go. ↓ on a ledge climbs down. E for the first action.</Hint>
      <Note>{preset === 'traversal'
        ? 'At the taller rock, press ↑ to climb. Walk toward either edge to climb down.'
        : preset === 'ledges'
        ? 'The lines are the original physics study: reachable from a jump, wide enough to hang from and traverse.'
        : 'The rocks are the certified step height, so Ben steps up and over rather than jumping. Andy is resting on the right.'}</Note>
    </div>
  )
}
