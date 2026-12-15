// Scene storage for the public world sandbox (/craft/playground/world).
//
// The runtime persists scenery through one injected Storage-shaped store
// (`createWorld({sceneStorage})`). The sandbox's store is a namespace in
// sessionStorage, so an arrangement survives leaving and returning within the
// tab but never reaches Home's localStorage layout, its coastal migration flag
// or another tab. If sessionStorage is unavailable it falls back to memory for
// the page's lifetime. The runtime writes a fixed, validated set of keys (one
// layout, one flag), so the namespace is bounded; reset removes all of it.
export const SANDBOX_PREFIX = 'sack.playground.world.v1:'

function backing() {
  try { const s = window.sessionStorage; s.getItem(SANDBOX_PREFIX); return s } catch { return null }
}

const memory = new Map()
const fallback = {
  getItem: key => memory.has(key) ? memory.get(key) : null,
  setItem: (key, value) => { memory.set(key, String(value)) },
  removeItem: key => { memory.delete(key) },
  key: index => [...memory.keys()][index] ?? null,
  get length() { return memory.size },
}

/** A Storage-shaped view of the sandbox namespace (optionally over a given store). */
export function sandboxSceneStorage(store = backing() ?? fallback) {
  return {
    getItem: key => store.getItem(SANDBOX_PREFIX + key),
    setItem: (key, value) => store.setItem(SANDBOX_PREFIX + key, String(value)),
    removeItem: key => store.removeItem(SANDBOX_PREFIX + key),
  }
}

/** Remove every sandbox key (and nothing else). Returns the number removed. */
export function clearSandbox(store = backing() ?? fallback) {
  const keys = []
  for (let i = 0; i < store.length; i++) { const key = store.key(i); if (key?.startsWith(SANDBOX_PREFIX)) keys.push(key) }
  for (const key of keys) store.removeItem(key)
  return keys.length
}

/** True when the sandbox namespace holds an arrangement. */
export function sandboxHasChanges(store = backing() ?? fallback) {
  for (let i = 0; i < store.length; i++) if (store.key(i)?.startsWith(SANDBOX_PREFIX)) return true
  return false
}
