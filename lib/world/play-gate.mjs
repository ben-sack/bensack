// World play: Home's scenery can be picked up and moved directly (desktop
// drag; touch drags straight away, no hold). Each move shows a quiet mark beside "explore" that
// opens the scene tools, and fades again when the visitor is idle. Ben approved
// shipping it as Home's default on 2026-12-20. Rollback: set this to false and
// redeploy (Home returns to the scene picker in its header; `?play=1` then
// still previews play in development, and WORLD_PLAY_REVIEW=1 in a local
// production build, see next.config.js).
export const WORLD_PLAY_PRODUCTION = true
export function worldPlayEnabled(search = '', env = process.env.NODE_ENV, production = WORLD_PLAY_PRODUCTION || process.env.WORLD_PLAY_REVIEW === '1') {
  if (production) return true
  return env !== 'production' && new URLSearchParams(search).get('play') === '1'
}
