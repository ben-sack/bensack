import { useLayoutEffect, useRef } from 'react'
import { WORK_CLIMB, WORK_ENTRANCE } from '../lib/world/work-entrance.mjs'
import graphite from '../public/sprite-world/graphite/manifest.json'
import styles from './WorkExperience.module.css'

const scale = 56 / graphite.nominalStandingHeight
const width = 64, above = 64, height = 88
const sit = graphite.animations.ledgeSitDown
const sequence = [
  ...WORK_CLIMB.map(([, frame, duration, clip]) =>
    ({ frame: String(frame), duration: Number(duration), clip: Boolean(clip) })),
  ...sit.frames.map(frame => ({ frame, duration: 1 / sit.fps, clip: false })),
]
const cells = Array.from(new Map(sequence.map(pose => [pose.frame, pose])).values())
const duration = sequence.reduce((t, pose) => t + pose.duration, 0)
const position = (i: number) => `translateX(${-i * width}px)`
const poses = sequence.map((pose, i) => ({
  offset: sequence.slice(0, i).reduce((t, step) => t + step.duration, 0) / duration,
  transform: position(cells.findIndex(cell => cell.frame === pose.frame)),
  easing: 'steps(1, end)',
}))
poses.push({ ...poses[poses.length - 1], offset: 1 })

// Copy just the area around Work's fixed root. The grip gets its own
// clipped window so the six-row rise can move continuously behind the rule.
function prepare(atlas: HTMLImageElement, grip: HTMLCanvasElement, strip: HTMLCanvasElement) {
  const ratio = Math.min(devicePixelRatio || 1, 2)
  for (const canvas of [grip, strip]) {
    const w = canvas === grip ? width : width * (cells.length - 1)
    const h = canvas === grip ? above : height
    canvas.width = Math.round(w * ratio)
    canvas.height = Math.round(h * ratio)
    canvas.style.width = w + 'px'
    canvas.style.height = h + 'px'
    canvas.getContext('2d')!.scale(canvas.width / w, canvas.height / h)
  }
  cells.forEach(({ frame, clip }, i) => {
    const g = (i ? strip : grip).getContext('2d')!
    const f = graphite.frames[frame as keyof typeof graphite.frames]
    const x = Math.max(0, i - 1) * width
    g.save()
    g.beginPath()
    g.rect(x, 0, width, clip ? above : height)
    g.clip()
    g.translate(x + width / 2, above)
    g.scale(scale, scale)
    g.drawImage(atlas, f.x, f.y, f.w, f.h, -f.anchor.x, -f.anchor.y, f.w, f.h)
    g.restore()
  })
}

export default function WorkClimb() {
  const actor = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const root = actor.current!
    const link = root.closest('a')!
    const track = root.firstElementChild as HTMLElement
    const [grip, strip] = Array.from(track.querySelectorAll('canvas'))
    const atlas = new Image()
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    const hover = matchMedia('(hover: hover) and (pointer: fine)')
    const events = new AbortController()
    const options = { signal: events.signal }
    const effects: Animation[] = []
    const visibility = () => {
      for (const effect of effects) {
        if (document.hidden && effect.playState === 'running') effect.pause()
        else if (!document.hidden && effect.playState === 'paused') effect.play()
      }
    }
    // The resting transform is the approved ledgePose. Once the finite
    // effects finish, the strip needs neither a timer nor a live animation.
    function play() {
      if (reduced.matches) {
        effects.forEach(effect => effect.cancel())
        root.toggleAttribute('data-shown', true)
        return
      }
      if (root.hasAttribute('data-shown') || (hover.matches && !link.matches(':hover,:focus-visible'))) return
      root.toggleAttribute('data-shown', true)
      effects.push(
        track.animate(poses, duration * 1000),
        grip.animate([{ transform: `translateY(${WORK_ENTRANCE.revealRows * scale}px)` }, { transform: 'none' }],
          { delay: sequence[0].duration * 1000, duration: sequence[1].duration * 1000, fill: 'backwards' }),
      )
      visibility()
    }
    atlas.src = '/sprite-world/graphite/atlas.webp'
    atlas.decode().then(() => {
      if (events.signal.aborted) return
      prepare(atlas, grip, strip)
      link.addEventListener('pointerenter', play, options)
      link.addEventListener('focus', play, options)
      reduced.addEventListener('change', play, options)
      document.addEventListener('visibilitychange', visibility, options)
      play()
    }, () => { /* The Work link remains usable without the optional illustration. */ })
    return () => {
      events.abort()
      effects.forEach(effect => effect.cancel())
      grip.width = grip.height = strip.width = strip.height = 0
    }
  }, [])

  return <span ref={actor} className={styles.actor}>
    <span className={styles.track} style={{ transform: position(cells.length - 1) }}>
      <span className={styles.edge}><canvas width={0} height={0} /></span>
      <canvas width={0} height={0} />
    </span>
  </span>
}
