import { useEffect, useRef, useState } from 'react'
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
// Leave the tour controls interactive. Only the visual shell survives
// dismissal, for one short exit animation (including the reduced fade).
export function StoryCard({ story, step, close }: {
  story?: Story; step?: string; close: () => void
}) {
  const button = useRef<HTMLButtonElement>(null)
  const [last, setLast] = useState<{ story: Story; step?: string }>()
  useEffect(() => {
    if (!story) return
    setLast({ story, step })
    button.current?.focus({ preventScroll: true })
  }, [story, step])

  const item = story ?? last?.story
  if (!item) return null
  const badge = story ? step : last?.step
  return (
    <aside key={item.art} className={panel.story} data-art={item.art} data-exit={!story || undefined}
      role={story ? 'dialog' : undefined} aria-hidden={!story || undefined}
      aria-labelledby="panel-title" aria-describedby="panel-role"
      onPointerMove={e => {
        if (e.pointerType !== 'mouse') return
        const box = e.currentTarget.getBoundingClientRect()
        const x = (e.clientX - box.left) / box.width - .5
        const y = (e.clientY - box.top) / box.height - .5
        e.currentTarget.style.setProperty('--turn', (x * 5).toFixed(1) + 'deg')
        e.currentTarget.style.setProperty('--pitch', (-y * 5).toFixed(1) + 'deg')
      }}
      onPointerLeave={e => {
        e.currentTarget.style.removeProperty('--turn')
        e.currentTarget.style.removeProperty('--pitch')
      }}>
      <div className={panel.pop} onAnimationEnd={e => {
        if (!story && e.target === e.currentTarget) setLast(undefined)
      }}>
        <div className={panel.tilt}>
          {badge && <span className={panel.badge} aria-hidden="true">{badge}</span>}
          <button ref={button} type="button" disabled={!story} aria-label="Close" onClick={close}>
            <svg aria-hidden="true" viewBox="0 0 20 20" width="20" height="20">
              <path d="M4 4l12 12M16 4L4 16" stroke="currentColor" strokeWidth="2.75" />
            </svg>
          </button>
          <div className={panel.face}>
            <div className={panel.sign}>
              <img src={item.mark} alt="" />
            </div>
            <div className={panel.copy}>
              <div className={panel.details}>
                <h2 id="panel-title">{item.title}</h2>
                <div id="panel-role">
                  <small>{item.date}</small>
                  <strong>{item.role}</strong>
                </div>
                <ul>{item.more.split(' · ').map(text => (
                  <li key={text}>
                    <svg aria-hidden="true" viewBox="0 0 20 20" width="18" height="18">
                      <path d="M2 2h11l5 8-5 8H2l5-8z" stroke="currentColor" strokeWidth="2" />
                    </svg>
                    {text}
                  </li>
                ))}</ul>
                <a href={story?.link}>
                  {item.link === '/work' ? 'View work history' : 'Visit ' + item.title}
                  <span aria-hidden="true">↗</span>
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>
    </aside>
  )
}

export function CoastControls({ state, act, read, target, reading, exit }: {
  state: CoastState; reading: boolean; act: (action: string) => void; read: (story: Story) => void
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
    {mode === 'drive' && !reading && <>
      {near && <Hint onClick={() => read(near)}><kbd>E</kbd>Read about {near.title}</Hint>}
      <Pad><DrivePad playing={playing} target={target} /></Pad>
    </>}
  </>
}
