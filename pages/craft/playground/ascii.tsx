import { useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import SEO from '../../../components/SEO'
import { styled } from '../../../stitches.config'
import type { BotEffect, BotScene } from '../../../components/SignalField'
import AsciiControls, { SCENES } from '../../../components/AsciiControls'
import { PLAYGROUND_PATH } from '../../../lib/exhibits'

// The original ASCII landscapes as a public exhibit: the same SignalField
// engine and control rows as /archive/ascii (which stays unchanged), with the
// exhibit's own short introduction in place of the old homepage copy. The
// engine has no reduced-motion mode, so under that preference it starts only
// when asked. Route isolation (ISOLATED_ROUTES) keeps it from coexisting with a
// hidden Graphite world; unmounting cancels its loop and listeners.
const SignalField = dynamic(() => import('../../../components/SignalField'), { ssr: false })

const Panel = styled('div', {
  position: 'fixed',
  top: '9vh',
  left: '50%',
  transform: 'translateX(-50%)',
  width: 560,
  maxWidth: 'calc(100vw - 48px)',
  zIndex: 2,
  fontFamily: '$body',
  '& nav': { fontSize: 12, lineHeight: '24px', mb: 12 },
  '& nav a, & [data-start]': {
    color: '$gray10', textDecoration: 'none', borderRadius: 2, transition: 'color 150ms ease',
    background: 'none', border: 0, padding: 0, font: 'inherit', cursor: 'pointer',
    '&:hover, &:focus-visible': { color: '$gray12' },
    '&:focus-visible': { outline: '1px solid $gray9', outlineOffset: 3 },
    '@mobile': { display: 'inline-block', py: 10, my: -10 },
  },
  '& h1': { fontSize: 25, lineHeight: '35px', letterSpacing: '-0.5px', fontWeight: 400, color: '$gray12', textTransform: 'lowercase', margin: 0, '@mobile': { fontSize: 18, lineHeight: '27px' } },
  '& p': { fontSize: 13, lineHeight: '20px', color: '$gray10', margin: '6px 0 0', maxWidth: 420 },
  '[data-hint]': { fontSize: 11, letterSpacing: '0.02em', color: '$gray9', mt: 14, textTransform: 'lowercase' },
  '[data-touch="true"]': { display: 'none' },
  '@touch': { '[data-touch="false"]': { display: 'none' }, '[data-touch="true"]': { display: 'block' } },
})

export default function AsciiExhibit() {
  const [effects, setEffects] = useState<BotEffect[]>(['clouds'])
  const [scene, setScene] = useState<BotScene>('nature')
  const [mobile, setMobile] = useState(false)
  const [spawn, setSpawn] = useState(0)
  const [remove, setRemove] = useState(0)
  // null until the motion preference is known on the client.
  const [running, setRunning] = useState<boolean | null>(null)

  useEffect(() => {
    setRunning(!window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    const check = () => setMobile(window.innerWidth < 640)
    check()
    window.addEventListener('resize', check, { passive: true })
    return () => window.removeEventListener('resize', check)
  }, [])

  // The archive's keyboard shortcuts: 1–n jump to a world, [ ] cycle.
  useEffect(() => {
    if (!running) return
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return
      const target = e.target as HTMLElement | null
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return
      const n = Number(e.key)
      if (n >= 1 && n <= SCENES.length) { setScene(SCENES[n - 1].id); return }
      if (e.key === ']' || e.key === '[') setScene((current) => {
        const i = SCENES.findIndex((s) => s.id === current)
        return SCENES[(i + (e.key === ']' ? 1 : SCENES.length - 1)) % SCENES.length].id
      })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [running])

  return (
    <>
      <SEO title="ASCII worlds" description="Ben Sack’s original ASCII landscapes: character-drawn worlds with weather and wandering buddies." />
      {running && <SignalField mode="bots" effect={effects} scene={scene} buddySpawnRequest={spawn} buddyRemoveRequest={remove} />}
      <Panel data-ascii-exhibit={running ? 'running' : running === false ? 'waiting' : 'pending'}>
        <nav aria-label="Breadcrumb"><Link href={PLAYGROUND_PATH}>← playground</Link></nav>
        <h1>ascii worlds.</h1>
        <p>Where this site began: landscapes drawn in text, with weather and small buddies that wander, wave and can be picked up.</p>
        {running === false && <p><button type="button" data-start="" onClick={() => setRunning(true)}>This exhibit is animated. Start it →</button></p>}
        {running && <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 20 }}>
          <AsciiControls
            effects={effects}
            onToggleEffect={(id) => setEffects((current) => current.includes(id) ? current.filter((e) => e !== id) : [...current, id])}
            scene={scene}
            onScene={setScene}
            onSpawn={() => setSpawn((n) => n + 1)}
            onRemove={() => setRemove((n) => n + 1)}
            mobile={mobile}
          />
          <span data-hint="" data-touch="false">drag a buddy to move it · 1–{SCENES.length} or [ ] change worlds · one buddy knows a game</span>
          <span data-hint="" data-touch="true">drag a buddy to move it · one buddy knows a game</span>
        </div>}
      </Panel>
    </>
  )
}
