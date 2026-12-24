/**
 * Las ofertas como las ve el panel: todas, prendidas o no. Sólo para el
 * servidor (recibe el cliente de Supabase con la sesión).
 */

import type { createClient } from '@/lib/supabase/server'
import { aEscalas, type OfertaDeProducto } from '@/lib/ofertas'

type Supa = Awaited<ReturnType<typeof createClient>>

export type OfertaPanel = OfertaDeProducto & {
  activa: boolean
  desde: string | null
  /** Prendida y dentro de sus fechas: la que se cobra hoy. */
  vigente: boolean
  variantes: { variante_id: number; sku: string; nombre: string }[]
}

type Fila = {
  id: number
  nombre: string
  etiqueta: string | null
  activa: boolean
  desde: string | null
  hasta: string | null
  oferta_escalones: { cantidad_desde: number | string; precio: number | string }[] | null
  oferta_variantes:
    | {
        variante_id: number
        variantes: {
          sku: string
          nombre_corto: string | null
          productos: { nombre: string } | null
        } | null
      }[]
    | null
}

/** Null si las tablas todavía no existen (falta correr supabase/ofertas.sql). */
export async function leerOfertasPanel(supabase: Supa): Promise<OfertaPanel[] | null> {
  const { data, error } = await supabase
    .from('ofertas')
    .select(
      'id, nombre, etiqueta, activa, desde, hasta, oferta_escalones(cantidad_desde, precio), ' +
        'oferta_variantes(variante_id, variantes(sku, nombre_corto, productos(nombre)))',
    )
    .order('id')
  if (error) {
    console.error('[ofertas]', error.message)
    return null
  }

  const ahora = Date.now()
  return ((data ?? []) as unknown as Fila[]).map((o) => ({
    id: Number(o.id),
    nombre: o.nombre,
    etiqueta: o.etiqueta,
    activa: o.activa,
    desde: o.desde,
    hasta: o.hasta,
    vigente:
      o.activa &&
      (!o.desde || new Date(o.desde).getTime() <= ahora) &&
      (!o.hasta || new Date(o.hasta).getTime() > ahora),
    escalas: aEscalas(
      (o.oferta_escalones ?? []).map((e) => ({
        desde: Number(e.cantidad_desde),
        precio: Number(e.precio),
      })),
    ),
    variantes: (o.oferta_variantes ?? [])
      .map((v) => ({
        variante_id: Number(v.variante_id),
        sku: v.variantes?.sku ?? '',
        nombre: v.variantes?.nombre_corto ?? v.variantes?.productos?.nombre ?? '',
      }))
      .filter((v) => v.sku)
      .sort((a, b) => a.sku.localeCompare(b.sku)),
  }))
}

/** SKU → su oferta vigente, para el formulario de pedido. */
export async function ofertasVigentesPorSku(
  supabase: Supa,
): Promise<Record<string, OfertaDeProducto>> {
  const mapa: Record<string, OfertaDeProducto> = {}
  for (const o of (await leerOfertasPanel(supabase)) ?? []) {
    if (!o.vigente || o.escalas.length === 0) continue
    const { id, nombre, etiqueta, hasta, escalas } = o
    for (const v of o.variantes) mapa[v.sku] ??= { id, nombre, etiqueta, hasta, escalas }
  }
  return mapa
}
