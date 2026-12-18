// Local production review of the Explore gate: `EXPLORE_REVIEW=1 npm run build`.
// Netlify always sets NETLIFY (and CONTEXT) in its builds, so a stray variable
// there can never switch Explore on; only EXPLORE_PRODUCTION ships it.
exports.exploreReview = (env = process.env) =>
  env.EXPLORE_REVIEW === '1' && !env.NETLIFY && !env.CONTEXT ? '1' : ''
