/**
 * Qué productos van por peso o volumen, para que los pedidos (en el panel y en
 * "Mis pedidos") digan "10 g" y no "10 u.". Sólo para el servidor.
 */

import type { createClient } from '@/lib/supabase/server'

/** Un paquete a la venta: cuánto trae (en la unidad del producto) y cuánto sale, entero. */
export type Paquete = { id: number; contenido: number; precio: number; nombre: string | null }

type Supa = Awaited<ReturnType<typeof createClient>>

/**
 * SKU → 'gramo' o 'mililitro'. El que no está se cuenta por unidad. Incluye los
 * inactivos: un pedido viejo puede tener algo que ya no se vende.
 */
export async function granelPorSku(supabase: Supa): Promise<Record<string, string>> {
  const { data, error } = await supabase
    .from('variantes')
    .select('sku, unidad')
    .neq('unidad', 'unidad')
  if (error) console.error('[unidades]', error.message)
  return Object.fromEntries(
    ((data ?? []) as { sku: string; unidad: string }[]).map((v) => [v.sku, v.unidad]),
  )
}

/**
 * SKU → los paquetes en los que se vende, del más chico al más grande. El que
 * no está se vende por escalones. Es el único precio válido de esos productos:
 * si les quedó algún escalón de cuando iban por unidad, no se usa.
 */
export async function paquetesPorSku(supabase: Supa): Promise<Record<string, Paquete[]>> {
  const { data, error } = await supabase
    .from('presentaciones')
    .select('id, contenido, precio, nombre, variantes!inner(sku, unidad)')
    .eq('activo', true)
    .neq('variantes.unidad', 'unidad')
    .order('contenido')
  if (error) console.error('[paquetes]', error.message)
  const porSku: Record<string, Paquete[]> = {}
  for (const x of (data ?? []) as unknown as (Paquete & { variantes: { sku: string } })[]) {
    ;(porSku[x.variantes.sku] ??= []).push({
      id: Number(x.id),
      contenido: Number(x.contenido),
      precio: Number(x.precio),
      nombre: x.nombre,
    })
  }
  return porSku
}
