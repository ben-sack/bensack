import { useLayoutEffect, useRef, type CSSProperties } from 'react'
import { ResumeIcon } from './Dock'
import key from './ExploreChip.module.css'
import styles from './MoonriseCoin.module.css'

// Only the right half of the barrel faces the viewer during the half-turn.
// Give each facet a slightly different static reflection along the curve.
const barrel = Array.from({ length: 12 }, (_, i) => {
  const degrees = (i - 5.5) * 15
  const light = .24 + .73 * Math.cos((degrees + 26) * Math.PI / 180) ** 4
  return <span key={i} className={styles.facet}
    style={{ '--angle': `${degrees}deg`, '--light': light } as CSSProperties} />
})

export function Night() {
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

// The existing Moonrise timeout and input handlers own the reveal. Prepare
// one reversible set of compositor tracks and release the effects at rest.
function motion(button: HTMLButtonElement, mount: HTMLSpanElement) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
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
  let shown = button.hasAttribute('data-dock-reveal')
  const sync = () => {
    const next = button.hasAttribute('data-dock-reveal')
    if (document.hidden || reduced.matches) stop()
    else if (next !== shown) {
      mount.setAttribute('data-turning', '')
      for (const animation of tracks) {
        animation.playbackRate = next ? 1 : -1
        animation.play()
      }
    }
    shown = next
    mount.toggleAttribute('data-paused', document.hidden)
  }
  const observer = new MutationObserver(sync)
  observer.observe(button, { attributeFilter: ['data-dock-reveal'] })
  reduced.addEventListener('change', sync)
  document.addEventListener('visibilitychange', sync)
  sync()
  return () => {
    observer.disconnect()
    reduced.removeEventListener('change', sync)
    document.removeEventListener('visibilitychange', sync)
    stop()
  }
}

export default function MoonriseCoin({ button }: { button: HTMLButtonElement }) {
  const ref = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    if (ref.current) return motion(button, ref.current)
  }, [button])

  return <span ref={ref} className={styles.mount} aria-hidden="true">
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
  </span>
}
