// City edges on Explore: the entrance road is a door ("head home?" plays the
// entrance backwards to Home), with a pencil fade leading into it there only.
// Shipped behind this build-time gate: Ben approved switching it on for
// everyone on 2026-12-21. Rollback: set it back to false and redeploy (the
// home key is again the only way out; the city's bounds are solid either
// way). With it off, development previews it with `?edges=1` (Home or the
// coast lab) and a local production build with `CITY_EDGES_REVIEW=1 npm run
// build` (never on Netlify, see next.config.js).
export const CITY_EDGES_PRODUCTION = true
export function cityEdgesEnabled(search = '', env = process.env.NODE_ENV,
  production = CITY_EDGES_PRODUCTION || process.env.CITY_EDGES_REVIEW === '1') {
  if (production) return true
  return env !== 'production' && new URLSearchParams(search).get('edges') === '1'
}
