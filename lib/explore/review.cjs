const { readFileSync } = require('node:fs')
const { join } = require('node:path')

// The shipped gate is the EXPLORE_PRODUCTION constant in gate.mjs (the one
// line to flip). next.config inlines the result as process.env.EXPLORE_BUILD,
// so a gate-off production bundle folds Explore away entirely.
const shipped = (source = readFileSync(join(__dirname, 'gate.mjs'), 'utf8')) => {
  const value = source.match(/export const EXPLORE_PRODUCTION = (true|false)\b/)?.[1]
  if (!value) throw Error('lib/explore/gate.mjs must declare EXPLORE_PRODUCTION as true or false')
  return value === 'true'
}

// Local production review of the switched-on build: `EXPLORE_REVIEW=1 npm run
// build`. Netlify always sets NETLIFY (and CONTEXT) in its builds, so a stray
// variable there can never switch Explore on; only EXPLORE_PRODUCTION ships it.
const exploreReview = (env = process.env) =>
  env.EXPLORE_REVIEW === '1' && !env.NETLIFY && !env.CONTEXT ? '1' : ''

const exploreBuild = (env = process.env, source) => shipped(source) || exploreReview(env) ? '1' : ''

module.exports = { exploreReview, exploreBuild, shipped }
