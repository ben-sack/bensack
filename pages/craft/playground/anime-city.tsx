import Head from 'next/head'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { Back, Intro } from '../../../components/CraftExhibits'
import { Choices, HoldPad, holdHandlers, Items, Row } from '../../../components/PlaygroundControls'
import { styled } from '../../../stitches.config'

export const getStaticProps = async () =>
  process.env.NODE_ENV === 'production' ? { notFound: true } : { props: {} }

const Stage = styled('div', {
  position: 'relative', width: 'min(1180px, calc(100vw - 24px), max(720px, 117vh))', left: '50%', transform: 'translateX(-50%)',
  mb: '$4', '& canvas': { aspectRatio: '1.9', display: 'block', width: '100%', borderRadius: 2 },
  '@mobile': { '& canvas': { aspectRatio: '1.36' } },
  '& [role=status]': { position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', fontSize: 13, color: '$gray10', background: '$gray2' },
})

const Card = styled('div', {
  position: 'absolute', top: 13, left: 13, display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10,
  px: 13, py: 6, background: '#14263cf0', color: '#fff3d5', borderLeft: '4px solid #fc8359', borderRadius: 3,
  fontSize: 13, lineHeight: 1.3,
  '& b': { color: '#ffba77', fontVariantNumeric: 'tabular-nums' },
  '& a': { color: 'inherit', fontWeight: 600, textDecoration: 'underline', textUnderlineOffset: 3 },
  '& button': { font: 'inherit', color: 'inherit', border: 0, cursor: 'pointer', padding: '6px 2px', background: 'none' },
  '& button:hover': { color: '#ffba77' },
  '& button[data-take]': { fontWeight: 700, background: '#ffbe67', color: '#14263c', padding: '8px 12px', borderRadius: 3 },
  '@mobile': { position: 'static', gap: 8, fontSize: 12, px: 9, py: 4, '& button': { minHeight: 36 } },
})
const SmallCopy = styled('p', {
  display: 'none', '@mobile': { display: 'block', fontSize: 14, color: '$gray11', lineHeight: 1.5, mt: 10, mb: 10 },
})

const palettes = ['teal', 'fog', 'indigo'] as const
const cameras = ['street', 'chase', 'close', 'fly'] as const
const districts = ['hill', 'waterfront', 'lane', 'downtown'] as const
type Camera = typeof cameras[number]
type District = typeof districts[number]
type Mode = 'review' | 'tour' | 'drive' | 'offer'
type Update = {
  mode: Mode; playing: boolean; quiet: boolean; index: number; total: number
  stop?: { title: string; subtitle: string; text: string; link?: string }
}
type View = {
  command: (action: string) => void
  press: (intent: string, id: string) => void
  release: (intent: string, id: string) => void
  setView: (tod: number, cam: Camera, district: District) => void
  play: (playing: boolean) => void
  dispose: () => void
}

export default function AnimeCityDev() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const view = useRef<View | null>(null)
  const [timeOfDay, setTimeOfDay] = useState(0)
  const [district, setDistrict] = useState<District>('hill')
  const [cam, setCam] = useState<Camera>('street')
  const [{ mode, playing, quiet, index, total, stop }, setUI] = useState<Update>({
    mode: 'review', playing: false, index: 0, total: 0, quiet: false,
  })
  const [status, setStatus] = useState('Drawing the city…')

  useEffect(() => {
    const query = new URLSearchParams(window.location.search)
    const preset = Math.max(0, palettes.findIndex(p => p === query.get('palette'))) / 2
    const raw = Number(query.get('tod') || NaN)
    const time = Number.isFinite(raw) ? Math.min(1, Math.max(0, raw)) : preset
    const shot = cameras.find(c => c === query.get('cam')) ?? 'street'
    const area = districts.find(d => d === query.get('district')) ?? 'hill'
    setTimeOfDay(time)
    setCam(shot)
    setDistrict(area)
    let cancelled = false
    import('../../../lib/anime-city/view.mjs').then(({ createView }) => {
      if (cancelled || !canvas.current) return
      const lab: View = createView(canvas.current, setStatus, setUI)
      view.current = lab
      if (query.has('drive') || query.has('tour')) lab.command(query.has('drive') ? 'drive' : 'tour')
      else lab.setView(time, shot, area)
    }).catch(() => {
      if (!cancelled) setStatus('The scene needs WebGL 2.')
    })
    return () => { cancelled = true; view.current?.dispose(); view.current = null }
  }, [])

  const focus = () => canvas.current?.focus({ preventScroll: true })
  useEffect(() => {
    if (!status && mode !== 'review') focus()
  }, [mode, status])

  function act(action: string) {
    view.current?.command(action)
    if (action === 'tour' || action === 'drive') {
      const url = new URL(window.location.href)
      url.search = '?' + action
      window.history.replaceState(window.history.state, '', url)
    }
    focus()
  }

  function show(time: number, shot: Camera, area: District) {
    setTimeOfDay(time)
    setCam(shot)
    setDistrict(area)
    view.current?.setView(time, shot, area)
    const url = new URL(window.location.href)
    url.searchParams.delete('tour')
    url.searchParams.delete('drive')
    const name = palettes[time * 2]
    url.searchParams.delete(name ? 'tod' : 'palette')
    url.searchParams.set(name ? 'palette' : 'tod', name ?? String(time))
    url.searchParams.set('cam', shot)
    url.searchParams.set('district', area)
    window.history.replaceState(window.history.state, '', url)
  }

  const pause = <button type="button" onClick={() => act('pause')}>{playing ? 'Pause' : 'Resume'}</button>
  const restart = <button type="button" onClick={() => act('tour')}>Restart tour</button>
  const target = () => view.current
  const pad = (action: string, label: string) =>
    <button type="button" aria-label={action} disabled={!playing} {...holdHandlers(action, target)}>{label}</button>
  return (
    <div>
      <Head><title>Anime City · dev</title><meta name="robots" content="noindex" /></Head>
      <Back aria-label="Breadcrumb"><Link href="/craft/playground">← playground</Link></Back>
      <Intro css={{ mb: '$4' }}><h1>Anime City · dev</h1></Intro>
      <Stage>
        <canvas ref={canvas} tabIndex={mode === 'review' ? -1 : 0} role="img" onPointerDown={focus} aria-label="An illustrated hillside city with bay windows, a waterfront, a shopping lane and a downtown crossing." />
        {!status && mode !== 'review' && <Card>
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
        </Card>}
        {status && <span role="status">{status}</span>}
      </Stage>
      {mode === 'tour' && stop && <SmallCopy>{stop.subtitle}<br />{stop.text}</SmallCopy>}
      {mode === 'drive' && <>
        <HoldPad>
          <div data-group="">{pad('left', '←')}{pad('right', '→')}</div>
          <div data-group="">{pad('brake', 'Brake / R')}{pad('gas', 'Gas')}</div>
        </HoldPad>
        <Row>WASD or arrows · Hold brake to reverse · Space to slide · R to reset</Row>
      </>}
      <Items label="city">{[
        mode !== 'tour' && mode !== 'offer' && <button key="tour" disabled={!!status} onClick={() => act('tour')}>tour</button>,
        mode !== 'drive' && mode !== 'offer' && <button key="drive" disabled={!!status} onClick={() => act('drive')}>drive</button>,
        mode !== 'review' && <button key="review" disabled={!!status} onClick={() => show(timeOfDay, cam, district)}>district views</button>,
      ].filter(Boolean)}</Items>
      {mode === 'review' && <>
      <Choices label="palette" items={palettes} value={palettes[timeOfDay*2]} disabled={!!status} onChange={p => show(palettes.indexOf(p)/2, cam, district)} />
      <Row as="label">
        <span data-label="">time</span>
        <input type="range" aria-label="Time of day" min={0} max={1} step={.005} value={timeOfDay} disabled={!!status}
          style={{ width: 'min(230px, 50vw)', accentColor: '#656155' }}
          onChange={e => show(e.currentTarget.valueAsNumber, cam, district)} />
        <output>{timeOfDay.toFixed(3)}</output>
      </Row>
      <Choices label="district" items={districts} value={cam === 'street' ? district : ''} disabled={!!status}
        onChange={d => { if (d) show(timeOfDay, 'street', d) }} />
      <Choices label="camera" items={cameras} value={cam} disabled={!!status} onChange={c => show(timeOfDay, c, district)} />
      <Items label={cam === 'fly' ? 'flight' : 'motion'}>{[
        <button key="play" type="button" disabled={!!status} onClick={() => view.current?.play(!playing)}>{playing ? 'pause' : 'play'}</button>,
      ]}</Items>
      </>}
    </div>
  )
}
