// A single cancellable rAF, fixed-step accumulation, no hidden-tab catch-up.
export function scheduler({ request, cancel, update, draw, step = 1 / 120, timeScale }) {
  let frame = null, last = null, accumulator = 0, disposed = false, running = false, insideFrame = false
  function loop(now) {
    if (!running || disposed) return
    frame = null
    insideFrame = true
    const elapsed = last === null ? 0 : Math.min((now - last) / 1000, .05)
    last = now
    accumulator += elapsed * (timeScale ? timeScale() : 1)
    while (running && accumulator >= step) { accumulator -= step; update(step) }
    draw()
    insideFrame = false
    if (running && !disposed) frame = request(loop)
  }
  return {
    get running() { return running && !disposed },
    start() { if (!disposed && !running) { running = true; last = null; if (!insideFrame) frame = request(loop) } },
    stop() { running = false; if (frame !== null) cancel(frame); frame = null; last = null; accumulator = 0 },
    dispose() { disposed = true; this.stop() },
  }
}
