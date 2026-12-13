// Bounded retention for suspended generative artworks.
import { CRAFT_ARTWORK_RETENTION_MS } from '../route-retention.mjs'
//
// Only *suspended, evictable* artworks live here: an artwork that is animating,
// or prepared because it is about to scroll into view, is owned by its card and
// is never counted or evicted. When a card scrolls far away, its route becomes
// inactive or it unmounts, the card releases its runner here with its canvas
// (pixels) and full simulation state. A later claim with the exact same
// configuration key continues it; anything else is reconstructed from its seed.
//
// Eviction order: lowest priority first (distant < near < visible at release),
// then least recently released. Entries also expire after `expiryMs`, using one
// timer for the earliest deadline (no polling). Evicting disposes the runner.

/**
 * @typedef {{ dispose: () => void }} Retainable
 * @typedef {{ value: Retainable, bytes: number, priority: number, at: number }} Entry
 * @typedef {{
 *   maxEntries: number | (() => number),
 *   maxBytes: number | (() => number),
 *   expiryMs: number,
 *   now?: () => number,
 *   setTimer?: (fn: () => void, ms: number) => unknown,
 *   clearTimer?: (id: unknown) => void,
 * }} RetentionOptions
 */

/** @param {RetentionOptions} options */
export function createRetentionPool(options) {
  const now = options.now ?? (() => Date.now())
  const setTimer = options.setTimer ?? ((fn, ms) => setTimeout(fn, ms))
  const clearTimer = options.clearTimer ?? ((id) => clearTimeout(/** @type {any} */ (id)))
  const limit = (v) => (typeof v === 'function' ? v() : v)
  /** @type {Map<string, Entry>} */
  const entries = new Map()
  let bytes = 0
  let timer = /** @type {unknown} */ (null)
  let evictions = 0

  const remove = (key) => {
    const entry = entries.get(key)
    if (!entry) return null
    entries.delete(key)
    bytes -= entry.bytes
    return entry
  }
  const evict = (key) => {
    const entry = remove(key)
    if (!entry) return
    evictions++
    try { entry.value.dispose() } catch (error) { console.error('GenArt disposal failed', error) }
  }
  const victim = () => {
    let best = null, bestEntry = null
    for (const [key, entry] of entries) {
      if (!bestEntry || entry.priority < bestEntry.priority ||
        (entry.priority === bestEntry.priority && entry.at < bestEntry.at)) { best = key; bestEntry = entry }
    }
    return best
  }
  const enforce = () => {
    while (entries.size && (entries.size > limit(options.maxEntries) || bytes > limit(options.maxBytes))) {
      evict(/** @type {string} */ (victim()))
    }
  }
  const arm = () => {
    if (timer !== null) clearTimer(timer)
    timer = null
    if (!entries.size) return
    let earliest = Infinity
    for (const entry of entries.values()) earliest = Math.min(earliest, entry.at)
    timer = setTimer(expire, Math.max(0, earliest + options.expiryMs - now()))
  }
  const sweep = (t = now()) => {
    for (const [key, entry] of Array.from(entries)) if (t - entry.at >= options.expiryMs) evict(key)
  }
  function expire() {
    timer = null
    sweep()
    arm()
  }

  return {
    /**
     * Retain a suspended artwork. Replaces (and disposes) a different value
     * already held under the same key.
     * @param {string} key @param {Retainable} value @param {number} size @param {number} [priority]
     */
    release(key, value, size, priority = 0) {
      // Timer delivery can be throttled while the tab is inactive.
      const t = now(), expiredValue = entries.get(key)
      const alreadyExpired = expiredValue?.value === value && t - expiredValue.at >= options.expiryMs
      sweep(t)
      if (alreadyExpired) { arm(); return }
      const previous = remove(key)
      if (previous && previous.value !== value) previous.value.dispose()
      entries.set(key, { value, bytes: Math.max(0, size), priority, at: now() })
      bytes += Math.max(0, size)
      enforce()
      arm()
    },
    /** Take ownership back without disposing. @param {string} key */
    claim(key) {
      sweep()
      const entry = remove(key)
      arm()
      return entry ? entry.value : null
    },
    /** @param {string} key */
    has(key) { sweep(); arm(); return entries.has(key) },
    /** Dispose one retained artwork. @param {string} key */
    drop(key) { sweep(); evict(key); arm() },
    /** Dispose everything. */
    clear() { for (const key of Array.from(entries.keys())) evict(key); arm() },
    /** Re-apply limits, e.g. after a viewport change alters the budget. */
    enforce() { sweep(); enforce(); arm() },
    stats() { sweep(); arm(); return { entries: entries.size, bytes, evictions } },
  }
}

// ── Craft gallery budget ────────────────────────────────────────────────────
// It bounds only suspended artworks; visible/near artworks are bounded by the
// viewport. A square card's attractor holds a 700×700 Float32 histogram
// (1.96 MB) plus its canvas; particle artworks hold ≈0.1–0.5 MB. Expiry follows
// the cross-route policy in lib/route-retention.mjs (evicted before Work/Home).
export const CRAFT_RETENTION = Object.freeze({
  maxEntries: 12,
  maxBytesWide: 16 * 1024 * 1024,
  maxBytesNarrow: 8 * 1024 * 1024, // single-column phone layouts
  narrowWidth: 480,
  expiryMs: CRAFT_ARTWORK_RETENTION_MS,
})

/** @type {ReturnType<typeof createRetentionPool> | null} */
let craftPool = null

/** Lazily created pool shared by Craft gallery cards across remounts. */
export function craftRetentionPool() {
  if (!craftPool) {
    craftPool = createRetentionPool({
      maxEntries: CRAFT_RETENTION.maxEntries,
      maxBytes: () => (typeof window !== 'undefined' && window.innerWidth <= CRAFT_RETENTION.narrowWidth
        ? CRAFT_RETENTION.maxBytesNarrow : CRAFT_RETENTION.maxBytesWide),
      expiryMs: CRAFT_RETENTION.expiryMs,
    })
  }
  return craftPool
}

/**
 * Dispose every retained Craft artwork, if the pool was ever created. Used by the
 * app shell when review/archive routes release all inactive production resources.
 */
export function releaseCraftRetention() {
  craftPool?.clear()
}
