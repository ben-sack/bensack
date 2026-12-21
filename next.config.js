const { exploreBuild } = require('./lib/explore/review.cjs')

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Inlined at build time: '1' when EXPLORE_PRODUCTION ships Explore or a local
  // review build asks for it, else '' and the production bundle folds it away.
  // WORLD_PLAY_REVIEW: a local production review of world play switched on
  // (`WORLD_PLAY_REVIEW=1 npm run build`); never on Netlify, which sets NETLIFY/CONTEXT.
  // CITY_EDGES_REVIEW: the same for the city edges candidate (lib/anime-city/edges-gate.mjs).
  env: { EXPLORE_BUILD: exploreBuild(),
    WORLD_PLAY_REVIEW: process.env.WORLD_PLAY_REVIEW === '1' && !process.env.NETLIFY && !process.env.CONTEXT ? '1' : '',
    CITY_EDGES_REVIEW: process.env.CITY_EDGES_REVIEW === '1' && !process.env.NETLIFY && !process.env.CONTEXT ? '1' : '' },
  async redirects() {
    return [{ source: '/world-preview', destination: '/dev', permanent: false }]
  },
}

module.exports = nextConfig
