import { useEffect, useLayoutEffect, useRef } from 'react'

const useClientLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

// Environments own suspend/resume/dispose. This shell owns only DOM isolation.
export default function RetainedEnvironment({ active, name, children }: {
  active: boolean; name: string; children: React.ReactNode
}) {
  const boundary = useRef<HTMLDivElement>(null)
  useClientLayoutEffect(() => {
    if (active) boundary.current?.removeAttribute('inert')
    else boundary.current?.setAttribute('inert', '')
  }, [active])
  return <div ref={boundary} data-retained-environment={name}
    data-retained-home={name === 'home' ? (active ? 'active' : 'suspended') : undefined} hidden={!active}
    style={active ? { display: 'contents' } : undefined}>{children}</div>
}
