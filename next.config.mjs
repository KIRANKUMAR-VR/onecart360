/** @type {import('next').NextConfig} */
const nextConfig = {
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
