import type { MetadataRoute } from 'next'
import { SITE_ORIGIN } from '@/lib/config'

export default function robots(): MetadataRoute.Robots {
  return {
    // Signed-in pages and the glasses link page aren't for search engines.
    rules: { userAgent: '*', allow: '/', disallow: ['/app', '/link'] },
    sitemap: `${SITE_ORIGIN}/sitemap.xml`,
  }
}
