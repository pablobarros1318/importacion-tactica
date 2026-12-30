'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { requireAdmin } from '@/lib/auth'
import { esCaja } from '@/lib/cajas'
import { aNumero, pesos } from '@/lib/format'

export type EstadoCajas = { error?: string; ok?: string }

/** A qué caja va cada categoría de productos. Vacío: la de la categoría de arriba. */
export async function guardarCajas(
  _prev: EstadoCajas,
  formData: FormData,
): Promise<EstadoCajas> {
  await requireAdmin()

  const cajas: Record<string, string> = {}
  for (const [clave, valor] of formData.entries()) {
    const id = /^cat_(\d+)$/.exec(clave)?.[1]
    if (id && (valor === '' || esCaja(valor))) cajas[id] = valor
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('fn_guardar_cajas', { p_cajas: cajas })
  if (error) {
    console.error('[reporte del mes] guardarCajas —', error.message)
    return { error: error.message }
  }

  revalidatePath('/panel/reportes', 'layout')
  revalidatePath('/panel')
  return { ok: 'Guardado. El reporte ya está separado así.' }
}

const MES = /^\d{4}-(0[1-9]|1[0-2])$/

/** Qué porcentaje de la ganancia neta se lleva la vendedora, y desde qué mes. */
export async function guardarComision(
  _prev: EstadoCajas,
  formData: FormData,
): Promise<EstadoCajas> {
  await requireAdmin()

  const porcentaje = aNumero(String(formData.get('porcentaje') ?? ''))
  const desde = String(formData.get('desde') ?? '')
  if (!Number.isFinite(porcentaje) || porcentaje < 0 || porcentaje > 100) {
    return { error: 'El porcentaje tiene que ser un número de 0 a 100.' }
  }
  if (!MES.test(desde)) return { error: 'Elegí desde qué mes vale.' }

  const supabase = await createClient()
  const { error } = await supabase.rpc('fn_guardar_comision', {
    p_porcentaje: porcentaje,
    p_desde: `${desde}-01`,
  })
  if (error) {
    console.error('[reporte del mes] guardarComision —', error.message)
    return { error: error.message }
  }

  revalidatePath('/panel/reportes/mes')
  return { ok: 'Comisión guardada.' }
}

/** Pasa a Gastos la comisión de un mes cerrado. El monto lo calcula la base. */
export async function anotarComision(
  _prev: EstadoCajas,
  formData: FormData,
): Promise<EstadoCajas> {
  await requireAdmin()

  const mes = String(formData.get('mes') ?? '')
  if (!MES.test(mes)) return { error: 'Falta el mes.' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('fn_anotar_comision', { p_mes: `${mes}-01` })
  if (error) {
    console.error('[reporte del mes] anotarComision —', error.message)
    return { error: error.message }
  }

  revalidatePath('/panel/reportes', 'layout')
  return { ok: `Anotada en Gastos: ${pesos(Number(data))}.` }
}
