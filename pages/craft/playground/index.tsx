import Link from 'next/link'
import SEO from '../../../components/SEO'
import { styled } from '../../../stitches.config'
import { exhibitGroups } from '../../../lib/exhibits'
import { ExhibitPreview, ExhibitLink, EntryText, Back, Intro, ProjectIntro } from '../../../components/CraftExhibits'

// The playground directory: Craft's rhythm, numbered editorial rows and one
// static preview per exhibit. Nothing interactive initializes here; choosing an
// exhibit loads only that exhibit's engine.

const List = styled('ol', {
  listStyle: 'none',
  margin: 0,
  padding: 0,
  display: 'flex',
  fd: 'column',
  gap: '$9',
  '@mobile': { gap: '$7' },
})

// The first exhibit leads at the full column width; the rest pair a smaller
// preview with its annotation, alternating sides like the study rows.
const Item = styled('li', {
  display: 'grid',
  gridTemplateColumns: '1fr 1fr',
  columnGap: '$4',
  ai: 'end',
  variants: {
    lead: { true: { gridTemplateColumns: '1fr', rowGap: 12 } },
    flip: { true: { '> :first-child': { order: 2 } } },
  },
  '@mobile': { gridTemplateColumns: '1fr', rowGap: 10, '> :first-child': { order: 0 } },
})

const Group = styled('section', { mt: '$9', scrollMarginTop: 32, '&:first-of-type': { mt: 0 } })

export default function Playground() {
  return (
    <>
      <SEO title="Playground" description="A place to experiment with the things Ben Sack has made: a Graphite world, a motion studio, Graphite Control, ASCII worlds, a generative lab, Graphite Garage and a tiny arcade." />
      <Back aria-label="Breadcrumb"><Link href="/craft">← craft</Link></Back>
      <Intro css={{ mb: '$5', '@mobile': { mb: '$4' } }}>
        <h1>Playground</h1>
        <p>Small worlds and studies to explore by hand.</p>
      </Intro>
      {exhibitGroups.map((group, groupIndex) => <Group key={group.id} id={group.id} aria-labelledby={`${group.id}-title`}>
        <ProjectIntro>
          <h2 id={`${group.id}-title`}>{group.title}</h2>
          <p>{group.note}</p>
        </ProjectIntro>
        <List>
        {group.exhibits.map((exhibit, i) => (
          <Item key={exhibit.id} lead={groupIndex === 0 && i === 0} flip={i > 0 && i % 2 === 0} data-playground-exhibit={exhibit.id}>
            <div><ExhibitPreview exhibit={exhibit} eager={groupIndex === 0 && i === 0} /></div>
            <EntryText>
              <ExhibitLink exhibit={exhibit} number={String(i + 1 + (groupIndex === 0 ? 0 : exhibitGroups[0].exhibits.length)).padStart(2, '0')} />
              <p id={`exhibit-${exhibit.id}-note`}>{exhibit.note}</p>
              <span className="vh">{exhibit.preview.alt}</span>
            </EntryText>
          </Item>
        ))}
        </List>
      </Group>)}
    </>
  )
}
