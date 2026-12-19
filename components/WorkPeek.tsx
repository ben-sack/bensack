import { Fragment } from 'react'
import { resume } from '../lib/data'
import { slugify } from '../lib/utils'
import graphite from '../public/sprite-world/graphite/manifest.json'
import Box from './Box'
import Text from './Text'
import s from './WorkPeek.module.css'

// One approved frame, positioned by its feet on the same rule as the Work
// entrance. The entire document is scaled only after this native placement.
const stand = graphite.frames.stand
// A Work platform contacts the bottom edge of its 1px rule.
const scale = 56 / graphite.nominalStandingHeight
const figure = <span className={s.figure} style={{
  width: stand.w, height: stand.h, left: `calc(50% - ${stand.anchor.x * scale}px)`,
  top: 1 - stand.anchor.y * scale, transform: `scale(${scale})`,
  backgroundPosition: `${-stand.x}px ${-stand.y}px`,
}} />

function column(label: string, items: { label: string }[]) {
  return <Box as="span" css={{ flex: 1 }}>
    <span className={s.label}>{label}</span>
    <Box as="span" css={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {items.map(item => <Text as="span" key={item.label} size="13" color="gray11"
        css={{ lineHeight: '20px' }}>{item.label}</Text>)}
    </Box>
  </Box>
}

// A noninteractive excerpt of pages/work. Reuse its data, type and spacing
// without mounting the route, its links, shuffle timers or DocumentWorld.
export default function WorkPeek() {
  return <span className={s.window}>
    <span className={s.page}>
      <span className={s.down}>
        <span className={s.scroll}>
          <Box as="span" className={s.contacts} css={{ display: 'flex', gap: '$2', ai: 'center' }}>
            <span>{resume.contact.email}</span>
            {['GitHub', 'LinkedIn', 'X / Twitter'].map(label =>
              <Fragment key={label}>
                <Text as="span" size="13" css={{ color: '$gray7' }}>·</Text>
                <span>{label}</span>
              </Fragment>
            )}
          </Box>
          <span className={s.label}>Experience</span>
          <Box as="span" className={s.jobs} css={{ display: 'flex', flexDirection: 'column', gap: '$3' }}>
            {resume.work.map(({ company, title, start, end }) =>
              <Box as="span" key={company + start} css={{ display: 'flex', ai: 'baseline', gap: 8 }}>
                <span className={s.company}>{company}</span>
                <span>{title}</span>
                <span className={s.rule}>{end === 'Current' && figure}</span>
                <span className={s.dates}>{start} – {end}</span>
              </Box>
            )}
          </Box>
          <Box as="span" css={{ display: 'flex', gap: '$4', alignItems: 'flex-start' }}>
            {column('Currently', resume.currently)}
            {column('Previously', resume.previously)}
          </Box>
          <span className={s.projects}>
            <span className={s.label}>Projects</span>
            <Box as="span" css={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '$3' }}>
              {resume.projects.slice(0, 2).map(project =>
                <span className={s.project} key={project.title}>
                  <span className={project.title === 'Fig' ? s.fig : undefined}>
                    <span className={s.photo} style={{ backgroundImage:
                      `url(/work/${slugify(project.title)}.${project.title === 'Fig' ? 'png' : 'jpg'})` }} />
                  </span>
                  <span className={s.company}>{project.title}</span>
                </span>
              )}
            </Box>
          </span>
        </span>
      </span>
    </span>
  </span>
}
