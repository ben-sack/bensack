import dynamic from 'next/dynamic'
import { useLayoutEffect, useRef } from 'react'
import { resume } from '../lib/data'
import { makeBrush } from '../lib/world/environment-transition.mjs'
import styles from './WorkExperience.module.css'

const WorkClimb = dynamic(() => import('./WorkClimb'), { ssr: false })

// Work lists the newest roles first. Combine promotions on one rule.
const companies = Array.from(new Set(resume.work.map(job => job.company))).slice(0, 3)
const experience = companies.map(company => {
  const jobs = resume.work.filter(job => job.company === company)
  return { company, start: jobs[jobs.length - 1].start, end: jobs[0].end }
})

export default function WorkExperience({ open }: { open: boolean }) {
  const page = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    if (!open || !page.current) return
    // Use the gaps in Home's grain tile as a light dusting of graphite.
    const brush = makeBrush(() => document.createElement('canvas'))
    const g = brush.getContext('2d')
    g.globalCompositeOperation = 'source-out'
    g.fillStyle = '#54422b'
    g.fillRect(0, 0, brush.width, brush.height)
    page.current.style.setProperty('--grain', `url(${brush.toDataURL()})`)
    brush.width = brush.height = 0
  }, [open])
  return <span className={styles.page} ref={page}>
    <span className={styles.label}>Experience</span>
    <span className={styles.rows}>
      {experience.map(({ company, start, end }, i) =>
        <span className={styles.job} key={company}>
          <span className={styles.company}>{company}</span>
          <span className={styles.rule}>{open && i === 0 && <WorkClimb />}</span>
          <span className={styles.dates}>{start} – {end}</span>
        </span>
      )}
    </span>
  </span>
}
