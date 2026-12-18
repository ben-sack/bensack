import Head from 'next/head'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { Back, Intro } from '../../../components/CraftExhibits'
import { Choices, Items, Row } from '../../../components/PlaygroundControls'
import { styled } from '../../../stitches.config'

export const getStaticProps = async () =>
  process.env.NODE_ENV === 'production' ? { notFound: true } : { props: {} }

const Stage = styled('div', {
  position: 'relative', width: 'min(1180px, calc(100vw - 24px), max(720px, 117vh))', left: '50%', transform: 'translateX(-50%)',
  aspectRatio: '1.9', mb: '$4', '@mobile': { aspectRatio: '1.36' },
  '& canvas': { display: 'block', width: '100%', height: '100%', borderRadius: 2 },
  '& span': { position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', fontSize: 13, color: '$gray10', background: '$gray2' },
})

const palettes = ['teal', 'fog', 'indigo'] as const
const cameras = ['street', 'chase', 'close', 'fly'] as const
const districts = ['hill', 'waterfront', 'lane', 'downtown'] as const
type Camera = typeof cameras[number]
type District = typeof districts[number]
type View = {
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
  const [playing, setPlaying] = useState(false)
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
      view.current = createView(canvas.current, setStatus, setPlaying)
      view.current.setView(time, shot, area)
    }).catch(() => {
      if (!cancelled) setStatus('The scene needs WebGL 2.')
    })
    return () => { cancelled = true; view.current?.dispose(); view.current = null }
  }, [])

  function show(time: number, shot: Camera, area: District) {
    setTimeOfDay(time)
    setCam(shot)
    setDistrict(area)
    view.current?.setView(time, shot, area)
    const url = new URL(window.location.href)
    const name = palettes[time * 2]
    url.searchParams.delete(name ? 'tod' : 'palette')
    url.searchParams.set(name ? 'palette' : 'tod', name ?? String(time))
    url.searchParams.set('cam', shot)
    url.searchParams.set('district', area)
    window.history.replaceState(window.history.state, '', url)
  }

  return (
    <div>
      <Head><title>Anime City · dev</title><meta name="robots" content="noindex" /></Head>
      <Back aria-label="Breadcrumb"><Link href="/craft/playground">← playground</Link></Back>
      <Intro css={{ mb: '$4' }}><h1>Anime City · dev</h1></Intro>
      <Stage>
        <canvas ref={canvas} role="img" aria-label="An illustrated hillside city with bay windows, a waterfront, a shopping lane and a downtown crossing." />
        {status && <span role="status">{status}</span>}
      </Stage>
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
      {cam === 'fly' && <Items label="flight">{[
        <button key="play" type="button" disabled={!!status} onClick={() => view.current?.play(!playing)}>{playing ? 'pause' : 'play'}</button>,
      ]}</Items>}
    </div>
  )
}
