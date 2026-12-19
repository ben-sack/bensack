// The session type belongs to the document, across Howler and Web Audio.
// A saved preference alone must never take playback away from another app.
export function createPlaybackSession(nav = globalThis.navigator, doc = globalThis.document) {
  let enabled = false, authorized = false, held = false

  function sync(event) {
    const want = enabled && authorized && !doc.hidden && event?.type !== 'pagehide'
    if (want === held) return
    try {
      const session = nav?.audioSession
      if (!session || !('type' in session)) return
      session.type = want ? 'playback' : 'auto'
      held = want
    } catch {
      // Some WebViews expose the API but reject the getter or setter.
      // Keep the browser's own routing and let the original sound play.
    }
  }

  return {
    setEnabled(value) {
      enabled = value
      sync()
    },
    authorize() {
      // Explore passes its press to a lazily mounted stage. Its original
      // activation may have expired by then, but the document remembers it.
      if (authorized || !doc || !nav || !('audioSession' in nav) || nav.userActivation?.hasBeenActive === false) return
      authorized = true
      doc.addEventListener('visibilitychange', sync)
      doc.defaultView?.addEventListener('pagehide', sync)
      doc.defaultView?.addEventListener('pageshow', sync)
      sync()
    },
    dispose() {
      if (!authorized) return
      authorized = false
      doc.removeEventListener('visibilitychange', sync)
      doc.defaultView?.removeEventListener('pagehide', sync)
      doc.defaultView?.removeEventListener('pageshow', sync)
      sync()
    },
  }
}

export const playbackSession = createPlaybackSession()
