import Link from 'next/link'
import { styled } from '../stitches.config'
import type { CreativeExhibit } from '../lib/exhibits'

// Presentation shared by Craft's exhibit shelves and the playground directory.
// Previews are static captures (no runtime starts here); the title is the one
// keyboard link, and the preview repeats it for pointers only.

const linkStyle = {
  color: '$gray11',
  textDecoration: 'none',
  borderRadius: 2,
  transition: 'color 150ms ease',
  '&:hover, &:focus-visible': { color: '$gray12' },
  '&:focus-visible': { outline: '1px solid $gray9', outlineOffset: 3 },
}

const Index = styled('nav', {
  display: 'flex',
  flexWrap: 'wrap',
  ai: 'baseline',
  gap: '0 8px',
  mt: 6,
  fontFamily: '$body',
  fontSize: 13,
  lineHeight: '24px',
  color: '$gray8',
  '& a': linkStyle,
  '& a[data-playground]': { color: '$gray11', '&:hover, &:focus-visible': { color: '$gray12' } },
  '[data-item]': { display: 'inline-flex', ai: 'baseline', gap: 8, whiteSpace: 'nowrap' },
  // Comfortable touch targets without changing the line's rhythm.
  '@mobile': { '& a': { display: 'inline-block', py: 6, my: -6 } },
})

export function IndexLine({ items, playground }: { items: { href: string; label: string }[]; playground: string }) {
  return (
    <Index aria-label="Craft contents">
      {/* Each separator travels with the item after it, so a wrapped line
          never ends on a dangling dot. */}
      {items.map((item, i) => (
        <span key={item.href} data-item="">
          {i > 0 && <span aria-hidden="true">·</span>}
          <a href={item.href}>{item.label}</a>
        </span>
      ))}
      <span data-item=""><span aria-hidden="true">·</span><Link href={playground} prefetch={false} data-playground="">playground <span aria-hidden="true">→</span></Link></span>
    </Index>
  )
}

const Entry = styled('article', {
  display: 'grid',
  gridTemplateColumns: '2fr 1fr',
  columnGap: '$3',
  ai: 'end',
  variants: {
    flip: { true: { gridTemplateColumns: '1fr 2fr', '> :first-child': { order: 2 } } },
  },
  '@mobile': { gridTemplateColumns: '1fr', rowGap: 10, '> :first-child': { order: 0 } },
})

export const PreviewFrame = styled('a', {
  display: 'block',
  position: 'relative',
  aspectRatio: '16 / 10',
  width: '100%',
  overflow: 'hidden',
  borderRadius: 2,
  background: '$gray2',
  // Captures sit on the same tone as the study frames (their light ground
  // multiplies into it); the files themselves are untouched.
  '& img': { display: 'block', width: '100%', height: '100%', objectFit: 'cover', mixBlendMode: 'multiply', transition: 'opacity 200ms ease' },
  '&:hover img': { opacity: 0.92 },
})

export const EntryText = styled('div', {
  display: 'flex',
  fd: 'column',
  gap: 4,
  minWidth: 0,
  fontFamily: '$body',
  '& a': { ...linkStyle, fontSize: 13, lineHeight: '20px', display: 'inline-flex', gap: 6, ai: 'baseline' },
  '& a:hover [data-open], & a:focus-visible [data-open]': { color: '$gray11', transform: 'translateX(2px)' },
  '[data-open]': { color: '$gray8', fontSize: 12, transition: 'color 150ms ease, transform 150ms ease' },
  '[data-number]': { fontFamily: '$mono', fontSize: 11, color: '$gray9', letterSpacing: '0.02em' },
  '[data-slash]': { color: '$gray7' },
  '& p': { fontSize: 13, lineHeight: '20px', color: '$gray9', margin: 0, maxWidth: 260 },
})

export function ExhibitPreview({ exhibit, eager = false }: { exhibit: CreativeExhibit; eager?: boolean }) {
  const { preview } = exhibit
  return (
    <PreviewFrame as={Link} href={exhibit.href} prefetch={false} tabIndex={-1} aria-hidden="true" data-exhibit-preview="">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={preview.src} alt="" width={preview.width} height={preview.height} loading={eager ? 'eager' : 'lazy'} decoding="async" />
    </PreviewFrame>
  )
}

export function ExhibitLink({ exhibit, number }: { exhibit: CreativeExhibit; number?: string }) {
  return (
    <Link href={exhibit.href} prefetch={false} aria-describedby={`exhibit-${exhibit.id}-note`}>
      {number && <><span data-number="">{number}</span><span data-slash="" aria-hidden="true">/</span></>}
      <span>{exhibit.title.toLowerCase()}</span>
      <span data-open="" aria-hidden="true">→</span>
    </Link>
  )
}

export function ExhibitEntry({ exhibit, flip = false, number }: { exhibit: CreativeExhibit; flip?: boolean; number?: string }) {
  return (
    <Entry flip={flip} data-craft-exhibit={exhibit.id}>
      <div><ExhibitPreview exhibit={exhibit} /></div>
      <EntryText>
        <ExhibitLink exhibit={exhibit} number={number} />
        <p id={`exhibit-${exhibit.id}-note`}>{exhibit.note}</p>
        <span className="vh">{exhibit.preview.alt}</span>
      </EntryText>
    </Entry>
  )
}

// Page chrome shared by the playground directory and its document exhibits.
export const Back = styled('nav', {
  mb: 28,
  fontFamily: '$body',
  fontSize: 13,
  lineHeight: '20px',
  '& a': {
    color: '$gray10', textDecoration: 'none', borderRadius: 2, transition: 'color 150ms ease',
    '&:hover, &:focus-visible': { color: '$gray12' },
    '&:focus-visible': { outline: '1px solid $gray9', outlineOffset: 3 },
  },
  '@mobile': { mb: '$5', '& a': { display: 'inline-block', py: 10, my: -10 } },
})

export const Intro = styled('header', {
  mb: '$9',
  '& h1': { fontSize: 15, fontWeight: 500, lineHeight: '24px', color: '$gray12', fontFamily: '$body' },
  '& p': { fontSize: 14, lineHeight: '24px', color: '$gray11', fontFamily: '$body', maxWidth: 460 },
  '@mobile': { mb: '$7' },
})


// A quiet project introduction, shared by the landing and exhibit directory.
export const ProjectIntro = styled('header', {
  mb: '$5', fontFamily: '$body',
  '& h2': { fontSize: 15, fontWeight: 500, lineHeight: '24px', color: '$gray12', margin: 0 },
  '& p': { fontSize: 13, lineHeight: '22px', color: '$gray10', maxWidth: 460, margin: '6px 0 0' },
  '& a': { ...linkStyle, fontSize: 13, lineHeight: '32px', display: 'inline-block', '@mobile': { minHeight: 44, lineHeight: '44px' } },
})
