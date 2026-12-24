'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { requireAdmin } from '@/lib/auth'
import { aNumero, hoyLocal, aPesos } from '@/lib/format'

export type EstadoDolar = { error?: string; ok?: string }

function refrescar() {
  revalidatePath('/panel/precios')
  revalidatePath('/panel/stock')
  revalidatePath('/panel/avisos')
  revalidatePath('/panel', 'layout')
}

/**
 * Cargar el dólar del día a mano. Pisa al automático de hoy, y el automático
 * ya no lo cambia. Sólo cambia cómo se lee el costo: los precios no se tocan.
 */
export async function guardarDolarManual(
  _prev: EstadoDolar,
  formData: FormData,
): Promise<EstadoDolar> {
  await requireAdmin()
  const venta = aPesos(formData.get('venta'))
  if (!Number.isFinite(venta) || venta <= 0) {
    return { error: 'Poné la cotización, por ejemplo 1245,50.' }
  }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('fn_guardar_cotizacion', {
    p_fecha: hoyLocal(),
    p_venta: venta,
    p_compra: null,
    p_fuente: 'manual',
  })
  if (error) {
    console.error('[precios] guardarDolarManual —', error.message)
    return { error: error.message }
  }

  refrescar()
  const cayeron = Number(data) || 0
  return {
    ok:
      cayeron > 0
        ? `Dólar guardado. ${cayeron} ${cayeron === 1 ? 'producto quedó' : 'productos quedaron'} por debajo del margen: te llegó un aviso.`
        : 'Dólar guardado.',
  }
}

export async function guardarMargenMinimo(
  _prev: EstadoDolar,
  formData: FormData,
): Promise<EstadoDolar> {
  await requireAdmin()
  const pct = aNumero(formData.get('margen'))
  if (!Number.isFinite(pct) || pct < 0) return { error: 'Poné un porcentaje, por ejemplo 100.' }

  const supabase = await createClient()
  const { error } = await supabase.rpc('fn_guardar_margen_minimo', { p_pct: pct })
  if (error) {
    console.error('[precios] guardarMargenMinimo —', error.message)
    return { error: error.message }
  }

  refrescar()
  return { ok: 'Margen mínimo guardado.' }
}
