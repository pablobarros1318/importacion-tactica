import type { MetadataRoute } from 'next'
import { SITIO_URL } from '@/lib/sitio'

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      // Lo privado igual pide login, pero así Google ni lo intenta.
      disallow: ['/panel', '/portal', '/auth', '/login', '/registro', '/recuperar', '/carrito'],
    },
    sitemap: `${SITIO_URL}/sitemap.xml`,
    host: SITIO_URL,
  }
}
