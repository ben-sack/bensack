// World play: Home's scenery can be picked up and moved directly (desktop
// drag, touch long-press). Each move shows a quiet mark beside "explore" that
// opens the scene tools, and fades again when the visitor is idle. Prototype approved for development review on
// 2026-12-19; production stays off until Ben approves the lab result.
// Development admits it with `?play=1` on Home. Rollback: keep this false.
export const WORLD_PLAY_PRODUCTION = false
// A local production review build (WORLD_PLAY_REVIEW=1, see next.config.js)
// behaves as if the constant were on.
export function worldPlayEnabled(search = '', env = process.env.NODE_ENV, production = WORLD_PLAY_PRODUCTION || process.env.WORLD_PLAY_REVIEW === '1') {
  if (production) return true
  return env !== 'production' && new URLSearchParams(search).get('play') === '1'
}
