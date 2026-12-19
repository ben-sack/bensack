import { useLayoutEffect, useRef } from 'react'
import { useSoundEnabled } from '../lib/useSound'
import { useWorldAudioState } from '../lib/worldAudioState'
import { createCueReview } from '../lib/explore/cue-review.mjs'

type Review = ReturnType<typeof createCueReview>
type Audio = typeof import('howler').Howler

// Only mounted by development Home with a cue query. Visibility, animation
// and hit boxes are driven by Home's paint, without per-frame React updates.
export default function ExploreCues({ register, label, blocked, onExplore }: {
  register: (review: Review | null) => void
  label: HTMLButtonElement
  blocked: boolean
  onExplore: () => void
}) {
  const car = useRef<HTMLButtonElement>(null)
  const hint = useRef<HTMLButtonElement>(null)
  const [enabled] = useSoundEnabled()
  const { authorized } = useWorldAudioState()
  const status = useRef<{ blocked: boolean; audio?: Audio }>({ blocked })
  status.current.blocked = blocked
  useLayoutEffect(() => {
    let live = true
    if (enabled && authorized) import('howler').then(({ Howler }) => {
      if (live) status.current.audio = Howler
    }).catch(() => {})
    return () => { live = false; status.current.audio = undefined }
  }, [enabled, authorized])
  useLayoutEffect(() => {
    const mode = new URLSearchParams(location.search).get('cue')
    if (!mode || !['car','hint','label','all'].includes(mode)) return
    const review: Review = createCueReview({ mode, label, car: car.current, hint: hint.current, status,
      redraw: () => register(review) })
    // Let Strict Mode's trial mount retire before claiming or fetching.
    let live = true
    queueMicrotask(() => { if (live) register(review) })
    return () => { live = false; register(null); review.dispose() }
  }, [label, register])
  return <>
    <style>{styles}</style>
    {/* Home hides this hit target during edits, changes and Explore. The
        scene picker can stay expanded after a switch, just like the nav. */}
    <button type="button" hidden ref={car} data-cue-car="" data-car-audio-interaction=""
      onClick={onExplore} aria-label="Take a drive">
      <span>take a drive →</span>
    </button>
    <button type="button" hidden ref={hint} data-cue-hint="" data-car-audio-interaction=""
      disabled={blocked} onClick={onExplore}>explore the city</button>
  </>
}

const styles = `
  button[data-cue-car], button[data-cue-hint] {
    position: absolute; transform: translate(-50%, -100%);
    border: 0; background: none; padding: 0; cursor: pointer;
    font: 12px/18px var(--fonts-body); color: var(--colors-gray11);
  }
  button[data-cue-car]:focus-visible, button[data-cue-hint]:focus-visible {
    outline: 1px solid var(--colors-gray10); outline-offset: 3px;
  }
  [data-cue-car] span {
    position: absolute; left: 50%; bottom: calc(100% + 5px); transform: translateX(-50%);
    font-size: 11px; line-height: 16px; white-space: nowrap; padding: 3px 7px;
    border-radius: 5px; border: 1px solid var(--colors-gray4); background: var(--colors-gray1);
    opacity: 0; pointer-events: none;
  }
  [data-cue-car]:is(:hover,:focus-visible,[data-first]) span { opacity: 1; pointer-events: auto; }
  button[data-cue-hint] {
    left: 50%; top: max(55%, 288px); transform: translate(-50%, -50%);
    padding: 0 16px; min-height: 44px; letter-spacing: .025em;
    background: radial-gradient(ellipse, var(--colors-gray1) 16%, transparent 72%);
  }
  button[data-cue-hint]:hover { color: var(--colors-gray12); }
  button[data-cue-hint]::after {
    content: ''; display: block; height: 1px; background: var(--colors-gray7); margin-top: 3px;
  }
  div button[data-cue-label] {
    position: relative; font-size: 13px; font-weight: 500; color: var(--colors-gray11);
  }
  [data-cue-label]::before {
    content: ''; position: absolute; right: 0; left: 0; top: calc(50% + 10px);
    height: 1px; background: var(--colors-gray9); transform-origin: left; opacity: .65;
  }
  [data-cue-label][data-new]::after {
    content: 'new'; position: absolute; top: calc(50% - 14px); left: calc(100% + 5px);
    font: 10px/14px var(--fonts-body); letter-spacing: .03em; color: var(--colors-gray10);
  }
  @media (max-width: 639px) {
    div button[data-cue-label] { min-height: 48px; padding: 0 10px; margin-left: -6px; }
    [data-cue-label]::before { left: 10px; right: 10px; }
    [data-cue-label][data-new]::after { left: calc(100% - 5px); }
  }
  @media (prefers-reduced-motion: no-preference) {
    [data-cue-car] span { transition: opacity .35s; }
    [data-cue-label] { animation: cue-ink 7.4s ease-in-out infinite; }
    [data-cue-label]::before { animation: cue-line 7.4s ease-in-out infinite; }
    [data-cue-label][data-still], [data-cue-label][data-still]::before { animation-play-state: paused; }
  }
  @keyframes cue-ink { 0%, 42%, 100% { opacity: .78; } 19% { opacity: 1; } }
  @keyframes cue-line {
    0%, 5% { transform: scaleX(0); opacity: 0; }
    19%, 25% { transform: scaleX(1); opacity: .8; }
    46%, 100% { transform: scaleX(1); opacity: .15; }
  }
`
