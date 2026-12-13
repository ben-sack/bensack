// Shared viewport tiers for a gallery of artworks: two IntersectionObservers
// for every card instead of one observer per card.
//
//   visible — within `activeMargin` of the viewport: animate (the gallery's
//             existing 80 px early start is preserved).
//   near    — within `nearMargin`: prepare (initialize, no animation).
//   distant — neither: no runner; suspended state may be released.
//
// Tiers come only from the observers. A synchronous geometry guess at
// registration was tried and removed: react-masonry-css lays out its default
// columns first and re-flows after mount, so a registration-time guess goes
// stale and initialized distant artwork on phones.
//
// `setEnabled(false)` disconnects both observers and reports every card as
// distant, e.g. while the route is inactive. Re-enabling re-observes and the
// observers deliver the current state again.

/**
 * @typedef {{ visible: boolean, near: boolean }} Tier
 * @typedef {(tier: Tier) => void} TierListener
 */

/**
 * @param {{ activePx?: number, nearFraction?: number, IO?: typeof IntersectionObserver }} [options]
 */
export function createViewportTracker(options = {}) {
  const IO = options.IO ?? globalThis.IntersectionObserver
  const activePx = options.activePx ?? 80
  const nearFraction = options.nearFraction ?? 0.75
  const activeMargin = `${activePx}px`
  const nearMargin = `${nearFraction * 100}% 0px`
  /** @type {Map<Element, { listener: TierListener, tier: Tier, raw: { visible: boolean, near: boolean } }>} */
  const targets = new Map()
  let enabled = true

  // Raw observer flags are kept separately; the tier derives from them, so a
  // visible card is always also near without masking the near observer's state.
  const emit = (el, patch) => {
    const t = targets.get(el)
    if (!t) return
    Object.assign(t.raw, patch)
    const next = { visible: t.raw.visible, near: t.raw.visible || t.raw.near }
    if (next.visible === t.tier.visible && next.near === t.tier.near) return
    t.tier = next
    t.listener(next)
  }
  const visibleIO = new IO((entries) => {
    for (const e of entries) emit(e.target, { visible: e.isIntersecting })
  }, { rootMargin: activeMargin })
  const nearIO = new IO((entries) => {
    for (const e of entries) emit(e.target, { near: e.isIntersecting })
  }, { rootMargin: nearMargin })

  return {
    /** @param {Element} el @param {TierListener} listener */
    observe(el, listener) {
      targets.set(el, { listener, tier: { visible: false, near: false }, raw: { visible: false, near: false } })
      if (enabled) { visibleIO.observe(el); nearIO.observe(el) }
      return () => {
        targets.delete(el)
        visibleIO.unobserve(el)
        nearIO.unobserve(el)
      }
    },
    /** @param {boolean} on */
    setEnabled(on) {
      if (on === enabled) return
      enabled = on
      if (!on) {
        visibleIO.disconnect()
        nearIO.disconnect()
        for (const el of targets.keys()) emit(el, { visible: false, near: false })
      } else {
        for (const el of targets.keys()) { visibleIO.observe(el); nearIO.observe(el) }
      }
    },
    disconnect() {
      visibleIO.disconnect()
      nearIO.disconnect()
      targets.clear()
    },
    stats: () => ({ targets: targets.size, enabled }),
  }
}
