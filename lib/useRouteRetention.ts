import { useEffect, useState } from 'react'
import { retentionState } from './route-retention.mjs'

// One bounded slot per explicitly admitted environment. Route renders check the
// deadline before mounting children; focus/visibility also sweep delayed timers.
export function useRouteRetention(active: boolean, ttl: number, retainInactive = true) {
  const [state, setState] = useState({
    active, resident: active, deadline: null as number | null, generation: 0,
  })
  const next = retentionState(state, active, Date.now(), ttl, retainInactive)
  if (next.active !== state.active || next.resident !== state.resident ||
    next.deadline !== state.deadline || next.generation !== state.generation) setState(next)
  useEffect(() => {
    if (active || !next.resident || next.deadline === null) return
    const sweep = () => setState(previous => retentionState(previous, false, Date.now(), ttl, retainInactive))
    const timer = setTimeout(sweep, Math.max(0, next.deadline - Date.now()))
    window.addEventListener('focus', sweep)
    document.addEventListener('visibilitychange', sweep)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('focus', sweep)
      document.removeEventListener('visibilitychange', sweep)
    }
  }, [active, next.resident, next.deadline, ttl, retainInactive])
  return { resident: next.resident, generation: next.generation }
}
