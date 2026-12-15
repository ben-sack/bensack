// Craft entrance. Candidate A ("arriving at the studio") was approved for
// production on 2026-12-15; set CRAFT_ENTRANCE_PRODUCTION=false to roll back to
// the earlier approved placement (Ben already seated and sketching).
//
//  - 'arrive' (production): the approved Work pull-up from behind the
//    collection hairline's real bottom edge at the far end of the line, a few
//    approved walking steps to his place, the native ledgeSitDown → ledgeDangle,
//    then the approved sketching cadence. Unsafe geometry, reduced motion and
//    compact widths keep the instant seat.
//  - 'instant': the earlier placement; rollback and safe fallback.
//  - 'drawn' (Candidate B, development review only, not chosen): Ben is
//    sketched into the approved seat with the Home scenery's graphite stamp
//    mask and grain; the final frame is the native draw.
export const CRAFT_ENTRANCE_PRODUCTION = true
export const CRAFT_ENTRANCE_CANDIDATES = Object.freeze(['instant', 'arrive', 'drawn'])
// Development review selection (sessionStorage; read only outside production).
export const CRAFT_REVIEW_KEY = 'sack.dev.craft-entrance'
export const craftShippedEntrance = (production = CRAFT_ENTRANCE_PRODUCTION) => production ? 'arrive' : 'instant'
// Production always uses the shipped entrance; development may review any
// candidate and otherwise sees the shipped one.
export const craftEntranceCandidate = (requested, env = process.env.NODE_ENV, production = CRAFT_ENTRANCE_PRODUCTION) =>
  env === 'production' || !CRAFT_ENTRANCE_CANDIDATES.includes(requested) ? craftShippedEntrance(production) : requested

// Claim policy: once per tab session, like the Home welcome, so ordinary
// revisits never replay the arrival. A module guard also covers blocked
// storage. Development review replays bypass it.
export const CRAFT_ENTRANCE_KEY = 'sack.craft.entrance.v1'
let claimed = false
export function claimCraftEntrance(storage) {
  try {
    if (claimed || storage?.getItem(CRAFT_ENTRANCE_KEY)) { claimed = true; return false }
    storage?.setItem(CRAFT_ENTRANCE_KEY, '1')
  } catch { /* the module guard still covers client-side revisits */ }
  claimed = true
  return true
}
// Read-only: has this tab already had its arrival? Revisits seat Ben at once.
export function craftEntranceClaimed(storage) {
  if (claimed) return true
  try { return !!storage?.getItem(CRAFT_ENTRANCE_KEY) } catch { return false }
}
export function resetCraftEntranceClaim(storage) {
  claimed = false
  try { storage?.removeItem(CRAFT_ENTRANCE_KEY) } catch { /* guard cleared */ }
}
