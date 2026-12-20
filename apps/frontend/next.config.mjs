import { PHASE_DEVELOPMENT_SERVER } from 'next/constants.js'

export default function nextConfig (phase) {
  const apiOrigin = new URL(process.env.API_ORIGIN || 'http://127.0.0.1:3002').origin

  return {
    distDir: phase === PHASE_DEVELOPMENT_SERVER ? '.next-dev' : '.next',
    async rewrites () {
      return [{ destination: `${apiOrigin}/api/v1/:path*`, source: '/api/v1/:path*' }]
    },
  }
}
