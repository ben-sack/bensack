// One ResizeObserver shared by every GenArt instance (instead of one each).
// Created lazily, disconnected when the last element is unobserved.

/** @type {ResizeObserver | null} */
let observer = null
/** @type {Map<Element, () => void>} */
const callbacks = new Map()

/** @param {Element} el @param {() => void} callback @returns {() => void} */
export function observeResize(el, callback) {
  if (!observer) {
    observer = new ResizeObserver((entries) => {
      for (const entry of entries) callbacks.get(entry.target)?.()
    })
  }
  callbacks.set(el, callback)
  observer.observe(el)
  return () => {
    if (callbacks.get(el) !== callback) return
    callbacks.delete(el)
    observer?.unobserve(el)
    if (!callbacks.size) { observer?.disconnect(); observer = null }
  }
}
