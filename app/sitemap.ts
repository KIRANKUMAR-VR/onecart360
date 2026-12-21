import type { MetadataRoute } from 'next'

const site = 'https://www.onecart360.com'

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: site, lastModified: new Date(), changeFrequency: 'weekly', priority: 1 },
    { url: `${site}/privacy-policy`, changeFrequency: 'yearly', priority: 0.3 },
    { url: `${site}/terms-and-conditions`, changeFrequency: 'yearly', priority: 0.3 },
  ]
}
