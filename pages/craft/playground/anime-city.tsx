import Head from 'next/head'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { Back, Intro } from '../../../components/CraftExhibits'
import { AnimeCard, AnimeCaption, DrivePad, type AnimeUpdate } from '../../../components/AnimeControls'
import { useCarSound } from '../../../lib/useCarSound'
import { mountCardCues } from '../../../lib/anime-city/card-sound.mjs'
import { plateCandidate } from '../../../lib/anime-city/plate.mjs'
import { Choices, Items, Row } from '../../../components/PlaygroundControls'
import { styled } from '../../../stitches.config'

export const getStaticProps = async () =>
  process.env.NODE_ENV === 'production' ? { notFound: true } : { props: {} }

const Stage = styled('div', {
  position: 'relative', width: 'min(1180px, calc(100vw - 24px), max(720px, 117vh))', left: '50%', transform: 'translateX(-50%)',
  mb: '$4', '& canvas': { aspectRatio: '1.9', display: 'block', width: '100%', borderRadius: 2, outline: 'none' },
  '& canvas:focus-visible + div': { borderLeftColor: '#fff1ac', boxShadow: '0 0 0 2px #ffbe67' },
  '@mobile': { '& canvas': { aspectRatio: '1.36' } },
  '& [role=status]': { position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', fontSize: 13, color: '$gray10', background: '$gray2' },
})

const studies = ['a', 'b', 'c'] as const
const titles = { a: 'A · Paint', b: 'B · Cels', c: 'C · Flip-book' }
type Study = typeof studies[number]
const palettes = ['teal', 'fog', 'indigo'] as const
const cameras = ['street', 'chase', 'close', 'fly'] as const
const districts = ['hill', 'waterfront', 'lane', 'downtown'] as const
type Camera = typeof cameras[number]
type District = typeof districts[number]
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
  const [study, setStudy] = useState<Study>()
  const [district, setDistrict] = useState<District>('hill')
  const [cam, setCam] = useState<Camera>('street')
  const sound = useCarSound({ mountCues: mountCardCues })
  const [state, setUI] = useState<AnimeUpdate>({
    mode: 'review', playing: false, index: 0, total: 0, quiet: false,
  })
  const { mode, playing } = state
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
    const key = studies.find(s => query.get('proto') === s)
    setStudy(key)
    Promise.all([
      import('../../../lib/anime-city/view.mjs'),
      key ? import('../../../lib/anime-city/prototype.mjs').then(m => m.createPrototype(key)) : undefined,
    ]).then(([{ createView }, prototype]) => {
      if (cancelled || !canvas.current) return
      const lab: View = createView(canvas.current, setStatus, setUI, { sound: sound.current, prototype, plate: plateCandidate(query),
        ocean: query.get('ocean') === 'wasm' })
      view.current = lab
      if (key) lab.command(key)
      else if (query.has('drive') || query.has('tour')) lab.command(query.has('drive') ? 'drive' : 'tour')
      else lab.setView(time, shot, area)
    }).catch(() => {
      if (!cancelled) setStatus('The scene needs WebGL 2.')
    })
    return () => { cancelled = true; view.current?.dispose(); view.current = null }
  }, [])

  const focus = () => canvas.current?.focus({ preventScroll: true })
  useEffect(() => {
    if (!status && !study && mode !== 'review') focus()
  }, [mode, status, study])

  function selectStudy(key: Study) {
    const url = new URL(window.location.href)
    url.searchParams.set('proto', key)
    window.history.replaceState(window.history.state, '', url)
    setStudy(key)
    view.current?.command(key)
  }

  function act(action: string) {
    view.current?.command(action)
    if (action === 'tour' || action === 'drive') {
      const url = new URL(window.location.href)
      const plate = url.searchParams.get('plate')
      const ocean = url.searchParams.get('ocean')
      url.search = '?' + action
      if (ocean === 'wasm') url.searchParams.set('ocean', ocean)
      if (plate === 'blank' || plate === 'sack') url.searchParams.set('plate', plate)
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

  return (
    <div data-car-audio-interaction="">
      <Head><title>Anime City · dev</title><meta name="robots" content="noindex" /></Head>
      <Back aria-label="Breadcrumb"><Link href="/craft/playground">← playground</Link></Back>
      <Intro css={{ mb: '$4' }}><h1>Anime City · dev</h1></Intro>
      <Stage>
        <canvas ref={canvas} tabIndex={study || mode === 'review' ? -1 : 0} role={mode === 'drive' ? 'application' : 'img'} onPointerDown={focus} aria-label="An illustrated hillside city with bay windows, a waterfront, a shopping lane and a downtown crossing." />
        {!study && !status && mode !== 'review' && <AnimeCard state={state} act={act} />}
        {status && <span role="status">{status}</span>}
      </Stage>
      {study && <>
        <Choices label="study" items={studies} value={study} format={s => titles[s]} onChange={selectStudy} disabled={!!status} />
        <Items label="15 sec">{[
          <button key="play" disabled={!!status} onClick={() => view.current?.play(!playing)}>{playing ? 'pause' : 'play'}</button>,
          <button key="replay" disabled={!!status} onClick={() => view.current?.command('replay')}>replay</button>,
        ]}</Items>
      </>}
      <AnimeCaption state={state} />
      {mode === 'drive' && <>
        <DrivePad playing={playing} target={() => view.current} />
        <Row>WASD or arrows · Hold brake to reverse · Space to slide · R to reset</Row>
      </>}
      {!study && <Items label="city">{[
        mode !== 'tour' && mode !== 'offer' && <button key="tour" disabled={!!status} onClick={() => act('tour')}>tour</button>,
        mode !== 'drive' && mode !== 'offer' && <button key="drive" disabled={!!status} onClick={() => act('drive')}>drive</button>,
        mode !== 'review' && <button key="review" disabled={!!status} onClick={() => show(timeOfDay, cam, district)}>district views</button>,
      ].filter(Boolean)}</Items>}
      {!study && mode === 'review' && <>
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
