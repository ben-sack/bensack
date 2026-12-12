import { useEffect, useLayoutEffect, useRef } from 'react'
import WorldHome from './WorldHome'

// Bounded retention: a Home left inactive this long is disposed. A later visit
// rebuilds from the browser's HTTP cache without replaying the reveal/welcome.
export const HOME_RETENTION_MS = 10 * 60 * 1000
const useClientLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

// One lazily created Home stays mounted across ordinary client-side routes.
// While another route is active it is display:none and inert: not focusable,
// absent from the accessibility tree, without pointer input, metadata, audio,
// clock updates or a running simulation (WorldHome suspends its runtime).
export default function RetainedHome({ active, onEvict }: { active: boolean; onEvict: () => void }) {
  const boundary = useRef<HTMLDivElement>(null)
  useClientLayoutEffect(() => {
    if (active) boundary.current?.removeAttribute('inert')
    else boundary.current?.setAttribute('inert', '')
  }, [active])
  useEffect(() => {
    if (active) return
    const timer = setTimeout(onEvict, HOME_RETENTION_MS)
    return () => clearTimeout(timer)
  }, [active, onEvict])
  // display:contents keeps the visible Home's layout identical to an unwrapped page.
  return <div ref={boundary} data-retained-home={active ? 'active' : 'suspended'} hidden={!active} style={active ? { display: 'contents' } : undefined}>
    <WorldHome active={active} />
  </div>
}
