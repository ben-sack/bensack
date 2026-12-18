import Head from 'next/head'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { CoastControls, StoryCard, type CoastState, type Story } from '../../../components/CoastControls'
import styles from '../../../components/WorldPreview.module.css'
import { styled } from '../../../stitches.config'
import { setChromeHidden } from '../../../lib/uiChrome'
import { useCarSound } from '../../../lib/useCarSound'
import { plateCandidate } from '../../../lib/anime-city/plate.mjs'

export const getStaticProps = async () =>
  process.env.NODE_ENV === 'production' ? { notFound: true } : { props: {} }

const Stage = styled('section', {
  position: 'fixed', inset: 0, zIndex: 2, background: '$gray1', overflow: 'hidden',
  '& canvas': { position: 'absolute', inset: 0, width: '100%', height: '100%' },
  '& [data-controls]': {
    position: 'absolute', right: 14, bottom: 14, background: '$gray1', color: '$gray11',
    px: 12, py: 6, borderRadius: 4, fontFamily: '$body', fontSize: 13, opacity: 0,
    '&:hover, &:focus-within, &[data-idle=true]': { opacity: 1 },
    '& button': { font: 'inherit', border: 0, color: 'inherit', background: 'none', padding: 5, cursor: 'pointer' },
    '& a': { color: 'inherit', marginLeft: 8 },
  },
})

type View = ReturnType<typeof import('../../../lib/anime-city/view.mjs').createView>

export default function CoastOpening() {
  const sound = useCarSound()
  const intro = useRef<HTMLDivElement>(null)
  const drawing = useRef<HTMLCanvasElement>(null)
  const scene = useRef<HTMLCanvasElement>(null)
  const view = useRef<View | null>(null)
  const [state, setState] = useState<CoastState>()
  const [story, setStory] = useState<Story>()
  const resume = useRef(false)
  const trigger = useRef<HTMLElement | null>(null)
  const { home = true, playing, mode = 'review' } = state ?? {}
  const city = mode !== 'review'
  const [status, setStatus] = useState('Drawing the coast…')
  function act(action: string) {
    view.current?.command(action)
    if (city && action !== 'coast') scene.current?.focus()
  }
  function read(item: Story) {
    trigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    resume.current = !!playing
    view.current?.play(false)
    setStory(item)
  }
  function close() {
    setStory(undefined)
    if (trigger.current?.isConnected) trigger.current.focus()
    else scene.current?.focus()
    if (resume.current) view.current?.play(true)
  }
  useEffect(() => {
    if (city) scene.current?.focus()
  }, [city])
  useEffect(() => {
    if (!state || story || status) return
    const key = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.ctrlKey || event.altKey || event.metaKey) return
      if (event.code === 'Escape' && !home) {
        if (mode === 'tour') act('skip')
        if (mode === 'review') act('tour')
      }
      if (event.target instanceof HTMLButtonElement || event.target instanceof HTMLAnchorElement) return
      const item = mode === 'drive' ? state.near : city ? state.stop : undefined
      if (item && (event.code === 'KeyE' || (mode === 'drive' && event.code === 'Enter'))) {
        event.preventDefault()
        read(item)
        return
      }
      if (mode === 'drive') return
      if (event.code === 'Space') { event.preventDefault(); act('pause') }
      if (event.code === 'KeyR') act('coast')
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [state, story, status, city])

  useEffect(() => {
    const ctl = new AbortController()
    const start = async () => {
      const [{ createView }, { loadCoast }] = await Promise.all([
        import('../../../lib/anime-city/view.mjs'), import('../../../lib/anime-city/coast.mjs'),
      ])
      if (ctl.signal.aborted || !intro.current || !drawing.current || !scene.current) return
      const query = new URLSearchParams(location.search)
      const plate = plateCandidate(query)
      const coast = await loadCoast(drawing.current, intro.current, ctl.signal, setChromeHidden,
        query.get('from'), query.get('scene') === 'alpine', plate)
      if (ctl.signal.aborted) { coast.dispose(); return }
      view.current = createView(scene.current, setStatus, setState, { coast, sound: sound.current, plate })
      view.current.command('coast')
    }
    start().catch(error => {
      if (ctl.signal.aborted) return
      console.error(error)
      setStatus('The coast could not load.')
    })
    return () => {
      ctl.abort()
      view.current?.dispose()
      view.current = null
    }
  }, [sound])

  return (
    <Stage data-car-audio-interaction="" data-coast={status ? 'loading' : 'ready'}>
      <Head><title>Coast · dev</title><meta name="robots" content="noindex" /></Head>
      <canvas ref={scene} aria-hidden={!city} tabIndex={city ? 0 : undefined}
        aria-label="Anime City. Select a billboard to read more. Drive with the arrow keys or WASD."
        onClick={e => {
          if (!city) return act('pause')
          scene.current?.focus()
          const item = view.current?.panelAt(e.clientX, e.clientY)
          if (item) read(item)
        }} />
      <canvas ref={drawing} role="img" aria-label="Ben walks to the 993 and drives along the coast into Anime City." onClick={() => { if (!home) act('pause') }} />
      <div className={styles.intro} ref={intro} aria-hidden={!home} style={{ pointerEvents: 'none' }}>
        <header className={styles.meta}><time>—:——:—— —</time><span aria-hidden="true">·</span><span>venice, california</span></header>
        <p className={styles.copy} style={{ pointerEvents: home ? 'auto' : 'none' }}>
          <span className={styles.name}>ben sack.</span>{' '}engineer at{' '}
          <a href="https://databricks.com" target="_blank" rel="noopener noreferrer" tabIndex={home ? 0 : -1}>databricks</a>.{' '}
          <span><span>usually</span>{' '}</span><span><span>making</span>{' '}</span>
          <span className={styles.perch}>something.</span>
        </p>
        <h1 className="vh">Ben Sack — Engineer at Databricks. Venice, California.</h1>
        <div className={styles.customize} style={{ pointerEvents: 'none' }}>
          <div className={styles.scenePicker}>
            <span className={styles.rowLabel} style={{ color: 'inherit' }}>scene</span>
            <button type="button" data-car-audio-interaction="" disabled={!!status || !home}
              style={{ pointerEvents: 'auto', visibility: home ? 'visible' : 'hidden' }}
              onClick={() => view.current?.command('explore')}>explore</button>
          </div>
          {status && <p className={status === 'Drawing the coast…' ? 'vh' : styles.error} role="status">{status}</p>}
        </div>
      </div>
      {city && state
        ? <CoastControls state={state} act={act} read={read} target={() => view.current} />
        : <div data-controls="" data-idle={!playing && !status}>
          <button onClick={() => act('pause')} disabled={!!status}>{playing ? 'pause' : 'play'}</button>
          {!home && <button onClick={() => act('tour')}>skip opening</button>}
          <button onClick={() => act('coast')} disabled={!!status}>restart</button>
          <Link href="/craft/playground">playground</Link>
        </div>}
      {story && <StoryCard story={story} close={close} />}
    </Stage>
  )
}
