// Wall-clock deadlines, not timer delivery, decide residency. No runtime objects
// live here. A generation change makes an expired return reconstruct before resume.
export const HOME_RETENTION_MS = 10 * 60 * 1000
// Work adds ~36.8 MiB of referenced image dimensions in the production probe.
// Keep brief revisits fast without retaining that extra owner for ten minutes.
export const WORK_RETENTION_MS = 2 * 60 * 1000

export function retentionState(state, active, now, ttl, retainInactive = true) {
  if (!active && !retainInactive) return { ...state, active: false, resident: false, deadline: null }
  const expired = state.deadline !== null && now >= state.deadline
  if (active) return {
    active: true, resident: true, deadline: null,
    generation: state.generation + (expired && state.resident ? 1 : 0),
  }
  return {
    ...state, active: false,
    resident: state.resident && !expired,
    deadline: state.active ? now + ttl : state.deadline,
  }
}
