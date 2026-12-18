// Graphite sound: the recorded layers (CC0; provenance in docs/handoffs/graphite-sound.md). Small MP3s
// under /sounds/graphite-993/, fetched only after audio is authorized, by the development pages that
// use them; decoded into the page's one audio context. The synth plays alone until they arrive (or if
// they fail).

export const RECORDINGS_BASE = '/sounds/graphite-993/'

/**
 * @param {BaseAudioContext} ctx
 * @param {{ base?: string, signal?: AbortSignal, fetch?: typeof fetch }} [o]
 * @returns {Promise<{ manifest: object, buffers: Record<string, AudioBuffer> }>}
 */
export async function loadRecordings(ctx, { base = RECORDINGS_BASE, signal, fetch: get = globalThis.fetch } = {}) {
  const res = await get(base + 'manifest.json', { signal })
  if (!res.ok) throw Error(`recordings manifest: ${res.status}`)
  const manifest = await res.json()
  const entries = await Promise.all(Object.entries(manifest.files).map(async ([name, f]) => {
    const r = await get(base + f.src, { signal })
    if (!r.ok) throw Error(`recording ${name}: ${r.status}`)
    const bytes = await r.arrayBuffer()
    return [name, await ctx.decodeAudioData(bytes)]
  }))
  return { manifest, buffers: Object.fromEntries(entries) }
}
