import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { styled } from '../stitches.config'
import { Back, Intro } from './CraftExhibits'
import { MOTION_ACTIONS, MOTION_RATES, motionAction } from '../lib/world/motion-catalog.mjs'
import { PLAYGROUND_PATH } from '../lib/exhibits'

// Public motion studio shell. The playback runtime (lib/world/motion-studio.mjs)
// owns the canvas, scheduler and assets; React holds only the selection and a
// coarse status, never per-frame state. The frame annotation is written
// directly by the runtime.

type Character = 'ben' | 'andy'
type Status = { ready?: boolean; playing?: boolean; rate?: number; facing?: number; character?: Character; action?: string; loading?: string; error?: string }
type Studio = {
  select: (c: Character, a: string) => Promise<boolean>; setPlaying: (v: boolean) => void; replay: () => void
  setRate: (r: number) => void; setFacing: (f: number) => void; dispose: () => void
}

const Stage = styled('div', {
  position: 'relative',
  my: '$4',
  '& canvas': { display: 'block', width: '100%', height: 280, borderRadius: 2, background: '$gray1', '@mobile': { height: 240 } },
  '[data-frame-label]': { position: 'absolute', right: 0, bottom: -22, fontFamily: '$mono', fontSize: 11, color: '$gray9', letterSpacing: '0.02em' },
  '[data-stage-note]': { position: 'absolute', left: 0, top: 0, fontFamily: '$body', fontSize: 12, color: '$gray9' },
})

const Row = styled('div', {
  display: 'flex', ai: 'baseline', flexWrap: 'wrap', gap: '4px 10px', fontFamily: '$body', fontSize: 13, lineHeight: '24px', color: '$gray8',
  '[data-label]': { width: 52, flexShrink: 0, color: '$gray9', fontSize: 12 },
  // A separator travels with the item after it: wrapped rows never end on a dot.
  '[data-item]': { display: 'inline-flex', ai: 'baseline', gap: 10, whiteSpace: 'nowrap' },
  '& button': {
    font: 'inherit', color: '$gray10', background: 'none', border: 0, padding: 0, cursor: 'pointer', borderRadius: 2, transition: 'color 150ms ease',
    '&:hover, &:focus-visible': { color: '$gray12' },
    '&[aria-pressed="true"]': { color: '$gray12', textDecoration: 'underline', textDecorationColor: '$colors$gray6', textUnderlineOffset: 4 },
    '&:focus-visible': { outline: '1px solid $gray9', outlineOffset: 3 },
    '&:disabled': { opacity: 0.4, cursor: 'default' },
    '@mobile': { py: 10, my: -10 },
  },
})

const Note = styled('p', { fontFamily: '$body', fontSize: 13, lineHeight: '20px', color: '$gray10', mt: '$3', minHeight: 40, maxWidth: 460 })

function Choices<T extends string | number>({ label, items, value, onChange, format }: { label: string; items: readonly T[]; value: T; onChange: (v: T) => void; format?: (v: T) => string }) {
  return (
    <Row role="group" aria-label={label}>
      <span data-label="" aria-hidden="true">{label}</span>
      {items.map((item, i) => (
        <span key={String(item)} data-item="">
          {i > 0 && <span aria-hidden="true">·</span>}
          <button type="button" aria-pressed={item === value} onClick={() => onChange(item)}>{format ? format(item) : String(item)}</button>
        </span>
      ))}
    </Row>
  )
}

export default function MotionStudio() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const frame = useRef<HTMLSpanElement>(null)
  const studio = useRef<Studio | null>(null)
  const [status, setStatus] = useState<Status>({})
  const [character, setCharacter] = useState<Character>('ben')
  const [action, setAction] = useState('idle')

  useEffect(() => {
    let cancelled = false
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    import('../lib/world/motion-studio.mjs').then(({ createMotionStudio }) => {
      if (cancelled || !canvas.current) return
      studio.current = createMotionStudio({ canvas: canvas.current, frameLabel: frame.current, playing: !reduced,
        onStatus: (next: Status) => { if (!cancelled) setStatus(next) } })
    }).catch(() => { if (!cancelled) setStatus({ error: 'The studio could not load.' }) })
    return () => { cancelled = true; studio.current?.dispose(); studio.current = null }
  }, [])

  const choose = (c: Character, a: string) => { setCharacter(c); setAction(a); studio.current?.select(c, a) }
  const actions = MOTION_ACTIONS[character]
  const spec = motionAction(character, action)
  const playing = !!status.playing
  return (
    <>
      <Back aria-label="Breadcrumb"><Link href={PLAYGROUND_PATH}>← playground</Link></Back>
      <Intro>
        <h1>Motion studio</h1>
        <p>Ben and Andy’s movement vocabulary, one approved animation at a time. Every frame is from the same artwork that lives on the home page.</p>
      </Intro>
      <Choices label="who" items={['ben', 'andy'] as const} value={character} onChange={(c) => choose(c, 'idle')} />
      <Stage data-motion-studio={status.ready ? (playing ? 'playing' : 'paused') : 'loading'}>
        <canvas ref={canvas} role="img" aria-label={`${character === 'ben' ? 'Ben' : 'Andy'}: ${spec?.label ?? action}${playing ? '' : ', paused'}`} />
        {status.loading && <span data-stage-note="" role="status">loading {status.loading === 'dog' ? 'Andy' : 'animation'}…</span>}
        {status.error && <span data-stage-note="" role="status">{status.error}</span>}
        <span ref={frame} data-frame-label="" aria-hidden="true" />
      </Stage>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 34 }}>
        <Choices label="action" items={actions.map((a) => a.id)} value={action} onChange={(a) => choose(character, a)} format={(id) => motionAction(character, id)?.label ?? id} />
        <Row role="group" aria-label="playback">
          <span data-label="" aria-hidden="true">play</span>
          <button type="button" disabled={!status.ready} onClick={() => studio.current?.setPlaying(!playing)}>{playing ? 'pause' : 'play'}</button>
          <span aria-hidden="true">·</span>
          <button type="button" disabled={!status.ready} onClick={() => studio.current?.replay()}>replay</button>
          <span aria-hidden="true">·</span>
          {MOTION_RATES.map((r) => <button key={r} type="button" aria-pressed={status.rate === r} aria-label={`speed ${r}×`} onClick={() => studio.current?.setRate(r)}>{r === 1 ? '1×' : r === 0.5 ? '½×' : '¼×'}</button>)}
          <span aria-hidden="true">·</span>
          <button type="button" aria-pressed={status.facing === -1} aria-label="face left" onClick={() => studio.current?.setFacing(-1)}>←</button>
          <button type="button" aria-pressed={status.facing !== -1} aria-label="face right" onClick={() => studio.current?.setFacing(1)}>→</button>
        </Row>
      </div>
      <Note aria-live="polite">{spec?.note}</Note>
    </>
  )
}
