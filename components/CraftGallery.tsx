import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { styled } from '../stitches.config'
import { seedHex } from '../lib/data'
import type { ComposedCollection, CraftRow, CraftStudy } from '../lib/data'
import { createViewportTracker } from '../lib/genart/viewport.mjs'

const GenArt = dynamic(() => import('./GenArt'), { ssr: false })

// ─── Craft gallery ──────────────────────────────────────────────────────────
// The approved sketchbook composition, shared by the Craft landing (a curated
// selection) and /craft/studies (the complete collection). Both routes render
// these same components, so data attributes, retention keys (`craft:<slug>`),
// `resolutionScale`, lazy tiers and link/aria behaviour are identical, and the
// bounded artwork pool lets a study continue from one route to the other.
// Layout: Work's 720 px column; each collection is a hairline heading, composed
// rows and a sheet of smaller studies. Artwork keeps its intrinsic square
// composition; only the layout around it varies. Spacing uses the 8 px scale.

// Mirrors a Work experience row: heading, hairline, annotation. On the landing
// the generative hairline is the sketchbook's one support surface (see
// DocumentWorld); the page that renders it decides its attributes.
export const CollectionHeading = styled('div', {
  display: 'flex',
  ai: 'baseline',
  gap: 8,
  mb: '$4',
  '& h2': { fontSize: 14, fontWeight: 500, color: '$gray12', fontFamily: '$body', flexShrink: 0 },
  '[data-count]': { fontSize: 13, color: '$gray9', fontFamily: '$body', whiteSpace: 'nowrap', flexShrink: 0 },
  '@mobile': { mb: '$3' },
})

export const Hairline = styled('span', {
  flex: 1,
  display: 'block',
  borderBottom: '1px solid $gray5',
  mb: 3,
})

export const Rows = styled('div', {
  display: 'flex',
  fd: 'column',
  gap: '$11',
  '@mobile': { gap: '$7' },
})

const Row = styled('div', {
  display: 'grid',
  columnGap: '$3',
  variants: {
    kind: {
      feature: { gridTemplateColumns: '1fr' },
      pair: { gridTemplateColumns: '1fr 1fr', '@mobile': { columnGap: '$2' } },
      // The smaller study shares the larger one's lower edge (left lead) or its
      // top edge (right lead), so the two asymmetric rows answer each other.
      // The large square is exactly twice the small one, so a top margin of
      // the small column's own width (100%) aligns the two frames' bottoms
      // regardless of caption height.
      leadLeft: {
        gridTemplateColumns: '2fr 1fr', ai: 'start', '> :last-child': { mt: '100%' },
        '@mobile': { gridTemplateColumns: '1fr 1fr', columnGap: '$2', rowGap: '$3', '> :first-child': { gridColumn: '1 / -1' }, '> :last-child': { gridColumn: 2, mt: 0 } },
      },
      leadRight: {
        gridTemplateColumns: '1fr 2fr', ai: 'start',
        '@mobile': { gridTemplateColumns: '1fr 1fr', columnGap: '$2', rowGap: '$3', '> :first-child': { gridColumn: 1 }, '> :last-child': { gridColumn: '1 / -1' } },
      },
    },
  },
})

const Sheet = styled('div', {
  display: 'grid',
  gridTemplateColumns: 'repeat(3, 1fr)',
  columnGap: '$3',
  rowGap: '$5',
  mt: '$11',
  // Phones: a staggered single column at two-thirds width. Simulation cost
  // does not shrink with a study's size, so a denser two-column sheet kept
  // 5–7 studies animating at once (measured); this keeps about three in view.
  '@mobile': { gridTemplateColumns: '1fr', rowGap: '$5', mt: '$7', '> *': { width: '66%' }, '> :nth-child(even)': { justifySelf: 'end' } },
})

// A quiet annotation line with one link (the landing's closing playground
// line, and its "all 18 studies" link to /craft/studies).
export const QuietLine = styled('p', {
  display: 'flex',
  flexWrap: 'wrap',
  ai: 'baseline',
  gap: '2px 12px',
  mt: '$11',
  fontFamily: '$body',
  fontSize: 13,
  lineHeight: '20px',
  color: '$gray9',
  '& a': {
    color: '$gray11', textDecoration: 'none', borderRadius: 2, transition: 'color 150ms ease',
    '&:hover, &:focus-visible': { color: '$gray12' },
    '&:focus-visible': { outline: '1px solid $gray9', outlineOffset: 3 },
  },
  '@mobile': { mt: '$9', '& a': { display: 'inline-block', py: 6, my: -6 } },
  variants: {
    // Closes its own section: the sheet's rhythm rather than a section break.
    tight: { true: { mt: '$5', '@mobile': { mt: '$5' } } },
  },
})

const Figure = styled('figure', {
  margin: 0,
  minWidth: 0,
  '[data-frame]': {
    position: 'relative',
    aspectRatio: '1 / 1',
    width: '100%',
    overflow: 'hidden',
    borderRadius: 2,
    background: '$gray2',
  },
})

// Persistent annotations below each study: number / title (the link to the
// full study) and its seed. One line beside larger studies; the seed sits
// beneath the title on smaller ones (and on phones, below full width).
const Caption = styled('figcaption', {
  display: 'flex',
  jc: 'space-between',
  ai: 'baseline',
  gap: '2px 12px',
  mt: 10,
  variants: {
    size: {
      large: { '@mobile': { fd: 'column', ai: 'flex-start' } },
      small: { fd: 'column', ai: 'flex-start' },
    },
  },
  fontFamily: '$body',
  lineHeight: '20px',
  '& a': {
    display: 'inline-flex',
    ai: 'baseline',
    gap: 6,
    minWidth: 0,
    maxWidth: '100%',
    color: '$gray11',
    fontSize: 13,
    textDecoration: 'none',
    transition: 'color 150ms ease',
    borderRadius: 2,
    '&:hover, &:focus-visible': { color: '$gray12' },
    '&:hover [data-open], &:focus-visible [data-open]': { color: '$gray11', transform: 'translateX(2px)' },
    '&:focus-visible': { outline: '1px solid $gray9', outlineOffset: 3 },
  },
  '[data-number]': { fontFamily: '$mono', fontSize: 11, color: '$gray9', letterSpacing: '0.02em' },
  '[data-slash]': { color: '$gray7' },
  '[data-title]': { truncate: true },
  '[data-open]': { color: '$gray8', fontSize: 12, transition: 'color 150ms ease, transform 150ms ease' },
  '[data-seed]': { fontFamily: '$mono', fontSize: 11, color: '$gray9', letterSpacing: '0.02em', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' },
})

// One shared pair of IntersectionObservers for every study (visible / near
// tiers) and the route's activity. See lib/genart/viewport.mjs.
type Tracker = ReturnType<typeof createViewportTracker>
const GalleryContext = createContext<{ getTracker: (() => Tracker) | null; active: boolean }>({ getTracker: null, active: true })
const useClientLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

function Study({ study, size }: { study: CraftStudy; size: 'feature' | 'large' | 'small' }) {
  const ref = useRef<HTMLElement>(null)
  const { getTracker, active } = useContext(GalleryContext)
  const [tier, setTier] = useState({ visible: false, near: false })
  const genArt = study.item.genArt!
  // The canvas still reseeds in place on click; the caption and link follow it.
  const [seed, setSeed] = useState(genArt.seed)

  // Layout effect: the initial tier is known before the first paint.
  useClientLayoutEffect(() => {
    const el = ref.current
    if (!el || !getTracker) return
    return getTracker().observe(el, setTier)
  }, [getTracker])

  const hex = seedHex(seed)
  const href = `/craft/${study.slug}?seed=${hex}`
  const title = study.item.title.toLowerCase()
  return (
    <Figure ref={ref} data-craft-study={study.slug} data-href={href}>
      <div data-frame="">
        <GenArt
          type={genArt.type}
          seed={genArt.seed}
          paused={!tier.visible}
          prepare={tier.near}
          lazy
          active={active}
          retainKey={`craft:${study.slug}`}
          resolutionScale={0.62}
          onSeedChange={setSeed}
          style={{ width: '100%', height: '100%' }}
        />
      </div>
      <Caption size={size === 'feature' ? undefined : size}>
        {/* No viewport prefetch for 18 links; hover/focus intent still prefetches. */}
        <Link href={href} prefetch={false} aria-label={`Open ${study.item.title}, seed ${hex}`}>
          <span data-number="">{study.number}</span>
          <span data-slash="" aria-hidden="true">/</span>
          <span data-title="">{title}</span>
          <span data-open="" aria-hidden="true">→</span>
        </Link>
        <span data-seed="" aria-hidden="true">seed {hex}</span>
      </Caption>
    </Figure>
  )
}

function ComposedRow({ row, studies }: { row: CraftRow; studies: CraftStudy[] }) {
  const kind = row.kind === 'lead' ? (row.side === 'left' ? 'leadLeft' : 'leadRight') : row.kind
  const size = (i: number) => row.kind === 'feature' ? 'feature' as const
    : row.kind === 'lead' && i !== (row.side === 'left' ? 0 : 1) ? 'small' as const : 'large' as const
  return <Row kind={kind}>{studies.map((s, i) => <Study key={s.slug} study={s} size={size(i)} />)}</Row>
}

/**
 * One collection: heading row (title, the given hairline, count), composed
 * rows, then the sheet. The hairline is passed in so the page that owns the
 * actor alone decides whether it is a support surface.
 */
export function GalleryCollection({ composed, hairline, children }: { composed: ComposedCollection; hairline: ReactNode; children?: ReactNode }) {
  const { collection, rows, sheet, count } = composed
  return (
    <section aria-labelledby={`craft-${collection.id}`} data-collection={collection.id}>
      <CollectionHeading>
        <h2 id={`craft-${collection.id}`}>{collection.title}</h2>
        {hairline}
        <span data-count="">{count} studies</span>
      </CollectionHeading>
      <Rows>
        {rows.map(({ row, studies }) => <ComposedRow key={studies[0].slug} row={row} studies={studies} />)}
      </Rows>
      {sheet.length > 0 && <Sheet>{sheet.map((s) => <Study key={s.slug} study={s} size="small" />)}</Sheet>}
      {children}
    </section>
  )
}

// Route-activity contract: `active` defaults to true, so the ordinary remounted
// page is unchanged. A retained route boundary may keep a gallery page mounted
// and pass `active={false}` while another route is shown: every artwork stops
// (zero frames), observers disconnect, resize/theme reactions are deferred and
// suspended artwork is handed to the bounded retention pool. Re-activating
// revalidates dimensions, keeps existing frames and resumes visible artwork.
// Remounting (the current _app behaviour) restores retained artwork by key.
export function CraftGallery({ active = true, children }: { active?: boolean; children: ReactNode }) {
  const trackerRef = useRef<Tracker | null>(null)
  const getTracker = useCallback(() => (trackerRef.current ??= createViewportTracker()), [])

  useClientLayoutEffect(() => { getTracker().setEnabled(active) }, [getTracker, active])
  useEffect(() => () => { trackerRef.current?.disconnect(); trackerRef.current = null }, [])

  return <GalleryContext.Provider value={{ getTracker, active }}>{children}</GalleryContext.Provider>
}
