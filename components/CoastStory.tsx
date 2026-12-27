import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { resume } from '../lib/data'
import { exhibit } from '../lib/exhibits'
import panel from './CoastStory.module.css'

export type Story = {
  title: string; role: string; date: string; more: string; link: string
  art: string; mark: string
}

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
    title: job.title, date: job.start + '–' + job.end, highlights: job.highlights.map(titleCase),
  })) : [{ title: item.role, date: item.date, highlights: item.more ? item.more.split(' · ') : [] }]

  return <>
    {roles.map(({ title, date, highlights }, index) => (
      <section key={title} className={panel.role}>
        <div id={index === 0 ? 'panel-role' : undefined}>
          <small>{date}</small>
          <strong>{title}</strong>
        </div>
        {highlights.length > 0 && <ul>{highlights.map(text => <li key={text}>{text}</li>)}</ul>}
      </section>
    ))}
    {project && <p className={panel.stack}>{project.title} · {project.stack.join(' / ')}</p>}
    {study && <img className={panel.preview} src={study.preview.src} alt="A frame halfway between pencil drawing and 3D render." />}
    <footer className={panel.links}>
      {href && <a href={href} target="_blank" rel="noopener noreferrer">
        {study ? 'Visit ' + study.title : 'Visit ' + item.title}<span aria-hidden="true">↗</span>
      </a>}
      <a href="/work" target="_blank" rel="noopener noreferrer">View Work History <span aria-hidden="true">↗</span></a>
    </footer>
  </>
}

// Let a dismissed card finish its exit animation without keeping it interactive.
export function StoryCard({ story, step, close, pause }: {
  story?: Story; step?: string; close: () => void; pause: () => void
}) {
  const [last, setLast] = useState<{ story: Story; step?: string }>()
  useEffect(() => {
    if (story) setLast({ story, step })
  }, [story, step])
  const item = story ?? last?.story
  if (!item) return null
  return <Card key={item.art} item={item} active={!!story} badge={story ? step : last?.step}
    close={close} pause={pause} onExit={() => setLast(undefined)} />
}

// Expanding keeps the same card mounted and the same logical chime edge.
// Only the details view enters the top layer and makes the tour controls inert.
function Card({ item, active, badge, close, pause, onExit }: {
  item: Story; active: boolean; badge?: string; close: () => void; pause: () => void; onExit: () => void
}) {
  const button = useRef<HTMLButtonElement>(null)
  const card = useRef<HTMLElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const origin = useRef<DOMRect>()
  const [expanded, setExpanded] = useState(false)
  const entry = useId()

  useEffect(() => {
    if (active) button.current?.focus({ preventScroll: true })
  }, [active])

  function expand() {
    if (!active || expanded) return
    // Preserve Home's live __explore ticket so Back consumes just this level.
    origin.current = card.current?.getBoundingClientRect()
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
    button.current?.focus({ preventScroll: true })
    const face = card.current!
    const from = origin.current, to = face.getBoundingClientRect()
    const fade = !from || matchMedia('(prefers-reduced-motion: reduce)').matches
    // Keep the sign's aspect ratio as it grows out from the floating card.
    const start = fade ? { opacity: 0 } : {
      opacity: .85,
      transform: `translate(${from.x - to.x + (from.width - to.width) / 2}px, ${from.y - to.y + (from.height - to.height) / 2}px)
        scale(${Math.min(from.width / to.width, from.height / to.height)})`,
    }
    const animation = face.animate([start, { opacity: 1, transform: 'none' }],
      { duration: fade ? 100 : 245, easing: 'cubic-bezier(.18,.78,.23,1)' })
    return () => animation.cancel()
  }, [expanded])

  return (
    <dialog ref={dialog} open role={expanded ? 'dialog' : 'presentation'}
      aria-labelledby={expanded ? 'panel-title' : undefined} aria-modal={expanded || undefined}
      className={panel.dialog}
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
          const next = event.shiftKey ? last : first
          next.focus()
        }
      }}>
      <aside ref={card} className={panel.palette + ' ' + panel.story} data-art={item.art} data-exit={!active || undefined}
        role={active && !expanded ? 'dialog' : undefined} aria-hidden={!active || undefined}
        aria-labelledby="panel-title" aria-describedby="panel-role"
        onPointerMove={e => {
          if (expanded || e.pointerType !== 'mouse') return
          const box = e.currentTarget.getBoundingClientRect()
          const x = (e.clientX - box.left) / box.width - .5
          const y = (e.clientY - box.top) / box.height - .5
          e.currentTarget.style.setProperty('--turn', (x * 5).toFixed(1) + 'deg')
          e.currentTarget.style.setProperty('--pitch', (-y * 5).toFixed(1) + 'deg')
        }}
        onPointerLeave={e => {
          e.currentTarget.style.removeProperty('--turn')
          e.currentTarget.style.removeProperty('--pitch')
        }}>
        <div className={panel.pop} onAnimationEnd={e => {
          if (!active && e.target === e.currentTarget) onExit()
        }}>
          <div className={panel.tilt}>
            {badge && <span className={panel.badge} aria-hidden="true">{badge}</span>}
            <button ref={button} type="button" disabled={!active} aria-label={expanded ? 'Close Details' : 'Close'}
              onClick={expanded ? collapse : close}>
              <svg aria-hidden="true" viewBox="0 0 20 20" width="20" height="20">
                <path d="M4 4l12 12M16 4L4 16" stroke="currentColor" strokeWidth="2.75" />
              </svg>
            </button>
            <div className={panel.face}>
              <div className={panel.sign}>
                <img src={item.mark} alt="" />
              </div>
              <div className={panel.copy}>
                <div className={panel.details} data-details="">
                  <h2 id="panel-title">{item.title}</h2>
                  {expanded ? <Details item={item} /> : <>
                    <div id="panel-role">
                      <small>{item.date}</small>
                      <strong>{item.role}</strong>
                    </div>
                    {item.more && <ul>{item.more.split(' · ').map(text => (
                      <li key={text}>
                        <svg aria-hidden="true" viewBox="0 0 20 20" width="18" height="18">
                          <path d="M2 2h11l5 8-5 8H2l5-8z" stroke="currentColor" strokeWidth="2" />
                        </svg>
                        {text}
                      </li>
                    ))}</ul>}
                    <button ref={trigger} className={panel.more} type="button" disabled={!active}
                      aria-haspopup="dialog" onClick={expand}>More Info <span aria-hidden="true">＋</span></button>
                  </>}
                </div>
              </div>
            </div>
          </div>
        </div>
      </aside>
    </dialog>
  )
}
