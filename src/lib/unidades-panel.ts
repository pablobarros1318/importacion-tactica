/**
 * Qué productos van por peso o volumen, para que los pedidos (en el panel y en
 * "Mis pedidos") digan "10 g" y no "10 u.". Sólo para el servidor.
 */

import type { createClient } from '@/lib/supabase/server'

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
