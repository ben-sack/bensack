import { useContext, useEffect, useLayoutEffect, useRef } from 'react'
import dynamic from 'next/dynamic'
import { useSiteTheme } from '../lib/useSiteTheme'
import { workEntranceEnabled } from '../lib/world/work-entrance.mjs'
import { workTypographyEnabled } from '../lib/world/typography-terrain.mjs'
import { WorkActive, workSession } from '../lib/work-lifecycle'

// Development-only review panel. The conditional lets production builds drop it.
const WorkEntranceControls = process.env.NODE_ENV !== 'production'
  ? dynamic(() => import('./WorkEntranceControls'), { ssr: false })
  : null
// Development-only review of the Craft entrance candidates.
const CraftEntranceControls = process.env.NODE_ENV !== 'production'
  ? dynamic(() => import('./CraftEntranceControls'), { ssr: false })
  : null
// The candidate chosen in that panel (development only). Undefined means the
// shipped entrance, which the runtime resolves (lib/world/craft-entrance.mjs).
function reviewedCraftEntrance() {
  if (process.env.NODE_ENV === 'production') return undefined
  // Same key as CRAFT_REVIEW_KEY in lib/world/craft-entrance.mjs (kept literal so
  // first-load bundles never include the review panel's modules).
  try { return window.sessionStorage.getItem('sack.dev.craft-entrance') || undefined } catch { return undefined }
}

// Completion signals supplement Framer's existing entrance; they never drive it.
export function settledSurface(element: HTMLElement | null, settled = true) {
  if (!element) return
  element.dataset.worldSettled = String(settled)
  element.dispatchEvent(new Event('document-world-layout', { bubbles: true }))
}

type Runtime = { setTheme: (dark: boolean) => void; suspend: () => void; resume: () => void; dispose: () => void }
const useClientLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

export default function DocumentWorld({ containerRef, ready, variant = 'work', active: activeProp }: {
  containerRef: React.RefObject<HTMLDivElement>
  ready: boolean
  variant?: 'work' | 'craft'
  /** Route activity for hosts outside Work's retained boundary (Craft). */
  active?: boolean
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const sky = useRef<HTMLCanvasElement>(null)
  const runtime = useRef<Runtime | null>(null)
  const siteTheme = useSiteTheme()
  const dark = useRef(siteTheme === 'dark')
  const workActive = useContext(WorkActive)
  const active = activeProp ?? workActive
  const activeRef = useRef(active)
  activeRef.current = active
  useClientLayoutEffect(() => {
    if (active) runtime.current?.resume()
    else {
      runtime.current?.suspend()
      if (!runtime.current) for (const c of [canvas.current, sky.current]) if (c) { c.width = 0; c.height = 0 }
    }
  }, [active])
  useEffect(() => {
    dark.current = siteTheme === 'dark'
    runtime.current?.setTheme(dark.current)
  }, [siteTheme])
  useEffect(() => {
    if (!ready) return
    let cancelled = false
    // Craft's actor shares the gallery's single frame scheduler rather than
    // adding a second animation loop to the page.
    const craft = variant === 'craft'
    Promise.all([import('../lib/world/document-world.mjs'), craft ? import('../lib/genart/scheduler.mjs') : null]).then(([{ createDocumentWorld }, shared]) => {
      if (!cancelled && canvas.current && containerRef.current) {
        runtime.current = createDocumentWorld({ canvas: canvas.current, sky: sky.current, container: containerRef.current, dark: dark.current, quiet: craft,
          frames: shared ? shared.sharedFrameRequests(shared.genArtScheduler()) : null,
          active: activeRef.current,
          entranceConsumed: variant === 'work' && workSession.entranceConsumed,
          onEntranceConsumed: () => { if (variant === 'work') workSession.entranceConsumed = true },
          entrance: variant === 'work' && workEntranceEnabled() ? 'climb' : 'instant',
          // Responsive typography terrain is review-gated; production keeps the shipped policy.
          typography: variant === 'work' && workTypographyEnabled(),
          ...(craft ? { craftEntrance: reviewedCraftEntrance() } : {}) })
      }
    })
    return () => { cancelled = true; runtime.current?.dispose(); runtime.current = null }
  }, [ready, containerRef, variant])
  // The actor layer is anchored in the container (position: relative) and moves
  // with native scrolling; the runtime sizes and places it from the actor's pose
  // envelopes. Birds are viewport-relative, so they use a fixed strip instead.
  // Both start without a backing store; the runtime allocates them on demand.
  return <>
    <canvas ref={canvas} aria-hidden="true" data-document-world={variant} width={0} height={0}
      style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none', zIndex: 3 }} />
    {variant === 'work' && <canvas ref={sky} aria-hidden="true" data-document-world="work-sky" width={0} height={0}
      style={{ position: 'fixed', left: 0, top: 0, pointerEvents: 'none', zIndex: 3 }} />}
    {active && WorkEntranceControls && variant === 'work' && <WorkEntranceControls canvas={canvas} />}
    {active && CraftEntranceControls && variant === 'craft' && <CraftEntranceControls canvas={canvas} />}
  </>
}
