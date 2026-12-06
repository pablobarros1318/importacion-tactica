import type { createClient } from '@/lib/supabase/server'
import type { Vendible } from '@/components/pedidos/form-pedido'

type Supabase = Awaited<ReturnType<typeof createClient>>

/**
 * Los insumos que se pueden vender sueltos desde el panel, con la misma forma
 * que `v_para_vender` para que el formulario de pedido los trate igual.
 *
 * Es la excepción: alguien se quedó sin frascos y se le pasan unos. Por eso
 * no tienen precio de lista —se escribe en cada venta— y no aparecen en el
 * portal. Sólo se ofrece lo que está libre en la sede: lo reservado ya es de
 * otro pedido.
 */
export async function insumosParaVender(
  supabase: Supabase,
  sedeId: number,
): Promise<Vendible[]> {
  const [varRes, stockRes] = await Promise.all([
    supabase
      .from('variantes')
      .select('id, sku, nombre_corto, costo_actual, productos(nombre)')
      .eq('activo', true)
      .eq('es_insumo', true),
    supabase
      .from('stock')
      .select('variante_id, cantidad, cantidad_reservada')
      .eq('sede_id', sedeId),
  ])
  if (varRes.error) console.error('[insumos a vender]', varRes.error.message)

  const libre = new Map(
    ((stockRes.data ?? []) as {
      variante_id: number
      cantidad: number
      cantidad_reservada: number
    }[]).map((s) => [
      Number(s.variante_id),
      Number(s.cantidad ?? 0) - Number(s.cantidad_reservada ?? 0),
    ]),
  )

  return (
    (varRes.data ?? []) as {
      id: number
      sku: string
      nombre_corto: string | null
      costo_actual: number | null
      productos: { nombre: string } | { nombre: string }[] | null
    }[]
  )
    .map((v) => ({
      sku: v.sku,
      producto:
        v.nombre_corto ??
        (Array.isArray(v.productos) ? v.productos[0]?.nombre : v.productos?.nombre) ??
        v.sku,
      listas: libre.get(Number(v.id)) ?? 0,
      se_pueden_armar: 0,
      vendible: libre.get(Number(v.id)) ?? 0,
      situacion: 'insumo',
      precio_unidad: null,
      escalas: null,
      minimo_compra: 1,
      grupo_precio: null,
      insumo: true,
      costo: v.costo_actual == null ? null : Number(v.costo_actual),
    }))
    .filter((v) => v.vendible > 0)
}
