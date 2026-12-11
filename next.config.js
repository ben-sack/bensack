/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  async redirects() {
    return [{ source: '/world-preview', destination: '/dev', permanent: false }]
  },
}

module.exports = nextConfig
