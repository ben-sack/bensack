import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/router'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import SEO from '../../../components/SEO'
import { styled } from '../../../stitches.config'
import { Back, Intro } from '../../../components/CraftExhibits'
import { craftItems, craftStudyNumbers, parseSeed, seedHex } from '../../../lib/data'
import { PLAYGROUND_PATH } from '../../../lib/exhibits'
import type { GenArtType } from '../../../lib/data'
import { slugify } from '../../../lib/utils'

const GenArt = dynamic(() => import('../../../components/GenArt'), { ssr: false })

// The generative lab is a lighter door into the existing studies: one live
// artwork at a time, the published families only, the same seeded runners and
// the study view for full-bleed viewing and PNG export. No parameters are
// exposed: every output remains one the canonical algorithms can reproduce.

const FAMILY_LABELS: Record<GenArtType, string> = {
  'flow-field': 'flow field', 'curl-flow': 'curl flow', 'charge-field': 'charge field',
  'strange-attractor': 'strange attractor', 'reaction-diffusion': 'reaction diffusion', truchet: 'truchet',
}

const ROMAN: Record<string, number> = { i: 1, v: 5, x: 10 }
const numeral = (title: string) => { const r = title.split(' ').pop()!.toLowerCase(); let n = 0; for (let i = 0; i < r.length; i++) { const v = ROMAN[r[i]] ?? 0, next = ROMAN[r[i + 1]] ?? 0; n += v < next ? -v : v } return n }
const published = craftItems.filter((i) => i.genArt).map((i) => ({ slug: slugify(i.title), title: i.title, type: i.genArt!.type, seed: i.genArt!.seed }))
// Families in first-published order; unpublished algorithms are not offered.
const families = published.map((s) => s.type).filter((t, i, all) => all.indexOf(t) === i)
const studies = [...published].sort((a, b) => families.indexOf(a.type) - families.indexOf(b.type) || numeral(a.title) - numeral(b.title))
const numbers = craftStudyNumbers()

const Row = styled('div', {
  display: 'flex', ai: 'baseline', flexWrap: 'wrap', gap: '4px 10px', fontFamily: '$body', fontSize: 13, lineHeight: '24px', color: '$gray8',
  '[data-label]': { width: 52, flexShrink: 0, color: '$gray9', fontSize: 12 },
  // A separator travels with the item after it: wrapped rows never end on a dot.
  '[data-item]': { display: 'inline-flex', ai: 'baseline', gap: 10, whiteSpace: 'nowrap' },
  '& button, & a': {
    font: 'inherit', color: '$gray10', background: 'none', border: 0, padding: 0, cursor: 'pointer', textDecoration: 'none', borderRadius: 2,
    transition: 'color 150ms ease',
    '&:hover, &:focus-visible': { color: '$gray12' },
    '&[aria-pressed="true"]': { color: '$gray12', textDecoration: 'underline', textDecorationColor: '$colors$gray6', textUnderlineOffset: 4 },
    '&:focus-visible': { outline: '1px solid $gray9', outlineOffset: 3 },
    '@mobile': { py: 10, my: -10 },
  },
  '[data-seed]': { fontFamily: '$mono', fontSize: 11, color: '$gray10', letterSpacing: '0.02em', fontVariantNumeric: 'tabular-nums' },
})

const Stage = styled('div', {
  position: 'relative', aspectRatio: '1 / 1', width: '100%', maxWidth: 560, my: '$5', borderRadius: 2, overflow: 'hidden', background: '$gray2',
  '[data-still]': { position: 'absolute', inset: 0, display: 'flex', ai: 'center', jc: 'center', fontFamily: '$body', fontSize: 13, color: '$gray9', pointerEvents: 'none' },
})

const Controls = styled('div', { display: 'flex', fd: 'column', gap: 6 })

export default function GenerativeLab() {
  const router = useRouter()
  const [slug, setSlug] = useState<string | null>(null)
  const [seed, setSeed] = useState<number | null>(null)
  const [paused, setPaused] = useState(false)
  const [reduced, setReduced] = useState(false)
  const [drawn, setDrawn] = useState(false)

  // Arrival: a shared `?study=&seed=` restores the exact artwork; otherwise the
  // featured study's canonical seed. Reduced motion starts still.
  useEffect(() => {
    if (!router.isReady || slug !== null) return
    const study = studies.find((s) => s.slug === router.query.study) ?? studies.find((s) => s.slug === 'strange-attractor-ii') ?? studies[0]
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    setReduced(motion); setPaused(motion)
    setSlug(study.slug); setSeed(parseSeed(router.query.seed) ?? study.seed)
  }, [router.isReady, router.query.study, router.query.seed, slug])

  const study = useMemo(() => studies.find((s) => s.slug === slug) ?? null, [slug])

  // Keep the lab URL shareable without adding history entries.
  useEffect(() => {
    if (!study || seed === null) return
    const hex = seedHex(seed)
    if (router.query.study === study.slug && router.query.seed === hex) return
    router.replace({ pathname: router.pathname, query: { study: study.slug, seed: hex } }, undefined, { shallow: true, scroll: false })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [study, seed])

  const choose = useCallback((next: (typeof studies)[number]) => { setSlug(next.slug); setSeed(next.seed); if (reduced) { setPaused(true); setDrawn(false) } }, [reduced])
  const reseed = useCallback(() => { setSeed(Math.floor(Math.random() * 0xFFFFFF)); if (reduced) { setPaused(true); setDrawn(false) } }, [reduced])
  useEffect(() => {
    const q = matchMedia('(prefers-reduced-motion: reduce)')
    const change = () => { setReduced(q.matches); if (q.matches) { setPaused(true); setDrawn(false) } }
    q.addEventListener('change', change)
    return () => q.removeEventListener('change', change)
  }, [])

  const hex = seed === null ? '······' : seedHex(seed)
  const family = study?.type
  return (
    <>
      <SEO title="Generative lab" description="Explore Ben Sack’s generative studies: choose a family, search for a seed and keep the one you like." canonicalPath="/craft/playground/generative" />
      <Back aria-label="Breadcrumb"><Link href={PLAYGROUND_PATH}>← playground</Link></Back>
      <Intro>
        <h1>Generative lab</h1>
        <p>Choose a family, search for a seed, keep the one you like. Every seed is reproducible.</p>
      </Intro>
      <Controls>
        <Row role="group" aria-label="family">
          <span data-label="" aria-hidden="true">family</span>
          {families.map((type, i) => (
            <span key={type} data-item="">
              {i > 0 && <span aria-hidden="true">·</span>}
              <button type="button" aria-pressed={family === type} onClick={() => choose(studies.find((s) => s.type === type)!)}>{FAMILY_LABELS[type]}</button>
            </span>
          ))}
        </Row>
        {family && <Row role="group" aria-label="studies in this family">
          <span data-label="" aria-hidden="true">study</span>
          {studies.filter((s) => s.type === family).map((s, i) => (
            <span key={s.slug} data-item="">
              {i > 0 && <span aria-hidden="true">·</span>}
              <button type="button" aria-pressed={s.slug === slug && seed === s.seed} aria-label={`${s.title}, canonical seed ${seedHex(s.seed)}`} onClick={() => choose(s)}>{s.title.toLowerCase().replace(FAMILY_LABELS[family] + ' ', '')}</button>
            </span>
          ))}
        </Row>}
      </Controls>
      <Stage data-generative-lab="">
        {study && seed !== null && <GenArt key={study.type} type={study.type} seed={seed} paused={paused} motionPlayback={drawn && !paused} onSeedChange={next => { setSeed(next); if (reduced) { setPaused(true); setDrawn(false) } }} style={{ width: '100%', height: '100%' }} />}
      </Stage>
      <Controls>
        <Row role="group" aria-label="artwork">
          <span data-label="" aria-hidden="true">seed</span>
          <span data-seed="" aria-live="polite" aria-label={`Seed ${hex}`}>{hex}</span>
          <button type="button" onClick={reseed}>new seed</button>
          <span aria-hidden="true">·</span>
          <button type="button" onClick={() => { setDrawn(true); setPaused((p) => !p) }}>{paused ? (reduced ? 'play' : 'resume') : 'pause'}</button>
          {study && seed !== null && <>
            <span aria-hidden="true">·</span>
            <Link href={`/craft/${study.slug}?seed=${hex}`} prefetch={false}>open full view <span aria-hidden="true">→</span></Link>
          </>}
        </Row>
        {study && <Row>
          <span data-label="" aria-hidden="true">from</span>
          <span>{numbers[study.slug]} / {study.title.toLowerCase()}{seed !== study.seed ? ', reseeded' : ''}. Click the artwork to reseed; the full view saves a PNG.</span>
        </Row>}
      </Controls>
    </>
  )
}
