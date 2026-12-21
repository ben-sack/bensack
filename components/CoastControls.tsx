import { useEffect, useRef, useState } from 'react'
import { styled } from '../stitches.config'
import panel from './CoastStory.module.css'
import hud from './CoastBar.module.css'
import ending from './CoastPrompt.module.css'
import { DrivePad } from './AnimeControls'
import { StoryCard, type Story } from './CoastStory'
import { HomewardKey } from './HomewardKey'

export type { Story }
export type CoastState = {
  mode: 'review' | 'tour' | 'drive' | 'offer'
  home: boolean; playing: boolean; quiet: boolean; holding: boolean
  index: number; total: number; stop: Story; near?: Story
  /** City edges candidate: the door home is offered ('door'/'edge'), being taken, or done. */
  away?: '' | 'door' | 'edge' | 'leaving' | 'returning' | 'home'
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
const Hint = styled('button', {
  ...button, ...paper, position: 'absolute', bottom: '5%', left: '50%', transform: 'translateX(-50%)',
  fontSize: 14, px: 14, py: 11,
  '& kbd': { font: 'inherit', fontSize: 12, mr: 9, px: 5, py: 1, border: '1px solid $gray6', borderRadius: 4 },
  '@touch': { marginBottom: 'calc(70px + env(safe-area-inset-bottom))', '& kbd': { display: 'none' } },
})
const Pad = styled('div', {
  position: 'absolute', bottom: 'max(16px, env(safe-area-inset-bottom))', left: 14, right: 14,
})
const symbols = {
  pause: 'M3 2h4v12H3zm6 0h4v12H9z',
  resume: 'M3 1l11 7-11 7z',
  next: 'M1 2l9 6-9 6zm10 0h3v12h-3z',
  skip: 'M0 2l8 6-8 6zm8 0l8 6-8 6z',
}
function SymbolButton({ name, onClick }: { name: keyof typeof symbols; onClick: () => void }) {
  return <button type="button" title={name} onClick={onClick}>
    <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true">
      <path fill="currentColor" d={symbols[name]} />
    </svg>
    <span className={hud.label}>{name}</span>
  </button>
}

// Driving keys that also take the wheel from the end-of-tour prompt.
const driveKeys: Record<string, string> = { KeyW: 'gas', ArrowUp: 'gas', KeyS: 'brake', ArrowDown: 'brake',
  KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right' }

// End of the tour: the next step stays until chosen. Focus lands on the
// primary; simply driving (WASD/arrows) also takes the wheel.
function EndPrompt({ act, target, exit }: {
  act: (action: string) => void; target: Parameters<typeof DrivePad>[0]['target']; exit?: () => void
}) {
  const primary = useRef<HTMLButtonElement>(null)
  const pop = useRef<HTMLDivElement>(null)
  // The entrance moves and scales the panel. Until it settles, taps are
  // ignored rather than landing on a button that has moved under the finger
  // ('back to …' becoming 'take the wheel'). Keyboard focus works throughout.
  const [settled, setSettled] = useState(false)
  useEffect(() => {
    primary.current?.focus({ preventScroll: true })
    const moving = pop.current?.getAnimations?.().some(a => a.playState !== 'finished')
    if (!moving) { setSettled(true); return }
    const fallback = setTimeout(() => setSettled(true), 1500)
    return () => clearTimeout(fallback)
  }, [])
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      const action = driveKeys[event.code]
      if (!action || event.repeat || event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey) return
      event.preventDefault()
      act('drive')
      target()?.press(action, event.code)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [act, target])
  return (
    <section className={panel.palette + ' ' + ending.prompt} data-art="departure" role="dialog" aria-labelledby="tour-end-title"
      data-settled={settled || undefined}>
      <div ref={pop} className={ending.pop} onAnimationEnd={e => { if (e.target === e.currentTarget) setSettled(true) }}>
        <p className={ending.kicker}>Tour complete</p>
        <h2 id="tour-end-title">Anime City is yours</h2>
        <p>Drive anywhere. Stop by a billboard to read it.</p>
        <div className={ending.actions}>
          <button ref={primary} type="button" data-primary="" onClick={() => act('drive')}>
            <svg width="19" height="19" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="10" cy="10" r="8" />
              <circle cx="10" cy="10" r="2" />
              <path d="M2 9l6 1m4 0 6-1m-8 3v6" />
            </svg>
            take the wheel
          </button>
          <button type="button" onClick={() => act('tour')}>replay tour</button>
          {exit
            ? <button type="button" onClick={exit}>back to home</button>
            : <button type="button" onClick={() => act('coast')}>back to the coast</button>}
        </div>
        <small className={ending.hint}>or just start driving · WASD or arrows</small>
      </div>
    </section>
  )
}

// Enter takes an offered "head home?" while driving, unless a billboard is
// in reach (Enter reads it then, as before).
function useHomewardKey(offered: boolean, take?: () => void) {
  useEffect(() => {
    if (!offered || !take) return
    const key = (event: KeyboardEvent) => {
      if (event.code !== 'Enter' || event.repeat || event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey) return
      if (event.target instanceof HTMLButtonElement || event.target instanceof HTMLAnchorElement) return
      event.preventDefault()
      take()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [offered, take])
}

export function CoastControls({ state, act, read, target, card, close, exit, homeward }: {
  state: CoastState; card?: Story; close: () => void; act: (action: string) => void; read: (story: Story) => void
  target: () => Pick<ReturnType<typeof import('../lib/anime-city/view.mjs').createView>, 'play' | 'press' | 'release'> | null
  /** On Home: leave the city instead of replaying the coast. */
  exit?: () => void
  /** City edges candidate: take the offered way home. */
  homeward?: () => void
}) {
  const { mode, playing, quiet, index, total, stop, near, away } = state
  const offered = mode === 'drive' && !card && !near && (away === 'door' || away === 'edge')
  useHomewardKey(offered, homeward)
  // A pass-by temporarily owns the caption, without changing the route.
  const focus = card ?? stop
  const step = mode === 'tour' && focus === stop
    ? [index + 1, total].map(n => String(n).padStart(2, '0')).join(' / ')
    : undefined
  const accent = mode === 'drive' ? card ?? near : focus
  // The end-of-tour prompt carries every choice; the bar steps aside.
  if (mode === 'offer') return <EndPrompt act={act} target={target} exit={exit} />
  return <>
    <nav className={panel.palette + ' ' + hud.bar} aria-label="Anime City" data-mode={mode} data-art={accent?.art}>
      {mode === 'tour' && <button data-story="" data-pass={!step || undefined} title={focus.title} onClick={() => read(focus)} aria-live="polite"
        aria-atomic="true" aria-haspopup="dialog" aria-expanded={!!card}>
        {step && <span className={hud.step}>{step}</span>}
        <span className={hud.caption}>{focus.title}</span> <span aria-hidden="true">↗</span>
      </button>}
      {mode === 'drive' && <small>WASD or arrows · space to drift</small>}
      {(mode === 'drive' || (mode === 'tour' && !quiet)) &&
        <SymbolButton name={playing ? 'pause' : 'resume'} onClick={() => act('pause')} />}
      {mode === 'tour' && <>
        <SymbolButton name="next" onClick={() => act('next')} />
        <SymbolButton name="skip" onClick={() => act('skip')} />
      </>}
      {mode === 'drive' && <button onClick={() => act('reset')}>reset</button>}
      {mode !== 'tour' && <>
        {!exit && <button onClick={() => act('coast')}>coast</button>}
        <button onClick={() => act('tour')}>replay tour</button>
      </>}
      {exit && <button title="home" onClick={exit}>
        <svg className={hud.home} width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
          <path fill="currentColor" d="M1 9.5 10 2l9 7.5-1.6 1.9L16 10.2V18h-4.5v-5.5h-3V18H4v-7.8l-1.4 1.2z" />
        </svg>
        <span className={hud.label}>home</span>
      </button>}
      {mode !== 'drive' && <button data-take="" title="take the wheel" onClick={() => act('drive')}>
        <svg width="19" height="19" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="10" cy="10" r="8" />
          <circle cx="10" cy="10" r="2" />
          <path d="M2 9l6 1m4 0 6-1m-8 3v6" />
        </svg>
        <span className={hud.wheel}>take the wheel</span>
      </button>}
    </nav>
    {mode === 'drive' && !card && <>
      {near && <Hint onClick={() => read(near)}><kbd>E</kbd>Read about {near.title}</Hint>}
      {homeward && away !== undefined && <HomewardKey shown={offered} onClick={homeward} />}
      <Pad><DrivePad playing={playing} target={target} /></Pad>
    </>}
    <StoryCard story={card} close={close} step={step} pause={() => target()?.play(false)} />
  </>
}
