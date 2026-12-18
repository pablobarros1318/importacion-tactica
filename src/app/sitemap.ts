import type { MetadataRoute } from 'next'
import { SITIO_URL } from '@/lib/sitio'

/** Sólo lo que se ve sin cuenta: la vidriera y las preguntas frecuentes. */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: SITIO_URL, changeFrequency: 'daily', priority: 1 },
    { url: `${SITIO_URL}/preguntas-frecuentes`, changeFrequency: 'monthly', priority: 0.5 },
  ]
}
