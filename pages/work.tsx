import { useContext, useEffect, useRef, useState } from 'react'
import { motion, useInView, AnimatePresence } from 'framer-motion'
import type { GetStaticProps } from 'next'
import { useSiteTheme } from '../lib/useSiteTheme'
import SEO from '../components/SEO'
import DocumentWorld, { settledSurface } from '../components/DocumentWorld'
import Box from '../components/Box'
import Text from '../components/Text'
import { styled } from '../stitches.config'
import { resume } from '../lib/data'
import { shuffleLetters } from '../lib/utils'
import { WorkActive, WorkEstablished, workSession } from '../lib/work-lifecycle'

// Work owns cancellation of its transient text work. On leave, complete the
// document once (including sections not scrolled into view), never in storage.
function useWorkShuffle(ref: React.RefObject<HTMLElement>, enabled: boolean, delay: number, iterations: number) {
  const established = useContext(WorkEstablished)
  useEffect(() => {
    if (established || !enabled) return
    let cancel: (() => void) | undefined
    const element = ref.current
    const original = element?.textContent
    const timer = setTimeout(() => {
      if (element) cancel = shuffleLetters(element, { iterations })
    }, delay)
    return () => {
      clearTimeout(timer); cancel?.()
      if (element && original !== undefined) element.textContent = original
    }
  }, [established, enabled, delay, iterations, ref])
}

function useWorkInView(ref: React.RefObject<HTMLElement>) {
  const established = useContext(WorkEstablished)
  const inactive = useRef<HTMLElement>(null)
  return useInView(established ? inactive : ref, { once: true })
}

// ─── Styles ────────────────────────────────────────────────────────────────
const SectionLabel = styled('p', {
  fontSize: 11,
  letterSpacing: '0.12em',
  textTransform: 'uppercase',
  color: '$gray9',
  fontFamily: '$body',
  mb: '$1',
  mt: '$4',
})

const Divider = styled('hr', {
  border: 0,
  height: 1,
  background: '$gray4',
  my: '$2',
})

// ─── Reveal line ───────────────────────────────────────────────────────────
// Single-line text that fades + slides in and scrambles into place.
// For linked items shuffleLetters targets the <a> directly so the DOM node
// is never flattened (applying it to a parent with child elements destroys them).
function RevealLine({ label, href, delay = 0 }: { label: string; href?: string; delay?: number }) {
  const established = useContext(WorkEstablished)
  const ref    = useRef<HTMLElement>(null)
  const isInView = useWorkInView(ref)
  useWorkShuffle(ref, isInView, delay * 1000 + 40, 5)

  return (
    <motion.div
      initial={established ? false : { opacity: 0, y: 4 }}
      animate={established ? { opacity: 1, y: 0 } : undefined}
      whileInView={established ? undefined : { opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.2, delay, ease: 'easeOut' }}
    >
      <Text size="13" color="gray11" css={{ lineHeight: '20px' }}>
        {href ? (
          <a
            ref={ref as React.Ref<HTMLAnchorElement>}
            href={href} target="_blank" rel="noopener noreferrer"
            style={{ color: 'inherit', transition: 'color 150ms ease' }}
            onMouseEnter={(e) => (e.currentTarget.style.color = 'var(--colors-gray12)')}
            onMouseLeave={(e) => (e.currentTarget.style.color = '')}
          >{label}</a>
        ) : (
          <span ref={ref as React.Ref<HTMLSpanElement>}>{label}</span>
        )}
      </Text>
    </motion.div>
  )
}

// ─── Animated section label ────────────────────────────────────────────────
// Shuffles text into place when it enters the viewport.
function AnimatedLabel({ children, delay = 0, 'data-platform': dataPlatform }: {
  children: React.ReactNode
  delay?: number
  'data-platform'?: string
}) {
  const established = useContext(WorkEstablished)
  const ref      = useRef<HTMLParagraphElement>(null)
  const isInView = useWorkInView(ref)
  useWorkShuffle(ref, isInView, delay * 1000, 10)

  return (
    <motion.div
      data-platform={dataPlatform}
      initial={established ? false : { opacity: 0 }}
      animate={established ? { opacity: 1 } : undefined}
      whileInView={established ? undefined : { opacity: 1 }}
      viewport={{ once: true }}
      transition={{ duration: 0.15, delay }}
    >
      <SectionLabel ref={ref as React.Ref<HTMLParagraphElement>}>{children}</SectionLabel>
    </motion.div>
  )
}

// ─── Work entry ────────────────────────────────────────────────────────────
interface WorkEntryProps {
  company: string
  title: string
  start: string
  end: string
  delay?: number
}

// Stable semantic surface identity derived from the Experience entry.
const surfaceId = (company: string, start: string) => `${company.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${start}`

function WorkEntry({ company, title, start, end, delay = 0 }: WorkEntryProps) {
  const established = useContext(WorkEstablished)
  const dividerRef = useRef<HTMLSpanElement>(null)
  const companyRef = useRef<HTMLSpanElement>(null)
  const titleRef   = useRef<HTMLSpanElement>(null)
  const dateRef    = useRef<HTMLSpanElement>(null)

  // Fire shuffle timed with the staggered reveal so text scrambles as it appears
  useWorkShuffle(companyRef, true, delay * 1000 + 40, 6)
  useWorkShuffle(titleRef, true, delay * 1000 + 40, 6)
  useWorkShuffle(dateRef, true, delay * 1000 + 500, 6)

  return (
    <motion.div
      initial={established ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, delay, ease: 'easeOut' }}
    >
      <Box css={{ display: 'flex', ai: 'baseline', gap: 8 }}>
        <span ref={companyRef} style={{ fontSize: 14, fontWeight: 500, color: 'var(--colors-gray12)', fontFamily: 'var(--fonts-body)', flexShrink: 0 }}>{company}</span>
        {/* Compact Work terrain: the settled title text is a support surface.
            Attributes only; shuffleLetters keeps rewriting this span's text node. */}
        <span ref={titleRef} data-world-surface="title" data-world-surface-id={surfaceId(company, start)} data-world-text={title}
          data-world-perch={end === 'Current' ? 'primary' : undefined} style={{ fontSize: 13, color: 'var(--colors-gray11)', fontFamily: 'var(--fonts-body)', flexShrink: 0 }}>{title}</span>
        <motion.span
          ref={dividerRef}
          data-platform="work"
          data-world-support-id={surfaceId(company, start)}
          data-world-settled={established ? 'true' : 'false'}
          onAnimationComplete={() => settledSurface(dividerRef.current)}
          initial={established ? false : { scaleX: 0 }}
          animate={{ scaleX: 1 }}
          transition={{ duration: 0.6, ease: 'easeOut', delay: delay + 0.35 }}
          style={{ flex: 1, display: 'block', borderBottom: '1px solid var(--colors-gray5)', marginBottom: 3, transformOrigin: 'left' }}
        />
        <motion.span
          initial={established ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.15, delay: delay + 0.5 }}
          style={{ flexShrink: 0 }}
        >
          <span ref={dateRef} style={{ fontSize: 13, color: 'var(--colors-gray9)', fontFamily: 'var(--fonts-body)', whiteSpace: 'nowrap' }}>{start} – {end}</span>
        </motion.span>
      </Box>
    </motion.div>
  )
}

// ─── Project card ──────────────────────────────────────────────────────────
interface ProjectCardProps {
  title: string
  description: string
  stack: string[]
  href?: string
  ogImage?: string | null
  index?: number
}

function ProjectCard({ title, description, stack, href, ogImage, index = 0 }: ProjectCardProps) {
  const established = useContext(WorkEstablished)
  const surfaceRef = useRef<HTMLAnchorElement & HTMLDivElement>(null)
  const siteTheme = useSiteTheme()
  const isFig = title === 'Fig'
  const darkMode = siteTheme === 'dark'
  const motionProps = {
    initial: established ? false as const : { opacity: 0, y: 12 },
    animate: established ? { opacity: 1, y: 0 } : undefined,
    whileInView: established ? undefined : { opacity: 1, y: 0 },
    viewport:   { once: true },
    transition: { duration: 0.25, delay: index * 0.07 },
  }
  const platAttr = {
    ref: surfaceRef,
    'data-platform': 'project',
    'data-world-settled': established ? 'true' : 'false',
    onAnimationStart: () => settledSurface(surfaceRef.current, false),
    onAnimationComplete: () => settledSurface(surfaceRef.current),
  }

  const inner = (
    <>
      {ogImage && (
        <div style={{
          marginBottom: 10,
          borderRadius: 4,
          overflow: 'hidden',
          background: 'var(--colors-gray3)',
          lineHeight: 0,
          position: 'relative',
        }}>
          <img
            src={ogImage}
            alt={title}
            loading="lazy"
            style={{
              width: '100%',
              height: 96,
              objectFit: 'cover',
              display: 'block',
              filter: isFig ? 'saturate(0.82) contrast(0.9) brightness(1.05)' : undefined,
              opacity: isFig ? 0.94 : 1,
              transition: 'filter 180ms ease, opacity 180ms ease',
            }}
            onError={(e) => { (e.currentTarget.parentElement as HTMLElement).style.display = 'none' }}
          />
          {isFig && (
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                inset: 0,
                background: darkMode
                  ? 'linear-gradient(180deg, rgba(255,255,255,0.08) 0%, rgba(255,255,255,0.03) 100%)'
                  : 'linear-gradient(180deg, rgba(247,244,238,0.18) 0%, rgba(247,244,238,0.06) 100%)',
                pointerEvents: 'none',
              }}
            />
          )}
        </div>
      )}
      <span style={{ fontSize: 14, fontWeight: 500, color: 'var(--colors-gray12)', fontFamily: 'var(--fonts-body)', display: 'block' }}>
        {title}
      </span>
      <span style={{ fontSize: 13, color: 'var(--colors-gray10)', fontFamily: 'var(--fonts-body)', display: 'block', marginTop: 3, lineHeight: '20px' }}>
        {description}
      </span>
      <div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: '3px 10px' }}>
        {stack.map(s => (
          <span key={s} style={{ fontSize: 11, fontFamily: 'var(--fonts-mono)', color: 'var(--colors-gray8)' }}>
            {s.toLowerCase()}
          </span>
        ))}
      </div>
    </>
  )

  if (href) {
    return (
      <motion.a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        {...platAttr}
        {...motionProps}
        whileHover={{ y: -2 }}
        style={{
          display: 'block',
          textDecoration: 'none',
          color: 'inherit',
          borderTop: '1px solid var(--colors-gray4)',
          paddingTop: 12,
        }}
      >
        {inner}
      </motion.a>
    )
  }

  return (
    <motion.div
      {...platAttr}
      {...motionProps}
      style={{ borderTop: '1px solid var(--colors-gray4)', paddingTop: 12 }}
    >
      {inner}
    </motion.div>
  )
}

// ─── Skill group ──────────────────────────────────────────────────────────
const SKILL_GROUPS = [
  { label: 'data',      skills: ['Python', 'SQL', 'Spark', 'Structured Streaming', 'Airflow', 'Kafka'] },
  { label: 'platforms', skills: ['Databricks', 'Snowflake', 'AWS', 'MLflow', 'Feature Stores'] },
  { label: 'infra',     skills: ['Docker', 'Terraform', 'CI/CD'] },
  { label: 'frontend',  skills: ['JavaScript', 'Go'] },
]

function SkillGroup({ label, skills, index = 0 }: { label: string; skills: string[]; index?: number }) {
  const established = useContext(WorkEstablished)
  return (
    <motion.div
      initial={established ? false : { opacity: 0 }}
      animate={established ? { opacity: 1 } : undefined}
      whileInView={established ? undefined : { opacity: 1 }}
      viewport={{ once: true }}
      transition={{ duration: 0.4, delay: index * 0.08 }}
      style={{ display: 'flex', gap: 12, alignItems: 'baseline', marginBottom: 10 }}
    >
      <span style={{
        fontSize: 11,
        letterSpacing: '0.08em',
        textTransform: 'uppercase',
        color: 'var(--colors-gray8)',
        fontFamily: 'var(--fonts-body)',
        minWidth: 72,
        flexShrink: 0,
      }}>
        {label}
      </span>
      <span style={{
        fontSize: 13,
        color: 'var(--colors-gray10)',
        fontFamily: 'var(--fonts-body)',
        lineHeight: '20px',
      }}>
        {skills.join(' · ')}
      </span>
    </motion.div>
  )
}

// ─── Page ──────────────────────────────────────────────────────────────────
interface Props {
  ogImages: Record<string, string | null>
}

export default function Resume({ ogImages = {} }: Props) {
  const active = useContext(WorkActive)
  const [established, setEstablished] = useState(workSession.established)
  if (!active && !established) {
    workSession.established = true
    setEstablished(true)
  }
  const contentRef      = useRef<HTMLDivElement>(null)
  const [worldReady, setWorldReady] = useState(workSession.established)
  // Gate the projects section until the work-entry text animations above finish.
  // Work entries stagger up to ~0.33s delay + 0.25s duration + ~0.2s shuffle = ~0.8s.
  // Waiting 900ms lets everything settle before projects appears.
  const [currentlyAnimDone,  setCurrentlyAnimDone]  = useState(established)
  const [textAnimDone,       setTextAnimDone]       = useState(established)
  const [skillsAnimDone,     setSkillsAnimDone]     = useState(established)
  const [educationAnimDone,  setEducationAnimDone]  = useState(established)
  useEffect(() => {
    if (established) {
      setCurrentlyAnimDone(true); setTextAnimDone(true); setSkillsAnimDone(true); setEducationAnimDone(true)
      setWorldReady(true)
      return
    }
    const t1 = setTimeout(() => setCurrentlyAnimDone(true),  650)
    const t2 = setTimeout(() => setTextAnimDone(true),       900)
    const t3 = setTimeout(() => setSkillsAnimDone(true),    1300)
    const t4 = setTimeout(() => setEducationAnimDone(true), 1700)
    return () => { clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); clearTimeout(t4) }
  }, [established])

  return (
    <WorkEstablished.Provider value={established}>
      {active && <SEO title="Work" description="Ben Sack — Engineer at Databricks. Building reliable systems and making complex things easier to run." />}
      <div ref={contentRef} style={{ position: 'relative', zIndex: 2 }}>
      <div key={String(established)}>

      {/* Links */}
      <motion.div
        initial={established ? false : { opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, delay: 0.04, ease: 'easeOut' }}
      >
        <Box css={{ mb: '$3', display: 'flex', gap: '$2', flexWrap: 'wrap', ai: 'center' }}>
          <a href={`mailto:${resume.contact.email}`} style={{ fontSize: 13, color: 'var(--colors-gray10)', fontFamily: 'var(--fonts-body)', transition: 'color 150ms ease' }}
            onMouseEnter={(e) => (e.currentTarget.style.color = 'var(--colors-gray12)')}
            onMouseLeave={(e) => (e.currentTarget.style.color = '')}>
            {resume.contact.email}
          </a>
          <Text size="13" css={{ color: '$gray7' }}>·</Text>
          <a href={resume.contact.github} target="_blank" rel="noopener noreferrer" style={{ fontSize: 13, color: 'var(--colors-gray10)', fontFamily: 'var(--fonts-body)', transition: 'color 150ms ease' }}
            onMouseEnter={(e) => (e.currentTarget.style.color = 'var(--colors-gray12)')}
            onMouseLeave={(e) => (e.currentTarget.style.color = '')}>
            GitHub
          </a>
          <Text size="13" css={{ color: '$gray7' }}>·</Text>
          <a href={resume.contact.linkedin} target="_blank" rel="noopener noreferrer" style={{ fontSize: 13, color: 'var(--colors-gray10)', fontFamily: 'var(--fonts-body)', transition: 'color 150ms ease' }}
            onMouseEnter={(e) => (e.currentTarget.style.color = 'var(--colors-gray12)')}
            onMouseLeave={(e) => (e.currentTarget.style.color = '')}>
            LinkedIn
          </a>
          <Text size="13" css={{ color: '$gray7' }}>·</Text>
          <a href={resume.contact.x} target="_blank" rel="noopener noreferrer" style={{ fontSize: 13, color: 'var(--colors-gray10)', fontFamily: 'var(--fonts-body)', transition: 'color 150ms ease' }}
            onMouseEnter={(e) => (e.currentTarget.style.color = 'var(--colors-gray12)')}
            onMouseLeave={(e) => (e.currentTarget.style.color = '')}>
            X / Twitter
          </a>
        </Box>
      </motion.div>

      {/* Work */}
      <AnimatedLabel delay={0.08}>Experience</AnimatedLabel>
      <Box css={{ display: 'flex', flexDirection: 'column', gap: '$3' }}>
        {resume.work.map((job, i) => (
          <WorkEntry key={`${job.company}-${job.start}`} {...job} delay={0.13 + i * 0.1} />
        ))}
      </Box>

      {/* Currently + Previously */}
      <AnimatePresence>
        {currentlyAnimDone && (
          <motion.div
            key="currently"
            initial={established ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, ease: 'easeOut' }}
          >
            <Box css={{ display: 'flex', gap: '$4', alignItems: 'flex-start', '@mobile': { flexDirection: 'column', gap: '$3' } }}>
              <Box css={{ flex: 1 }}>
                <AnimatedLabel>Currently</AnimatedLabel>
                <Box css={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {resume.currently.map((item, i) => (
                    <RevealLine key={item.label} label={item.label} href={item.href} delay={i * 0.07} />
                  ))}
                </Box>
              </Box>

              <Box css={{ flex: 1 }}>
                <AnimatedLabel>Previously</AnimatedLabel>
                <Box css={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {resume.previously.map((item, i) => (
                    <RevealLine key={item.label} label={item.label} href={item.href} delay={i * 0.06} />
                  ))}
                </Box>
              </Box>
            </Box>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Preserve the original project spacing and staggered entrance. */}
      <div style={{ position: 'relative', marginTop: 24, paddingTop: 72, overflow: 'hidden' }}>
        <AnimatePresence>
          {textAnimDone && (
            <motion.div
              key="projects"
              initial={established ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, ease: 'easeOut' }}
            >
              <AnimatedLabel data-platform="projects">Projects</AnimatedLabel>
              <Box css={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '$3',
                mt: '$1',
                '@mobile': { gridTemplateColumns: '1fr' },
              }}>
                {resume.projects.map((p, i) => (
                  <ProjectCard
                    key={p.title}
                    title={p.title}
                    description={p.description}
                    stack={p.stack}
                    href={p.href}
                    ogImage={ogImages[p.title] ?? null}
                    index={i}
                  />
                ))}
              </Box>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Skills */}
      <AnimatePresence>
        {skillsAnimDone && (
          <motion.div
            key="skills"
            initial={established ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, ease: 'easeOut' }}
          >
            <AnimatedLabel>Skills</AnimatedLabel>
            <Box css={{ mt: '$1' }}>
              {SKILL_GROUPS.map((g, i) => (
                <SkillGroup key={g.label} label={g.label} skills={g.skills} index={i} />
              ))}
            </Box>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Education */}
      <AnimatePresence>
        {educationAnimDone && (
          <motion.div
            key="education"
            onAnimationComplete={() => setWorldReady(true)}
            initial={established ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, ease: 'easeOut' }}
          >
            <AnimatedLabel>Education</AnimatedLabel>
            {resume.education.map((e, i) => (
              <motion.div
                key={e.school}
                initial={established ? false : { opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22, delay: i * 0.08, ease: 'easeOut' }}
              >
                <Box css={{ mb: '$1' }}>
                  <Text size="14" css={{ fontWeight: 500, color: '$gray12' }}>{e.school}</Text>
                  <Text size="13" color="gray11" css={{ lineHeight: '20px', mt: 3 }}>
                    {e.degree} · {e.minor} · {e.start}–{e.end}
                  </Text>
                </Box>
              </motion.div>
            ))}
          </motion.div>
        )}
      </AnimatePresence>

      <Box css={{ height: '$4' }} />
      </div>
      <DocumentWorld containerRef={contentRef} ready={worldReady} />
      </div>
    </WorkEstablished.Provider>
  )
}

// ─── Static props — project images served locally from /public/work ────────
// Previously these were scraped from each site's og:image at build time, which
// was fragile: remote URLs (esp. the signed LinkedIn one) expire and 404. The
// images are now downloaded, downscaled, and committed under /public/work so
// they render reliably and load fast. Re-run the download manually if a brand
// refreshes its artwork.
export const getStaticProps: GetStaticProps<Props> = async () => {
  const ogImages: Record<string, string | null> = {
    'Fig':               '/work/fig.png',
    'Bristol Studios':   '/work/bristol-studios.jpg',
    'Streets Ahead':     '/work/streets-ahead.jpg',
    'Literally Balling': '/work/literally-balling.jpg',
  }
  return { props: { ogImages } }
}
