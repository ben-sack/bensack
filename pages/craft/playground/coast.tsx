import Head from 'next/head'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import styles from '../../../components/WorldPreview.module.css'
import { styled } from '../../../stitches.config'
import { setChromeHidden } from '../../../lib/uiChrome'
import { useCarSound } from '../../../lib/useCarSound'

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
  const running = useRef(false)
  const [home, setHome] = useState(true)
  const [playing, setPlaying] = useState(false)
  const [status, setStatus] = useState('Drawing the coast…')
  function toggle() { view.current?.play(!running.current) }
  function restart() { view.current?.command('coast') }

  useEffect(() => {
    const ctl = new AbortController()
    const start = async () => {
      const [{ createView }, { loadCoast }] = await Promise.all([
        import('../../../lib/anime-city/view.mjs'), import('../../../lib/anime-city/coast.mjs'),
      ])
      if (ctl.signal.aborted || !intro.current || !drawing.current || !scene.current) return
      const from = new URLSearchParams(location.search).get('from')
      const coast = await loadCoast(drawing.current, intro.current, ctl.signal, setChromeHidden, from)
      if (ctl.signal.aborted) { coast.dispose(); return }
      view.current = createView(scene.current, setStatus, ({ playing, home }: { playing: boolean, home: boolean }) => {
        setHome(home)
        running.current = playing
        setPlaying(playing)
      }, { coast, sound: sound.current })
      view.current.command('coast')
    }
    start().catch(error => {
      if (ctl.signal.aborted) return
      console.error(error)
      setStatus('The coast could not load.')
    })
    window.addEventListener('keydown', event => {
      if (event.repeat || event.ctrlKey || event.altKey || event.metaKey || event.target instanceof HTMLButtonElement) return
      if (event.code === 'Space') { event.preventDefault(); toggle() }
      if (event.code === 'KeyR') restart()
    }, { signal: ctl.signal })
    return () => {
      ctl.abort()
      view.current?.dispose()
      view.current = null
    }
  }, [sound])

  return (
    <Stage data-car-audio-interaction="" data-coast={status ? 'loading' : 'ready'}>
      <Head><title>Coast · dev</title><meta name="robots" content="noindex" /></Head>
      <canvas ref={scene} aria-hidden="true" onClick={toggle} />
      <canvas ref={drawing} role="img" aria-label="Ben walks to the 993 and drives along the coast into Anime City." onClick={toggle} />
      <div className={styles.intro} ref={intro} aria-hidden={!home} style={{ pointerEvents: 'none' }}>
        <header className={styles.meta}><time /><span>·</span><span>venice, california</span></header>
        <p className={styles.copy} style={{ pointerEvents: 'none' }}>
          <span className={styles.name}>ben sack.</span> engineer at databricks. usually making <span className={styles.perch}>something.</span>
        </p>
        <div className={styles.customize} style={{ pointerEvents: 'none' }}>
          <div className={styles.scenePicker} style={{ height: 32 }}>
            scene
            {home && <button type="button" style={{ pointerEvents: 'auto' }} disabled={!!status}
              onClick={() => view.current?.command('explore')}>explore</button>}
          </div>
          <div className={styles.toggleRow} style={{ height: 32 }}><span className={styles.rowLabel}>↳</span>{status || 'coast'}</div>
        </div>
      </div>
      <div data-controls="" data-idle={!playing && !status}>
        <button onClick={toggle} disabled={!!status}>{playing ? 'pause' : 'play'}</button>
        <button onClick={restart} disabled={!!status}>restart</button>
        <Link href="/craft/playground">playground</Link>
      </div>
    </Stage>
  )
}
