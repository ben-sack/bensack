const { exploreReview } = require('./lib/explore/review.cjs')

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Inlined at build time ('' unless a local review build asks for it), so the
  // gate-off production bundle folds Explore away entirely.
  env: { EXPLORE_REVIEW: exploreReview() },
  async redirects() {
    return [{ source: '/world-preview', destination: '/dev', permanent: false }]
  },
}

module.exports = nextConfig
