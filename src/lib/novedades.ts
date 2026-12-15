/**
 * Las láminas del banner de novedades, como se guardan en la base
 * (`supabase/novedades.sql`) y cómo se pasan a las del carrusel.
 *
 * Sirve en el servidor (la tienda) y en el navegador (la vista previa del
 * panel): no toca la base.
 */

import type { Anuncio } from '@/lib/anuncios'
import { urlDeFoto } from '@/lib/imagenes'

export type Novedad = {
  id: number
  tipo: 'texto' | 'imagen'
  tema: 'claro' | 'oscuro'
  etiqueta: string | null
  titulo: string | null
  destacado: string | null
  bajada: string | null
  boton_texto: string | null
  boton_href: string | null
  foto: string | null
  foto_movil: string | null
  alt: string | null
  href: string | null
  activa: boolean
  desde: string | null
  hasta: string | null
  orden: number
}

export const COLUMNAS_NOVEDAD =
  'id, tipo, tema, etiqueta, titulo, destacado, bajada, boton_texto, boton_href, foto, foto_movil, alt, href, activa, desde, hasta, orden'

/** Lo que llega de la base, con los tipos en su lugar. */
export function normalizarNovedades(filas: unknown): Novedad[] {
  return ((filas ?? []) as Record<string, unknown>[]).map((f) => ({
    id: Number(f.id),
    tipo: f.tipo === 'imagen' ? 'imagen' : 'texto',
    tema: f.tema === 'claro' ? 'claro' : 'oscuro',
    etiqueta: (f.etiqueta as string | null) ?? null,
    titulo: (f.titulo as string | null) ?? null,
    destacado: (f.destacado as string | null) ?? null,
    bajada: (f.bajada as string | null) ?? null,
    boton_texto: (f.boton_texto as string | null) ?? null,
    boton_href: (f.boton_href as string | null) ?? null,
    foto: (f.foto as string | null) ?? null,
    foto_movil: (f.foto_movil as string | null) ?? null,
    alt: (f.alt as string | null) ?? null,
    href: (f.href as string | null) ?? null,
    activa: !!f.activa,
    desde: (f.desde as string | null) ?? null,
    hasta: (f.hasta as string | null) ?? null,
    orden: Number(f.orden ?? 0),
  }))
}

/**
 * Una novedad como lámina del carrusel. `null` si le falta lo mínimo (una de
 * imagen sin imagen): mejor no mostrarla que mostrarla rota.
 */
export function aAnuncio(n: Omit<Novedad, 'activa' | 'desde' | 'hasta' | 'orden'>): Anuncio | null {
  const id = `novedad-${n.id}`
  if (n.tipo === 'imagen') {
    const src = urlDeFoto(n.foto)
    if (!src) return null
    return {
      tipo: 'imagen',
      id,
      src,
      srcMovil: urlDeFoto(n.foto_movil) ?? undefined,
      alt: n.alt ?? '',
      href: n.href || undefined,
    }
  }
  if (!n.titulo?.trim()) return null
  return {
    tipo: 'texto',
    id,
    tema: n.tema,
    etiqueta: n.etiqueta || undefined,
    titulo: n.titulo,
    destacado: n.destacado || undefined,
    bajada: n.bajada || undefined,
    boton:
      n.boton_texto && n.boton_href ? { texto: n.boton_texto, href: n.boton_href } : undefined,
    foto: urlDeFoto(n.foto) ?? undefined,
    fotoAlt: n.alt ?? undefined,
  }
}

/** Nombre de archivo para una foto nueva de novedad, en `novedades/`. */
export function rutaFotoNovedad(nombreOriginal: string, ahora: number): string {
  const ext = (nombreOriginal.split('.').pop() ?? 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '')
  const base =
    nombreOriginal
      .replace(/\.[^.]+$/, '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40) || 'novedad'
  return `novedades/${base}-${ahora.toString(36)}.${ext || 'jpg'}`
}
