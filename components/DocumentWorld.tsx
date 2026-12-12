import { useEffect, useRef } from 'react'
import dynamic from 'next/dynamic'
import { useSiteTheme } from '../lib/useSiteTheme'
import { workEntranceEnabled } from '../lib/world/work-entrance.mjs'
import { workTypographyEnabled } from '../lib/world/typography-terrain.mjs'

// Development-only review panel. The conditional lets production builds drop it.
const WorkEntranceControls = process.env.NODE_ENV !== 'production'
  ? dynamic(() => import('./WorkEntranceControls'), { ssr: false })
  : null

// Completion signals supplement Framer's existing entrance; they never drive it.
export function settledSurface(element: HTMLElement | null, settled = true) {
  if (!element) return
  element.dataset.worldSettled = String(settled)
  element.dispatchEvent(new Event('document-world-layout', { bubbles: true }))
}

type Runtime = { setTheme: (dark: boolean) => void; dispose: () => void }

export default function DocumentWorld({ containerRef, ready, variant = 'work' }: {
  containerRef: React.RefObject<HTMLDivElement>
  ready: boolean
  variant?: 'work' | 'craft'
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const runtime = useRef<Runtime | null>(null)
  const siteTheme = useSiteTheme()
  const dark = useRef(siteTheme === 'dark')
  useEffect(() => {
    dark.current = siteTheme === 'dark'
    runtime.current?.setTheme(dark.current)
  }, [siteTheme])
  useEffect(() => {
    if (!ready) return
    let cancelled = false
    import('../lib/world/document-world.mjs').then(({ createDocumentWorld }) => {
      if (!cancelled && canvas.current && containerRef.current) {
        runtime.current = createDocumentWorld({ canvas: canvas.current, container: containerRef.current, dark: dark.current, quiet: variant === 'craft',
          entrance: variant === 'work' && workEntranceEnabled() ? 'climb' : 'instant',
          // Responsive typography terrain is review-gated; production keeps the shipped policy.
          typography: variant === 'work' && workTypographyEnabled() })
      }
    })
    return () => { cancelled = true; runtime.current?.dispose(); runtime.current = null }
  }, [ready, containerRef, variant])
  return <>
    <canvas ref={canvas} aria-hidden="true" data-document-world={variant}
      style={{ position: 'fixed', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 3 }} />
    {WorkEntranceControls && variant === 'work' && <WorkEntranceControls canvas={canvas} />}
  </>
}
