import type { createClient } from '@/lib/supabase/server'
import type { PrecioVendible } from '@/components/pedidos/form-pedido'

type Supabase = Awaited<ReturnType<typeof createClient>>

/**
 * Las columnas de `v_para_vender` que usa el formulario de pedido (el tipo
 * `Vendible`). No pedir `*`: la vista también trae `hermanas_de_grupo`, que por
 * cada fila recorre el catálogo entero, y eso demoraba casi 4 segundos la
 * pantalla. Postgres no calcula las columnas que no se piden.
 */
export const COLUMNAS_PARA_VENDER =
  'sku, producto, listas, se_pueden_armar, vendible, situacion, precio_unidad, escalas, minimo_compra, grupo_precio'

/**
 * La misma lista partida en dos, para que "Nuevo pedido" aparezca sin esperar
 * los precios. Lo primero (nombre y stock) sale en milisegundos; el precio, el
 * mínimo y el grupo pasan por funciones que corren producto por producto.
 */
export const COLUMNAS_LISTA = 'sku, producto, listas, se_pueden_armar, vendible, situacion'
const COLUMNAS_PRECIO = 'sku, precio_unidad, escalas, minimo_compra, grupo_precio'

/**
 * Los precios de lo que se puede vender en una sede. Null si no se pudieron
 * leer: nunca rechaza, porque la página la pasa al navegador sin esperarla.
 */
export async function leerPreciosParaVender(
  supabase: Supabase,
  sedeId: number,
): Promise<PrecioVendible[] | null> {
  try {
    const { data, error } = await supabase
      .from('v_para_vender')
      .select(COLUMNAS_PRECIO)
      .eq('sede_id', sedeId)
    if (error) throw error
    return (data ?? []) as PrecioVendible[]
  } catch (e) {
    console.error('[precios para vender]', (e as Error)?.message ?? e)
    return null
  }
}
