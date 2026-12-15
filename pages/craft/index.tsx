import { useEffect, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import SEO from '../../components/SEO'
import { styled } from '../../stitches.config'
import { composeCraftSelection } from '../../lib/data'
import { composeShelves, PLAYGROUND_PATH } from '../../lib/exhibits'
import { ExhibitEntry, IndexLine, Intro } from '../../components/CraftExhibits'
import { CraftGallery, CollectionHeading, GalleryCollection, Hairline, Rows, QuietLine } from '../../components/CraftGallery'

const DocumentWorld = dynamic(() => import('../../components/DocumentWorld'), { ssr: false })
const Page = styled('div', { position: 'relative', pb: '$4' })
const Shelf = styled('section', { mt: '$11', scrollMarginTop: 48, '@mobile': { mt: '$9' } })
const shelves = composeShelves()
const INDEX = [
  { href: '#craft-generative', label: 'studies' },
  ...shelves.map(({ shelf }) => ({ href: `#craft-${shelf.id}`, label: shelf.id === 'world-building' ? 'worlds' : shelf.id })),
]
export interface CraftPageProps { active?: boolean }

export default function Craft({ active = true }: CraftPageProps) {
  const pageRef = useRef<HTMLDivElement>(null)
  const [settled, setSettled] = useState(false)
  useEffect(() => { setSettled(true) }, [])
  return (
    <CraftGallery active={active}>
      <SEO title="Craft" description="Experiments in code, motion and form." />
      <Page ref={pageRef} data-craft-gallery="">
        <Intro>
          <h1>Craft</h1>
          <p>Experiments in code, motion and form.</p>
          <IndexLine items={INDEX} playground={PLAYGROUND_PATH} />
        </Intro>
        <GalleryCollection composed={composeCraftSelection()} hairline={
          <Hairline data-platform="craft" data-world-support-id="craft-generative" data-world-settled={settled ? 'true' : 'false'} aria-hidden="true" />
        }>
          <QuietLine tight><Link href="/craft/studies" prefetch={false}>all 18 studies →</Link></QuietLine>
        </GalleryCollection>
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
        <QuietLine>
          <Link href={PLAYGROUND_PATH} prefetch={false}>playground <span aria-hidden="true">→</span></Link>
          <span>A place to experiment with the things I’ve made.</span>
        </QuietLine>
        <DocumentWorld containerRef={pageRef} ready={settled} variant="craft" active={active} />
      </Page>
    </CraftGallery>
  )
}
