import { createContext, useCallback, useContext, useRef, useEffect, useLayoutEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import SEO from '../../components/SEO'
import { styled } from '../../stitches.config'
import { composeCraft, seedHex } from '../../lib/data'
import { composeShelves, PLAYGROUND_PATH } from '../../lib/exhibits'
import type { CraftRow, CraftStudy } from '../../lib/data'
import { ExhibitEntry, IndexLine } from '../../components/CraftExhibits'
import { createViewportTracker } from '../../lib/genart/viewport.mjs'

const GenArt = dynamic(() => import('../../components/GenArt'), { ssr: false })
// The actor is placed only after mount and measurement, so its shell (shared
// with Work) stays out of Craft's first-load bundle.
const DocumentWorld = dynamic(() => import('../../components/DocumentWorld'), { ssr: false })

// ─── Layout ─────────────────────────────────────────────────────────────────
// An editorial page in Work's 720 px column: a quiet introduction, then each
// collection as a hairline heading, composed rows and a sheet of smaller
// studies. Artwork keeps its intrinsic square composition; only the layout
// around it varies. Spacing uses the shared 8 px scale.
const Page = styled('div', {
  position: 'relative',
  pb: '$4',
})

const Intro = styled('header', {
  mb: '$9',
  '& h1': { fontSize: 15, fontWeight: 500, lineHeight: '24px', color: '$gray12', fontFamily: '$body' },
  '& p': { fontSize: 14, lineHeight: '24px', color: '$gray11', fontFamily: '$body' },
  '@mobile': { mb: '$7' },
})

// Mirrors a Work experience row: heading, hairline, annotation. The hairline is
// the sketchbook's one deliberate support surface (see DocumentWorld).
const CollectionHeading = styled('div', {
  display: 'flex',
  ai: 'baseline',
  gap: 8,
  mb: '$4',
  '& h2': { fontSize: 14, fontWeight: 500, color: '$gray12', fontFamily: '$body', flexShrink: 0 },
  '[data-count]': { fontSize: 13, color: '$gray9', fontFamily: '$body', whiteSpace: 'nowrap', flexShrink: 0 },
  '@mobile': { mb: '$3' },
})

const Hairline = styled('span', {
  flex: 1,
  display: 'block',
  borderBottom: '1px solid $gray5',
  mb: 3,
})

const Rows = styled('div', {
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

// Exhibit shelves follow the studies with the same rhythm between sections.
const Shelf = styled('section', {
  mt: '$11',
  scrollMarginTop: 48,
  '@mobile': { mt: '$9' },
})

// One closing line: the playground, for visitors who reach the end.
const Closing = styled('p', {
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
  '@mobile': { mt: '$9' },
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

// ─── Page ─────────────────────────────────────────────────────────────────────
// Route-activity contract: `active` defaults to true, so the ordinary remounted
// page is unchanged. A retained route boundary may keep this page mounted and
// pass `active={false}` while another route is shown: every artwork stops
// (zero frames), observers disconnect, resize/theme reactions are deferred and
// suspended artwork is handed to the bounded retention pool. Re-activating
// revalidates dimensions, keeps existing frames and resumes visible artwork.
// Remounting (the current _app behaviour) restores retained artwork by key.
const collections = composeCraft()
const shelves = composeShelves()

// A quiet table of contents: the breadth of Craft is visible before the first
// study, without moving the approved gallery. Anchors, then the playground.
const INDEX = [
  ...collections.map(({ collection }) => ({ href: `#craft-${collection.id}`, label: collection.id === 'generative' ? 'studies' : collection.id })),
  ...shelves.map(({ shelf }) => ({ href: `#craft-${shelf.id}`, label: shelf.id === 'world-building' ? 'worlds' : shelf.id })),
]

export interface CraftPageProps { active?: boolean }

export default function Craft({ active = true }: CraftPageProps) {
  const trackerRef = useRef<Tracker | null>(null)
  const pageRef = useRef<HTMLDivElement>(null)
  const getTracker = useCallback(() => (trackerRef.current ??= createViewportTracker()), [])
  // The page has no reveal: the measured hairline is settled once mounted.
  const [settled, setSettled] = useState(false)

  useClientLayoutEffect(() => { getTracker().setEnabled(active) }, [getTracker, active])
  useEffect(() => () => { trackerRef.current?.disconnect(); trackerRef.current = null }, [])
  useEffect(() => { setSettled(true) }, [])

  return (
    <GalleryContext.Provider value={{ getTracker, active }}>
      <SEO title="Craft" description="Experiments in code, motion and form." />
      <Page ref={pageRef} data-craft-gallery="">
        <Intro>
          <h1>Craft</h1>
          <p>Experiments in code, motion and form.</p>
          <IndexLine items={INDEX} playground={PLAYGROUND_PATH} />
        </Intro>
        {collections.map(({ collection, rows, sheet, count }) => (
          <section key={collection.id} aria-labelledby={`craft-${collection.id}`} data-collection={collection.id}>
            <CollectionHeading>
              <h2 id={`craft-${collection.id}`}>{collection.title}</h2>
              <Hairline data-platform="craft" data-world-support-id={`craft-${collection.id}`} data-world-settled={settled ? 'true' : 'false'} aria-hidden="true" />
              <span data-count="">{count} studies</span>
            </CollectionHeading>
            <Rows>
              {rows.map(({ row, studies }) => <ComposedRow key={studies[0].slug} row={row} studies={studies} />)}
            </Rows>
            {sheet.length > 0 && <Sheet>{sheet.map((s) => <Study key={s.slug} study={s} size="small" />)}</Sheet>}
          </section>
        ))}
        {/* Interactive work: hairline headings like the studies, but not support
            surfaces. Ben keeps the one approved hairline near the top. */}
        {shelves.map(({ shelf, exhibits }) => (
          <Shelf key={shelf.id} aria-labelledby={`craft-${shelf.id}-title`} data-collection={shelf.id} id={`craft-${shelf.id}`}>
            <CollectionHeading>
              <h2 id={`craft-${shelf.id}-title`}>{shelf.title}</h2>
              <Hairline aria-hidden="true" />
              <span data-count="">{exhibits.length === 1 ? 'interactive' : `${exhibits.length} pieces`}</span>
            </CollectionHeading>
            <Rows>{exhibits.map((e, i) => <ExhibitEntry key={e.id} exhibit={e} flip={i % 2 === 1} />)}</Rows>
          </Shelf>
        ))}
        <Closing>
          <Link href={PLAYGROUND_PATH} prefetch={false}>playground <span aria-hidden="true">→</span></Link>
          <span>A place to experiment with the things I’ve made.</span>
        </Closing>
        <DocumentWorld containerRef={pageRef} ready={settled} variant="craft" active={active} />
      </Page>
    </GalleryContext.Provider>
  )
}
