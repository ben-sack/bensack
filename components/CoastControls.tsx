import { useEffect, useRef } from 'react'
import { styled } from '../stitches.config'
import { DrivePad } from './AnimeControls'

export type Story = { title: string; subtitle: string; more: string; link: string }
export type CoastState = {
  mode: 'review' | 'tour' | 'drive' | 'offer'
  home: boolean; playing: boolean; quiet: boolean
  index: number; total: number; stop: Story; near?: Story
}

const paper = {
  color: '$gray12', background: '$gray1', borderRadius: 8, fontFamily: '$body',
  boxShadow: '0 2px 12px #151c2a24, 0 0 0 1px #151c2a0a',
}
const button = {
  border: 0, cursor: 'pointer', background: 'transparent', font: 'inherit', color: '$gray11',
  px: 10, py: 8, borderRadius: 5, whiteSpace: 'nowrap',
  '&:hover': { background: '$gray3', color: '$gray12' },
  '@touch': { minHeight: 42 },
}
const Bar = styled('nav', {
  ...paper, position: 'absolute', top: 'max(16px, env(safe-area-inset-top))', left: '50%',
  transform: 'translateX(-50%)', width: 'max-content', maxWidth: 'calc(100% - 24px)',
  display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center',
  padding: 5, fontSize: 13, lineHeight: 1.3,
  '& button': button,
  '& button[data-take]': { color: '$gray1', background: '$gray12', px: 14, ml: 5, '&:hover': { opacity: .86 } },
  '& button[data-story]': { color: '$gray12', fontWeight: 500 },
  '& span': { color: '$gray11', fontWeight: 400, mr: 10, fontVariantNumeric: 'tabular-nums' },
  '& small': { fontSize: 13, color: '$gray11', px: 10, '@touch': { display: 'none' } },
  '@mobile': {
    fontSize: 12, '& button': { px: 8 },
    '& button[data-story]': { width: '100%', borderBottom: '1px solid $gray4', borderRadius: 0 },
  },
})
const Hint = styled('button', {
  ...button, ...paper, position: 'absolute', bottom: '5%', left: '50%', transform: 'translateX(-50%)',
  fontSize: 14, px: 14, py: 11,
  '& kbd': { font: 'inherit', fontSize: 12, mr: 9, px: 5, py: 1, border: '1px solid $gray6', borderRadius: 4 },
  '@touch': { marginBottom: 'calc(70px + env(safe-area-inset-bottom))', '& kbd': { display: 'none' } },
})
const Pad = styled('div', {
  position: 'absolute', bottom: 'max(16px, env(safe-area-inset-bottom))', left: 14, right: 14,
})
const Card = styled('dialog', {
  ...paper, position: 'fixed', inset: 0, margin: 'auto', border: 0, padding: 0,
  width: 'min(390px, calc(100% - 32px))', maxHeight: 'calc(100% - 32px)',
  '&::backdrop': { background: 'rgba(13, 23, 39, .36)' },
  '& article': { padding: 24, fontSize: 15, lineHeight: 1.55 },
  '& header': { display: 'flex', alignItems: 'center', justifyContent: 'space-between' },
  '& h2': { fontSize: 20, fontWeight: 500, margin: 0, lineHeight: 1.3, letterSpacing: '-.025em' },
  '& button': { ...button, fontSize: 13, margin: '-6px -10px -6px 8px' },
  '& small': { display: 'block', fontSize: 13, color: '$gray11', mt: 3 },
  '& p': { margin: '18px 0' },
  '& a': { fontSize: 14, color: 'inherit', textDecoration: 'underline', textUnderlineOffset: 4 },
})

export function StoryCard({ story, close }: { story: Story; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return (
    <Card ref={ref} aria-labelledby="panel-title" onClose={close}
      onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close() }}>
      <article>
        <header>
          <h2 id="panel-title">{story.title}</h2>
          <button onClick={() => ref.current?.close()}>close</button>
        </header>
        <small>{story.subtitle}</small>
        <p>{story.more}</p>
        <a href={story.link}>{story.link === '/work' ? 'View work history' : 'Visit ' + story.title} ↗</a>
      </article>
    </Card>
  )
}

export function CoastControls({ state, act, read, target, exit }: {
  state: CoastState; act: (action: string) => void; read: (story: Story) => void
  target: Parameters<typeof DrivePad>[0]['target']
  /** On Home: leave the city instead of replaying the coast. */
  exit?: () => void
}) {
  const { mode, playing, quiet, index, total, stop, near } = state
  return <>
    <Bar aria-label="Anime City">
      {mode === 'tour' && <button data-story="" onClick={() => read(stop)} aria-live="polite">
        <span>{index + 1} / {total}</span>{stop.title} ↗
      </button>}
      {mode === 'drive' && <small>WASD or arrows · space to drift</small>}
      {(mode === 'drive' || (mode === 'tour' && !quiet)) &&
        <button onClick={() => act('pause')}>{playing ? 'pause' : 'resume'}</button>}
      {mode === 'tour' && <>
        <button onClick={() => act('next')}>next</button>
        <button onClick={() => act('skip')}>skip</button>
      </>}
      {mode === 'drive' && <button onClick={() => act('reset')}>reset</button>}
      {mode !== 'tour' && <>
        {!exit && <button onClick={() => act('coast')}>coast</button>}
        <button onClick={() => act('tour')}>replay tour</button>
      </>}
      {exit && <button onClick={exit}>home</button>}
      {mode !== 'drive' && <button data-take="" onClick={() => act('drive')}>take the wheel</button>}
    </Bar>
    {mode === 'drive' && <>
      {near && <Hint onClick={() => read(near)}><kbd>E</kbd>Read about {near.title}</Hint>}
      <Pad><DrivePad playing={playing} target={target} /></Pad>
    </>}
  </>
}
