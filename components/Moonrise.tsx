import { useLayoutEffect, useRef, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { ResumeIcon } from './Dock'
import key from './ExploreChip.module.css'
import styles from './Moonrise.module.css'

// Only the right half of the barrel faces the viewer during the half-turn.
// Give each facet a slightly different static reflection along the curve.
const barrel = Array.from({ length: 12 }, (_, i) => {
  const degrees = (i - 5.5) * 15
  const light = .24 + .73 * Math.cos((degrees + 26) * Math.PI / 180) ** 4
  return <span key={i} className={styles.facet}
    style={{ '--angle': `${degrees}deg`, '--light': light } as CSSProperties} />
})

function Night() {
  return <span className={styles.inlay} style={{ '--glimmer': key.glimmer } as CSSProperties}>
    <span className={styles.dial}>
      <span className={`${key.night} ${styles.night}`} />
      <span className={`${key.moon} ${styles.moon}`} />
      <span className={`${key.north} ${styles.star} ${styles.north}`} />
      <span className={`${key.twinkle} ${styles.star} ${styles.twinkle}`} />
      <span className={`${key.venus} ${styles.star} ${styles.venus}`} />
      <span className={`${key.sky} ${styles.city}`}>
        <span className={key.west} />
        <span className={key.east} />
        <span className={key.spire} />
        <span className={key.harbour} />
        <span className={key.roofs} />
        <span className={key.lamps} />
        <span className={key.windows} />
      </span>
    </span>
  </span>
}

// Prepare one reversible set of compositor tracks. Release the effects at rest.
function motion(mount: HTMLSpanElement) {
  const track = (name: string, frames: Keyframe[], easing = 'linear') =>
    new Animation(new KeyframeEffect(mount.querySelector('.' + name), frames,
      { duration: 680, easing, fill: 'both' }), document.timeline)
  const smooth = 'cubic-bezier(.38,0,.62,1)'
  const tracks = [
    track(styles.rotor, [{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(-180deg)' }], smooth),
    track(styles.lift, [
      { transform: 'translateY(0) rotateZ(0deg) scale(1)', easing: smooth },
      { transform: 'translateY(-5px) rotateZ(-8deg) scale(1.065)', offset: .5, easing: 'cubic-bezier(.4,0,.35,1.1)' },
      { transform: 'translateY(0) rotateZ(0deg) scale(1)' },
    ]),
    track(styles.shadow, [
      { transform: 'scaleX(1)', opacity: 0, easing: smooth },
      { transform: 'scaleX(.55)', opacity: .35, offset: .5, easing: smooth },
      { transform: 'scaleX(1)', opacity: 0 },
    ]),
    // Light crosses the two faces in opposite directions at the turn.
    track(styles.shine, [
      { transform: 'translateX(-100%)', opacity: 0 },
      { transform: 'translateX(-80%)', opacity: 1, offset: .16 },
      { transform: 'translateX(100%)', opacity: 1, offset: .49 },
      { transform: 'translateX(100%)', opacity: 0 },
    ]),
    track(styles.glint, [
      { transform: 'translateX(100%)', opacity: 0 },
      { transform: 'translateX(88%)', opacity: 1, offset: .5 },
      { transform: 'translateX(-60%)', opacity: .95, offset: .82 },
      { transform: 'translateX(-100%)', opacity: 0 },
    ]),
  ]
  const stop = () => {
    tracks.forEach(animation => animation.cancel())
    mount.removeAttribute('data-turning')
  }
  tracks[0].onfinish = () => { if (tracks[0].playState === 'finished') stop() }
  function turn(reveal: boolean) {
    mount.setAttribute('data-turning', '')
    for (const animation of tracks) {
      animation.playbackRate = reveal ? 1 : -1
      animation.play()
    }
  }
  return { turn, stop }
}

// Only the art turns. The Dock owns the stationary hit target, spring, label
// and keyboard focus. Its existing aria-expanded state holds the reveal.
export default function Moonrise({ button, canvas }: { button: HTMLButtonElement; canvas: HTMLCanvasElement }) {
  const ref = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const mount = ref.current!
    const flip = motion(mount)
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    const events = new AbortController()
    const options = { signal: events.signal }
    let first = true, hovering = false
    let timer: number | undefined

    const reveal = (show: boolean) => {
      const changed = button.hasAttribute('data-dock-reveal') !== show
      button.toggleAttribute('data-dock-reveal', show)
      mount.toggleAttribute('data-paused', document.hidden)
      if (document.hidden || reduced.matches) flip.stop()
      else if (changed) flip.turn(show)
    }

    // One pending timeout, no animation loop. Let the foreground welcome
    // finish before the first hint. A manual reveal counts as the first one.
    const sync = () => {
      window.clearTimeout(timer)
      const held = hovering || button.matches(':focus-visible') || button.getAttribute('aria-expanded') === 'true'
      if (held) first = false
      reveal(reduced.matches || held)
      if (held || reduced.matches || document.hidden ||
        canvas.getAttribute('data-phase') !== 'autonomous' || canvas.getAttribute('data-editing') === 'true') return
      timer = window.setTimeout(() => {
        first = false
        reveal(true)
        timer = window.setTimeout(sync, 2600)
      }, first ? 3200 : 20000 + Math.random() * 17000)
    }
    const observer = new MutationObserver(sync)
    observer.observe(button, { attributeFilter: ['aria-expanded'] })
    observer.observe(canvas, { attributeFilter: ['data-phase', 'data-editing'] })
    button.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') { hovering = true; sync() } }, options)
    button.addEventListener('pointerleave', () => { hovering = false; sync() }, options)
    button.addEventListener('focus', sync, options)
    button.addEventListener('blur', sync, options)
    document.addEventListener('visibilitychange', sync, options)
    reduced.addEventListener('change', sync, options)
    sync()
    return () => {
      window.clearTimeout(timer)
      observer.disconnect()
      events.abort()
      flip.stop()
      button.removeAttribute('data-dock-reveal')
    }
  }, [button, canvas])

  return createPortal(<span ref={ref} className={styles.mount} aria-hidden="true">
    <span className={styles.shadow} />
    <span className={styles.lift}>
      <span className={styles.rotor}>
        {barrel}
        <span className={styles.front}>
          <ResumeIcon />
          <span className={styles.shine} />
        </span>
        <span className={styles.back}>
          <Night />
          <span className={styles.glint} />
        </span>
      </span>
    </span>
  </span>, button.querySelector('[data-dock-face]')!)
}
