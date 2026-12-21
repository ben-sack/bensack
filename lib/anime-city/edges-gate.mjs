// City edges on Explore: the entrance road is a door ("head home?" plays the
// entrance backwards to Home) and the other edges of the drawing run out into
// pencil and paper. A candidate behind this build-time gate, default off.
// Development previews it with `?edges=1` (Home or the coast lab); a local
// production build previews it with `CITY_EDGES_REVIEW=1 npm run build`
// (never on Netlify, see next.config.js). Shipping it is Ben's decision:
// flip this constant and redeploy; rollback is false + redeploy.
export const CITY_EDGES_PRODUCTION = false
export function cityEdgesEnabled(search = '', env = process.env.NODE_ENV,
  production = CITY_EDGES_PRODUCTION || process.env.CITY_EDGES_REVIEW === '1') {
  if (production) return true
  return env !== 'production' && new URLSearchParams(search).get('edges') === '1'
}
