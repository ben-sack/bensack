import { useEffect, useRef } from 'react'
import { styled } from '../stitches.config'
import panel from './CoastStory.module.css'
import { DrivePad } from './AnimeControls'

export type Story = {
  title: string; role: string; date: string; more: string; link: string
  art: string; mark: string
}
export type CoastState = {
  mode: 'review' | 'tour' | 'drive' | 'offer'
  home: boolean; playing: boolean; quiet: boolean; holding: boolean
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
// Non-modal so the tour controls remain available while a story is open.
export function StoryCard({ story, close }: { story: Story; close: () => void }) {
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => { button.current?.focus({ preventScroll: true }) }, [story])
  return (
    <aside className={panel.story} role="dialog" aria-labelledby="panel-title" aria-describedby="panel-role"
      data-art={story.art}>
      <div className={panel.face}>
        <div className={panel.sign}>
          <img src={story.mark} alt="" />
          <button ref={button} type="button" aria-label="Close" onClick={close}>
            <svg aria-hidden="true" viewBox="0 0 20 20" width="20" height="20">
              <path d="M4 4l12 12M16 4L4 16" stroke="currentColor" strokeWidth="2.5" />
            </svg>
          </button>
        </div>
        <div className={panel.copy}>
          <h2 id="panel-title">{story.title}</h2>
          <div id="panel-role">
            <small>{story.date}</small>
            <strong>{story.role}</strong>
          </div>
          <ul>{story.more.split(' · ').map(text => <li key={text}>{text}</li>)}</ul>
          <a href={story.link}>
            {story.link === '/work' ? 'View work history' : 'Visit ' + story.title}
            <span aria-hidden="true">↗</span>
          </a>
        </div>
      </div>
    </aside>
  )
}

export function CoastControls({ state, act, read, target, reading }: {
  state: CoastState; reading: boolean; act: (action: string) => void; read: (story: Story) => void
  target: Parameters<typeof DrivePad>[0]['target']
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
        <button onClick={() => act('coast')}>coast</button>
        <button onClick={() => act('tour')}>replay tour</button>
      </>}
      {mode !== 'drive' && <button data-take="" onClick={() => act('drive')}>take the wheel</button>}
    </Bar>
    {mode === 'drive' && !reading && <>
      {near && <Hint onClick={() => read(near)}><kbd>E</kbd>Read about {near.title}</Hint>}
      <Pad><DrivePad playing={playing} target={target} /></Pad>
    </>}
  </>
}
