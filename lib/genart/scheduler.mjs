// One animation-frame loop for every generative artwork on the page.
//
// A job is registered only while its artwork is actually animating. With no
// registered jobs, or while the document is hidden, no animation frame is
// requested at all: suspension is the absence of callbacks, not a per-frame
// paused check. Resumed jobs get `resume()` so time-based algorithms restart
// their delta clock instead of catching up on the time they were suspended.

/**
 * @typedef {{ frame: (now: number) => void, resume?: () => void }} FrameJob
 * @typedef {{
 *   raf: (cb: (now: number) => void) => number,
 *   caf: (id: number) => void,
 *   doc?: { hidden: boolean, addEventListener: Function, removeEventListener: Function },
 *   onError?: (error: unknown) => void,
 * }} SchedulerHost
 */

/** @param {SchedulerHost} host */
export function createFrameScheduler(host) {
  /** @type {Set<FrameJob>} */
  const jobs = new Set()
  let handle = 0
  let listening = false

  const hidden = () => !!host.doc?.hidden

  const request = () => {
    if (!handle && jobs.size && !hidden()) handle = host.raf(loop)
  }
  const cancel = () => {
    if (handle) host.caf(handle)
    handle = 0
  }

  /** @param {number} now */
  function loop(now) {
    handle = 0
    try {
      for (const job of Array.from(jobs)) {
        if (!jobs.has(job)) continue // stopped by an earlier job this frame
        try {
          job.frame(now)
        } catch (error) {
          stop(job)
          host.onError?.(error)
        }
      }
    } finally { request() }
  }

  const onVisibility = () => {
    if (hidden()) return cancel()
    for (const job of jobs) job.resume?.()
    request()
  }
  const listen = (on) => {
    if (!host.doc || listening === on) return
    listening = on
    if (on) host.doc.addEventListener('visibilitychange', onVisibility)
    else host.doc.removeEventListener('visibilitychange', onVisibility)
  }

  const stop = (job) => {
    jobs.delete(job)
    if (!jobs.size) {
      cancel()
      listen(false)
    }
  }

  return {
    /** @param {FrameJob} job */
    start(job) {
      if (jobs.has(job)) return
      jobs.add(job)
      job.resume?.()
      listen(true)
      request()
    },
    /** @param {FrameJob} job */
    stop,
    /** @param {FrameJob} job */
    has: (job) => jobs.has(job),
    stats: () => ({ jobs: jobs.size, scheduled: handle !== 0, listening }),
  }
}

/**
 * A requestAnimationFrame-shaped pair backed by a frame scheduler. Another
 * page-level loop (Craft's document actor) then shares the gallery's single
 * animation frame instead of requesting its own. Each request is a one-shot
 * job; cancelling an unrun request removes it, and an empty scheduler requests
 * nothing at all.
 * @param {ReturnType<typeof createFrameScheduler>} scheduler
 */
export function sharedFrameRequests(scheduler) {
  let next = 0
  /** @type {Map<number, FrameJob>} */
  const jobs = new Map()
  return {
    /** @param {(now: number) => void} callback */
    request(callback) {
      const id = ++next
      /** @type {FrameJob} */
      // Stop after the callback: a follow-up request made inside it keeps the
      // scheduler busy, so it does not churn its visibility listener.
      const job = { frame: (now) => { jobs.delete(id); try { callback(now) } finally { scheduler.stop(job) } } }
      jobs.set(id, job)
      scheduler.start(job)
      return id
    },
    /** @param {number} id */
    cancel(id) {
      const job = jobs.get(id)
      if (!job) return
      jobs.delete(id)
      scheduler.stop(job)
    },
    pending: () => jobs.size,
  }
}

/** @type {ReturnType<typeof createFrameScheduler> | null} */
let shared = null

/** Page-wide scheduler shared by every GenArt instance (browser only). */
export function genArtScheduler() {
  if (!shared) {
    shared = createFrameScheduler({
      raf: (cb) => window.requestAnimationFrame(cb),
      caf: (id) => window.cancelAnimationFrame(id),
      doc: document,
      onError: (error) => console.error('GenArt frame failed', error),
    })
  }
  return shared
}
