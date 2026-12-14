/**
 * Las promociones como las ve el panel: todas, prendidas o no, con lo que trae
 * cada una y los nombres de sus productos. Las usan la pantalla de
 * Promociones y el formulario de pedidos.
 *
 * Sólo para el servidor (recibe el cliente de Supabase con la sesión).
 */

import type { createClient } from '@/lib/supabase/server'

type Supa = Awaited<ReturnType<typeof createClient>>

export type OpcionPanel = { variante_id: number; sku: string; nombre: string }
export type ComponentePanel = { id: number; cantidad: number; orden: number; opciones: OpcionPanel[] }
export type PromoPanel = {
  id: number
  nombre: string
  descripcion: string | null
  etiqueta: string | null
  precio: number
  activa: boolean
  desde: string | null
  hasta: string | null
  foto: string | null
  orden: number
  /** Prendida y dentro de sus fechas: la que el cliente ve hoy. */
  vigente: boolean
  componentes: ComponentePanel[]
}

type Fila = {
  id: number
  nombre: string
  descripcion: string | null
  etiqueta: string | null
  precio: number | string
  activa: boolean
  desde: string | null
  hasta: string | null
  foto: string | null
  orden: number
  promocion_componentes:
    | {
        id: number
        cantidad: number | string
        orden: number
        promocion_opciones:
          | {
              variante_id: number
              variantes: {
                sku: string
                nombre_corto: string | null
                productos: { nombre: string } | null
              } | null
            }[]
          | null
      }[]
    | null
}

/** Null si las tablas todavía no existen (falta correr supabase/promociones.sql). */
export async function leerPromocionesPanel(supabase: Supa): Promise<PromoPanel[] | null> {
  const { data, error } = await supabase
    .from('promociones')
    .select(
      'id, nombre, descripcion, etiqueta, precio, activa, desde, hasta, foto, orden, ' +
        'promocion_componentes(id, cantidad, orden, ' +
        'promocion_opciones(variante_id, variantes(sku, nombre_corto, productos(nombre))))',
    )
    .order('orden')
    .order('id')
  if (error) {
    console.error('[promociones]', error.message)
    return null
  }

  const ahora = Date.now()
  return ((data ?? []) as unknown as Fila[]).map((p) => ({
    id: Number(p.id),
    nombre: p.nombre,
    descripcion: p.descripcion,
    etiqueta: p.etiqueta,
    precio: Number(p.precio),
    activa: p.activa,
    desde: p.desde,
    hasta: p.hasta,
    foto: p.foto,
    orden: Number(p.orden ?? 0),
    vigente:
      p.activa &&
      (!p.desde || new Date(p.desde).getTime() <= ahora) &&
      (!p.hasta || new Date(p.hasta).getTime() > ahora),
    componentes: (p.promocion_componentes ?? [])
      .map((c) => ({
        id: Number(c.id),
        cantidad: Number(c.cantidad),
        orden: Number(c.orden ?? 0),
        opciones: (c.promocion_opciones ?? [])
          .map((o) => ({
            variante_id: Number(o.variante_id),
            sku: o.variantes?.sku ?? '',
            nombre: o.variantes?.nombre_corto ?? o.variantes?.productos?.nombre ?? '',
          }))
          .filter((o) => o.sku)
          .sort((a, b) => a.sku.localeCompare(b.sku)),
      }))
      .sort((a, b) => a.orden - b.orden || a.id - b.id),
  }))
}
