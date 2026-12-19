// World play: Home's scenery can be picked up and moved directly (desktop
// drag, touch long-press), and the first move reveals a quiet "+" that opens
// the add-scenery tools. Prototype approved for development review on
// 2026-12-19; production stays off until Ben approves the lab result.
// Development admits it with `?play=1` on Home. Rollback: keep this false.
export const WORLD_PLAY_PRODUCTION = false
// The "+" stays revealed for a returning visitor once they have moved
// something. Separate from the saved-scene key: the scene format is unchanged.
export const WORLD_PLAY_KEY = 'sack.world-play.revealed.v1'
export function worldPlayEnabled(search = '', env = process.env.NODE_ENV, production = WORLD_PLAY_PRODUCTION) {
  if (production) return true
  return env !== 'production' && new URLSearchParams(search).get('play') === '1'
}
