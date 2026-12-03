/** @type {import('next').NextConfig} */
const nextConfig = {
  env: {
    // Which deploy this copy of the app came from, to notice newer deploys.
    NEXT_PUBLIC_APP_VERSION: process.env.VERCEL_GIT_COMMIT_SHA ?? 'dev',
  },
  images: {
    unoptimized: true,
  },
  async headers() {
    return [
      {
        // The service worker must always be fresh so app updates reach phones.
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Service-Worker-Allowed', value: '/' },
        ],
      },
    ]
  },
  experimental: {
    // Disable the Turbopack filesystem cache which causes stale chunk URLs
    // after dev server restarts, resulting in ChunkLoadError in the browser.
    turbopackFileSystemCacheForDev: false,
  },
}

export default nextConfig
