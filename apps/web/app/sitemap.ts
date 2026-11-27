import type { MetadataRoute } from 'next'
import { SITE_ORIGIN } from '@/lib/config'
import { ROUTES } from '@/lib/routes'

export default function sitemap(): MetadataRoute.Sitemap {
  return [ROUTES.home, ROUTES.demo, ROUTES.try, ROUTES.signIn].map((path) => ({
    url: `${SITE_ORIGIN}${path === '/' ? '' : path}`,
    changeFrequency: 'weekly' as const,
    priority: path === '/' ? 1 : 0.8,
  }))
}
