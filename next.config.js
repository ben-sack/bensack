const { exploreBuild } = require('./lib/explore/review.cjs')

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Inlined at build time: '1' when EXPLORE_PRODUCTION ships Explore or a local
  // review build asks for it, else '' and the production bundle folds it away.
  env: { EXPLORE_BUILD: exploreBuild() },
  async redirects() {
    return [{ source: '/world-preview', destination: '/dev', permanent: false }]
  },
}

module.exports = nextConfig
