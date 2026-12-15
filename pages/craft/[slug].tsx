import { useEffect, useState, useCallback, useRef } from 'react'
import { useRouter } from 'next/router'
import Link from 'next/link'
import type { GetStaticPaths, GetStaticProps } from 'next'
import dynamic from 'next/dynamic'
import SEO from '../../components/SEO'
import { styled } from '../../stitches.config'
import { craftItems, craftStudyNumbers, parseSeed, seedHex } from '../../lib/data'
import { slugify } from '../../lib/utils'
import type { GenArtType } from '../../components/GenArt'

const GenArt = dynamic(() => import('../../components/GenArt'), { ssr: false })

interface Props {
  slug: string
  number: string
  title: string
  canonicalSeed: number
  type: GenArtType
}

const HUD_IDLE_MS = 3000

// ─── HUD ─────────────────────────────────────────────────────────────────────
// Small annotations over the full-bleed study, matching the gallery captions.
// It fades after a few idle seconds and returns on any pointer, touch or
// keyboard activity. While faded it cannot be clicked, but it stays in the tab
// order: focusing a control reveals it, so nothing invisible is ever operable.
const Hud = styled('div', {
  position: 'fixed',
  inset: 0,
  zIndex: 10,
  pointerEvents: 'none',
  fontFamily: '$body',
  transition: 'opacity 600ms ease',
  '[data-region]': { position: 'absolute', display: 'flex', ai: 'baseline', pointerEvents: 'auto' },
  '&[data-shown="false"] [data-region]': { pointerEvents: 'none' },
  '[data-region="meta"]': { top: 24, left: 24, gap: 14, minWidth: 0, maxWidth: 'calc(100vw - 260px)' },
  '[data-region="controls"]': { top: 24, right: 24, gap: 20 },
  '[data-region="hint"]': { bottom: 24, left: 24, pointerEvents: 'none' },
  '& a, & button': {
    fontFamily: '$body', fontSize: 13, lineHeight: '20px', color: '$gray11', background: 'transparent', border: 0, padding: 0,
    cursor: 'pointer', textDecoration: 'none', borderRadius: 2, transition: 'color 150ms ease',
    '&:hover, &:focus-visible': { color: '$gray12' },
    '&:focus-visible': { outline: '1px solid $gray9', outlineOffset: 3 },
  },
  '[data-number], [data-seed], [data-hint]': { fontFamily: '$mono', fontSize: 11, color: '$gray10', letterSpacing: '0.02em', whiteSpace: 'nowrap' },
  '[data-seed]': { fontVariantNumeric: 'tabular-nums' },
  '[data-title]': { fontSize: 13, color: '$gray12', truncate: true, minWidth: 0 },
  '[data-slash]': { color: '$gray8' },
  '[data-touch="true"]': { display: 'none' },
  '@touch': { '[data-touch="false"]': { display: 'none' }, '[data-touch="true"]': { display: 'inline' } },
  // Phones: back link and title on one line, controls on the next. The hint
  // moves out of the dock's way (it says "tap" instead of naming keys).
  '@mobile': {
    '[data-region="meta"]': { top: 18, left: 18, right: 18, maxWidth: 'none', gap: 10 },
    '[data-region="controls"]': { top: 46, left: 18, right: 'auto', gap: 18 },
    '[data-region="hint"]': { top: 74, bottom: 'auto', left: 18 },
  },
})

function CraftStudy({ slug, number, title, canonicalSeed, type }: Props) {
  const router = useRouter()
  const artRef = useRef<HTMLDivElement>(null)
  const hudRef = useRef<HTMLDivElement>(null)
  // The seed is unknown until the router has the query: a custom `?seed=` must
  // never be overwritten by the canonical seed, and the canonical artwork is
  // not initialized only to be replaced a moment later.
  const [seed, setSeed] = useState<number | null>(null)
  const [hud, setHud] = useState(true)
  const [reduced, setReduced] = useState(false)
  const [motionPlayback, setMotionPlayback] = useState(false)
  useEffect(() => {
    const q = matchMedia('(prefers-reduced-motion: reduce)')
    const change = () => { setReduced(q.matches); setMotionPlayback(false) }
    change(); q.addEventListener('change', change)
    return () => q.removeEventListener('change', change)
  }, [])
  const hudTimer = useRef<ReturnType<typeof setTimeout>>()

  useEffect(() => {
    if (!router.isReady || seed !== null) return
    setSeed(parseSeed(router.query.seed) ?? canonicalSeed)
  }, [router.isReady, router.query.seed, seed, canonicalSeed])

  // Keep the URL in sync (shallow, no reload) once the seed is known. Reseeds
  // replace the history entry, so the seed is only ever read from the URL on
  // arrival; reading it back afterwards would let a late, superseded replace
  // revert a newer seed. A different study (or a revisit) remounts.
  useEffect(() => {
    if (!router.isReady || seed === null) return
    const target = seedHex(seed)
    if (router.query.seed === target) return
    router.replace({ pathname: router.pathname, query: { slug, seed: target } }, undefined, { shallow: true, scroll: false })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed, router.isReady, slug])

  const reseed = useCallback(() => { setSeed(Math.floor(Math.random() * 0xFFFFFF)); if (reduced) setMotionPlayback(false) }, [reduced])

  const show = useCallback(() => {
    setHud(true)
    clearTimeout(hudTimer.current)
    hudTimer.current = setTimeout(() => {
      // Keep the HUD while one of its controls has keyboard focus.
      if (!hudRef.current?.contains(document.activeElement)) setHud(false)
    }, HUD_IDLE_MS)
  }, [])

  useEffect(() => {
    show()
    const events = ['pointermove', 'pointerdown', 'keydown', 'focusin'] as const
    for (const e of events) window.addEventListener(e, show, { passive: true })
    return () => {
      for (const e of events) window.removeEventListener(e, show)
      clearTimeout(hudTimer.current)
    }
  }, [show])

  // Space reseeds; Escape returns to the gallery. Native controls keep their keys.
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return
      const target = e.target as HTMLElement | null
      if (target?.closest('a, button, input, textarea, select, [contenteditable="true"]')) return
      if (e.code === 'Space') { e.preventDefault(); reseed() }
      else if (e.key === 'Escape') router.push('/craft')
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [reseed, router])

  const downloadPng = useCallback(() => {
    // Scoped to this study's own artwork canvas.
    const canvas = artRef.current?.querySelector<HTMLCanvasElement>('canvas[data-genart-canvas]')
    if (!canvas || seed === null) return
    const a = document.createElement('a')
    a.href = canvas.toDataURL('image/png')
    a.download = `${slug}-${seedHex(seed)}.png`
    a.click()
  }, [slug, seed])

  const hex = seed === null ? '······' : seedHex(seed)
  return (
    <>
      <SEO title={title} description={`${title} — generative art by Ben Sack`} />

      {/* Full-bleed canvas behind the HUD. A click or tap reseeds in place. */}
      <div ref={artRef} style={{ position: 'fixed', inset: 0, zIndex: 0 }}>
        {seed !== null && (
          <GenArt type={type} seed={seed} motionPlayback={motionPlayback} onSeedChange={next => { setSeed(next); if (reduced) setMotionPlayback(false) }} style={{ width: '100vw', height: '100vh' }} />
        )}
      </div>

      <Hud ref={hudRef} data-shown={String(hud)} style={{ opacity: hud ? 1 : 0 }}>
        <div data-region="meta">
          <Link href="/craft" aria-label="Back to Craft">← craft</Link>
          {number && <span data-number="" aria-hidden="true">{number} <span data-slash="">/</span></span>}
          <h1 data-title="" style={{ margin: 0, fontWeight: 400 }}>{title.toLowerCase()}</h1>
        </div>
        <div data-region="controls">
          <span data-seed="" aria-live="polite" aria-label={`Seed ${hex}`}>seed {hex}</span>
          <button type="button" onClick={reseed}>reseed</button>
          {reduced && <button type="button" onClick={() => setMotionPlayback(p => !p)}>{motionPlayback ? 'pause' : 'play'}</button>}
          <button type="button" onClick={downloadPng}>save png</button>
        </div>
        <div data-region="hint">
          <span data-hint="" data-touch="false">space or click to reseed · esc to return</span>
          <span data-hint="" data-touch="true">tap the artwork to reseed</span>
        </div>
      </Hud>
    </>
  )
}

// A different study is a different artwork: remount so no seed carries over.
export default function CraftDetail(props: Props) {
  return <CraftStudy key={props.slug} {...props} />
}

// ── Static generation ────────────────────────────────────────────────────────
export const getStaticPaths: GetStaticPaths = async () => ({
  paths: craftItems
    .filter(i => i.genArt)
    .map(i => ({ params: { slug: slugify(i.title) } })),
  fallback: false,
})

export const getStaticProps: GetStaticProps<Props> = async ({ params }) => {
  const item = craftItems.find(i => slugify(i.title) === params?.slug)
  if (!item?.genArt) return { notFound: true }
  const slug = slugify(item.title)
  return {
    props: {
      slug,
      number:        craftStudyNumbers()[slug] ?? '',
      title:         item.title,
      canonicalSeed: item.genArt.seed,
      type:          item.genArt.type,
    },
  }
}
