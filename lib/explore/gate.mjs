// Explore → Anime City on Home. Built and reviewed in the coast lab; shipped
// behind this build-time gate, off until Ben approves the production build.
// Development always offers Explore for review; a local `EXPLORE_REVIEW=1`
// production build (never Netlify, see review.cjs) previews the switched-on
// release. Flipping this constant and redeploying is the rollout and rollback.
export const EXPLORE_PRODUCTION = false
// Bundles test the same decision as an inlined literal (next.config sets
// EXPLORE_BUILD from this constant), so a gate-off build drops the code:
//   process.env.NODE_ENV !== 'production' || process.env.EXPLORE_BUILD === '1'
export const exploreEnabled = (env = process.env.NODE_ENV, production = EXPLORE_PRODUCTION || process.env.EXPLORE_REVIEW === '1') =>
  env !== 'production' || production
