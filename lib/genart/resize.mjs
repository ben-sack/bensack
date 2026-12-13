// One ResizeObserver shared by every GenArt instance (instead of one each).
// Created lazily, disconnected when the last element is unobserved. The
// observer callback is a module-level function so it never captures (and
// retains) the element or callback of whichever call happened to create it.

/** @type {ResizeObserver | null} */
let observer = null
/** @type {Map<Element, () => void>} */
const callbacks = new Map()

/** @param {ResizeObserverEntry[]} entries */
function deliver(entries) {
  for (const entry of entries) callbacks.get(entry.target)?.()
}

/** @param {Element} el @param {() => void} callback @returns {() => void} */
export function observeResize(el, callback) {
  if (!observer) observer = new ResizeObserver(deliver)
  callbacks.set(el, callback)
  observer.observe(el)
  return () => {
    if (callbacks.get(el) !== callback) return
    callbacks.delete(el)
    observer?.unobserve(el)
    if (!callbacks.size) { observer?.disconnect(); observer = null }
  }
}
