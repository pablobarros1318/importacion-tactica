/**
 * De a cuánto se pide cada producto, para avisar en el formulario de pedido
 * del panel. Sólo para el servidor.
 */

import type { createClient } from '@/lib/supabase/server'
import { saltoDeRama } from '@/lib/grupos-precio'

type Supa = Awaited<ReturnType<typeof createClient>>

/**
 * SKU → su salto, sólo los que tienen. Vacío si la base todavía no tiene la
 * columna (supabase/saltos-por-categoria.sql): es un aviso, no traba nada.
 */
export async function saltosPorSku(supabase: Supa): Promise<Record<string, number>> {
  const [catRes, varRes] = await Promise.all([
    supabase.from('categorias').select('id, padre_id, salto_cantidad'),
    supabase.from('variantes').select('sku, categoria_id, productos(categoria_id)').eq('activo', true),
  ])
  if (catRes.error || varRes.error) return {}

  const categorias = new Map((catRes.data ?? []).map((c) => [Number(c.id), c]))
  const saltos = new Map((catRes.data ?? []).map((c) => [Number(c.id), c.salto_cantidad]))
  const mapa: Record<string, number> = {}
  for (const v of (varRes.data ?? []) as unknown as {
    sku: string
    categoria_id: number | null
    productos: { categoria_id: number | null } | null
  }[]) {
    const rama: number[] = []
    let id = v.categoria_id ?? v.productos?.categoria_id ?? null
    // Con tope, por si alguna vez entra un ciclo.
    while (id != null && rama.length < 13) {
      rama.unshift(Number(id))
      id = categorias.get(Number(id))?.padre_id ?? null
    }
    const salto = saltoDeRama(rama, saltos)
    if (salto > 1) mapa[v.sku] = salto
  }
  return mapa
}
