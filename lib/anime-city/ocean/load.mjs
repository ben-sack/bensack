// Allow unknown capability hints (notably Safari). The dev override can
// bypass the device hints, never reduced motion or missing platform APIs.
export function wantsOcean({ deviceMemory, hardwareConcurrency }, reduced, override) {
  if (reduced || override==='flat') return false
  if (override==='wasm') return true
  return !(deviceMemory<=2 || hardwareConcurrency<=4)
}

// Home calls this only after Explore, while the coast is awaiting the live
// handover. The standalone coast lab has its own, later Explore gesture.
export function prepareOcean(signal, defer = false) {
  if (process.env.NODE_ENV==='production' && process.env.EXPLORE_BUILD!=='1') return null
  const override = process.env.NODE_ENV!=='production' ? new URLSearchParams(location.search).get('ocean') : null
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  if (!wantsOcean(navigator,reduced.matches,override) || typeof Worker==='undefined' ||
      typeof WebAssembly==='undefined' || signal.aborted) return null

  const ctl = new AbortController()
  const cancel = () => ctl.abort()
  signal.addEventListener('abort',cancel,{ once:true })
  let started = false
  const request = { start, cancel, result:null, failed:false }
  async function start() {
    if (started || ctl.signal.aborted || reduced.matches) return
    started = true
    const timeout = setTimeout(cancel,20000)
    try {
      const result = await loadLoop(ctl.signal)
      if (!ctl.signal.aborted) request.result = result
    } catch {
      // Failed downloads, CSP, unsupported SIMD and worker errors all leave
      // the original bay in place. No retry on the main thread.
      request.failed = true
    } finally {
      clearTimeout(timeout)
      signal.removeEventListener('abort',cancel)
    }
  }
  if (!defer) start()
  return request
}

async function loadLoop(signal) {
  const response = await fetch(new URL('./zerolang/ocean.wasm', import.meta.url), { signal })
  if (!response.ok) throw Error('Ocean solver '+response.status)
  const bytes = await response.arrayBuffer()
  signal.throwIfAborted()
  const worker = new Worker(new URL('./bake.worker.js', import.meta.url))
  let abort
  try {
    return await new Promise((resolve, reject) => {
      abort = () => reject(signal.reason)
      signal.addEventListener('abort', abort, { once:true })
      worker.onmessage = ({ data }) => {
        data.error ? reject(Error(data.error)) : resolve(data)
      }
      worker.onerror = e => { e.preventDefault(); reject(Error(e.message)) }
      worker.postMessage(bytes, [bytes])
    })
  } finally {
    signal.removeEventListener('abort', abort)
    worker.terminate()
  }
}
