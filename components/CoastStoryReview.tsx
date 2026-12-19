import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { resume } from '../lib/data'
import { exhibit } from '../lib/exhibits'
import type { Story } from './CoastControls'
import styles from './CoastStoryReview.module.css'

function titleCase(text: string) {
  return text.replace(/(^|[ -])([a-z]+)/g, (_, space, word) =>
    space + (space && /^(a|and|on|from|to)$/.test(word) ? word : word[0].toUpperCase() + word.slice(1)))
}

function Details({ item }: { item: Story }) {
  const jobs = resume.work.filter(job => job.company === item.title || job.company.startsWith(item.title + ' '))
  const project = resume.projects.find(p => p.title === (item.art === 'streaming' ? 'Fig' : item.title))
  const company = resume.currently.find(entry => entry.label.toLowerCase().includes(item.title.toLowerCase()))
  const study = item.art === 'departure' ? exhibit('between-worlds') : undefined
  const href = study?.href ?? project?.href ?? company?.href
  const roles = jobs.length ? jobs.map(job => ({
    title: job.title, date: job.start + '–' + job.end, highlights: job.highlights?.map(titleCase) ?? [],
  })) : [{ title: item.role, date: item.date, highlights: item.more.split(' · ') }]

  return <>
    {roles.map(({ title, date, highlights }, index) => (
      <section key={title} className={styles.role}>
        <div id={index === 0 ? 'panel-role' : undefined}>
          <small>{date}</small>
          <strong>{title}</strong>
        </div>
        <ul>{highlights.map(text => <li key={text}>{text}</li>)}</ul>
      </section>
    ))}
    {project && <p className={styles.stack}>{project.title} · {project.stack.join(' / ')}</p>}
    {study && <img className={styles.preview} src={study.preview.src} alt={study.preview.alt} />}
    <footer className={styles.links}>
      {href && <a href={href} target="_blank" rel="noopener noreferrer">
        {study ? 'Visit ' + study.title : 'Visit ' + item.title}<span aria-hidden="true">↗</span>
      </a>}
      <a href="/work">View Work History <span aria-hidden="true">↗</span></a>
    </footer>
  </>
}

export type CardReview = {
  expanded: boolean
  collapse: () => void
  action: ReactNode
  details: ReactNode
}

// Same mounted card and same logical open edge throughout. Only the expanded
// layout enters the top layer, leaving the tour controls usable otherwise.
export function StoryReview({ item, active, pause, children }: {
  item: Story; active: boolean; pause: () => void; children: (review: CardReview) => ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const origin = useRef<DOMRect>()
  const [expanded, setExpanded] = useState(false)
  const entry = useId()
  const [wide] = useState(() => matchMedia('(min-width: 761px) and (min-height: 481px), (min-width: 961px)'))
  const layout = () => wide.matches && new URLSearchParams(location.search).get('card') !== 'full' ? 'side' : 'full'
  const [variant, setVariant] = useState(layout)

  useEffect(() => {
    const resize = () => setVariant(layout())
    wide.addEventListener('change', resize)
    return () => wide.removeEventListener('change', resize)
  }, [wide])

  function expand() {
    if (!active || expanded) return
    // Preserve Home's live __explore ticket so Back consumes just this level.
    origin.current = dialog.current?.querySelector('aside')?.getBoundingClientRect()
    history.pushState({ ...history.state, __story: entry }, '')
    pause()
    setExpanded(true)
  }
  function collapse() {
    if (history.state?.__story === entry) history.back()
    else setExpanded(false)
  }
  useEffect(() => {
    if (!active) return
    const pop = () => {
      const forward = history.state?.__story === entry
      if (forward) pause()
      setExpanded(forward)
    }
    window.addEventListener('popstate', pop)
    return () => window.removeEventListener('popstate', pop)
  }, [active, entry, pause])

  useLayoutEffect(() => {
    const shell = dialog.current!
    if (!expanded) {
      if (!shell.matches(':modal')) return
      shell.close()
      shell.show()
      trigger.current?.focus({ preventScroll: true })
      return
    }
    shell.close()
    shell.showModal()
    shell.querySelector('button')?.focus({ preventScroll: true })
    const card = shell.querySelector('aside')!
    const from = origin.current, to = card.getBoundingClientRect()
    const fade = !from || matchMedia('(prefers-reduced-motion: reduce)').matches
    // Keep the sign's aspect ratio as it grows out from the floating card.
    const start = fade ? { opacity: 0 } : {
      opacity: .85,
      transform: `translate(${from.x - to.x + (from.width - to.width) / 2}px, ${from.y - to.y + (from.height - to.height) / 2}px)
        scale(${Math.min(from.width / to.width, from.height / to.height)})`,
    }
    const animation = card.animate([start, { opacity: 1, transform: 'none' }],
      { duration: fade ? 100 : 245, easing: 'cubic-bezier(.18,.78,.23,1)' })
    return () => animation.cancel()
  }, [expanded])

  return (
    <dialog ref={dialog} open role={expanded ? 'dialog' : 'presentation'}
      aria-labelledby={expanded ? 'panel-title' : undefined} aria-modal={expanded || undefined}
      className={styles.review} data-layout={variant}
      onCancel={event => { event.preventDefault(); if (expanded) collapse() }}
      onKeyDown={event => {
        if (!expanded) return
        event.stopPropagation()
        if (event.key === 'Escape') {
          event.preventDefault()
          if (!event.repeat) collapse()
        }
        if (event.key !== 'Tab') return
        const controls = event.currentTarget.querySelectorAll<HTMLElement>('button, a[href]')
        const first = controls[0], last = controls[controls.length - 1]
        if (document.activeElement === (event.shiftKey ? first : last)) {
          event.preventDefault()
          ;(event.shiftKey ? last : first).focus()
        }
      }}>
      {children({
        expanded, collapse,
        action: <button ref={trigger} className={styles.more} type="button" disabled={!active}
          aria-haspopup="dialog" onClick={expand}>More Info <span aria-hidden="true">＋</span></button>,
        details: expanded ? <Details item={item} /> : null,
      })}
    </dialog>
  )
}
