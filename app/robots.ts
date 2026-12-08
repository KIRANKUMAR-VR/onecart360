import type { MetadataRoute } from 'next'

// Public pages can be indexed; the signed-in app and its API stay out of search.
// Invite and sign-up links stay crawlable so WhatsApp and others can show a preview.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/api/', '/admin', '/items', '/cart', '/family', '/homes', '/profile', '/activity', '/purchases', '/orders', '/store', '/stores'],
    },
    sitemap: 'https://www.onecart360.com/sitemap.xml',
  }
}
