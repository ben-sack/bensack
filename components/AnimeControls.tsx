import { styled } from '../stitches.config'
import { HoldPad, holdHandlers } from './PlaygroundControls'

const Card = styled('div', {
  position: 'absolute', top: 13, left: 13, display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10,
  px: 13, py: 6, background: '#14263cf0', color: '#fff3d5', borderLeft: '4px solid #fc8359', borderRadius: 3,
  fontFamily: '$body', fontSize: 13, lineHeight: 1.3,
  '& b': { color: '#ffba77', fontVariantNumeric: 'tabular-nums' },
  '& a': { color: 'inherit', fontWeight: 600, textDecoration: 'underline', textUnderlineOffset: 3 },
  '& button': { font: 'inherit', color: 'inherit', border: 0, cursor: 'pointer', padding: '6px 2px', background: 'none' },
  '& button:hover': { color: '#ffba77' },
  '& button[data-take]': { fontWeight: 700, background: '#ffbe67', color: '#14263c', padding: '8px 12px', borderRadius: 3 },
  '@mobile': { position: 'static', gap: 8, fontSize: 12, px: 9, py: 4, '& button': { minHeight: 36 } },
})
const SmallCopy = styled('p', {
  fontFamily: '$body', display: 'none', '@mobile': { display: 'block', fontSize: 14, color: '$gray11', lineHeight: 1.5, mt: 10, mb: 10 },
})

type Mode = 'review' | 'tour' | 'drive' | 'offer'
export type AnimeUpdate = {
  mode: Mode; playing: boolean; quiet: boolean; index: number; total: number
  stop?: { title: string; subtitle: string; text: string; link?: string }
}

type Props = { state: AnimeUpdate; act: (action: string) => void }

export function AnimeCard({ state: { mode, playing, index, total, stop, quiet }, act }: Props) {
  const pause = <button type="button" onClick={() => act('pause')}>{playing ? 'Pause' : 'Resume'}</button>
  const restart = <button type="button" onClick={() => act('tour')}>Restart tour</button>
  return (
    <Card data-anime-card="">
      {mode === 'tour' && stop && <>
        <b aria-live="polite">{index + 1} / {total}</b>
        {stop.link ? <a href={stop.link}>{stop.title}</a> : stop.title}
        {!quiet && pause}
        <button type="button" onClick={() => act('next')}>Next</button>
        <button type="button" onClick={() => act('skip')}>Skip</button>
      </>}
      {mode === 'offer' && <>
        <button type="button" data-take="" onClick={() => act('drive')}>Take the wheel ↵</button>
        {restart}
      </>}
      {mode === 'drive' && <>
        <b>993</b>{pause}
        <button type="button" onClick={() => act('reset')}>Reset</button>
        {restart}
      </>}
    </Card>
  )
}

export function AnimeCaption({ state: { mode, stop } }: Pick<Props, 'state'>) {
  return mode === 'tour' && stop ? <SmallCopy>{stop.subtitle}<br />{stop.text}</SmallCopy> : null
}

export function DrivePad({ playing, target }: {
  playing: boolean
  target: Parameters<typeof holdHandlers>[1]
}) {
  const pad = (action: string, label: string) =>
    <button type="button" aria-label={action} disabled={!playing} {...holdHandlers(action, target)}>{label}</button>
  return (
    <HoldPad>
      <div data-group="">{pad('left', '←')}{pad('right', '→')}</div>
      <div data-group="">{pad('brake', 'Brake / R')}{pad('gas', 'Gas')}</div>
    </HoldPad>
  )
}
