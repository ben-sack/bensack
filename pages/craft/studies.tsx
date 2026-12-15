import Link from 'next/link'
import SEO from '../../components/SEO'
import { Back, Intro } from '../../components/CraftExhibits'
import { CraftGallery, GalleryCollection, Hairline } from '../../components/CraftGallery'
import { composeCraft } from '../../lib/data'

// The original approved composition, not a second gallery implementation.
// The document actor stays on Craft's original support, not this collection.
export default function Studies() {
  return <CraftGallery>
    <SEO title="Studies" description="Eighteen generative studies, each grown from its own seed." />
    <div data-craft-gallery="" data-studies-collection="">
      <Back aria-label="Breadcrumb"><Link href="/craft">← craft</Link></Back>
      <Intro><h1>Studies</h1><p>Eighteen generative studies, each grown from its own seed.</p></Intro>
      {composeCraft().map(c => <GalleryCollection key={c.collection.id} composed={c} hairline={<Hairline aria-hidden="true" />} />)}
    </div>
  </CraftGallery>
}
