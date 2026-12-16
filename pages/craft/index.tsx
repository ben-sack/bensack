import { Fragment, useEffect, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import SEO from '../../components/SEO'
import { styled } from '../../stitches.config'
import { composeCraftSelection } from '../../lib/data'
import { composeShelves, PLAYGROUND_PATH } from '../../lib/exhibits'
import { ExhibitEntry, IndexLine, Intro, ProjectIntro } from '../../components/CraftExhibits'
import { CraftGallery, CollectionHeading, GalleryCollection, Hairline, Rows, QuietLine } from '../../components/CraftGallery'

const DocumentWorld = dynamic(() => import('../../components/DocumentWorld'), { ssr: false })
const Page = styled('div', { position: 'relative', pb: '$4' })
const Shelf = styled('section', { mt: '$11', scrollMarginTop: 48, '@mobile': { mt: '$9' } })
const shelves = composeShelves()
const INDEX = [
  { href: '#craft-generative', label: 'studies' },
  { href: '#craft-graphite', label: 'graphite' },
  { href: '#craft-experiments', label: 'experiments' },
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
          <p>Generative drawings and small worlds that come alive.</p>
          <IndexLine items={INDEX} playground={PLAYGROUND_PATH} />
        </Intro>
        <GalleryCollection composed={composeCraftSelection()} hairline={
          <Hairline data-platform="craft" data-world-support-id="craft-generative" data-world-settled={settled ? 'true' : 'false'} aria-hidden="true" />
        }>
          <QuietLine tight><Link href="/craft/studies" prefetch={false}>all 18 studies →</Link></QuietLine>
        </GalleryCollection>
        {shelves.map(({ shelf, exhibits }) => (
          <Fragment key={shelf.id}>
          {shelf.id === 'world-building' && <Shelf id="craft-graphite" aria-labelledby="graphite-title">
            <ProjectIntro>
              <h2 id="graphite-title">graphite.</h2>
              <p>An ongoing exploration of hand-drawn worlds, character movement and mechanical motion.</p>
              <Link href={`${PLAYGROUND_PATH}#graphite`} prefetch={false}>step inside →</Link>
            </ProjectIntro>
          </Shelf>}
          <Shelf css={shelf.id === 'world-building' ? { mt: '$5', '@mobile': { mt: '$4' } } : undefined} aria-labelledby={`craft-${shelf.id}-title`} data-collection={shelf.id} id={`craft-${shelf.id}`}>
            <CollectionHeading>
              <h2 id={`craft-${shelf.id}-title`}>{shelf.title}</h2>
              <Hairline aria-hidden="true" />
              <span data-count="">{exhibits.length === 1 ? 'interactive' : `${exhibits.length} pieces`}</span>
            </CollectionHeading>
            <Rows>{exhibits.map((e, i) => <ExhibitEntry key={e.id} exhibit={e} flip={i % 2 === 1} />)}</Rows>
          </Shelf>
          </Fragment>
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
