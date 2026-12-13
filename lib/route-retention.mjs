// Wall-clock deadlines, not timer delivery, decide residency. No runtime objects
// live here. A generation change makes an expired return reconstruct before resume.
export const HOME_RETENTION_MS = 10 * 60 * 1000
// Work adds ~36.8 MiB of referenced image dimensions in the production probe.
// Keep brief revisits fast without retaining that extra owner for ten minutes.
export const WORK_RETENTION_MS = 2 * 60 * 1000
// Craft is not a retained page: its gallery remounts and only suspended artwork
// runners live in a bounded pool (lib/genart/retention.mjs). Cross-route eviction
// order is Craft artwork, then Work, then Home: Craft's continuity value is lowest
// and an evicted artwork merely regrows from its seed (the baseline behaviour).
export const CRAFT_ARTWORK_RETENTION_MS = WORK_RETENTION_MS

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
