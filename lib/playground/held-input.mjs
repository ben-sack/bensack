// Held-key and held-pointer intent for the playground's controllable exhibits.
//
// Input expresses intent only: this module never moves anything. It reports
// which intents are held (continuous: walk, throttle) and announces edges (one
// press = one action: jump, reset) through `onEdge`; the owning runtime decides
// when, on its own fixed step, an edge applies. Each instance is owned by one runtime and removed on dispose;
// there is no module-level mutable state.
//
// Correctness rules:
// - A key counts while physically held (keydown … keyup by `code`), so arrow
//   and letter bindings are equivalent and auto-repeat never re-triggers an edge.
// - Everything held is released on window blur, a hidden tab, `clear()` (pause,
//   reset, route change) and when Meta is pressed (macOS swallows key-ups while
//   Meta is down), so nothing keeps walking after a lost key-up.
// - Keys are ignored while focus is in an editable field, on a link, or on any
//   focusable element outside the exhibit's own region (the Dock, other controls).
//   Space/Enter on a focused button stay native activation, never an intent.
// - Touch/pointer sources are counted per pointer id, so two fingers on one
//   control or one finger leaving another control behave correctly.

const EDITABLE = 'input, textarea, select, [contenteditable=""], [contenteditable="true"]'

export function createHeldInput({ bindings, edges = [], target = globalThis.window, doc = globalThis.document, region = () => null, onEdge = () => {}, onChange = () => {}, onClear = () => {}, onCancel = () => {} }) {
  const keys = new Map() // code → intent
  const pointers = new Map() // intent → Set(pointer ids)
  const edgeIntents = new Set(edges)
  let disposed = false

  const held = intent => [...keys.values()].includes(intent) || (pointers.get(intent)?.size ?? 0) > 0
  function pressed(intent, wasHeld) {
    if (!wasHeld && edgeIntents.has(intent)) onEdge(intent)
    onChange()
  }

  function acceptsFocus(el) {
    if (!el || el === doc?.body || el === doc?.documentElement || el === target) return true
    // Editable fields and navigation links always keep their keys.
    if (el.closest?.(EDITABLE) || el.closest?.('a[href]')) return false
    const own = region()
    return !!own?.contains?.(el)
  }
  function accepts(event) {
    const el = event.target
    if (!acceptsFocus(el)) return false
    // Native button/link activation inside the region is never an intent.
    if ((event.code === 'Space' || event.code === 'Enter' || event.code === 'NumpadEnter') && el.closest?.('button, a, [role="button"]')) return false
    return true
  }
  function keydown(event) {
    if (disposed || doc?.hidden || event.defaultPrevented) return
    if (event.key === 'Meta' || event.metaKey || event.ctrlKey || event.altKey) { if (['Meta', 'Control', 'Alt'].includes(event.key)) clear(); return }
    const intent = bindings[event.code]
    if (!intent || !accepts(event)) return
    event.preventDefault()
    if (event.repeat || keys.has(event.code)) return
    const was = held(intent)
    keys.set(event.code, intent)
    pressed(intent, was)
  }
  function keyup(event) {
    if (disposed || !keys.has(event.code)) return
    keys.delete(event.code)
    onChange()
  }
  function clear() {
    const changed = keys.size || pointers.size
    keys.clear(); pointers.clear()
    onClear()
    if (changed) onChange()
  }
  const focus = event => { if (!acceptsFocus(event.target)) clear() }
  const unfocus = event => {
    if (region()?.contains?.(event.target) && (!event.relatedTarget || !acceptsFocus(event.relatedTarget))) clear()
  }
  const visibility = () => { if (doc?.hidden) clear() }

  target?.addEventListener('keydown', keydown)
  target?.addEventListener('keyup', keyup)
  target?.addEventListener('blur', clear)
  doc?.addEventListener('visibilitychange', visibility)
  doc?.addEventListener('focusin', focus)
  doc?.addEventListener('focusout', unfocus)

  return {
    held,
    /** Snapshot of the named continuous intents. */
    snapshot(names) { return Object.fromEntries(names.map(n => [n, held(n)])) },
    /** A pointer (touch/mouse/pen) starts holding an intent. */
    press(intent, id = 'pointer') {
      if (disposed || doc?.hidden) return
      const was = held(intent)
      if (!pointers.has(intent)) pointers.set(intent, new Set())
      pointers.get(intent).add(id)
      pressed(intent, was)
    },
    release(intent, id = 'pointer', cancelled = false) {
      const set = pointers.get(intent)
      if (!set?.delete(id)) return
      if (!set.size) pointers.delete(intent)
      if (cancelled && !held(intent)) onCancel(intent)
      onChange()
    },
    clear,
    dispose() {
      if (disposed) return
      disposed = true; keys.clear(); pointers.clear()
      target?.removeEventListener('keydown', keydown)
      target?.removeEventListener('keyup', keyup)
      target?.removeEventListener('blur', clear)
      doc?.removeEventListener('visibilitychange', visibility)
      doc?.removeEventListener('focusin', focus)
      doc?.removeEventListener('focusout', unfocus)
    },
  }
}
