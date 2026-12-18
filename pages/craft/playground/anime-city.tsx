import Head from 'next/head'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { Back, Intro } from '../../../components/CraftExhibits'
import { Choices } from '../../../components/PlaygroundControls'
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
const cameras = ['street', 'chase', 'close'] as const
type Palette = typeof palettes[number]
type Camera = typeof cameras[number]
type View = { setView: (palette: Palette, cam: Camera) => void, dispose: () => void }

export default function AnimeCityDev() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const view = useRef<View | null>(null)
  const [palette, setPalette] = useState<Palette>('teal')
  const [cam, setCam] = useState<Camera>('street')
  const [status, setStatus] = useState('Drawing the corner…')

  useEffect(() => {
    const query = new URLSearchParams(window.location.search)
    const look = palettes.find(p => p === query.get('palette')) ?? 'teal'
    const shot = cameras.find(c => c === query.get('cam')) ?? 'street'
    setPalette(look)
    setCam(shot)
    let cancelled = false
    import('../../../lib/anime-city/view.mjs').then(({ createView }) => {
      if (cancelled || !canvas.current) return
      view.current = createView(canvas.current, setStatus)
      view.current.setView(look, shot)
    }).catch(() => {
      if (!cancelled) setStatus('The scene needs WebGL 2.')
    })
    return () => { cancelled = true; view.current?.dispose(); view.current = null }
  }, [])

  function show(look: Palette, shot: Camera) {
    setPalette(look)
    setCam(shot)
    view.current?.setView(look, shot)
    const url = new URL(window.location.href)
    url.searchParams.set('palette', look)
    url.searchParams.set('cam', shot)
    window.history.replaceState(window.history.state, '', url)
  }

  return (
    <div>
      <Head><title>Anime City · dev</title><meta name="robots" content="noindex" /></Head>
      <Back aria-label="Breadcrumb"><Link href="/craft/playground">← playground</Link></Back>
      <Intro css={{ mb: '$4' }}><h1>Anime City · dev</h1></Intro>
      <Stage>
        <canvas ref={canvas} role="img" aria-label="A silver 993 on a steep street between a Tokyo coffee shop and San Francisco bay windows." />
        {status && <span role="status">{status}</span>}
      </Stage>
      <Choices label="palette" items={palettes} value={palette} disabled={!!status} onChange={p => show(p, cam)} />
      <Choices label="camera" items={cameras} value={cam} disabled={!!status} onChange={c => show(palette, c)} />
    </div>
  )
}
